#!/usr/bin/env bash
# A nightly copy of the database (and, on Sundays, the uploaded pictures) kept on this server.
# Put it in cron:
#   0 18 * * * /opt/24dokan/scripts/backup-db.sh >> /home/dokan/dokan-backup.log 2>&1
# (18:00 UTC is 21:00 in Turkey.)
#
# These copies protect against a mistake (a bad import, a deleted row). They do NOT protect against losing the
# server itself, so also switch on Hetzner's own Backups for the server, and now and then copy a file off it.
set -euo pipefail

cd "$(dirname "$0")/.."
DIR="${BACKUP_DIR:-/opt/24dokan-data/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
mkdir -p "$DIR"

FILE="$DIR/db-${STAMP}.sql.gz"
if grep -qE '^COMPOSE_PROFILES=.*local-db' .env 2>/dev/null; then
  # The dump is made inside the database container, so the server itself needs no database tools.
  docker compose -f docker-compose.prod.yml exec -T db pg_dump -U dokan system_backend --no-owner --no-privileges | gzip -9 > "$FILE.partial"
else
  # A managed database: dump it over the network with a throwaway container. Prisma-only options are not valid for pg_dump.
  URL="$(grep -E '^DATABASE_URL=' .env | head -n1 | cut -d= -f2- | sed -E 's/([?&])sslaccept=[^&]*&?/\1/; s/[?&]$//')"
  docker run --rm postgres:16 pg_dump "$URL" --no-owner --no-privileges | gzip -9 > "$FILE.partial"
fi
mv "$FILE.partial" "$FILE"
echo "Database backed up: $FILE ($(du -h "$FILE" | cut -f1))"

if [ "$(date -u +%u)" = "7" ]; then
  PICS="$DIR/media-${STAMP}.tar.gz"
  tar -czf "$PICS" -C /opt/24dokan-data media
  echo "Pictures backed up: $PICS ($(du -h "$PICS" | cut -f1))"
fi

find "$DIR" -type f \( -name 'db-*.sql.gz' -o -name 'media-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
