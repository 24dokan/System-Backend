# Putting 24Dokan on Hetzner

One server runs everything in Docker: the database, the API, the website and the proxy that handles HTTPS.
Pictures are kept in a folder on the same server. The same steps work on any plain Linux VPS (Hostinger, netcup,
OVH); only the first section changes. For DigitalOcean, see [DEPLOY-DIGITALOCEAN.md](DEPLOY-DIGITALOCEAN.md), which builds on this one.

Rough cost, checked December 2026: **about €20–26 a month** for the server (the cheap CX/CAX plans have been sold out
since mid-2026, so the plan to pick is **CPX22**, 2 vCPU / 4 GB / 80 GB, about €20 with its IPv4 address), plus about €4 for
Hetzner's automatic server backups. Hetzner changes prices often; check the plan page when you order.

Work through it in order. Where a step says *write this down*, keep it for the step that uses it.

---

## 1. The server

1. Create an account at **hetzner.com/cloud** (they ask for ID and a payment card; approval can take a day).
2. On your Windows computer, make an SSH key. In PowerShell:

   ```powershell
   ssh-keygen -t ed25519 -f $HOME\.ssh\dokan -C "dokan"
   Get-Content $HOME\.ssh\dokan.pub
   ```

   Press Enter for no passphrase, or set one. The second command prints your **public** key (one line starting
   `ssh-ed25519`). Never share the other file, `dokan`.
3. In the Hetzner console: **Create project**, then **Add server**.

   | Setting | Value |
   |---|---|
   | Location | **Falkenstein or Nuremberg (Germany), or Helsinki.** About 40–60 ms from Turkey. Singapore costs more and is far from your users. |
   | Image | Ubuntu 24.04 |
   | Type | **CPX22** (Regular Performance). If CX23 can be ordered when you read this, it is cheaper and enough for an alpha. |
   | Networking | IPv4 on (needed), IPv6 on |
   | SSH key | Add the public key from above |
   | Backups | **Turn on.** An automatic daily copy of the whole server, 7 kept. |
   | Name | `dokan-1` |

4. **Firewalls** (left menu): create one called `web` that allows inbound **TCP 22, 80 and 443** from anywhere and
   nothing else, and apply it to the server. Everything else is closed before it reaches the machine.

Write down the server's **IPv4 address**.

## 2. Point the domain at it

At your domain registrar, add an **A record** for the name you want (`shop.yourdomain.com`, or `@` for the bare domain)
pointing at the server's IPv4 address. Check it before carrying on:

```powershell
nslookup shop.yourdomain.com
```

Certificates will not be issued until this answers with your address.

## 3. Set the server up

```powershell
ssh -i $HOME\.ssh\dokan root@YOUR-SERVER-IP
```

On the server:

```bash
apt update && apt upgrade -y
apt install -y docker.io docker-compose-v2 git curl
adduser --disabled-password --gecos "" dokan
usermod -aG docker dokan
mkdir -p /home/dokan/.ssh && cp ~/.ssh/authorized_keys /home/dokan/.ssh/ && chown -R dokan:dokan /home/dokan/.ssh

# Where the app keeps its pictures and backups. 1000 is the user the API runs as inside its container.
mkdir -p /opt/24dokan /opt/24dokan-data/media /opt/24dokan-data/backups
chown dokan:dokan /opt/24dokan /opt/24dokan-data/backups
chown 1000:1000 /opt/24dokan-data/media
```

**Before going further**, open a second PowerShell and check the new login works:
`ssh -i $HOME\.ssh\dokan dokan@YOUR-SERVER-IP`. Only if it does, go back to the first window and lock the door: sign in
with a key only, never a password, and never as root.

```bash
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl restart ssh
exit
```

From the second window (signed in as `dokan`):

```bash
git clone https://github.com/24dokan/System-Backend.git /opt/24dokan
cd /opt/24dokan
```

If the repository is private, GitHub will refuse. Use a *deploy key*: on the server run
`ssh-keygen -t ed25519 -f ~/.ssh/github -N ""`, add `~/.ssh/github.pub` under the repository's
**Settings, Deploy keys** (read-only), then clone with
`GIT_SSH_COMMAND="ssh -i ~/.ssh/github" git clone git@github.com:24dokan/System-Backend.git /opt/24dokan`.
Set `git config core.sshCommand "ssh -i ~/.ssh/github"` inside the folder so later `git pull` works too.

## 4. Settings

Two small files, both in `/opt/24dokan`. Make the secrets on the server, and don't paste them into chat or email.

**`.env`** is read by Docker Compose. The public-facing proxy is only ever given the domain from it:

```bash
PW=$(openssl rand -hex 24)
printf 'DOMAIN=shop.yourdomain.com\nCOMPOSE_PROFILES=local-db\nDB_PASSWORD=%s\nDATABASE_URL=postgresql://dokan:%s@db:5432/system_backend\n' "$PW" "$PW" > .env
chmod 600 .env
```

`COMPOSE_PROFILES=local-db` is what switches the database container on. (With a managed database you leave it out and set
`DATABASE_URL` to the provider's address; see the DigitalOcean guide.)

**`.env.production`** holds everything else the API needs:

```bash
cp .env.production.example .env.production
chmod 600 .env.production
nano .env.production
```

Fill in the three secrets, each different (make one with `openssl rand -base64 48 | tr '+/' '-_' | tr -d '='`), the
first administrator's email, and a long password for them. Leave `STORAGE_DRIVER=local`. Save with Ctrl+O, Enter, then
Ctrl+X.

The API refuses to start in production if a secret is missing or is a known weak one, and says which.

## 5. First start

```bash
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml run --rm api npx prisma migrate deploy
docker compose -f docker-compose.prod.yml run --rm api npm run prisma:seed
docker compose -f docker-compose.prod.yml up -d
```

The build takes 4–8 minutes the first time.

> **The seed to run is `prisma:seed`, never `seed:demo`.** The demo one creates pretend sellers, pretend orders and
> publicly known passwords. Keep it away from a real system.

Caddy fetches the certificate by itself within a minute of starting. Visit `https://shop.yourdomain.com`: it should be
the shop, with a valid padlock. Sign in at `/login` with the administrator email and password from `.env.production`,
**and change that password straight away.**

Watch it start with `docker compose -f docker-compose.prod.yml logs -f`.

Two things to set from the admin screens before sellers arrive: switch on the currencies you want (Turkish lira and its
exchange rate), and set up the packages.

## 6. Backups

There are two layers, and you want both:

- **Hetzner Backups** (turned on in step 1) copy the whole server every day. They are what saves you if the server is lost.
- **`scripts/backup-db.sh`** writes a database dump every night, and the pictures folder on Sundays, into
  `/opt/24dokan-data/backups`, keeping 14 days. They are what saves you from a mistake (a bad import, a deleted record)
  without rolling the whole server back.

```bash
crontab -e
```

Add this line at the bottom:

```
0 18 * * * /opt/24dokan/scripts/backup-db.sh >> /home/dokan/dokan-backup.log 2>&1
```

18:00 UTC is 21:00 in Turkey. Run the script once by hand now (`/opt/24dokan/scripts/backup-db.sh`) to prove it works.

**Test a restore once before you trust any of this**, into a scratch database and not the live one. Replace
`db-XXXX` with a real file name from the backups folder:

```bash
cd /opt/24dokan
docker compose -f docker-compose.prod.yml exec -T db createdb -U dokan restore_test
gunzip -c /opt/24dokan-data/backups/db-XXXX.sql.gz | docker compose -f docker-compose.prod.yml exec -T db psql -U dokan -d restore_test
docker compose -f docker-compose.prod.yml exec -T db psql -U dokan -d restore_test -c 'SELECT count(*) FROM "User";'
docker compose -f docker-compose.prod.yml exec -T db dropdb -U dokan restore_test
```

Every few weeks, also copy one dump to your own computer, from PowerShell:

```powershell
scp -i $HOME\.ssh\dokan dokan@YOUR-SERVER-IP:/opt/24dokan-data/backups/db-XXXX.sql.gz .
```

## Putting new code live

```bash
cd /opt/24dokan && ./scripts/deploy.sh
```

It pulls, builds, migrates, restarts, and waits for the health check. If the API does not answer it prints the logs and
stops with an error. The site is down for roughly 10–20 seconds while containers swap.

## When something is wrong

| What you see | Try |
|---|---|
| A container keeps restarting | `docker compose -f docker-compose.prod.yml logs api --tail=100` |
| No certificate, site on plain http | `docker compose -f docker-compose.prod.yml logs caddy`. Nearly always the A record, or the firewall not allowing 80 and 443 |
| API will not start | Read the first lines of its log. A secrets problem names the field |
| `password authentication failed` | The password in `.env` was changed after the database was first created. Put the old one back (in both `DB_PASSWORD` and `DATABASE_URL`), or reset it inside the database with `ALTER USER dokan PASSWORD 'new'` |
| Pictures will not upload | `/opt/24dokan-data/media` must be owned by `1000:1000` (check with `ls -ld /opt/24dokan-data/media`) |
| Build dies with "Killed" | Out of memory. Run `docker system prune -a` and rebuild, or add 2 GB of swap: `fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile` (as root) |
| Disk filling up | `df -h`, then `docker system prune -a`. It keeps the database and pictures |

## What this setup does not have yet

Worth knowing before real sellers arrive:

- **One server.** If it dies, the site is down until you restore the latest Hetzner backup or build another server.
- **Pictures and database share the server's disk** (80 GB). Fine for an alpha; move pictures to object storage (below) when they grow.
- **No email.** Nobody can reset their own password; you do it for them.
- **No error alerts.** You find out from a seller. Sentry's free tier is about an hour of work.
- **Deploys are brief downtime**, not seamless.
- **Security updates are manual.** Run `apt update && apt upgrade -y` monthly, or install `unattended-upgrades`.

## Later: pictures in Hetzner Object Storage

This costs about €6.50 a month as a base plus a small amount per GB, and keeps pictures off the server's disk. Only do it
when the disk is filling, or you want a second location for backups.

1. In the Hetzner console, **Object Storage, Create bucket** (same location as the server) and **create S3 credentials**
   (shown once; write them down). Keep the bucket private.
2. Allow the browser to upload straight to it. Save this as `cors.json`:

   ```json
   {
     "CORSRules": [
       {
         "AllowedOrigins": ["https://shop.yourdomain.com"],
         "AllowedMethods": ["PUT", "GET"],
         "AllowedHeaders": ["Content-Type"],
         "MaxAgeSeconds": 3000
       }
     ]
   }
   ```

   Apply it with any S3 tool, for example
   `aws s3api put-bucket-cors --bucket BUCKET --cors-configuration file://cors.json --endpoint-url https://fsn1.your-objectstorage.com`.
3. In `.env.production`, set:

   ```
   STORAGE_DRIVER=s3
   S3_BUCKET=your-bucket-name
   S3_ENDPOINT=https://fsn1.your-objectstorage.com
   S3_REGION=fsn1
   S3_FORCE_PATH_STYLE=true
   S3_ACCESS_KEY=...
   S3_SECRET_KEY=...
   ```

   Use `nbg1` or `hel1` instead of `fsn1` if the bucket is there.
4. Pictures already uploaded stay in the old folder and will stop showing. Copy them across first, keeping the same
   names, then switch:
   `aws s3 sync /opt/24dokan-data/media s3://your-bucket-name --endpoint-url https://fsn1.your-objectstorage.com`.
