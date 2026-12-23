import { NextRequest, NextResponse } from 'next/server';
import { ZodError, type ZodTypeAny, type z } from 'zod';

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, details?: unknown): ApiError {
  return new ApiError(400, message, 'bad_request', details);
}
export function unauthorized(message = 'You need to sign in.'): ApiError {
  return new ApiError(401, message, 'unauthorized');
}
export function forbidden(message = 'You do not have permission to do this.'): ApiError {
  return new ApiError(403, message, 'forbidden');
}
export function notFound(message = 'Not found.'): ApiError {
  return new ApiError(404, message, 'not_found');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}
/** Validate a route id parameter; malformed ids become a clean 404 instead of a database error. */
export function uuidParam(value: string, label = 'Item'): string {
  if (!isUuid(value)) throw notFound(`${label} not found.`);
  return value;
}

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export async function parseBody<S extends ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, 'The request body must be valid JSON.', 'invalid_json');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(422, 'Some fields are missing or invalid.', 'validation_error', formatZod(parsed.error));
  }
  return parsed.data;
}

export function parseQuery<S extends ZodTypeAny>(req: NextRequest, schema: S): z.infer<S> {
  const obj: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => {
    obj[k] = v;
  });
  const parsed = schema.safeParse(obj);
  if (!parsed.success) {
    throw new ApiError(422, 'Invalid query parameters.', 'validation_error', formatZod(parsed.error));
  }
  return parsed.data;
}

function formatZod(err: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Convert errors into consistent JSON responses. Never leaks stack traces or secrets. */
export function errorResponse(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return NextResponse.json(
      { error: err.message, code: err.code ?? 'error', details: err.details },
      { status: err.status }
    );
  }
  const e = err as { message?: string; code?: string };
  // Database / provider errors: log a short message server-side, return a safe message.
  console.error('[api] unexpected error:', e?.message ?? err);
  if (e?.code === '23505') {
    return NextResponse.json({ error: 'That record already exists.', code: 'conflict' }, { status: 409 });
  }
  return NextResponse.json(
    { error: 'Something went wrong on the server. Check the server logs for details.', code: 'server_error' },
    { status: 500 }
  );
}

export function clientIp(req: Request): string {
  const h = req.headers;
  // Trust the proxy-set single-value header first, then the last forwarded hop. Client-supplied
  // leading values in X-Forwarded-For must not let one visitor pick a new rate-limit bucket.
  const real = (h.get('x-real-ip') || '').trim();
  if (real) return real.slice(0, 64);
  const forwarded = h.get('x-forwarded-for');
  if (forwarded) {
    const hops = forwarded.split(',').map((part) => part.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1].slice(0, 64);
  }
  return 'local';
}

/** Basic same-origin check for mutating requests (defence in depth on top of SameSite cookies). */
export function assertSameOrigin(req: Request): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  const origin = req.headers.get('origin');
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new ApiError(403, 'Cross-site request blocked.', 'csrf');
  }
  if (origin) {
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    try {
      const o = new URL(origin);
      if (host && o.host !== host) {
        throw new ApiError(403, 'Cross-site request blocked.', 'csrf');
      }
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(403, 'Cross-site request blocked.', 'csrf');
    }
  }
}
