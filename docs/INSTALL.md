# Install and deploy

AVEL BRAIN is one Next.js 15 application. It needs a persistent disk for uploads and either the embedded database (PGlite, zero setup) or PostgreSQL 16 with pgvector.

## Option A — Local production (no Docker)

Requirements: Node.js 22+, npm, a persistent disk.

```bash
npm ci
cp .env.example .env
# Edit .env:
#   APP_SECRET=<output of: openssl rand -base64 48>
#   APP_URL=http://localhost:3000
#   COOKIE_SECURE=false        # only for plain HTTP on localhost
#   ACCESS_CODE=...            # optional extra accepted code (gate is always on)
npm run build
npm start
```

Open `APP_URL`, enter the access code one time, finish the onboarding wizard, then invite your team from Settings → Permissions. The browser-only local edition is at `/local` on the same server, behind the access gate.

Data locations: `.data/pgdata` (database, including `dev-secret` when `APP_SECRET` is absent in dev) and `uploads/` (documents). Back both up.

## Option B — Docker Compose with PostgreSQL + pgvector

```bash
cp .env.example .env
# Required in .env:
#   APP_SECRET=<openssl rand -base64 48>
#   POSTGRES_PASSWORD=<strong password>
#   APP_URL=http://SERVER_IP:3000
# Optional:
#   APP_PORT=3000            # host port
#   ACCESS_CODE=...          # optional extra accepted code (gate is always on)
#   COOKIE_SECURE=false      # plain HTTP only; leave unset behind HTTPS
docker compose up -d --build
docker compose logs -f app
```

The `app` container runs migrations (`scripts/migrate.ts`) at start, then `next start` on port 3000. It waits for the `db` health check. Uploads live in the `uploads` volume and the local key material in the `data` volume; PostgreSQL lives in `pgdata`.

Check: `curl http://SERVER_IP:3000/api/health` → `{"status":"ok","db":"postgresql","worker":true,...}`.

### HTTPS with Caddy (optional profile)

1. Point a DNS record (for example `brain.example.com`) at the server. Open ports 80 and 443.
2. In `.env` set `APP_DOMAIN=brain.example.com`, `APP_URL=https://brain.example.com`, and leave `COOKIE_SECURE` unset.
3. Run `docker compose --profile https up -d`. Caddy gets and renews certificates and proxies to the app. Port 3000 stays bound unless you remove the `ports` entry for `app`.

For your own reverse proxy (Nginx, Traefik), forward to the app port and pass `Host` and `X-Forwarded-Proto`. The app sets secure cookies when `APP_URL` starts with `https://` or `X-Forwarded-Proto: https`.

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `APP_SECRET` | Production | At least 16 characters. Signs access cookies and encrypts stored provider/integration keys. Changing it makes stored keys unreadable. |
| `APP_URL` | Recommended | Public URL. Used for invite links, secure cookies. |
| `DATABASE_URL` | No | PostgreSQL connection string. Empty → embedded PGlite in `DATA_DIR/pgdata`. |
| `DATA_DIR` | No | Default `./.data` (Docker: `/app/.data`). |
| `UPLOAD_DIR` | No | Default `./uploads` (Docker: `/app/uploads`). |
| `PORT` | No | Default 3000. |
| `COOKIE_SECURE` | No | `false` forces non-secure cookies (plain HTTP on localhost only). |
| `ACCESS_CODE` | No | Adds an extra accepted access code. The built-in gate is always on and cannot be turned off. |
| `ACCESS_CODE_SHA256` | No | Same as `ACCESS_CODE`, as a SHA-256 hex hash instead of the plain code. |
| `WORKER_ENABLED` | No | `false` disables the in-process background worker. |
| `AVEL_ALLOW_INSECURE_SECRET` | No | `true` lets production start without `APP_SECRET`. Do not use on a server. |

## First run

1. Open the app → **Welcome to your new Business Brain.** Create the owner account (password ≥ 10 characters) and workspace.
2. Enter the access code first; the gate is always on. You do that one time per browser. The same entry covers the local edition at `/local`.
3. Connect at least one AI provider. The wizard tests the connection for real before saving it, then lists the models.
4. Pick a model for each role (brain, reasoning, research, fast, documents, agents). Add embeddings if you want semantic search.
5. Finish onboarding. Invite people from Settings → Permissions and connect SMTP / search keys in Settings → Integrations when needed.

## Health check

`GET /api/health` is public so load balancers and Docker can use it. It returns the database dialect, whether the worker is enabled, and version.

## Upgrades and backups

See [UPDATING.md](UPDATING.md) and [BACKUP_RESTORE.md](BACKUP_RESTORE.md). Back up before every upgrade.
