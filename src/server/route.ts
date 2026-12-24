import { NextRequest } from 'next/server';
import { getAuth, requireMinRole, type AuthContext } from './auth';
import { ApiError, assertSameOrigin, errorResponse, unauthorized } from './http';
import { ACCESS_COOKIE, hasAccessCookie } from './access';
import type { Role } from '@/lib/types';
import { ensureWorker } from './ensure-worker';
import { recordAppError } from './errors';

type RouteCtx<P> = { params: Promise<P> };

/** Defence in depth: the middleware also checks the access cookie before requests reach here. */
function assertAccess(req: NextRequest): void {
  if (!hasAccessCookie(req.cookies.get(ACCESS_COOKIE)?.value)) {
    throw new ApiError(401, 'Enter the access code to use this installation.', 'access_required');
  }
}

/** Public route wrapper: same-origin check for mutations, access gate and consistent error JSON. */
export function route<P = Record<string, string>>(
  handler: (req: NextRequest, params: P) => Promise<Response>,
  opts: { publicAccess?: boolean } = {}
): (req: NextRequest, ctx: RouteCtx<P>) => Promise<Response> {
  return async (req, ctx) => {
    try {
      if (!opts.publicAccess) assertAccess(req);
      assertSameOrigin(req);
      ensureWorker();
      const params = ctx?.params ? await ctx.params : ({} as P);
      return await handler(req, params);
    } catch (err) {
      if (!(err instanceof ApiError)) {
        void recordAppError({
          source: 'server',
          message: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack ?? null : null,
          url: req.nextUrl?.pathname,
          meta: { method: req.method },
        });
      }
      return errorResponse(err);
    }
  };
}

/** Authenticated route wrapper. Enforces session, access gate, optional minimum role and same-origin. */
export function authed<P = Record<string, string>>(
  handler: (req: NextRequest, auth: AuthContext, params: P) => Promise<Response>,
  opts: { role?: Role } = {}
): (req: NextRequest, ctx: RouteCtx<P>) => Promise<Response> {
  return async (req, ctx) => {
    let authRef: AuthContext | null = null;
    try {
      assertAccess(req);
      assertSameOrigin(req);
      ensureWorker();
      const auth = await getAuth();
      if (!auth) throw unauthorized();
      authRef = auth;
      if (opts.role) requireMinRole(auth, opts.role);
      const params = ctx?.params ? await ctx.params : ({} as P);
      return await handler(req, auth, params);
    } catch (err) {
      if (!(err instanceof ApiError)) {
        void recordAppError({
          workspaceId: authRef?.workspace.id ?? null,
          userId: authRef?.user.id ?? null,
          source: 'server',
          message: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack ?? null : null,
          url: req.nextUrl?.pathname,
          meta: { method: req.method },
        });
      }
      return errorResponse(err);
    }
  };
}

/** Start an SSE stream. The handler receives a send function and must close the stream via done(). */
export function sseResponse(run: (send: (event: string, data: unknown) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      try {
        await run(send);
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Unexpected error';
        const code = err instanceof ApiError ? err.code : 'server_error';
        if (!(err instanceof ApiError)) console.error('[sse] error:', err);
        send('error', { error: message, code });
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
