# AVEL BRAIN

**The self-hosted AI Business Operating System by Avel Agency.**

AVEL BRAIN connects ideas, business intelligence, AI agents, knowledge, strategy and execution in one private workspace. You own the server, the database and the AI keys. There is no Avel cloud and no telemetry. Every number, citation, agent step and activity entry comes from real workspace data or a real model call.

```
Ideas & analysis → Projects & tasks → Knowledge with citations → Agents with approvals → Business simulator → Live 3D Brain
```

---

## What is in the box

| Area | What it does |
| --- | --- |
| **Onboarding wizard** | Creates the owner account and workspace, connects and verifies an AI provider, discovers its models and sets one model per role (with optional fallbacks). |
| **Central Brain** | Streaming chat with SSE, conversation history, tool calls, memory extraction and retrieval. Shows citations when workspace sources are used. Follows the workspace language, currency and timezone. |
| **Ideas** | Idea library, Idea Atlas, 2D/3D Idea Tree, structured 9-dimension analysis with `evidence` / `assumption` / `estimate` labels, AI studio (improve, alternatives, red-team critique, business models), AI idea extraction, combine two ideas, versions, comments, links and conversion to a project. |
| **Opportunity Radar** | Researches topics you choose with your own search API key (Tavily, Brave Search or Serper), extracts sourced opportunities and can convert them into ideas. No fake opportunities: without a search key the radar tells you it is not configured. |
| **AVEL Launch** | Country-aware idea-to-business system: 10 guided stages, tailored tasks, separate founder / establishment / sales-market jurisdictions, 13 document types (3 generated deterministically from saved data), an AI Business Builder that keeps your saved context, and a real legal research job that cites sources or stops with a clear message when search or AI is not configured. |
| **Compliance Dashboard** | Tracks requirements per country and legal area across launches, with certainty labels (confirmed, conditional, good practice, unverified), statuses, deadlines from cited sources, responsible person, evidence and on-demand source rechecks. Items cannot be marked verified or completed without user evidence. |
| **Decision Room** | Frames a decision with options, context and linked records; AI evaluation compares options, risks, evidence and gives a recommendation. Only the user can record the choice, reasoning and later outcome. |
| **Business Digital Twin** | 3D and 2D map of real workspace records (ideas, projects, tasks, documents, memories, agents, opportunities, simulations, launches, compliance items, decisions) with saved links and a permission-aware inspector. |
| **Voice Command Center** | Browser Web Speech API recognition and speech synthesis for navigation commands and Business Brain questions. Unsupported browsers get a clear message and a typed alternative; no simulated voice. |
| **Knowledge Center** | Upload PDF, DOCX, XLSX/XLS, TXT, Markdown, CSV, JSON, HTML, code files and images. Extracts text, chunks and embeds it, writes an AI summary and creates a linked memory. Includes a **Saved sources** library of shared links with title, note and tags (workspace or private). |
| **Projects, tasks, milestones** | Kanban tasks, milestones, comments, budgets, an AI planner that proposes tasks/milestones, and explicit accept before anything is created. Each project has a **Feedback** tab for customer feedback (customer, channel, optional 1–5 rating, the customer's words). |
| **Agents** | Seven default agents (CEO, Research, Finance, Innovation, Growth, Project, Critical) with editable instructions, model role, tools and 4 autonomy levels. Real tool runs with a visible step log. Sensitive actions (email) pause for explicit approval. Emergency stop. Team review workflow (Research + Finance + Critical, then CEO synthesis). |
| **Business Simulator** | Deterministic financial model with base, best and worst scenarios. Saved simulations stay linked to ideas. |
| **3D experiences** | Dreaming Brain (voxel WebGL2, Canvas 2D fallback), Idea Universe (3D graph of ideas, categories, projects and notes) and AI Activity Universe built from real workspace data and events. |
| **Collaboration & privacy** | Roles: owner, admin, editor, viewer. Invite by secure link (and email when SMTP is configured). Private ideas, memories and documents stay private; search, AI context, activity and export respect visibility. |
| **Operations** | Analytics, token usage and estimated cost, spending limit, activity log, workspace JSON export, SMTP + search integrations, backup/restore scripts, **automatic daily server backups** (gzip JSON snapshots kept in `DATA_DIR/backups`), **weekly digest email** to owners when SMTP is set up, Docker Compose, health endpoint. |

---

## Quick start (local)

Requirements: **Node.js 22 or newer** and npm. No external database is needed for a local start.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. The first run opens the onboarding wizard. Local data is stored in `.data/pgdata` (embedded PostgreSQL with pgvector) and `uploads/`. Both folders are git-ignored.

Start the development server on another port with `PORT=3100 npm run dev`.

### Production locally

```bash
cp .env.example .env        # set APP_SECRET (openssl rand -base64 48)
npm run build
npm start
```

In production `APP_SECRET` is required (at least 16 characters). For plain HTTP on localhost only, also set `COOKIE_SECURE=false`.

### Docker Compose (recommended for a server)

```bash
cp .env.example .env
# Set APP_SECRET, POSTGRES_PASSWORD and APP_URL (ACCESS_CODE is optional; the gate is already on)
docker compose up -d --build
```

This starts the app and `pgvector/pgvector:pg16`. For HTTPS with automatic certificates, set `APP_DOMAIN` and run `docker compose --profile https up -d`. See [docs/INSTALL.md](docs/INSTALL.md).

---

## Local edition (browser workspace, served at `/local`)

The browser-only edition of AVEL BRAIN runs on the same server as the full app, at `/local` (for example <http://localhost:3000/local>). Its files live in `site/` and the Next.js server serves them behind the access-code gate. A copy of these files alone does not open. Everything is saved in your browser's `localStorage`: workspace setup, ideas, projects, tasks, knowledge notes, revenue and expense entries, decisions, chat history, saved simulations and activity. Use **Settings → Export JSON** to keep a backup.

What works in the local edition:

- **Access code (server-checked)**: `/local` always requires the access code. The server checks the code at `/access` and sets a signed, http-only cookie for one year, so each visitor types the code only one time per browser. The check cannot be skipped from the browser console. Use **Settings → Lock this browser** to clear the cookie on a shared computer. The repository holds only SHA-256 hashes of the built-in code (in `src/server/access.ts`), never the plain code. `ACCESS_CODE` or `ACCESS_CODE_SHA256` can add one more accepted code from the environment, but cannot turn the gate off. Without a reachable server, the local edition shows a “server required” screen.
- **2030 design system**: deep black and graphite glass surfaces, layered translucent panels, electric blue and cyan highlights, Space Grotesk display type with Inter body text, cinematic page transitions, staggered panel reveals and soft hover motion. The brand line is **THINK. BUILD. EXECUTE.** Motion turns off with `prefers-reduced-motion`.
- **AI Auto-Pilot, no setup**: AI works right away. With no key, the app uses a built-in free AI service (Pollinations, no sign-up) as the automatic connection. Free AI is shared and limited to about one reply per 45 seconds and 100 replies a day per network, and it receives your prompts and workspace context. Add your own key to make it faster. AI failovers and errors are written to the activity log so they show up in AI Activity.
- **One-paste key connect**: In Settings or onboarding, paste a key and press Connect. The app reads the key prefix, detects the provider (OpenAI `sk-`, Claude `sk-ant-`, Gemini `AIza`, OpenRouter `sk-or-`, Groq `gsk_`), tests that provider's default models in order and saves the first one that works. **Advanced setup** keeps the manual provider, model, base URL, Ollama and test controls.
- **Auto-switch when tokens run out**: The app keeps a pool of connections: your primary key, up to 5 backup keys and (while Auto is on) free AI. Each request starts at the top of the pool (primary key, then backups, then free AI) and skips connections that are cooling down. When a provider reports no tokens/credit, a rate limit, a bad key, a missing model or a network error, the app puts it on a short cooldown and retries with the next connection. When the primary key works again, the app goes back to it by itself. A toast says which AI took over, for example “AI switched to Groq. OpenAI is out of tokens or busy.” If every connection is cooling down, the app says when the next one is ready. The Auto switch controls both free AI and switching: when it is off, the app uses one connection only. A streaming reply switches only before the first token; after text has started, an error keeps the partial reply and does not repeat it.
- **Command Center** (home): the **Dreaming Brain**, a voxel brain drawn with WebGL2 instanced cubes (thousands of cubes on desktop, fewer on small devices; automatic Canvas 2D fallback when WebGL2 is unavailable, or add `?nogl=1` to force it). It is a visualization of your workspace, not a trained model: voxels flash, particles travel and nodes pulse when real events happen (an idea is created, an analysis finishes, a note is stored, AI answers). Rotate by drag, use the zoom buttons, or focus the canvas and use the arrow keys, `+`, `-` and `Esc`. Real ideas, projects and notes sit on the brain as nodes; select one (or a chip below) to inspect it, see linked nodes from shared words and open the real object. Around it: a **Business performance** section built from your own ledger (revenue, expenses, net profit, the open decisions count, a 6-month revenue and expense chart, a decision preview with open decisions first and then recent ones, and a list of top scored ideas from real AI analyses: only analyzed ideas scoring 5.5/10 or more that are not parked or already building), the workspace KPI strip (analysis coverage, task completion, knowledge links, AI requests), an **AI-generated daily briefing** (one real AI request, saved locally; it marks itself outdated when your data changes), priorities and alerts computed from overdue dates, missing tasks, open decisions, negative net profit, scores and connection state, top AI scores, idea pipeline, AI activity feed and recent knowledge. Every number comes from your saved data.
- **Idea Universe**: a 3D canvas graph of your real ideas: the workspace at the center, categories as clusters, ideas sized by their real AI score, smaller concept nodes for words shared by 2 or more ideas, projects and knowledge notes, with links for shared words and project links. Drag to rotate, pinch or scroll after focusing to zoom, double-click or use the inspector to open an idea, project or note. Search, category and status filters dim what does not match instead of hiding the layout. Select any idea to see its score and similar ideas. A **Universe / List** switch gives a clean 2D card view, and the side panel lists every node for keyboard access.
- **AI Activity Universe**: a live 3D map of the AI system built from real activity. It shows seven workers (Central Brain, Idea Analyst, Idea Studio, Project Planner, AI Auto-Pilot, Knowledge Memory and Simulator), the AI connections under Auto-Pilot, and the real objects each worker touched. Selecting a worker shows its role, permissions and limits, linked objects and recent history. Status comes from real state: Ready, AI off, Cooling down, or Local only. Numbers show real requests, failovers and errors. **Pending approvals: none.** The local edition has no background agents: every AI action starts from your click, and the page says so.
- **Business** (revenue, expenses and decisions): a real local ledger where you add, edit, filter and delete revenue and expense entries with amount, category, date, optional project link and note. It shows all-time and monthly revenue, expenses, net profit and margin, a 6-month revenue and expenses chart and category totals. Each month shows revenue, expenses and net. The **decision log** records open, decided and rejected decisions with context, the decision or reason, a date and optional project or idea links. Decided and rejected entries need a written choice or reason; the same rule applies when you import a backup. A reopened decision keeps its earlier text marked as the previous choice. Toggle **Decide** or **Reopen** directly from the log. Nothing is fetched from a bank or estimated.
- **Central Brain chat** with streaming replies, a Stop button, copy, Markdown formatting, context from your ideas, projects, tasks, notes, revenue and expense entries and decisions, and saved conversation history.
- **Ideas** with create/edit/delete, a 9-dimension AI analysis with visible assessments, a radar chart of the 9 dimension scores and `evidence` / `assumption` / `estimate` basis labels, similar ideas found by shared words, an **Idea studio** (Improve, Alternatives, Red-team, Business models), **Combine two ideas** with AI, and **Convert to project**.
- **Projects and tasks** with progress rings, due-date chips (overdue and due in 14 days), progress tracking and **Plan with AI**: the model proposes tasks and you choose which ones to add.
- **Knowledge** notes with edit, copy and search, plus a **knowledge map**: a 3D network of notes, ideas and projects linked by project links and shared words (2 or more). Select a node to inspect and open it; hide or show the map with one button. Load one text file into the editor, or choose several files to create one note per file (.txt, .md, .csv, .json, .html; up to 120,000 characters per note).
- **Analytics** built from real local data: an average analysis profile (radar chart of mean dimension scores across analyzed ideas and a count of how scores are based: evidence, assumption or estimate), idea pipeline, AI scores, task progress, 14-day activity chart and activity sources.
- **Simulator**: deterministic model with base, best and worst scenarios, break-even month, lowest cash, profit margin, CSV export, linked ideas and saved runs.
- **Command palette**: press `Ctrl` / `⌘` + `K` (or click Search) to find ideas, projects, tasks, notes, revenue and expense entries, decisions and simulations and run actions such as adding revenue, an expense or a decision. The shortcut is ignored while a dialog is open.
- **App shell cache**: a manifest and service worker cache only the static files (`styles.css`, `app.js`, `visuals.js`, manifest and icon). The service worker does not cache pages, `/access` or `/api/*`, so a cached copy cannot bypass the gate, and the app needs a connection to the server to open. Reload once after a new version is deployed to update the cached files.
- **Multi-tab sync**: other open tabs refresh when data changes in one tab. If a dialog is open in another tab, it refreshes after you close the dialog. Saves from two tabs at the same moment are last-write-wins.
- **AI providers**: OpenAI-compatible endpoints (OpenAI, OpenRouter, Groq, Ollama) plus Anthropic (Claude) and Google Gemini, using **your own API key** or the built-in free AI. Keys stay in this browser and requests go directly from the browser to the provider. The Settings page lists each connection with its state (Active, Ready, or a cooldown timer) and lets you pick one with **Use** or remove a backup. **Exports never include API keys** (main key or backups). Import reuses an existing local key only when the imported connection has the same provider and endpoint (and the same model for a backup); otherwise the imported connection stays without a key, so a local key is never sent to an endpoint from the file. Token counts appear only when the provider reports them.
- **Free AI is third-party**: the key-free connection calls Pollinations' public text API from your browser. It has no uptime promise, may change its model, and uses the limits above. Add your own key when you need steady speed or more tokens.
- **Data safety**: JSON export/import (includes revenue, expense and decision records), storage usage indicator, confirmation dialogs before deleting ideas, notes, projects, money entries, decisions, simulations and chat history (single tasks and studio results delete immediately), and a full reset. Imported files are validated, and an import that would replace existing data asks for confirmation. If browser storage is full, the app shows an error instead of pretending the change was saved.

Not in the local edition (use the full self-hosted app for these): multi-user roles, private items, PDF/Word/spreadsheet extraction, embeddings and semantic search, background AI agents and their approvals, email invites, web research, cloud sync, saved sources, customer feedback, automatic server backups and the weekly digest email. The 3D visuals here are browser-only views of real local data; they do not train or run an AI model.

The local edition files live in `site/` and are served by the Next.js server at `/local` behind the access gate; the `Dockerfile` copies them into the image. The GitHub Pages workflow publishes only a notice page (and a small script that retires the old service worker and its cache), not the app.

**Which edition is the main codebase:** the full self-hosted app in `src/` (TypeScript, Next.js) is the main product. New features and upgrades go there first. `/local` is the lightweight browser-only demo: it stays available and gets security and data fixes, but it is not grown feature by feature in parallel.

---

## Access code gate (one entry per user)

The access gate is always on. It cannot be turned off from the browser, the environment or the database:

- Every visitor must enter an accepted code before they can open a page or call an API, including the local edition at `/local` and its app scripts and styles. Only `/access`, `/api/access`, `/api/access/lock`, `/api/health`, `/local/icon.svg` and `/local/manifest.webmanifest` stay public.
- A correct entry stores a signed, http-only cookie for one year. Each user types the code **only one time** in that browser.
- API calls without the code get `401 access_required`; pages and `/local` redirect to `/access`.
- The local edition checks `/api/access` on load and when the tab becomes visible again. **Settings → Lock this browser** calls `POST /api/access/lock`, which clears the cookie.
- `/api/health` stays public for monitoring. Wrong codes are rate limited (10 tries per minute per IP, plus an overall cap of 30 per minute).

The repository stores only SHA-256 hashes of the built-in code in `src/server/access.ts`; the plain code is never committed. To add an extra accepted code on a self-hosted installation, set one environment variable (it cannot disable the gate or remove the built-in code):

```bash
ACCESS_CODE='your-extra-code'               # or:
ACCESS_CODE_SHA256="$(printf '%s' 'your-extra-code' | sha256sum | cut -d' ' -f1)"
```

Adding, changing or removing that value invalidates all old access cookies (each person enters an accepted code one time again).

---

## AI providers

Connect any of: **Free AI (built in), OpenAI, Anthropic, Google Gemini, Ollama (local) or any OpenAI-compatible endpoint** in Settings → AI Connections or in the onboarding wizard. Each provider is verified with a real request before it is saved. API keys are encrypted at rest (AES-256-GCM with a key derived from `APP_SECRET`) and are never returned by the API or included in exports.

**Free AI (no key):** every workspace gets a Free AI connection that needs no signup and no API key. It uses public free endpoints (Pollinations, Kilo and OVHcloud) and switches to the next one when one is busy. If your main provider fails, is rate-limited or runs out of tokens, AVEL BRAIN automatically retries with the configured fallback and then Free AI. Free endpoints are shared, rate-limited and may log prompts; add your own key or local Ollama for private, faster and steadier use.

**Current models by default:** model lists put recommended current models first (for example `gemini-3.5-flash-lite` instead of retired Gemini 2.5 models for new accounts). If a saved model is retired by its provider, AVEL BRAIN discovers a current model from that provider, updates the route and retries automatically.

Model roles: `brain`, `reasoning`, `research`, `fast`, `documents`, `agents`, `embeddings`. Each role can use its own model and an optional fallback. Semantic retrieval turns on when the `embeddings` route is set; otherwise keyword retrieval is used.

Web research (Opportunity Radar, agents, Brain) needs your own Tavily, Brave Search or Serper key in Settings → Integrations. SMTP email (invites and approved agent emails) uses your own SMTP server.

---

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server on `PORT` (default 3000). |
| `npm run build` | Production build. |
| `npm run start` | Production server on `PORT` (default 3000). |
| `npm run typecheck` | TypeScript check. |
| `npm run lint` | ESLint check (Next.js rules). Warnings are allowed; errors fail. |
| `npm run test:unit` | Fast unit tests for access, crypto, CSV, rate limit, simulator and report periods. |
| `npm run db:migrate` | Apply SQL migrations to `DATABASE_URL` (PostgreSQL) or `.data/pgdata` (embedded). |
| `npm run test:smoke` | End-to-end smoke test (see below). |

## Automatic backups and weekly digest

- **Server backups:** the background worker saves one gzip JSON snapshot per workspace per day in `DATA_DIR/backups` (`avel-<workspace>-<time>.json.gz`). The newest 14 files per workspace are kept. The snapshot holds workspace rows (ideas, projects, tasks, memories, launch data, compliance, decisions, sources, customer feedback, agents, conversations and activity); uploaded files stay in `UPLOAD_DIR`. Owners/admins can turn this off and run a backup now in **Settings → Workspace Settings → Backup, restore and CSV**. Keep `DATA_DIR` and `UPLOAD_DIR` on a persistent volume (Railway) and copy `DATA_DIR/backups` off the server for real disaster recovery.
- **Weekly digest email:** when a scheduled weekly idea review is generated and an SMTP server is configured in **Settings → Integrations**, the workspace owners receive the report by email. Turn it off in **Workspace Settings → Scheduled reports and data retention**.
| `scripts/backup.sh` / `scripts/restore.sh` | Backup and restore database + uploads. |

---

## Smoke test

`npm run test:smoke` drives the real HTTP API on a fresh installation: access gate, onboarding, provider validation, routing, streaming chat with a tool call, memories, ideas and AI studio, project planning, document upload and indexing, briefing, agents with tool call, approval-gated email, emergency stop, team review, simulator, AVEL Launch projects/tasks/compliance/documents/assistant, legal research refusal without a search provider, compliance evidence and official-source guards on create and update, deterministic financial and roadmap documents, Decision Room evaluation, user-only approval, option integrity and date validation, Digital Twin data and viewer permissions (private idea links hidden from shared decisions), invites, role permissions, private items, search, analytics, activity, 3D data feeds and export (version 2). It starts its own local mock OpenAI-compatible server, mock SMTP server and Tavily-compatible mock search provider with mock source pages, so it needs no real keys and no internet access.

The smoke test also renders every main page for a signed-in user (status 200, no error page), checks the saved-sources and customer-feedback endpoints, runs a server backup and checks the admin-only backup list and the digest/backup settings. It also runs AVEL Launch legal research end to end against the local mock search provider and mock source pages. It checks country-matched official sources (a Norwegian finding citing a Norwegian official page, a Swedish finding citing a Swedish official page), downgrade of findings that cite a non-official page or an official page from another country, rejection of missing, invalid and out-of-jurisdiction countries, deadline checks (kept only when the real calendar date appears verbatim in the cited source), rerun deduplication (open items updated in place, verified items preserved and marked stale, manual items preserved untouched, absent items marked potentially outdated), exact search query counts for both runs, and source rechecks (first fetch sets a baseline with no false change, unchanged pages report nothing, changed pages report once, refresh the baseline, mark items stale and create one review task per changed item).

Use a fresh data directory; the script refuses to run if the installation already has a user.

```bash
# terminal 1 — production server on a separate port with a fresh database
DATA_DIR=/tmp/avel-smoke/data UPLOAD_DIR=/tmp/avel-smoke/uploads \
APP_SECRET=smoke-test-secret-0123456789abcdef COOKIE_SECURE=false \
ACCESS_CODE=smoke-access-code-12345 RESEARCH_FETCH_GATEWAY=http://127.0.0.1:43117 \
PORT=3100 npm start

# terminal 2
SMOKE_BASE_URL=http://127.0.0.1:3100 SMOKE_ACCESS_CODE=smoke-access-code-12345 npm run test:smoke
```

The gate is always on, so `SMOKE_ACCESS_CODE` is required. The `ACCESS_CODE` value on the test server adds a test code; the built-in code stays accepted.

The mock search server listens on `127.0.0.1:43117`. `RESEARCH_FETCH_GATEWAY=http://127.0.0.1:43117` sends research page fetches to the mock source pages while keeping the official source URLs for country checks. This variable is only for local tests and offline fixtures; leave it unset in normal deployments. If port 43117 is busy, run the smoke test with `SMOKE_SEARCH_PORT=<free port>` and start the app with the same port in `RESEARCH_FETCH_GATEWAY`.

---

## Verified status

Last checked in the build environment (macOS, Node 26, no Docker):

- **Passed (Dec 2026, after the upgrade batch):** `npm run lint` (0 errors); `npm run test:unit` (6/6); `npx tsc --noEmit`; `npm run build`; smoke test **260/260 checks** against the production server (`next start`) with the embedded Postgres database and the access gate enabled (an extra test code came from `ACCESS_CODE`), including all main pages rendering, saved sources, customer feedback and server backups; backup and restore of the embedded database + uploads. Dependency audit: `mammoth`, `nodemailer`, `zod` and `postcss` upgraded; two advisories remain with no compatible npm fix (the `postcss` copy inside Next.js and `xlsx` 0.18.5).
- **Legal research smoke (Dec 2026):** the end-to-end smoke test ran AVEL Launch legal research against a local mock Tavily-compatible search provider and mock source pages with `RESEARCH_FETCH_GATEWAY` set. It verified all nine planned queries per run, country-matched official sources, cross-country and non-official downgrades, missing/invalid/out-of-jurisdiction country rejection, deadline presence and calendar checks, rerun deduplication with verified and manual items preserved and absent items marked potentially outdated, and source recheck baselines (no false change on first fetch, no repeat change after the baseline refreshes, stale flags and review tasks).
- **AVEL Launch UI (Dec 2026):** Chromium checks of the production build covered the launch list, launch detail (stage map, roadmap tasks), Compliance Dashboard, Decision Room, the Digital Twin 2D list and 3D WebGL view, and the Voice Command popover. The voice microphone path and live speech recognition were not exercised in the test browser.
- **Not verified here (needs your configuration):** real OpenAI, Anthropic, Gemini or Ollama endpoints; real Tavily, Brave or Serper web search; a real SMTP provider; the PostgreSQL + pgvector path via `DATABASE_URL` (covered by code and SQL, the smoke run used embedded Postgres).
- **Not verified here (needs Docker):** `docker build` and `docker compose up`. The Dockerfile, compose file and entrypoint follow the same steps that were run locally, but they were not built in this environment.
- **Local edition (Dec 2026):** server checks with no `ACCESS_CODE` or `ACCESS_CODE_SHA256` set confirmed the built-in gate is always on: `/api/access` returned `{enabled:true, unlocked:false}`, `/local` and its scripts redirected to `/access`, API calls returned `401 access_required`, and a forged cookie stayed locked. Extension-suffixed paths (`/ideas/x.png`, `/invite/x.png`, `/api/ideas/x.png`) redirect or return `401` before unlocking; `/api/access` sends `Cache-Control: no-store` and `Vary: Cookie`; rotating forwarding headers still reaches the overall wrong-code cap (`429`). Checked in Chromium against the Next.js server: `/local`, its app script and its styles redirect to `/access` without the cookie (`/local/icon.svg` and `/local/manifest.webmanifest` stay public like other static images); a wrong code shows an error; the correct code opens `/local`; reload and a second visit keep the browser unlocked; a fresh browser context asks for the code again; onboarding has no access-code field; **Settings → Lock this browser** clears the cookie and returns to `/access`; a static copy of `site/` on a plain file server shows the “server required” screen; the service worker cache (`avel-brain-v14`) holds only static assets; the 390 px gate and server-required layouts do not overflow. API checks with curl covered wrong code (401), cross-site POST (403), correct code (signed `HttpOnly` cookie for one year), forged cookie rejection, `/local` asset delivery, path traversal rejection, lock, per-IP rate limiting (11th wrong try returns 429) and the overall wrong-code cap. Earlier browser checks covered the 2030 visuals, Idea Universe, AI Activity, knowledge map, Business tracking, daily briefing and AI failover with mocked provider responses. Real paid provider keys and a live Railway deployment were not checked.

## Known limitations

- Single-instance design: the background worker and rate limiter run in process. Do not run several app replicas against one database.
- No public self-signup. The owner creates the workspace, then invites people.
- Token costs are estimates based on configurable per-model prices; they are not billing data.
- Image extraction depends on the configured document model; PDF scans without a text layer need OCR outside AVEL BRAIN.
- Web research, the Opportunity Radar and AVEL Launch legal research are off until you add a search API key; legal research also needs an AI provider.
- AVEL BRAIN is not a law firm or tax adviser. Legal findings are research leads with source links and certainty labels, not guaranteed compliance advice. Only sources on a government/regulator domain that matches the finding's country keep `confirmed` or `conditional`; others are saved as `unverified`. Manual items also need a country-matched official link for those labels, and official status is derived on the server. Critical items need official or professional confirmation.
- Legal research extraction, deduplication across reruns and source recheck baselines are covered end to end by the smoke test with a local mock search provider and mock source pages. They were not run against a live Tavily, Brave or Serper key in this build environment, so real provider responses, rate limits and anti-bot page fetching still need verification with your own key.
- Regulatory monitoring is an on-demand source recheck with stored snapshots and a review task on change. It is not continuous monitoring of every law or regulator.
- Domain and trademark availability are not checked automatically unless you use an official registry or a configured service; AVEL Launch gives a strategy and checklist, not an availability guarantee.
- Voice commands depend on the browser Web Speech API and microphone permission. Chrome and Edge support recognition; Firefox and some privacy browsers do not. Speech recognition may use the browser vendor's online service.
- Local edition (`/local`) is unchanged and does not include AVEL Launch, Compliance, Decision Room or the Digital Twin; use the full self-hosted app for these.
- Embedded Postgres backups should be taken while the app is stopped; use PostgreSQL for online `pg_dump` backups. The automatic server backups are gzip JSON snapshots of workspace rows; they do not include uploaded files and are not a full database dump.
- Two published advisories remain in dependencies with no compatible npm fix yet: the `postcss` copy bundled inside Next.js (build-time CSS processing) and `xlsx` 0.18.5 (spreadsheet parsing on uploaded files). The app pins current `mammoth`, `nodemailer`, `zod` and `postcss` versions; check `npm audit` after each dependency update.
- The interface text is English. AI answers, dates and currencies follow the workspace settings.

## Documentation

- [Install and deploy](docs/INSTALL.md)
- [Deploy on Railway (free plan)](docs/DEPLOY_RAILWAY.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Backup and restore](docs/BACKUP_RESTORE.md)
- [Updating](docs/UPDATING.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Security](docs/SECURITY.md)
- [Development](docs/DEVELOPMENT.md)

## License

Proprietary software © Avel Agency. All rights reserved. No license is granted for redistribution or resale without written permission from Avel Agency.
