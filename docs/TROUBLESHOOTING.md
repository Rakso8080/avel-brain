# Troubleshooting

## The app does not start in production

- **`APP_SECRET is not set`** — production requires `APP_SECRET` (≥ 16 characters). Add it to `.env` or the environment. For an isolated plain-HTTP test on localhost you may set `COOKIE_SECURE=false`; do not skip `APP_SECRET` on a real server.
- **Port already in use** — set `PORT` (for example `PORT=3100 npm start`). In Docker change `APP_PORT` for the host mapping.
- **`docker compose` cannot read `.env`** — copy `.env.example` to `.env` and set `APP_SECRET` and `POSTGRES_PASSWORD`.

## I cannot sign in / cookies do not stick

- Behind HTTPS the cookie is `Secure`. On plain HTTP (for example `http://192.168.1.20:3000`) set `COOKIE_SECURE=false`, otherwise the browser drops the session cookie.
- After a restore with a different `APP_SECRET`, all sessions and access-gate cookies are invalid. Sign in again and re-enter the access code.
- The built-in code cannot be read from the repository; only its SHA-256 hash is stored. To add a code you can rotate, set `ACCESS_CODE` / `ACCESS_CODE_SHA256` in the environment and restart. That adds an accepted code and signs every visitor out once (old cookies stop working). If you do not control the server, you cannot bypass the gate from the browser.

## Access gate

- The gate is always on. `401 access_required` on API calls or redirects to `/access` mean this browser has not entered the code yet. Enter the code once in that browser.
- `That access code is not correct.` — enter the exact code. Codes are compared case-sensitively; leading and trailing spaces are ignored. After 10 wrong tries per minute, wait one minute.
- The gate never turns off. `ACCESS_CODE` and `ACCESS_CODE_SHA256` only add an extra accepted code; the built-in hashes in `src/server/access.ts` are always active. If an environment code is rejected, check that the variable is passed to the app container and has no typos.

## Embedded database issues

- **Lock or busy errors** — PGlite allows one process per data directory. Do not run `next dev`, `next start`, `db:migrate` and a script against the same `.data` at once. Stop the other process first.
- **Data looks missing** — check `DATA_DIR`. In Docker it must be a mounted volume (`/app/.data`), otherwise data is lost when the container is recreated.
- **Smoke test says the installation is not fresh** — it needs an empty database. Start a second server with a new `DATA_DIR` and `UPLOAD_DIR` (see README).

## AI provider problems

- **A provider is rejected when added** — the server makes a real test request. Check the base URL (for OpenAI-compatible endpoints include the `/v1` suffix when needed), the key, and outbound network access from the container or host.
- **Ollama** — use a URL the app container can reach (for local installs `http://127.0.0.1:11434`; in Docker often `http://host.docker.internal:11434`). Pull a chat model and an embedding model first.
- **`ai_not_configured` (412)** — connect a provider and set the `brain` route in Settings → AI Connections.
- **A model reply is empty or invalid** — structured features retry once and then show an error. Try a stronger model for that role (for example `reasoning` for analysis) or raise the output limit on the provider.
- **Fallback** — if the primary fails, the configured fallback for that role is tried. The chat `meta` event and the AI test show which model answered and whether fallback was used.

## Knowledge Center

- **`Unsupported file type`** — supported: PDF, DOCX, XLSX/XLS, TXT, Markdown, CSV, JSON, HTML, code files and images.
- **A document stays `processing`** — check the worker (`/api/health` shows `worker: true`). If `WORKER_ENABLED=false`, set it back and restart. Failed documents show the error on the document and can be reprocessed.
- **PDF without text** — scanned pages have no text layer. Use a PDF with text or run OCR outside AVEL BRAIN.
- **Semantic search is inactive** — set the `embeddings` route. Keyword search keeps working without it.

## Agents and approvals

- **New runs return 409 `agents_halted`** — the emergency stop is active. Lift it on the Agents page or call `POST /api/agents/resume-halt` as an admin.
- **An agent run failed with "tool not enabled"** — enable that tool for the agent or give the task to another agent. Default tools: Innovation has `create_idea`; Growth has `send_email`; CEO delegates with `delegate_agent`.
- **Email task finished without sending** — `send_email` needs SMTP in Settings → Integrations. Without SMTP the agent is told nothing was sent.
- **Team review stays `waiting_approval`** — a child agent is waiting for an approval. Decide it on the Approvals page; the workflow continues.

## Web research and Opportunity Radar

They need your own Tavily, Brave Search or Serper key in Settings → Integrations. Without a key the radar reports that web search is not configured instead of inventing results. A failed key test shows the provider's error.

## Backups

- `scripts/backup.sh` warns that the app is running — stop it before backing up an embedded database.
- `scripts/restore.sh` says the app still answers — stop it first. Set `RESTORE_FORCE=1` only when the health URL points somewhere else.
- PostgreSQL backups need `pg_dump`; restores need `psql`. Alternatively run them inside the `db` container (see [BACKUP_RESTORE.md](BACKUP_RESTORE.md)).

## Logs and diagnostics

- Server logs: stdout of `npm start` or `docker compose logs -f app`.
- Health: `GET /api/health`.
- Smoke test: `npm run test:smoke` on a fresh instance reproduces the full flow with mock AI, SMTP and search servers (see README). For the legal research section, start the app with `RESEARCH_FETCH_GATEWAY=http://127.0.0.1:43117` so page fetches reach the mock source pages. If the log says "Source pages are fetched through the local research gateway" failed, the app was started without that variable or the port does not match `SMOKE_SEARCH_PORT`.
