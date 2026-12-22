import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query, queryOne } from '@/server/db';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const wsId = auth.workspace.id;
  const uid = auth.user.id;
  const [ideasByStatus, ideasByCategory, projects, tasksByStatus, tasksWeekly, runsDaily, runsByStatus, usageDaily, usageByRole, memoryByCategory, docs, opportunities, totals] = await Promise.all([
    query<any>(`SELECT status, count(*)::int AS n FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL GROUP BY status ORDER BY n DESC`, [wsId]),
    query<any>(
      `SELECT category, count(*)::int AS n, AVG((analysis->>'overall_score')::float8) AS avg_score,
              SUM(CASE WHEN analysis IS NOT NULL THEN 1 ELSE 0 END)::int AS analyzed
       FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL GROUP BY category ORDER BY n DESC LIMIT 12`,
      [wsId]
    ),
    query<any>(
      `SELECT p.id, p.name, p.status, p.target_date,
              COUNT(t.id)::int AS total_tasks,
              SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END)::int AS done_tasks,
              SUM(CASE WHEN t.status <> 'done' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE THEN 1 ELSE 0 END)::int AS overdue_tasks
       FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
       WHERE p.workspace_id = $1 AND p.archived_at IS NULL
       GROUP BY p.id ORDER BY p.updated_at DESC LIMIT 12`,
      [wsId]
    ),
    query<any>(`SELECT status, count(*)::int AS n FROM tasks WHERE workspace_id = $1 GROUP BY status`, [wsId]),
    query<any>(
      `SELECT to_char(date_trunc('week', completed_at), 'YYYY-MM-DD') AS week, count(*)::int AS n
       FROM tasks WHERE workspace_id = $1 AND completed_at IS NOT NULL AND completed_at >= date_trunc('week', now()) - interval '9 weeks'
       GROUP BY 1 ORDER BY 1 ASC`,
      [wsId]
    ),
    query<any>(
      `SELECT to_char(created_at::date, 'YYYY-MM-DD') AS day, count(*)::int AS total,
              SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END)::int AS completed,
              SUM(CASE WHEN status IN ('failed','stopped','cancelled') THEN 1 ELSE 0 END)::int AS unsuccessful
       FROM agent_runs WHERE workspace_id = $1 AND created_at >= now() - interval '14 days' GROUP BY created_at::date ORDER BY day ASC`,
      [wsId]
    ),
    query<any>(`SELECT status, count(*)::int AS n FROM agent_runs WHERE workspace_id = $1 GROUP BY status`, [wsId]),
    query<any>(
      `SELECT to_char(created_at::date, 'YYYY-MM-DD') AS day, COALESCE(SUM(input_tokens + output_tokens), 0)::int AS tokens,
              COALESCE(SUM(cost_usd), 0)::float8 AS cost_usd, COUNT(*)::int AS requests
       FROM usage_events WHERE workspace_id = $1 AND created_at >= now() - interval '14 days' GROUP BY created_at::date ORDER BY day ASC`,
      [wsId]
    ),
    query<any>(
      `SELECT COALESCE(role, 'unknown') AS role, COUNT(*)::int AS requests, COALESCE(SUM(input_tokens + output_tokens), 0)::int AS tokens, COALESCE(SUM(cost_usd), 0)::float8 AS cost_usd
       FROM usage_events WHERE workspace_id = $1 GROUP BY role ORDER BY tokens DESC LIMIT 12`,
      [wsId]
    ),
    query<any>(
      `SELECT category, count(*)::int AS n FROM memories WHERE workspace_id = $1 AND deleted_at IS NULL AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2) GROUP BY category ORDER BY n DESC`,
      [wsId, uid]
    ),
    queryOne<any>(
      `SELECT count(*)::int AS total, SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END)::int AS ready,
              (SELECT count(*) FROM document_chunks c WHERE c.workspace_id = $1)::int AS chunks,
              (SELECT count(*) FROM document_chunks c WHERE c.workspace_id = $1 AND c.embedding IS NOT NULL)::int AS embedded_chunks
       FROM documents WHERE workspace_id = $1`,
      [wsId]
    ),
    query<any>(`SELECT status, count(*)::int AS n FROM opportunities WHERE workspace_id = $1 GROUP BY status`, [wsId]),
    queryOne<any>(
      `SELECT
        (SELECT count(*) FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL)::int AS ideas,
        (SELECT count(*) FROM ideas WHERE workspace_id = $1 AND analysis IS NOT NULL)::int AS ideas_analyzed,
        (SELECT ROUND(AVG((analysis->>'overall_score')::float8)::numeric, 1)::float8 FROM ideas WHERE workspace_id = $1 AND analysis IS NOT NULL) AS avg_idea_score,
        (SELECT count(*) FROM projects WHERE workspace_id = $1 AND archived_at IS NULL AND status = 'active')::int AS active_projects,
        (SELECT count(*) FROM simulations WHERE workspace_id = $1)::int AS simulations,
        (SELECT count(*) FROM agent_runs WHERE workspace_id = $1)::int AS total_runs,
        (SELECT COALESCE(SUM(cost_usd),0)::float8 FROM usage_events WHERE workspace_id = $1) AS total_ai_cost,
        (SELECT COALESCE(SUM(input_tokens + output_tokens),0)::int FROM usage_events WHERE workspace_id = $1) AS total_tokens`,
      [wsId]
    ),
  ]);
  return ok({
    totals,
    ideas_by_status: ideasByStatus,
    ideas_by_category: ideasByCategory,
    projects,
    tasks_by_status: tasksByStatus,
    tasks_weekly: tasksWeekly,
    runs_daily: runsDaily,
    runs_by_status: runsByStatus,
    usage_daily: usageDaily,
    usage_by_role: usageByRole,
    memory_by_category: memoryByCategory,
    documents: docs,
    opportunities,
  });
});
