#!/usr/bin/env bash
# Shopigo nightly backup: pg_dump (custom format) of the shopigo database
# from the running `db` container. Keeps 7 days of dumps.
#
# Cron (nightly 2 AM):  0 2 * * * /opt/shopigo/deploy/backup.sh >> /var/log/shopigo-backup.log 2>&1
#
# Overrides:
#   BACKUP_DIR   default /opt/shopigo/backups
#   COMPOSE_DIR  default /opt/shopigo   (must contain docker-compose.yml + .env.production)
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/opt/shopigo/backups}"
COMPOSE_DIR="${COMPOSE_DIR:-/opt/shopigo}"

mkdir -p "$BACKUP_DIR"

# Load POSTGRES_PASSWORD for the pg_dump connection.
set -a
# shellcheck disable=SC1090
. "$COMPOSE_DIR/.env.production"
set +a

TS="$(date +%Y%m%d-%H%M)"
FILE="$BACKUP_DIR/shopigo-$TS.dump"

docker compose -f "$COMPOSE_DIR/docker-compose.yml" \
  --env-file "$COMPOSE_DIR/.env.production" \
  exec -T -e "PGPASSWORD=$POSTGRES_PASSWORD" db \
  pg_dump -U shopigo -Fc shopigo > "$FILE"

# Retention: keep last 7 days.
find "$BACKUP_DIR" -maxdepth 1 -name 'shopigo-*.dump' -mtime +7 -delete

echo "Backup written: $FILE"
