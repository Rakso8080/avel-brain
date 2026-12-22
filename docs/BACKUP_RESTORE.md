# Backup and restore

A backup contains the database, uploaded documents, and local key material. Treat it as confidential: it includes encrypted provider keys (protected by `APP_SECRET`), workspace data and files.

## Scripts (bare metal or embedded database)

```bash
scripts/backup.sh
scripts/restore.sh backups/avel-backup-YYYYMMDD-HHMMSS.tar.gz --yes
```

- `scripts/backup.sh` writes `backups/avel-backup-<UTC>.tar.gz` (mode 600). It reads `DATABASE_URL`, `DATA_DIR`, `UPLOAD_DIR`, `BACKUP_DIR` and `APP_URL` from the environment or from `.env` (values are read, never executed).
  - With `DATABASE_URL` and `pg_dump` installed: dumps PostgreSQL (`db.sql`).
  - Otherwise: copies `DATA_DIR` (embedded PGlite database and `dev-secret`). **Stop the app first** for a consistent copy; the script warns if `/api/health` answers.
  - Always copies `UPLOAD_DIR`.
- `scripts/restore.sh <file> --yes` refuses to run while `/api/health` answers. It replaces the embedded database directory (or runs `psql` for a PostgreSQL dump) and copies uploads back. Stop the app before restoring and start it again afterwards.

Keep `APP_SECRET` safe separately. You need the same `APP_SECRET` to decrypt stored provider keys after a restore.

## Docker Compose (PostgreSQL)

The app container exits? No — the database container keeps running independently. Dump the database from the running `db` container:

```bash
docker compose exec -T db pg_dump -U avel -d avelbrain --clean --if-exists > backups/db-$(date -u +%Y%m%d-%H%M%S).sql
docker run --rm -v avel_brain_uploads:/data -v "$PWD/backups":/backup alpine \
  tar -czf /backup/uploads-$(date -u +%Y%m%d-%H%M%S).tar.gz -C /data .
```

Restore:

```bash
docker compose stop app
cat backups/db-YYYYMMDD-HHMMSS.sql | docker compose exec -T db psql -U avel -d avelbrain -v ON_ERROR_STOP=1
docker run --rm -v avel_brain_uploads:/data -v "$PWD/backups":/backup alpine \
  tar -xzf /backup/uploads-YYYYMMDD-HHMMSS.tar.gz -C /data
docker compose start app
```

Volume names follow the Compose project name (shown by `docker volume ls`). `scripts/backup.sh` and `scripts/restore.sh` also work against a reachable `DATABASE_URL` when PostgreSQL client tools are installed.

## Recommended routine

- Daily database + uploads backup, kept off the server.
- Copy `.env` (or at least `APP_SECRET`) to a password manager, not to the same backup folder.
- Test a restore into a separate `DATA_DIR` / staging database at least once.
- Back up before every upgrade.
