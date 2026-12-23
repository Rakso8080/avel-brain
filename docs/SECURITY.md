# Security

AVEL BRAIN is self-hosted. You control the server, the database, the AI keys and the backups. This page lists what the app does and what you must do.

## What the app does

- **Sessions:** random 256-bit tokens stored hashed (SHA-256) in `sessions` with a 30-day expiry. The cookie is http-only, SameSite=Lax, and Secure when `APP_URL` is https or the proxy sends `X-Forwarded-Proto: https` (override with `COOKIE_SECURE=false` only for plain-HTTP localhost).
- **CSRF:** mutating API routes check `Origin` / `Sec-Fetch-Site` against the request host, on top of SameSite cookies.
- **Access gate (always on):** every page and API route except `/access`, `/api/access`, `/api/access/lock` and `/api/health` requires the access code; the local edition icon and manifest are the only public local-edition files. The repository stores only the SHA-256 hashes of the built-in code in `src/server/access.ts`; the plain code is never committed. A correct entry sets an HMAC-signed, http-only cookie for one year. `ACCESS_CODE` / `ACCESS_CODE_SHA256` can add one extra accepted code from the environment, but no setting can turn the gate off or remove the built-in code. Adding, changing or removing that value, or changing `APP_SECRET`, invalidates old cookies. Failed attempts are rate limited per IP and overall. The code is never stored in the database or returned by an API. The local edition at `/local` is served behind this gate; its service worker caches only static assets, never pages, `/access` or API responses.
- **Roles:** `owner`, `admin`, `editor`, `viewer`. Server routes enforce the minimum role (`authed(..., { role })`). Only owners/admins manage providers, routes, members, integrations, approvals and the emergency stop. Viewers are read-only. The owner role cannot be demoted through the member API.
- **Privacy:** ideas, memories and documents can be private. List, detail, search, AI context, activity and export queries filter `visibility = 'workspace' OR owner_id = <user>`. Covering a document requires access to it.
- **Secrets at rest:** AI provider keys, SMTP passwords and search API keys are encrypted with AES-256-GCM using a key derived from `APP_SECRET` via scrypt. API responses only show masked hints. Workspace export excludes provider keys.
- **Passwords:** hashed with scrypt (random salt). Minimum length 10. Login, invite accept, chat, uploads, AI tests and other expensive endpoints are rate limited per IP.
- **Error handling:** API errors return safe messages and codes; stack traces stay in server logs. Request bodies are validated with Zod.
- **Uploads:** stored with generated names in `UPLOAD_DIR`; original names are kept only as metadata. File types are checked against an allowlist.
- **Prompt-injection awareness:** retrieved documents, web pages and tool results are labelled as untrusted data in system prompts. Agents use an allowlisted tool set; sensitive actions go through approvals.

## What you must do

- Set a long, random `APP_SECRET` (for example `openssl rand -base64 48`) and keep it secret. Store it in your secret manager, not in the repository.
- Use HTTPS on any network you do not fully trust. The optional Caddy profile in `docker-compose.yml` handles certificates.
- Keep `.env`, `DATA_DIR`, `UPLOAD_DIR` and backups private. A backup contains workspace data, uploads and encrypted credentials.
- The access gate is always on; every user enters an accepted code once per browser. To add an extra code for your installation, set `ACCESS_CODE` or `ACCESS_CODE_SHA256` in the environment. It adds a code; it does not replace or disable the built-in code.
- Put a firewall or VPN in front of the app if it is only for your team.
- Rotate AI and search keys at the provider if one leaks. Removing a provider in Settings → AI Connections deletes its stored key and clears its routes.
- Do not run multiple app replicas against one database: the worker and rate limiter are per process.

## Notes and limits

- **Custom provider URLs** can be set by admins to any OpenAI-compatible endpoint. The server makes outbound requests to that URL. Search integrations also accept an optional admin-set API base URL for a self-hosted proxy; plain `http` is accepted only for loopback addresses, otherwise the URL must use `https`. Only give admin access to people you trust, and restrict server egress if needed.
- **Research page fetching** blocks localhost, private network, loopback and metadata targets, and re-checks redirects. `RESEARCH_FETCH_GATEWAY` (plain `http` loopback origin only) is an explicit operator opt-in for offline tests and local fixtures; leave it unset on normal deployments. `RESEARCH_FETCH_GATEWAY` never accepts an arbitrary private address.
- **Rate limiting** is in memory and per process. It slows brute force but is not a distributed firewall. Use your reverse proxy for stronger limits.
- **No public signup.** Accounts exist only through first-run onboarding and invite links (invites expire and can be revoked).
- **Logs** include activity summaries and error messages, not passwords, session tokens or API keys. Avoid pasting secrets into idea or task text.
- **Vulnerability reports:** contact Avel Agency privately. Do not open a public issue with exploit details.
