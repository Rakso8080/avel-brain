import { authed } from '@/server/route';
import { ok, uuidParam, notFound } from '@/server/http';
import { query, queryOne } from '@/server/db';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Run');
  const run = await queryOne<any>(
    `SELECT r.*, a.name AS agent_name, a.key AS agent_key, a.avatar AS agent_avatar, a.role_title AS agent_role, a.autonomy AS agent_autonomy,
            u.name AS created_by_name
     FROM agent_runs r LEFT JOIN agents a ON a.id = r.agent_id LEFT JOIN users u ON u.id = r.created_by
     WHERE r.id = $1 AND r.workspace_id = $2`,
    [id, auth.workspace.id]
  );
  if (!run) throw notFound('Run not found.');
  delete run.state;
  const steps = await query<any>(`SELECT id, idx, type, content, tool, input, output, created_at FROM agent_steps WHERE run_id = $1 ORDER BY idx ASC`, [id]);
  const approvals = await query<any>(
    `SELECT ap.*, u.name AS decided_by_name FROM approvals ap LEFT JOIN users u ON u.id = ap.decided_by WHERE ap.agent_run_id = $1 ORDER BY ap.created_at DESC`,
    [id]
  );
  const children = await query<any>(
    `SELECT r.id, r.status, r.task, r.error, LEFT(COALESCE(r.result,''), 400) AS result_preview, a.name AS agent_name, a.avatar AS agent_avatar
     FROM agent_runs r LEFT JOIN agents a ON a.id = r.agent_id WHERE r.parent_run_id = $1 AND r.id <> $1 ORDER BY r.created_at ASC`,
    [id]
  );
  const parent = run.parent_run_id ? await queryOne<any>(`SELECT id, status, task FROM agent_runs WHERE id = $1 AND workspace_id = $2`, [run.parent_run_id, auth.workspace.id]) : null;
  // Cost of model calls made by this agent during the run window (usage events carry the agent key).
  let costUsd = 0;
  if (run.agent_key && run.started_at) {
    const cost = await queryOne<{ c: number }>(
      `SELECT COALESCE(SUM(cost_usd), 0)::float8 AS c FROM usage_events
       WHERE workspace_id = $1 AND source = $2 AND created_at >= $3 AND created_at <= COALESCE($4, now())`,
      [auth.workspace.id, `agent.${run.agent_key}`, run.started_at, run.finished_at]
    );
    costUsd = Number(cost?.c ?? 0);
  }
  const toolCount = steps.filter((s: any) => s.type === 'tool_call' || s.type === 'tool_use' || s.type === 'tool').length;
  return ok({ run: { ...run, cost_usd: costUsd, tool_count: toolCount }, steps, approvals, children, parent });
});
