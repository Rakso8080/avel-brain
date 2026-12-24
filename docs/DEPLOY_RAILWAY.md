# Deploy AVEL BRAIN on Railway (free plan)

Railway's free plan is the easiest way to get AVEL BRAIN online with a persistent disk and no credit card. Railway builds the included `Dockerfile`, runs migrations at start, gives you an HTTPS address, and keeps the data on a small volume. Free limits (December 2026): up to 3 services per project, about 0.5 GB RAM each, one 0.5 GB volume, 5 USD of usage credit per month, sleep after a few idle minutes, no credit card required. Check railway.com/pricing for the current terms.

> GitHub Pages cannot host this app (it needs a Node.js server and a database). Render's free web service also does not give you a persistent disk, and its free Postgres expires after 30 days. Railway is the better free option for AVEL BRAIN.

## 1. Deploy the repo

1. Create an account at [railway.com](https://railway.com) with **GitHub** (the account that owns the repo).
2. Choose **New Project** → **Deploy from GitHub repo** → select `Rakso8080/avel-brain`.
   - If the repo is not listed, click **Configure GitHub App** and give Railway access to `avel-brain`.
3. Railway detects the `Dockerfile` in the repo root and starts a build. Leave the root directory as `/`.

## 2. Add variables

Open the service → **Variables** → **Raw Editor** and add these lines (replace the values):

```env
RAILWAY_RUN_UID=0
APP_SECRET=PUT_A_LONG_RANDOM_SECRET_HERE
DATA_DIR=/app/storage/data
UPLOAD_DIR=/app/storage/uploads
PORT=3000
APP_URL=https://YOUR_DOMAIN_UP_RAILWAY_APP
```

- `APP_SECRET`: at least 32 random characters. On your computer run `openssl rand -base64 48` and paste the result. Keep a copy in a password manager; stored AI keys are encrypted with it.
- `RAILWAY_RUN_UID=0`: Railway volumes are owned by root. Without this value the non-root container cannot write to the volume.
- The access gate is always on; the built-in code works without extra variables. Optionally add `ACCESS_CODE` or `ACCESS_CODE_SHA256` to accept one extra code. These values cannot turn the gate off or remove the built-in code.
- `APP_URL`: set this after step 4, when you know the generated domain.

## 3. Add the volume

In the service, open **Volumes** (or the **+** menu next to the service) → **Add Volume** → mount path:

```
/app/storage
```

The free plan gives 0.5 GB. The embedded Postgres database lives in `/app/storage/data` and uploaded documents in `/app/storage/uploads`. Keep both inside this shared 0.5 GB budget; for larger knowledge bases use a paid plan with a bigger volume, or attach a PostgreSQL database and grow the volume.

## 4. Create the public domain

1. Service → **Settings** → **Networking** → **Public Networking** → **Generate Domain**.
2. When asked for the target port, enter `3000`.
3. Copy the URL, for example `https://avel-brain-production.up.railway.app`.
4. Put that URL into the `APP_URL` variable. Railway redeploys when variables change; if it does not, click **Deploy** / **Redeploy**.

## 5. Check

1. Open the domain. You should see **Enter the access code**. Enter the code one time; the browser remembers it for one year.
2. Finish the onboarding wizard: owner account, workspace, AI provider and model routes.
3. Check `https://YOUR_DOMAIN/api/health` → `{"status":"ok","db":"embedded-postgres","worker":true,...}`.

## Good to know

- **Idle sleep:** on the free plan the service sleeps after a few idle minutes. The first request after that can take 30–60 seconds to wake. Later requests are fast.
- **Updating:** push to `main` on GitHub; Railway rebuilds and redeploys. Database migrations run automatically at start. Take a backup first if you keep important data.
- **Backups:** the app saves one gzip JSON snapshot per workspace per day in `/app/storage/data/backups` (the newest 14 are kept) when the worker runs and automatic backups are on. Run one now in **Settings → Workspace Settings → Backup, restore and CSV**. These snapshots hold database rows, not uploaded files, and they live on the same volume. For an off-server copy, use the Railway CLI: `railway ssh` and then `tar -czf - -C /app/storage .` (or copy `/app/storage/data/backups` on its own), download the archive and keep it private. The free volume has no file browser.
- **Memory:** the free service has about 0.5 GB RAM. Normal use works, but very large PDFs or several agents at once can hit the limit. Upgrade the plan if you see out-of-memory restarts.
- **Sign in:** cookies are secure because Railway serves HTTPS. Do not set `COOKIE_SECURE=false`.
- **Troubleshooting:**
  - Build fails: open the deploy logs. The same build passes locally with `npm run build` on Node 22.
  - 502 "Application failed to respond": make sure `PORT=3000` is set and the public domain target port is `3000`.
  - "Permission denied" or database errors on start: check `RAILWAY_RUN_UID=0` and that the volume is mounted at `/app/storage`.
  - Forgot an extra access code: the built-in code always works. Adding or changing `ACCESS_CODE` / `ACCESS_CODE_SHA256` in Variables signs everyone out once; enter an accepted code again.
  - Want a custom domain: Settings → Networking → Custom Domain, then update `APP_URL` to `https://your-domain`.
