import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { db, query, queryOne } from '@/server/db';
import { chatRole, resolveRouteForRole } from '@/server/ai/router';
import { getWorkspaceOverview } from '@/server/workspace';
import type { WorkspaceSettings } from '@/lib/types';

const schema = z.object({ force: z.boolean().optional() });

function todayInTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export const POST = authed(async (req, auth) => {
  rateLimit(req, 'briefing', 10, 300);
  const body = await parseBody(req, schema);
  const wsId = auth.workspace.id;
  const ws = await queryOne<{ settings: WorkspaceSettings; timezone: string; name: string; currency: string }>(`SELECT settings, timezone, name, currency FROM workspaces WHERE id = $1`, [wsId]);
  const today = todayInTz(ws?.timezone ?? 'UTC');
  const cached = ws?.settings?.briefing;
  if (!body.force && cached && cached.date === today && cached.text) {
    return ok({ briefing: cached, cached: true });
  }
  const route = await resolveRouteForRole(wsId, 'brain');
  if (!route) throw new ApiError(412, 'No AI provider is connected yet. Connect one in Settings → AI Connections to generate briefings.', 'ai_not_configured');

  const overview = await getWorkspaceOverview(wsId, auth.user.id);
  const recentIdeas = await query<any>(
    `SELECT name, status, category, (analysis->>'overall_score')::float8 AS score FROM ideas
     WHERE workspace_id = $1 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2) ORDER BY updated_at DESC LIMIT 8`,
    [wsId, auth.user.id]
  );
  const projects = await query<any>(
    `SELECT p.name, p.status, p.target_date,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id)::int AS tasks,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done')::int AS done,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status <> 'done' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE)::int AS overdue
     FROM projects p WHERE p.workspace_id = $1 AND p.archived_at IS NULL ORDER BY p.updated_at DESC LIMIT 8`,
    [wsId]
  );
  const overdue = await query<any>(
    `SELECT t.title, t.priority, t.due_date, p.name AS project FROM tasks t JOIN projects p ON p.id = t.project_id
     WHERE t.workspace_id = $1 AND t.status <> 'done' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE ORDER BY t.due_date ASC LIMIT 8`,
    [wsId]
  );
  const data = {
    date: today,
    user: auth.user.name,
    counts: overview.counts,
    recent_activity: overview.recent_activity.slice(0, 8).map((a) => a.summary),
    pending_approvals: overview.pending_approvals.map((a) => a.summary),
    suggestions: overview.suggestions,
    ideas: recentIdeas,
    projects,
    overdue_tasks: overdue,
    agent_status: overview.agents.map((a) => ({ name: a.name, last_status: a.last_run?.status ?? 'never_run' })),
  };

  const res = await chatRole(
    wsId,
    'brain',
    {
      messages: [
        {
          role: 'system',
          content: `You are the Business Brain of AVEL BRAIN writing a short daily briefing for ${auth.user.name} at "${ws?.name ?? 'the workspace'}".
Use ONLY the JSON workspace data provided. Never invent numbers, events, ideas or tasks. If data is missing, do not mention it.
Write in markdown with exactly these sections and keep the whole briefing under 180 words:
**Focus today** — 2-3 bullets that name concrete ideas, projects or tasks from the data.
**Watch out** — 0-2 bullets for real risks: overdue tasks, pending approvals, agents halted, ideas lacking validation, nothing if none.
**Suggested next step** — one sentence with one concrete action.
Be specific and direct. No greeting, no filler.`,
        },
        { role: 'user', content: `Workspace data:\n${JSON.stringify(data).slice(0, 9000)}` },
      ],
      temperature: 0.3,
    },
    { source: 'briefing' }
  );
  const text = res.text.trim();
  if (!text) throw new ApiError(502, 'The model returned an empty briefing. Try again.', 'ai_bad_output');
  const briefing = { date: today, text: text.slice(0, 4000), generated_at: new Date().toISOString() };
  const d = await db();
  await d.query(`UPDATE workspaces SET settings = COALESCE(settings, '{}'::jsonb) || $1::jsonb WHERE id = $2`, [JSON.stringify({ briefing }), wsId]);
  return ok({ briefing, cached: false, model: res.model });
});
