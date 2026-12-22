import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseQuery } from '@/server/http';
import { query } from '@/server/db';

export const dynamic = 'force-dynamic';

const qSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional(),
  actor_type: z.enum(['user', 'agent', 'system']).optional(),
});

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  const params: unknown[] = [auth.workspace.id];
  let where = `workspace_id = $1`;
  if (q.actor_type) {
    params.push(q.actor_type);
    where += ` AND actor_type = $${params.length}`;
  }
  params.push(q.limit ?? 60, q.offset ?? 0);
  const items = await query<any>(
    `SELECT id, actor_type, actor_id, actor_name, action, entity_type, entity_id, summary, meta, created_at
     FROM activity_log WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return ok({ items });
});
