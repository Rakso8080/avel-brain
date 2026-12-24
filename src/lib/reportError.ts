/**
 * Browser error reporter. Sends an error to the server error log once per unique message.
 * Never throws and never blocks the UI.
 */
const seen = new Set<string>();

export function reportClientError(err: unknown, meta?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    const message = err instanceof Error ? err.message : String(err ?? 'Unknown error');
    const stack = err instanceof Error ? err.stack ?? null : null;
    const key = `${message}:${meta?.scope ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    const body = JSON.stringify({ source: 'client', message: message.slice(0, 2000), stack, url: window.location.pathname + window.location.search, meta: meta ?? {} });
    void fetch('/api/errors', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* reporting must never break the page */
  }
}
