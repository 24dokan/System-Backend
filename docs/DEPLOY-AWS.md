> **Not the current plan.** The default setup is now one plain server (see [DEPLOY-HETZNER.md](DEPLOY-HETZNER.md)). To use this AWS
> layout instead: delete the `db` service and the `depends_on` on it from `docker-compose.prod.yml`, set `DATABASE_URL` in
> `.env.production` (and remove the `DATABASE_URL:` line from the compose file), and set `STORAGE_DRIVER=s3`.

# Putting 24Dokan on AWS

One server running both apps in Docker, the database on RDS, product photos in S3.
Region: **ap-southeast-1 (Singapore)**. Set that region once and stay in it — a server in one region
talking to a database in another is slow and costs extra.

Rough cost: **US$45–65 a month** (server ~$15, database ~$25, storage and traffic a few dollars).

Work through it in order. Where a step says *write this down*, keep it for the step that uses it.

---

## 1. The database (RDS)

Console → **RDS** → Create database.

| Setting | Value |
|---|---|
| Engine | PostgreSQL 16 |
| Template | Dev/Test (Production doubles the cost for a second standby machine) |
| Instance | db.t4g.micro |
| Storage | 20 GB gp3, **autoscaling on** up to 100 GB |
| Database name | `system_backend` |
| Master username | `dokan` |
| Master password | Generate one and **write it down** — AWS will not show it again |
| Public access | **No** |
| Backups | 7 days |
| Deletion protection | On |

Creation takes about ten minutes. When it finishes, copy the **endpoint**
(`something.xxxx.ap-southeast-1.rds.amazonaws.com`) and write it down.

## 2. The bucket for photos (S3)

Console → **S3** → Create bucket.

- Name: `24dokan-media` (bucket names are worldwide, so add something if it is taken)
- Region: ap-southeast-1
- **Block all public access: leave it ON.** The app hands out signed links that expire; nothing is
  served publicly, and that is deliberate.

Make a second bucket, `24dokan-backups`, the same way, for database copies.

## 3. Let the server reach the bucket without any keys

Console → **IAM** → Policies → Create policy → JSON. Call it `dokan-media-access`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::24dokan-media/*"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject"],
      "Resource": "arn:aws:s3:::24dokan-backups/*"
    },
    { "Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": "arn:aws:s3:::24dokan-media" }
  ]
}
```

Then IAM → Roles → Create role → AWS service → EC2 → attach `dokan-media-access` → name it
`dokan-server`.

This is why there are no S3 keys in the settings file. The server proves who it is with this role, so
there is no long-lived secret anywhere to leak, and nothing to rotate.

## 4. The server (EC2)

Console → **EC2** → Launch instance.

| Setting | Value |
|---|---|
| Name | `dokan-alpha` |
| Image | Ubuntu Server 24.04 LTS |
| Type | **t3.small** (2 GB memory; t3.micro's 1 GB is not enough to build the website) |
| Key pair | Create one, download the `.pem`, keep it safe — it is the only way in |
| Storage | 30 GB gp3 |
| IAM instance profile | `dokan-server` (under Advanced details) |

Security group — inbound rules:

| Port | Source | Why |
|---|---|---|
| 22 | **My IP** | your own access only |
| 80 | Anywhere | so certificates can be issued |
| 443 | Anywhere | the site itself |

Nothing else. The database and the two apps are never exposed.

### Let the server reach the database

EC2 → the instance → copy its **security group id** (`sg-…`).
RDS → your database → Connectivity → its security group → Inbound rules → Add:
PostgreSQL, port 5432, source = that `sg-…`.

That is the only thing allowed to talk to the database.

## 5. Point the domain at the server

EC2 → Elastic IPs → Allocate → Associate with the instance. Use that address, not the one the
instance starts with, which changes on every restart.

At your domain registrar, add an **A record** for the name you want (`shop.yourdomain.com`, or `@`
for the bare domain) pointing at that address. Check it before carrying on:

```bash
nslookup shop.yourdomain.com
```

Certificates will not be issued until this answers with your address.

## 6. Set the server up

```bash
ssh -i your-key.pem ubuntu@YOUR-ELASTIC-IP

sudo apt update && sudo apt upgrade -y
sudo apt install -y docker.io docker-compose-v2 git awscli
sudo usermod -aG docker ubuntu
exit                      # log out and back in so the group takes effect
```

Back in:

```bash
sudo mkdir -p /opt/24dokan && sudo chown ubuntu:ubuntu /opt/24dokan
git clone https://github.com/24dokan/System-Backend.git /opt/24dokan
cd /opt/24dokan
```

A private repository will ask for credentials. Either use a
[deploy key](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys)
or a personal access token in the clone address.

## 7. Settings

Two files. The first holds only the domain, and is what Caddy reads:

```bash
echo "DOMAIN=shop.yourdomain.com" > .env
```

The second holds everything else. Caddy is never given it, because that container is the one exposed
to the internet:

```bash
cp .env.production.example .env.production
nano .env.production
```

Fill in `DATABASE_URL` (the RDS endpoint and password from step 1, keeping
`?sslmode=require`), `S3_BUCKET`, `BACKUP_BUCKET`, and your administrator email.

For each of the three secrets, run this once and paste a **different** result into each:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

No Node on the server yet? `openssl rand -base64 48 | tr -d /+= ` does the same job.

Leave `S3_ACCESS_KEY` and `S3_SECRET_KEY` commented out — step 3 replaced them.

Then lock the file down, because it holds everything:

```bash
chmod 600 .env.production
```

If Caddy complains that `DOMAIN` is not set, the one-line `.env` above is missing.

The app refuses to start in production if a secret is still an example value, under 32 characters, or
the same as another one. If it will not start, read the message — it names the problem.

## 8. First start

```bash
docker compose -f docker-compose.prod.yml build          # 3–5 minutes
docker compose -f docker-compose.prod.yml run --rm api npx prisma migrate deploy
docker compose -f docker-compose.prod.yml run --rm api npm run prisma:seed
docker compose -f docker-compose.prod.yml up -d
```

> **The seed to run is `prisma:seed`, never `seed:demo`.** The demo one creates pretend sellers,
> pretend orders and publicly known passwords. Keep it away from a real system.

Caddy fetches the certificate by itself within a minute of starting. Visit `https://your-domain` —
it should be the shop, with a valid padlock.

Sign in at `/login` with the administrator email and password from the settings file, **and change
that password straight away.**

Watch it start:

```bash
docker compose -f docker-compose.prod.yml logs -f
```

## 9. Nightly backups

RDS already keeps 7 days of its own. This adds a copy in S3 that outlives the database itself,
which is what saves you if the database is deleted by mistake.

```bash
crontab -e
# add:
0 18 * * * /opt/24dokan/scripts/backup-db.sh >> /var/log/dokan-backup.log 2>&1
```

18:00 UTC is 02:00 in Malaysia. Run it once by hand now to prove it works, and **restore one copy
into a scratch database before you trust it** — an untested backup is not a backup.

## Putting new code live

```bash
cd /opt/24dokan && ./scripts/deploy.sh
```

It pulls, builds, migrates, restarts, and waits for the health check. If the API does not answer it
prints the logs and stops with an error.

The site is down for roughly 10–20 seconds while containers swap. That is fine for an alpha; if it
stops being fine, that is the moment to move to the load-balanced setup.

## When something is wrong

| What you see | Try |
|---|---|
| `docker compose ps` shows a container restarting | `docker compose -f docker-compose.prod.yml logs api --tail=100` |
| No certificate, site on plain http | `docker compose -f docker-compose.prod.yml logs caddy` — nearly always the A record or port 80 |
| API will not start | Read the first lines of its log; a secrets problem names the field |
| `Can't reach database server` | The RDS inbound rule in step 4, or a missing `?sslmode=require` |
| Photos will not upload | `STORAGE_DRIVER=s3`, the bucket name, and that the instance profile is attached |
| Site slow, server busy | `docker stats`; a t3.small can run out of memory during a build — `docker system prune -a` and rebuild |

## What this setup does not have yet

Worth knowing before real sellers arrive:

- **One server.** If it dies, the site is down until you start another. The database and photos
  survive, which is the part that matters.
- **No email.** Nobody can reset their own password; you do it for them.
- **No error alerts.** You find out from a seller. Sentry's free tier is about an hour of work.
- **Deploys are brief downtime**, not seamless.
- **Logs sit on the server** and vanish with it. CloudWatch is the next step if that matters.
