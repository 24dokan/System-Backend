#!/usr/bin/env bash
# A nightly copy of the database into S3. Put it in cron:
#   0 18 * * * /opt/24dokan/scripts/backup-db.sh >> /var/log/dokan-backup.log 2>&1
# (18:00 UTC is 02:00 in Malaysia.)
set -euo pipefail

cd "$(dirname "$0")/.."
set -a; . ./.env.production; set +a

BUCKET="${BACKUP_BUCKET:?Set BACKUP_BUCKET in .env.production}"
STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
FILE="/tmp/dokan-${STAMP}.sql.gz"

# pg_dump runs inside a postgres image, so the server itself needs no database tools.
# The password is already part of DATABASE_URL.
docker run --rm -i postgres:16 pg_dump "$DATABASE_URL" --no-owner --no-privileges | gzip -9 > "$FILE"

SIZE="$(du -h "$FILE" | cut -f1)"
aws s3 cp "$FILE" "s3://${BUCKET}/postgres/${STAMP}.sql.gz" --storage-class STANDARD_IA
rm -f "$FILE"
echo "Backed up ${STAMP} (${SIZE})"
