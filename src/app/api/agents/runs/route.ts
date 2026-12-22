import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseQuery, isUuid } from '@/server/http';
import { query } from '@/server/db';

export const dynamic = 'force-dynamic';

const qSchema = z.object({
  agent_id: z.string().optional(),
  status: z.enum(['queued', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled', 'stopped']).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  const params: unknown[] = [auth.workspace.id];
  let where = `r.workspace_id = $1`;
  if (q.agent_id && isUuid(q.agent_id)) {
    params.push(q.agent_id);
    where += ` AND r.agent_id = $${params.length}`;
  }
  if (q.status) {
    params.push(q.status);
    where += ` AND r.status = $${params.length}`;
  }
  params.push(q.limit ?? 40);
  const runs = await query<any>(
    `SELECT r.id, r.agent_id, r.parent_run_id, r.task, r.trigger, r.status, r.error, r.step_count, r.created_at, r.started_at, r.finished_at,
            a.name AS agent_name, a.key AS agent_key, a.avatar AS agent_avatar, a.role_title AS agent_role,
            (SELECT count(*) FROM approvals ap WHERE ap.agent_run_id = r.id AND ap.status = 'pending')::int AS pending_approvals,
            LEFT(COALESCE(r.result, ''), 400) AS result_preview
     FROM agent_runs r LEFT JOIN agents a ON a.id = r.agent_id
     WHERE ${where} ORDER BY r.created_at DESC LIMIT $${params.length}`,
    params
  );
  return ok({ runs });
});
