import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { query } from '@/server/db';
import { recordAppError } from '@/server/errors';

export const dynamic = 'force-dynamic';

const schema = z.object({
  source: z.enum(['client', 'server', 'scene', 'worker']).default('client'),
  message: z.string().trim().min(1).max(2000),
  stack: z.string().max(8000).nullable().optional(),
  url: z.string().max(1000).nullable().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

/** Any signed-in user can report a client error. */
export const POST = authed(async (req, auth) => {
  rateLimit(req, 'client-error', 60, 300);
  const body = await parseBody(req, schema);
  await recordAppError({
    workspaceId: auth.workspace.id,
    userId: auth.user.id,
    source: body.source,
    message: body.message,
    stack: body.stack ?? null,
    url: body.url ?? null,
    meta: body.meta ?? null,
  });
  return ok({ recorded: true }, 201);
});

/** Admins read the recent error log for their workspace. */
export const GET = authed(
  async (_req, auth) => {
    const errors = await query<any>(
      `SELECT e.id, e.source, e.message, e.stack, e.url, e.meta, e.created_at, u.name AS user_name, u.email AS user_email
       FROM app_errors e LEFT JOIN users u ON u.id = e.user_id
       WHERE e.workspace_id = $1 ORDER BY e.created_at DESC LIMIT 100`,
      [auth.workspace.id]
    );
    return ok({ errors });
  },
  { role: 'admin' }
);
