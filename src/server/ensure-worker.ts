/**
 * Starts the in-process background job worker on first request (Node.js runtime only).
 * The worker is a singleton stored on globalThis, so it survives hot reloads.
 */
export function ensureWorker(): void {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  if (process.env.WORKER_ENABLED === 'false') return;
  const g = globalThis as unknown as { __avelWorkerBoot?: boolean };
  if (g.__avelWorkerBoot) return;
  g.__avelWorkerBoot = true;
  import('./worker')
    .then((m) => m.startWorker())
    .catch((err) => {
      g.__avelWorkerBoot = false;
      console.error('[worker] boot error:', err instanceof Error ? err.message : err);
    });
}
