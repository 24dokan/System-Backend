# Putting 24Dokan on DigitalOcean

The setup is the same as the Hetzner one: one server (a "droplet") runs the API, the website and the HTTPS proxy in Docker.
You choose where the database lives:

- **Database on the droplet** (cheapest). Identical to the Hetzner guide.
- **DigitalOcean Managed Database** (about $15 a month more). DigitalOcean looks after backups and updates, and your
  data lives apart from the server. This is the better choice once real orders and money are involved.

Pictures stay on the droplet's disk to begin with. DigitalOcean Spaces (S3-style storage, from about $5 a month) is an
option for later; see the end of this guide.

Prices change. Check the pricing pages when you order. Roughly: a 2 vCPU / 4 GB / 80 GB droplet is about $24 a month,
daily droplet backups add 30% of that, and the managed database starts at $15.

This guide only covers what is different on DigitalOcean. **Steps 2 to 6 of [DEPLOY-HETZNER.md](DEPLOY-HETZNER.md) (domain,
setting the server up, settings files, first start, backups) are the same.** Follow them, with the changes below.

---

## 1. Create the droplet

1. Create an account at **digitalocean.com**. They ask for a card; new accounts often get free credit.
2. On your Windows computer, make an SSH key if you have not already. In PowerShell:

   ```powershell
   ssh-keygen -t ed25519 -f $HOME\.ssh\dokan -C "dokan"
   Get-Content $HOME\.ssh\dokan.pub
   ```

   Copy the one line it prints (starting `ssh-ed25519`). Never share the other file, `dokan`.
3. **Create, Droplets**:

   | Setting | Value |
   |---|---|
   | Region | **Frankfurt (FRA1)**, or Amsterdam or London if you prefer. These are the closest to Turkey. |
   | Image | Ubuntu 24.04 (LTS) x64 |
   | Plan | Basic, **2 vCPU / 4 GB / 80 GB**. The 2 GB plan runs out of memory while building the website. |
   | Authentication | **SSH key**: click New SSH Key and paste the line from above |
   | Backups | Turn on **daily** backups (30% of the droplet price) |
   | Hostname | `dokan-1` |

4. **Networking, Firewalls, Create firewall** called `web`: inbound rules **SSH (22), HTTP (80), HTTPS (443)** from all
   addresses, nothing else, and apply it to the droplet.

Write down the droplet's **IPv4 address**, then carry on with step 2 of the Hetzner guide: the A record for your domain,
and setting the server up, signing in with `root@` for the first time exactly as it says.

## 2. Settings: choosing the database

When you reach the **`.env`** step of the Hetzner guide, pick one:

### A. Database on the droplet

Exactly as in the Hetzner guide. Nothing to change.

### B. DigitalOcean Managed Database

1. **Create, Databases, PostgreSQL 16**. Pick the **same region** as the droplet and the smallest plan. When it asks for
   a network, choose the same **VPC** the droplet is in, so the two talk over a private network.
2. **Trusted sources**: add the droplet (type its name). Nothing else should be allowed to connect.
3. Open **Connection details**, choose **VPC network**, and copy the **connection string**. It looks like
   `postgresql://doadmin:PASSWORD@private-dokan-db-do-user-123-0.x.db.ondigitalocean.com:25060/defaultdb?sslmode=require`.
4. Replace `defaultdb` with a database name of your own, such as `system_backend`, after creating that database in the
   panel (**Users & Databases, Add new database**).
5. On the droplet, write `.env` like this instead of the one in the Hetzner guide. Note there is **no**
   `COMPOSE_PROFILES` line, which is what keeps the database container switched off:

   ```bash
   printf 'DOMAIN=shop.yourdomain.com\nDATABASE_URL=%s\n' 'PASTE-THE-CONNECTION-STRING-HERE' > .env
   chmod 600 .env
   ```

   Keep the single quotes. The password in the string may contain characters the shell would otherwise read.

6. The first start (step 5 of the Hetzner guide) is the same. If the migration stops with
   **`self-signed certificate in certificate chain`**, DigitalOcean's certificate is not in the container's trusted list.
   Add `&sslaccept=accept_invalid_certs` to the end of `DATABASE_URL`. The connection is still encrypted, and it only
   travels over your private network.

Backups: DigitalOcean keeps seven days of daily copies of a managed database and can restore any of them from the panel.
`scripts/backup-db.sh` also writes its own dump to the droplet each night, so you have a copy you control, and it knows to
read the managed database's address from `.env`.

## 3. Everything else is the Hetzner guide

- **Backups, restore test, deploys, troubleshooting:** the same, apart from the database-restore example in step 6 which
  applies only to option A. For option B, use **Databases, Backups** in the panel (restores into a new database).
- **Droplet backups** (turned on in step 1) copy the whole droplet daily. They are the equivalent of Hetzner's.
- **"password authentication failed"** with a managed database means the password in `DATABASE_URL` is wrong or was reset
  in the panel. Copy the connection string again.

## Later: pictures in DigitalOcean Spaces

Worth doing when the droplet's disk is filling, or you want pictures kept apart from the server.

1. **Create, Spaces Object Storage**: same region as the droplet (for Frankfurt, `fra1`), restrict file listing, and
   leave the CDN off.
2. **Settings, CORS configurations, Add**: origin `https://shop.yourdomain.com`, allowed methods **GET** and **PUT**,
   allowed header `Content-Type`, max age 3000. Without this the browser cannot upload.
3. **API, Spaces Keys, Generate New Key**. The secret is shown once; write it down.
4. In `.env.production`:

   ```
   STORAGE_DRIVER=s3
   S3_BUCKET=your-space-name
   S3_ENDPOINT=https://fra1.digitaloceanspaces.com
   S3_REGION=fra1
   S3_ACCESS_KEY=...
   S3_SECRET_KEY=...
   ```

5. Pictures already uploaded stay in the old folder and stop showing. Copy them across first, keeping the same names,
   with any S3 tool, for example
   `aws s3 sync /opt/24dokan-data/media s3://your-space-name --endpoint-url https://fra1.digitaloceanspaces.com`.
   Then restart: `docker compose -f docker-compose.prod.yml up -d`.
