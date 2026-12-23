# Updating

Back up first: see [BACKUP_RESTORE.md](BACKUP_RESTORE.md).

## Bare metal / local production

```bash
# from the app directory
scripts/backup.sh            # stop the app first if you use embedded Postgres
git pull
npm ci
npm run db:migrate
npm run build
npm start                    # or restart your process manager / systemd unit
```

Migrations are additive SQL files in `migrations/`. They run automatically at first database access as well, but running `npm run db:migrate` explicitly shows the applied list before you restart.

## Docker Compose

```bash
docker compose exec -T db pg_dump -U avel -d avelbrain --clean --if-exists > backups/pre-upgrade.sql
git pull
docker compose up -d --build
docker compose logs -f app
```

The entrypoint runs `scripts/migrate.ts` before starting the server. If the new version fails to start, restore the dump from `backups/` and check out the previous commit or tag.

## Notes

- Never change `APP_SECRET` during an upgrade. Stored provider and integration keys are encrypted with it.
- The embedded database lives in `DATA_DIR/pgdata`; it is upgraded by the application on start. Take a backup before upgrading.
- Check `GET /api/health` after the restart. `version` shows the running release.
- The access gate is always on. Adding, changing or removing `ACCESS_CODE` / `ACCESS_CODE_SHA256` logs every visitor out of the gate once (each person enters an accepted code one time). Changing the built-in hashes in `src/server/access.ts` does the same.
