# Putting 24Dokan on DigitalOcean

One server (a "droplet") runs everything in Docker: the API, the website and the proxy that handles HTTPS. You choose where
the database lives:

- **Database on the droplet** (cheapest). Good while testing.
- **DigitalOcean Managed Database** (about $15 a month more). DigitalOcean looks after backups and updates, and your data
  lives apart from the server. Move to this before real orders and money are involved.

Pictures are kept in a folder on the droplet to begin with. DigitalOcean Spaces (S3-style storage, from about $5 a month)
is an option for later, at the end of this guide.

Prices change, so check the pricing pages when you order. Roughly: a 2 vCPU / 4 GB / 80 GB droplet is about $24 a month,
daily droplet backups add 30% of that, and the managed database starts at $15.

In this guide the example address is `app.24dokan.com`. Use whichever subdomain you chose.

Work through it in order. Where a step says *write this down*, keep it for the step that uses it.

---

## 1. Create the droplet

1. Create an account at **digitalocean.com**. They ask for a card; new accounts often get free credit.
2. On your Windows computer, make an SSH key. In PowerShell:

   ```powershell
   ssh-keygen -t ed25519 -f $HOME\.ssh\dokan -C "dokan"
   Get-Content $HOME\.ssh\dokan.pub
   ```

   Press Enter for no passphrase, or set one. The second command prints your **public** key, one line starting
   `ssh-ed25519`. Copy it. Never share the other file, `dokan`.
3. In the DigitalOcean panel: **Create, Droplets**.

   | Setting | Value |
   |---|---|
   | Region | **Frankfurt (FRA1)**, or Amsterdam or London. These are the closest to Turkey. |
   | Image | Ubuntu 24.04 (LTS) x64 |
   | Plan | Basic, **2 vCPU / 4 GB / 80 GB**. The 2 GB plan runs out of memory while building the website. |
   | Authentication | **SSH key**: click New SSH Key and paste the line from above |
   | Backups | Turn on **daily** backups |
   | Hostname | `dokan-1` |

4. **Networking, Firewalls, Create firewall**, called `web`. Allow inbound **SSH (22), HTTP (80) and HTTPS (443)** from all
   addresses, nothing else, and apply it to the droplet.

Write down the droplet's **IPv4 address**.

## 2. Point the domain at it

At the place you bought the domain, open its DNS settings and add an **A record**: name `app`, value the droplet's IPv4
address. Check it from PowerShell (it can take a few minutes):

```powershell
nslookup app.24dokan.com
```

Certificates will not be issued until this answers with your droplet's address. You do not buy or install a certificate;
the proxy gets a free one by itself once the address works.

## 3. Set the server up

From PowerShell:

```powershell
ssh -i $HOME\.ssh\dokan root@YOUR-DROPLET-IP
```

Answer `yes` to the question about the fingerprint. On the server:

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

```powershell
ssh -i $HOME\.ssh\dokan dokan@YOUR-DROPLET-IP
```

Only if that works, go back to the first window and lock the door, so that people can only sign in with a key, never a
password, and never as root:

```bash
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/; s/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl restart ssh
exit
```

From now on use the second window (signed in as `dokan`):

```bash
git clone https://github.com/24dokan/System-Backend.git /opt/24dokan
cd /opt/24dokan
```

If the repository is private, GitHub will refuse. Use a *deploy key*: on the server run
`ssh-keygen -t ed25519 -f ~/.ssh/github -N ""`, add the contents of `~/.ssh/github.pub` under the repository's
**Settings, Deploy keys** (read-only), then clone with
`GIT_SSH_COMMAND="ssh -i ~/.ssh/github" git clone git@github.com:24dokan/System-Backend.git /opt/24dokan`.
Then run `git config core.sshCommand "ssh -i ~/.ssh/github"` inside the folder so later `git pull` works too.

## 4. Settings

Two small files, both in `/opt/24dokan`. Make the secrets on the server, and don't paste them into chat or email.

### `.env`: the domain and the database

The public-facing proxy is only ever given the domain from this file. Choose **one** of these.

**A. Database on the droplet:**

```bash
PW=$(openssl rand -hex 24)
printf 'DOMAIN=app.24dokan.com\nCOMPOSE_PROFILES=local-db\nDB_PASSWORD=%s\nDATABASE_URL=postgresql://dokan:%s@db:5432/system_backend\n' "$PW" "$PW" > .env
chmod 600 .env
```

`COMPOSE_PROFILES=local-db` is what switches the database container on.

**B. DigitalOcean Managed Database:**

1. **Create, Databases, PostgreSQL 16**. Pick the **same region** as the droplet and the smallest plan. When it asks for a
   network, choose the same **VPC** the droplet is in, so the two talk over a private network.
2. **Trusted sources**: add the droplet (type its name). Nothing else should be allowed to connect.
3. In **Users & Databases**, add a new database called `system_backend`.
4. Open **Connection details**, choose **VPC network**, and copy the **connection string**. It looks like
   `postgresql://doadmin:PASSWORD@private-dokan-db-do-user-123-0.x.db.ondigitalocean.com:25060/defaultdb?sslmode=require`.
   Change `defaultdb` to `system_backend`.
5. On the droplet, write `.env` like this. Note there is **no** `COMPOSE_PROFILES` line, which keeps the database container off:

   ```bash
   printf 'DOMAIN=app.24dokan.com\nDATABASE_URL=%s\n' 'PASTE-THE-CONNECTION-STRING-HERE' > .env
   chmod 600 .env
   ```

   Keep the single quotes. The password in the string can contain characters the shell would otherwise read.

### `.env.production`: everything else the API needs

```bash
cp .env.production.example .env.production
chmod 600 .env.production
nano .env.production
```

Fill in the three secrets, each different (make one with `openssl rand -base64 48 | tr '+/' '-_' | tr -d '='`), the first
administrator's email, and a long password for them. Leave `STORAGE_DRIVER=local`. Save with Ctrl+O, Enter, then Ctrl+X.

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

If you chose the managed database and the migration stops with **`self-signed certificate in certificate chain`**,
DigitalOcean's certificate is not in the container's trusted list. Add `&sslaccept=accept_invalid_certs` to the end of
`DATABASE_URL` in `.env`. The connection is still encrypted, and it only travels over your private network.

The proxy fetches the certificate by itself within a minute of starting. Visit `https://app.24dokan.com`: it should be the
shop, with a valid padlock. Sign in at `/login` with the administrator email and password from `.env.production`,
**and change that password straight away.**

Watch it start with `docker compose -f docker-compose.prod.yml logs -f`.

Two things to set from the admin screens before sellers arrive: switch on the currencies you want (Turkish lira and its
exchange rate), and set up the packages.

## 6. Backups

There are layers, and you want them all:

- **Droplet backups** (turned on in step 1) copy the whole droplet every day. They are what saves you if the server is lost.
- **Managed database** (option B) keeps seven days of daily copies and can restore any of them from the panel.
- **`scripts/backup-db.sh`** writes a database dump every night, and the pictures folder on Sundays, into
  `/opt/24dokan-data/backups`, keeping 14 days. It works with either database option. These copies are what saves you from
  a mistake (a bad import, a deleted record) without rolling everything back.

```bash
crontab -e
```

Add this line at the bottom:

```
0 18 * * * /opt/24dokan/scripts/backup-db.sh >> /home/dokan/dokan-backup.log 2>&1
```

18:00 UTC is 21:00 in Turkey. Run the script once by hand now (`/opt/24dokan/scripts/backup-db.sh`) to prove it works.

**Test a restore once before you trust any of this**, into a scratch database and not the live one. For option A, replace
`db-XXXX` with a real file name from the backups folder:

```bash
cd /opt/24dokan
docker compose -f docker-compose.prod.yml exec -T db createdb -U dokan restore_test
gunzip -c /opt/24dokan-data/backups/db-XXXX.sql.gz | docker compose -f docker-compose.prod.yml exec -T db psql -U dokan -d restore_test
docker compose -f docker-compose.prod.yml exec -T db psql -U dokan -d restore_test -c 'SELECT count(*) FROM "User";'
docker compose -f docker-compose.prod.yml exec -T db dropdb -U dokan restore_test
```

For option B, use **Databases, Backups** in the panel instead; it restores into a new database you can look at.

Every few weeks, also copy one dump to your own computer, from PowerShell:

```powershell
scp -i $HOME\.ssh\dokan dokan@YOUR-DROPLET-IP:/opt/24dokan-data/backups/db-XXXX.sql.gz .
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
| `password authentication failed` (option A) | The password in `.env` was changed after the database was first created. Put the old one back (in both `DB_PASSWORD` and `DATABASE_URL`), or reset it inside the database with `ALTER USER dokan PASSWORD 'new'` |
| `password authentication failed` or a timeout (option B) | Copy the connection string again from the panel, and check the droplet is listed under Trusted sources |
| Pictures will not upload | `/opt/24dokan-data/media` must be owned by `1000:1000` (check with `ls -ld /opt/24dokan-data/media`) |
| Build dies with "Killed" | Out of memory. Run `docker system prune -a` and rebuild, or add 2 GB of swap as root: `fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile` |
| Disk filling up | `df -h`, then `docker system prune -a`. It keeps the database and pictures |

## What this setup does not have yet

Worth knowing before real sellers arrive:

- **One server.** If it dies, the site is down until you restore the latest droplet backup or build another droplet.
- **Pictures share the droplet's disk** (80 GB). Fine for an alpha; move them to Spaces (below) when they grow.
- **No email.** Nobody can reset their own password; you do it for them.
- **No error alerts.** You find out from a seller. Sentry's free tier is about an hour of work.
- **Deploys are brief downtime**, not seamless.
- **Security updates are manual.** Run `sudo apt update && sudo apt upgrade -y` monthly, or install `unattended-upgrades`.

## Later: pictures in DigitalOcean Spaces

Worth doing when the droplet's disk is filling, or you want pictures kept apart from the server.

1. **Create, Spaces Object Storage**: same region as the droplet (for Frankfurt, `fra1`), restrict file listing, CDN off.
2. **Settings, CORS configurations, Add**: origin `https://app.24dokan.com`, allowed methods **GET** and **PUT**, allowed
   header `Content-Type`, max age 3000. Without this the browser cannot upload.
3. **API, Spaces Keys, Generate New Key**. The secret is shown once; write it down.
4. In `.env.production`, set:

   ```
   STORAGE_DRIVER=s3
   S3_BUCKET=your-space-name
   S3_ENDPOINT=https://fra1.digitaloceanspaces.com
   S3_REGION=fra1
   S3_ACCESS_KEY=...
   S3_SECRET_KEY=...
   ```

5. Pictures already uploaded stay in the old folder and stop showing. Copy them across first, keeping the same names, with
   any S3 tool, for example
   `aws s3 sync /opt/24dokan-data/media s3://your-space-name --endpoint-url https://fra1.digitaloceanspaces.com`.
   Then restart with `docker compose -f docker-compose.prod.yml up -d`.
