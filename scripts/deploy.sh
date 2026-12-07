#!/usr/bin/env bash
# Puts the latest code live. Run it on the server, from the folder holding docker-compose.prod.yml.
set -euo pipefail

cd "$(dirname "$0")/.."
echo "==> Fetching the latest code"
git pull --ff-only

echo "==> Building the images"
docker compose -f docker-compose.prod.yml build

echo "==> Applying any new database migrations"
# A one-off container, so the migration finishes before the new API starts serving.
docker compose -f docker-compose.prod.yml run --rm api npx prisma migrate deploy

echo "==> Starting the new version"
docker compose -f docker-compose.prod.yml up -d

echo "==> Waiting for the API to answer"
for i in $(seq 1 30); do
  if docker compose -f docker-compose.prod.yml exec -T api curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "Live."
    docker image prune -f >/dev/null
    exit 0
  fi
  sleep 2
done

echo "The API did not answer in 60 seconds. Recent logs:" >&2
docker compose -f docker-compose.prod.yml logs --tail=50 api >&2
exit 1
