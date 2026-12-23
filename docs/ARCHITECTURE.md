# Architecture

AVEL BRAIN is a single full-stack Next.js 15 App Router application (React 19, TypeScript, Tailwind CSS, Three.js / React Three Fiber). It is built for one self-hosted instance per workspace group.

## Runtime pieces

| Piece | Where | Role |
| --- | --- | --- |
| Web app | `src/app` | Pages (server components + client components) and API route handlers, including AVEL Launch, Compliance, Decision Room and Digital Twin. |
| Database | `src/server/db.ts` | `pg` pool when `DATABASE_URL` is set, otherwise embedded PGlite with pgvector in `DATA_DIR/pgdata`. Same SQL dialect for both. |
| Migrations | `migrations/*.sql` | Applied in order, tracked in `schema_migrations` (001 core, 002 Launch/Compliance/Decisions, 003 active research run index). Run automatically on first database access and by `scripts/migrate.ts`. |
| Background jobs | `src/server/jobs.ts`, worker in `src/server/worker.ts` | `jobs` table in the database, processed in-process (started by `ensureWorker()` on API calls). Job types: document ingest, agent run/resume, workflow synthesis, research run, memory extraction, briefing, `launch.legal_research`, etc. |
| AVEL Launch | `src/server/launch/*` | Guided launch projects, tailored tasks, legal research plan/run/recheck (`legal.ts`), country-aware official-domain checks (`official.ts`), compliance evidence rules and document generation. |
| Decision Intelligence | `src/server/decisions.ts`, `src/app/api/decisions/*` | Decision CRUD, AI option evaluation and user-only decision/outcome records. |
| Business Digital Twin | `src/server/twin.ts`, `/api/twin` | Permission-aware graph of real workspace records and their saved links. |
| AI router | `src/server/ai/*` | Provider adapters (OpenAI, Anthropic, Gemini, Ollama, OpenAI-compatible), role routes with fallbacks, usage and cost logging, spending limit. |
| Auth | `src/server/auth.ts` | Server-side sessions (`sessions` table, hashed tokens), http-only `avel_session` cookie, roles owner/admin/editor/viewer. |
| Access gate | `src/server/access.ts`, `src/middleware.ts` | Always-on installation code (SHA-256 hashes only in the repository, optional extra code from the environment), signed `avel_access` cookie for one year. Also protects the local edition. |
| Local edition | `site/`, `src/app/local/` | Browser workspace (`localStorage`) served by the Next.js server at `/local` behind the access gate. |
| SSE | `src/server/route.ts` (`sseResponse`) | Server-sent events for streaming Brain chat. |

## Request flow

1. `src/middleware.ts` (Node.js runtime) always enforces the access gate. Public exceptions: `/access`, `/api/access`, `/api/access/lock`, `/api/health`, Next.js build assets, and the local-edition icon and manifest. `/local` and its scripts and styles are protected like every other page.
2. API handlers use `route()` (public, e.g. login, invite accept, health) or `authed()` (session required, optional minimum role) from `src/server/route.ts`. Both run the same-origin check for mutations, start the worker once per process and convert errors into consistent JSON `{ error, code, details? }`.
3. Data access uses parameterised SQL through `query`, `queryOne`, `tx` in `src/server/db.ts`. IDs are validated as UUIDs before they reach the database.
4. Business logic lives in `src/server/*` modules (ideas, projects, knowledge, brain, agents, research, integrations, workspace). Route files stay thin.

## Data model (main tables)

- **workspaces, users, memberships, sessions, invites** — workspace settings (name, kind, language, timezone, currency, JSONB `settings` incl. briefing, halt state, spending limit), roles and authentication.
- **providers, provider_models, model_routes, usage_log** — encrypted AI provider keys, discovered models, per-role routes with fallback, token usage and estimated cost.
- **ideas, idea_versions, idea_links, idea_analysis / analysis JSONB** — ideas with visibility, 9-dimension analysis, versions, links and similarity (embeddings).
- **projects, tasks, milestones, comments** — delivery data. Tasks drive the Kanban views and analytics.
- **documents, document_chunks, memories** — uploads with extracted text, `vector` chunks for semantic retrieval, memories (workspace or private) with embeddings.
- **agents, agent_runs, agent_steps, approvals** — agent definitions, runs with JSONB state (for pausing on approval), append-only step log, approval queue and decisions.
- **simulations** — inputs and computed results (base/best/worst) per saved simulation.
- **research_topics, research_runs, opportunities** — Opportunity Radar with sourced opportunities.
- **integrations** — encrypted SMTP and web search (Tavily, Brave, Serper) credentials.
- **launch_projects, launch_tasks, launch_research_runs, launch_documents** — country-aware launch context (residence, establishment, sales markets, business type, legal structure), tailored 10-stage tasks, research runs with timestamps, generated documents with status and model metadata.
- **compliance_requirements** — country/area requirement rows with certainty label, status, source URL and title, source snapshot, checked date, deadline, responsible person, evidence, stale flag and review task link.
- **decisions** — options, AI evaluation, user-only chosen option and reasoning, decision date and tracked outcome.
- **activity_log, brain_events, jobs** — audit trail, live feed for the 3D Brain and the job queue.

## AI layer

- **Roles:** `brain`, `reasoning`, `research`, `fast`, `documents`, `agents`, `embeddings`. A missing route falls back to the brain route (except embeddings); a configured fallback provider/model is tried when the primary fails.
- **Brain chat (`src/server/brain`):** builds context from the workspace overview, keyword + semantic retrieval over memories, chunks and recent items, and lets the model call allowlisted tools (`search_knowledge`, `list_ideas`, `get_idea`, `create_idea`, `update_idea`, `create_memory`, `list_projects`, `list_tasks`, `create_project`, `create_task`, `simulate_business`, `web_research`, `get_workspace_overview`). Streams `meta`, `delta`, `tool_start`, `tool`, `usage`, `done` events. Private items of other users are excluded from context.
- **Structured tasks:** idea analysis, improve, alternatives, critique, business models, combine, project plan, opportunity extraction and briefing use JSON prompts validated with Zod. Invalid output is retried once, then reported as a model error.
- **Agents (`src/server/agents`):** each agent has instructions, a model role, an enabled tool subset and an autonomy level (1–4) that gates sensitive tools. The runner is a tool loop persisted in `agent_runs.state`. `send_email` creates an approval and pauses the run; approving resumes it, rejecting continues without the action. The emergency stop halts runs, cancels queued jobs and blocks new runs.
- **Team review:** creates a parent workflow run (whose `parent_run_id` points to itself), three child runs for Research, Finance and Critical agents, then a delayed synthesis job polls children and asks the CEO agent for an executive review. All child queries exclude the parent row.
- **Decision Room (`src/server/decisions.ts`):** `completeJson` evaluates options with permission-filtered workspace context; the result is saved on the decision but never sets the chosen option. Choosing an option needs a non-empty user note; outcome tracking is separate.
- **AVEL Launch (`src/server/launch`):** legal research uses the configured web search provider (`gatherWebSources`, `fetchPageText`) and the `research` model role to extract findings. Without search it returns `412 web_search_not_configured`; without AI it returns `412 ai_not_configured`; neither creates findings. Findings from sources without an official-domain signal are saved as `unverified`, and a deadline is kept only when it is a real calendar date and the exact date string appears in the cited source text. Compliance items cannot move to `verified_by_user` or `completed` without non-empty user evidence (API `422`). Document generation is deterministic for `financial_plan` (from saved finance assumptions via the simulator; `422 finance_missing` if absent), `compliance_action_plan` and `project_roadmap`; other documents are AI drafts. The AI Business Builder answers with the saved launch context and current stage. Findings with a missing or out-of-jurisdiction country are dropped instead of assigned to a default country. Reruns reconcile by title + country + area: matching open items are updated in place, user-verified items are kept (marked stale if the new research differs), and only previously researched items missing from the new run become outdated. `migrations/003_launch_research_integrity.sql` adds a partial unique index so one launch cannot have two active research runs.
- **Source recheck:** `recheckLaunchSources` fetches linked sources on demand (up to 8 per launch, in parallel), sets the first fetched hash as a baseline without reporting a change, and when the text hash changes it refreshes the baseline, marks non-completed items `potentially_outdated` (stale) and creates a review task. Stale stays true until the user resolves the item via evidence or a completed review. Research stores a content hash only when the primary source was actually fetched. This is not continuous monitoring.
- **Research fetch safety and test seam:** `fetchPageText` blocks localhost, private, loopback and metadata targets and re-checks every redirect (SSRF protection). For offline tests and local fixtures only, `RESEARCH_FETCH_GATEWAY` can be set to a plain `http` loopback origin; research page fetches then go to that fixed origin with the original URL in `x-avel-target-url`, while official-domain checks still use the real source host. Leave it unset in normal deployments. Search integrations can store an optional admin-set API base URL (`config.base_url`, used by the smoke test's local mock provider); plain `http` is allowed only for loopback hosts and other hosts need `https`, and default provider endpoints stay unchanged. When `RESEARCH_FETCH_GATEWAY` is active the server logs one warning.

## Knowledge pipeline

`document.ingest` job: extract text (PDF via unpdf, DOCX via mammoth, XLSX via xlsx, text/code/HTML directly, images via the document model where supported) → chunk → embed when the embeddings route exists → AI summary (`documents` role) → linked memory → status `ready` (or `failed` with a visible error).

## 3D and visuals

- Dreaming Brain: `/api/brain/map` (nodes + links built from real ideas, projects, memories, agents) and `/api/brain/events`.
- AI Activity Space and Brain feed: `/api/brain/events` / `/api/activity`.
- Idea Tree: `/api/ideas/graph` (links, similarity, categories) with a 2D fallback when WebGL is not available.
- Business Digital Twin: `/api/twin` returns real nodes and saved relationships; `TwinScene.tsx` renders a Three.js node graph with orbit/zoom and a 2D list view as fallback and for keyboard access. Private ideas are included only for their owner.
- Voice Command Center: `src/components/VoiceControl.tsx` uses the browser `SpeechRecognition` / `webkitSpeechRecognition` and `speechSynthesis` APIs. It never simulates listening. Navigation intents map to app routes; other transcripts open the Business Brain with the question.
- Charts on Analytics are plain SVG components (`src/components/charts.tsx`) and need no external service.

## Security boundaries

- Session and access cookies are http-only and SameSite=Lax; mutations also require same-origin.
- All workspace-scoped queries filter by `workspace_id`; private rows filter by `owner_id`. The Digital Twin excludes private ideas, documents and memories the viewer cannot see and hides pending approvals (action and summary) from non-admin roles. Decision lists/details hide the name and id of a linked private idea from other members. Decision evaluations and AI launch documents are saved as workspace-readable artifacts, so their retrieval uses `workspaceOnly` and excludes the caller's private memories, documents and ideas. Compliance Dashboard rows hide a launch's linked idea id when that idea is private to someone else.
- Launch, compliance, document and decision writes require the editor role (or higher); exports are permission-aware and use export version 2.
- AI keys and integration credentials are encrypted with AES-256-GCM using a key derived from `APP_SECRET`, and are never returned by the API.
- Errors are returned as safe messages; details stay in server logs. See [SECURITY.md](SECURITY.md).
