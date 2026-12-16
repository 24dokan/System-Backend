#!/usr/bin/env bash
# Writes .env and .env.production for a single-server install (database on the droplet).
# Every secret is generated here, on the server. Nothing is printed except the first admin password, once.
#
#   bash scripts/make-env.sh you@yourcompany.com [app.24dokan.com] [/exporters]
set -euo pipefail
cd "$(dirname "$0")/.."

EMAIL="${1:-}"
DOMAIN="${2:-app.24dokan.com}"
BASE_PATH="${3:-}"   # only when the site is served under a path, e.g. /exporters
if [ -z "$EMAIL" ]; then
  echo "Usage: bash scripts/make-env.sh admin@yourcompany.com [domain]"
  exit 1
fi
if [ -e .env ] || [ -e .env.production ]; then
  echo "A .env or .env.production already exists. Move or delete them first so nothing is overwritten."
  exit 1
fi

secret() { openssl rand -base64 48 | tr '+/' '-_' | tr -d '=\n'; }

PW=$(openssl rand -hex 24)
printf 'DOMAIN=%s\nCOMPOSE_PROFILES=local-db\nDB_PASSWORD=%s\nDATABASE_URL=postgresql://dokan:%s@db:5432/system_backend\n' \
  "$DOMAIN" "$PW" "$PW" > .env
[ -n "$BASE_PATH" ] && printf 'BASE_PATH=%s\n' "$BASE_PATH" >> .env
chmod 600 .env

cp .env.production.example .env.production
chmod 600 .env.production
for K in JWT_ACCESS_SECRET JWT_REFRESH_SECRET MEDIA_SIGNING_SECRET; do
  sed -i "s|^$K=.*|$K=$(secret)|" .env.production
done
# 20 letters and digits, with the look-alikes (0 O o 1 l I i) left out, so it can be read off a screen.
ADMIN_PW=$(LC_ALL=C tr -dc 'A-HJ-NP-Za-hj-km-np-z2-9' </dev/urandom | head -c 20 || true)
sed -i "s|^SEED_ADMIN_EMAIL=.*|SEED_ADMIN_EMAIL=$EMAIL|; s|^SEED_ADMIN_PASSWORD=.*|SEED_ADMIN_PASSWORD=$ADMIN_PW|" .env.production

echo
echo "Done. Files written: .env and .env.production (readable only by you)."
echo
echo "First administrator"
echo "  email:    $EMAIL"
echo "  password: $ADMIN_PW"
echo
echo "Copy that password into your password manager now. It is not shown again,"
echo "and you will be asked to change it after the first sign-in."
