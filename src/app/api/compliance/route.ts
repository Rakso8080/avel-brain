import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { COMPLIANCE_STATUSES, REQUIREMENT_TYPES } from '@/lib/launch';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const workspaceId = auth.workspace.id;
  const requirements = await query<any>(
    `SELECT c.*, l.name AS launch_name,
            CASE WHEN i.id IS NOT NULL THEN l.idea_id ELSE NULL END AS launch_idea_id,
            u.name AS verified_by_name
     FROM compliance_requirements c
     JOIN launch_projects l ON l.id = c.launch_id AND l.workspace_id = c.workspace_id
     LEFT JOIN ideas i ON i.id = l.idea_id AND i.workspace_id = l.workspace_id AND i.archived_at IS NULL
       AND (i.visibility = 'workspace' OR i.owner_id = $2)
     LEFT JOIN users u ON u.id = c.verified_by
     WHERE c.workspace_id = $1
     ORDER BY
       CASE c.status WHEN 'potentially_outdated' THEN 0 WHEN 'needs_renewal' THEN 1 WHEN 'action_required' THEN 2 WHEN 'awaiting_professional_review' THEN 3 WHEN 'waiting_for_documents' THEN 4 WHEN 'verified_by_user' THEN 5 WHEN 'completed' THEN 6 ELSE 7 END,
       c.created_at DESC
     LIMIT 500`,
    [workspaceId, auth.user.id]
  );
  const launches = await query<any>(`SELECT id, name, registration_country, founder_country, sales_countries, sells_worldwide, current_stage, legal_research_status, legal_research_error FROM launch_projects WHERE workspace_id = $1 ORDER BY created_at DESC`, [workspaceId]);

  const byStatus = Object.fromEntries(COMPLIANCE_STATUSES.map((s) => [s, 0])) as Record<string, number>;
  const byType = Object.fromEntries(REQUIREMENT_TYPES.map((t) => [t, 0])) as Record<string, number>;
  let stale = 0;
  let verified = 0;
  const today = new Date().toISOString().slice(0, 10);
  let overdue = 0;
  for (const r of requirements) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    byType[r.requirement_type] = (byType[r.requirement_type] ?? 0) + 1;
    if (r.stale) stale += 1;
    if (r.status === 'verified_by_user' || r.status === 'completed') verified += 1;
    if (r.deadline && String(r.deadline).slice(0, 10) < today && r.status !== 'completed') overdue += 1;
  }
  const ai = await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM model_routes WHERE workspace_id = $1 AND provider_id IS NOT NULL AND model_id IS NOT NULL`, [workspaceId]);
  const search = await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM integrations WHERE workspace_id = $1 AND kind IN ('tavily','brave','serper')`, [workspaceId]);

  return ok({
    requirements,
    launches,
    summary: {
      total: requirements.length,
      by_status: byStatus,
      by_type: byType,
      stale,
      verified,
      overdue,
      open: requirements.filter((r) => r.status !== 'completed').length,
    },
    readiness: {
      ai_configured: (ai?.n ?? 0) > 0,
      search_configured: (search?.n ?? 0) > 0,
    },
    note: 'AVEL BRAIN is an information and planning tool, not a law firm or tax advisory service. It does not guarantee legal compliance. Findings from AI research must be verified against official sources and, for high-risk items, with a qualified professional.',
  });
});
