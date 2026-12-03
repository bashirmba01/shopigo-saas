# Shopigo Backups

Nightly logical backups of the production Postgres database via
`deploy/backup.sh` (pg_dump, custom format). Restore is into a **scratch**
database first — never straight over the live one.

## What the script does

- Dumps the `shopigo` database from the running `db` container:
  `pg_dump -U shopigo -Fc shopigo` → `/opt/shopigo/backups/shopigo-YYYYMMDD-HHMM.dump`
- Keeps 7 days (`find … -mtime +7 -delete`)
- Backup dir overridable: `BACKUP_DIR=/somewhere/else ./backup.sh`

## Schedule (cron, nightly 2 AM)

```bash
sudo crontab -e
# add:
0 2 * * * /opt/shopigo/deploy/backup.sh >> /var/log/shopigo-backup.log 2>&1
```

Verify the first run produced a non-empty file:

```bash
ls -lh /opt/shopigo/backups/ | tail -3
tail -3 /var/log/shopigo-backup.log
```

## Restore (into a scratch DB)

```bash
cd /opt/shopigo
# 1. create a scratch database
docker compose exec db psql -U shopigo -c "CREATE DATABASE shopigo_restore;"
# 2. restore the dump into it
cat backups/shopigo-20260916-0200.dump | \
  docker compose exec -T db pg_restore -U shopigo -d shopigo_restore --clean --if-exists
# 3. inspect, then (only when you are sure) swap it in:
#    docker compose exec db psql -U shopigo -c "ALTER DATABASE shopigo RENAME TO shopigo_old;"
#    docker compose exec db psql -U shopigo -c "ALTER DATABASE shopigo_restore RENAME TO shopigo;"
```

## Notes

- `pg_restore` needs an **empty-ish** target DB (`--clean --if-exists` drops
  objects first).
- The dump is a single `.dump` file per night; copy one off the VPS
  (e.g. `scp`) for off-site safety — the VPS disk is not a backup.
- Restoring the live DB requires a short API downtime: stop the api
  container first (`docker compose stop api`), restore, start again.
