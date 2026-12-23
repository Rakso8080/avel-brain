import { ApiError, clientIp } from './http';

// In-memory sliding-window limiter. Suitable for the single-instance deployment used by
// self-hosted AVEL BRAIN. Buckets are keyed by route bucket + client IP.
const g = globalThis as unknown as { __avelRate?: Map<string, { count: number; resetAt: number }> };
function store() {
  if (!g.__avelRate) g.__avelRate = new Map();
  return g.__avelRate;
}

export function rateLimitKey(key: string, limit: number, windowSec: number): void {
  const now = Date.now();
  const m = store();
  const cur = m.get(key);
  if (!cur || cur.resetAt < now) {
    m.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    if (m.size > 5000) {
      for (const [k, v] of m) if (v.resetAt < now) m.delete(k);
    }
    return;
  }
  cur.count += 1;
  if (cur.count > limit) {
    const secs = Math.ceil((cur.resetAt - now) / 1000);
    throw new ApiError(429, `Too many requests. Try again in ${secs} seconds.`, 'rate_limited');
  }
}

export function rateLimit(req: Request, bucket: string, limit: number, windowSec: number): void {
  rateLimitKey(`${bucket}:${clientIp(req)}`, limit, windowSec);
}
