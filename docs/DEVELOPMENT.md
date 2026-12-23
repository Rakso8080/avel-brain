# Development

## Requirements

- Node.js 22+ (Node 24 tested) and npm.
- No database server needed: the default is embedded PGlite in `.data/pgdata`.

## Start

```bash
npm install
npm run dev            # http://localhost:3000
PORT=3010 npm run dev  # another port
```

The first page redirects to `/onboarding`. Complete the wizard (or use a mock provider during development; see the smoke test for an example). Data stays local in `.data` and `uploads`.

## Checks

```bash
npx tsc --noEmit     # types (includes scripts/)
npm run build        # production build
npm run test:smoke   # end-to-end smoke test on a fresh instance
```

The smoke test (`scripts/smoke-test.ts`) runs the real HTTP API. It starts a mock OpenAI-compatible LLM server and a mock SMTP server on random local ports, plus a Tavily-compatible mock search provider with mock source pages on `127.0.0.1:43117`, then checks the full workflow including AVEL Launch legal research end to end (official-source matching, deadlines, rerun deduplication and source rechecks). Set `SMOKE_VERBOSE=1` for more detail. It requires a fresh database: start a second server with temporary `DATA_DIR`/`UPLOAD_DIR` and `RESEARCH_FETCH_GATEWAY=http://127.0.0.1:43117` as shown in the README. Set `SMOKE_SEARCH_PORT` (and the same port in the gateway) if 43117 is busy.

## Project layout

```
migrations/            SQL schema, applied in filename order
scripts/               migrate.ts, smoke-test.ts, backup.sh, restore.sh
src/app/               App Router pages and API route handlers
  (app)/               authenticated pages inside the AppShell
  access/              access-code page
  onboarding/, login/, invite/[token]/
  api/                 route handlers (use route() / authed())
src/components/        UI primitives, AppShell, charts, 3D scenes, panels
src/lib/               shared types, client fetch helper, formatting
src/server/            server-only business logic
  ai/                  adapters (openai, anthropic, gemini, ollama), router, usage
  agents/              tools, runner, orchestrator (team review)
  brain/               chat loop, tools, retrieval
  ideas/               service, analysis prompts, extraction, combine
  knowledge/           extraction, ingest pipeline
  research/            web search adapters, radar, opportunities
  auth.ts, access.ts, config.ts, crypto.ts, db.ts, events.ts, http.ts,
  jobs.ts, worker.ts, onboarding.ts, projects.ts, workspace.ts, ...
src/middleware.ts      access gate (Node.js runtime)
Dockerfile, docker-compose.yml, docker/
```

## Conventions

- **API routes:** wrap handlers with `route()` (public) or `authed()` (session; pass `{ role }` for the minimum role). Validate bodies with Zod via `parseBody`, queries via `parseQuery`, and path IDs with `uuidParam`. Throw `ApiError` for expected failures. Return `ok(data, status)`.
- **Database:** always parameterised SQL through `query`, `queryOne` or `tx`. Filter by `workspace_id`; apply the `visibility = 'workspace' OR owner_id = $n` rule for private rows. Use `::int` on counts and cast JSONB text comparisons explicitly (`$2::text`) when the same parameter is also used as a uuid.
- **Events:** write user-visible changes with `record()` / `logActivity()` from `src/server/events.ts` so the activity log and the 3D Brain stay in sync.
- **Background work:** enqueue with `enqueue(workspaceId, type, payload, opts)` and handle it in `src/server/worker.ts`.
- **AI calls:** use `chatRole(workspaceId, role, { messages, tools, temperature }, { source })`. For JSON answers, use the structured helpers with Zod validation. Never fake a model result; surface errors.
- **Client data:** use `api()` / `useApi()` from `src/lib/client.ts`. Pages that read query parameters with `useSearchParams` must sit inside a `<Suspense>` boundary (see `/ideas`, `/knowledge`, `/projects`, `/agents`).
- **UI:** dark "Liquid Glass" style with Tailwind utility classes and the primitives in `src/components/ui.tsx`. Use `<Button>` with `loading` for async actions and show real errors from the API. No dead buttons.

## Adding a feature

1. Add or extend SQL in `migrations/` when the schema changes. Never edit an applied migration in a running installation; add a new file.
2. Put business logic in `src/server/<area>.ts`.
3. Add a thin route in `src/app/api/.../route.ts` using `authed()` with the correct minimum role.
4. Build the UI in the matching `src/app/(app)/...` page.
5. Record an activity event for user-visible changes.
6. Extend `scripts/smoke-test.ts` with checks for the new behaviour, and run the checks listed above.

## Adding an AI provider or role

- Providers: add the kind to `PROVIDER_KINDS` in `src/lib/types.ts`, implement the adapter in `src/server/ai/adapters/`, register it in the adapter factory and add a test case in `scripts/smoke-test.ts` when possible.
- Roles: add the key to `MODEL_ROLE_KEYS` in `src/lib/types.ts` and to the settings UI; prompts then call `chatRole(workspaceId, '<role>', ...)`.

## 3D and client notes

- Three.js scenes use `@react-three/fiber` and `@react-three/drei`. `framer-motion` is pinned with overrides for `motion-dom`/`motion-utils` in `package.json`; keep these overrides unless you upgrade the whole trio together.
- The Idea Tree falls back to a 2D view when WebGL is not available.
- Keep secrets out of client components. Only `NEXT_PUBLIC_*` variables are exposed to the browser; none are required today.
