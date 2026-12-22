import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { AGENT_TOOLS } from '@/server/agents/tools';
import { resolveRouteForRole } from '@/server/ai/router';
import { AUTONOMY_LEVELS, type WorkspaceSettings } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const wsId = auth.workspace.id;
  const agents = await query<any>(
    `SELECT a.*,
            (SELECT row_to_json(r) FROM (
              SELECT id, status, task, created_at, finished_at, error FROM agent_runs r
              WHERE r.agent_id = a.id ORDER BY r.created_at DESC LIMIT 1
            ) r) AS last_run,
            (SELECT count(*) FROM agent_runs r WHERE r.agent_id = a.id AND r.status IN ('queued','running','waiting_approval'))::int AS active_runs
     FROM agents a WHERE a.workspace_id = $1 ORDER BY a.is_default DESC, a.created_at ASC`,
    [wsId]
  );
  const ws = await queryOne<{ settings: WorkspaceSettings }>(`SELECT settings FROM workspaces WHERE id = $1`, [wsId]);
  const ai = await resolveRouteForRole(wsId, 'brain', { optional: true });
  const tools = Object.values(AGENT_TOOLS).map((t) => ({ name: t.name, description: t.description, min_autonomy: t.minAutonomy, sensitive: !!t.sensitive }));
  const recent = await query<any>(
    `SELECT r.id, r.status, r.task, r.created_at, r.finished_at, r.error, r.trigger, r.parent_run_id, r.agent_id, a.name AS agent_name, a.key AS agent_key, a.avatar AS agent_avatar
     FROM agent_runs r LEFT JOIN agents a ON a.id = r.agent_id
     WHERE r.workspace_id = $1 ORDER BY r.created_at DESC LIMIT 12`,
    [wsId]
  );
  return ok({
    agents,
    tools,
    autonomy_levels: AUTONOMY_LEVELS,
    halted: !!ws?.settings?.halt_agents,
    halt_reason: ws?.settings?.halt_reason ?? null,
    halt_at: ws?.settings?.halt_at ?? null,
    ai_configured: !!ai,
    recent_runs: recent,
  });
});
