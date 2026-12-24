import { db, query, queryOne } from '../db';
import { ApiError } from '../http';
import { chatRole, resolveRouteForRole } from '../ai/router';
import { logActivity } from '../events';
import { getWorkspaceOverview } from '../workspace';
import { getSmtpIntegration, sendEmailViaIntegration } from '../research/search';
import type { WorkspaceSettings } from '@/lib/types';

export type ReportKind = 'daily' | 'weekly' | 'monthly';

/** Setting key that stores each report type in workspaces.settings. */
export const REPORT_KEYS: Record<ReportKind, 'briefing' | 'weekly_review' | 'monthly_summary'> = {
  daily: 'briefing',
  weekly: 'weekly_review',
  monthly: 'monthly_summary',
};

export const REPORT_LABELS: Record<ReportKind, string> = {
  daily: 'Daily briefing',
  weekly: 'Weekly idea review',
  monthly: 'Monthly business summary',
};

export interface StoredReport {
  date: string;
  text: string;
  generated_at: string;
}

function dateInTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** Period key for a report: day (YYYY-MM-DD), ISO week (YYYY-Www) or month (YYYY-MM). */
export function reportPeriod(kind: ReportKind, tz: string): string {
  const day = dateInTz(tz);
  if (kind === 'daily') return day;
  if (kind === 'monthly') return day.slice(0, 7);
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

const PROMPTS: Record<ReportKind, { sections: string; words: number; window: number; angle: string }> = {
  daily: {
    sections: '**Focus today** — 2-3 bullets that name concrete ideas, projects or tasks from the data.\n**Watch out** — 0-2 bullets for real risks: overdue tasks, pending approvals, agents halted, ideas lacking validation, nothing if none.\n**Suggested next step** — one sentence with one concrete action.',
    words: 180,
    window: 1,
    angle: 'a short daily briefing',
  },
  weekly: {
    sections: '**Ideas to push** — 1-3 ideas worth more work now, with the reason from the data.\n**Ideas to validate or drop** — 0-3 weak or stale ideas and the cheapest next test.\n**What moved this week** — 1-3 concrete changes from the activity list.\n**Focus next week** — one sentence with the top priority.',
    words: 220,
    window: 7,
    angle: 'a weekly idea review',
  },
  monthly: {
    sections: '**Month in numbers** — only counts and scores that exist in the data.\n**Wins** — 1-3 concrete results from the month.\n**Risks** — 1-3 real risks from overdue tasks, stalled projects or pending approvals.\n**Priorities next month** — 2-3 concrete actions.',
    words: 260,
    window: 30,
    angle: 'a monthly business summary',
  },
};

/**
 * Generate and store a workspace report (daily briefing, weekly idea review, monthly summary).
 * Uses only real workspace data. Returns the cached report when the current period already has one.
 */
export async function generateReport(args: {
  workspaceId: string;
  userId: string | null;
  userName?: string;
  workspaceName?: string;
  timezone?: string;
  kind: ReportKind;
  force?: boolean;
  trigger?: string;
}): Promise<{ report: StoredReport; cached: boolean; model?: string }> {
  const { workspaceId, kind } = args;
  const key = REPORT_KEYS[kind];
  const ws = await queryOne<{ settings: WorkspaceSettings; timezone: string; name: string; currency: string }>(
    `SELECT settings, timezone, name, currency FROM workspaces WHERE id = $1`,
    [workspaceId]
  );
  if (!ws) throw new ApiError(404, 'Workspace not found.', 'not_found');
  const period = reportPeriod(kind, ws.timezone);
  const cached = ws.settings?.[key] as StoredReport | undefined;
  if (!args.force && cached && cached.date === period && cached.text) {
    return { report: cached, cached: true };
  }

  let userId = args.userId;
  if (!userId) {
    const owner = await queryOne<{ user_id: string }>(
      `SELECT user_id FROM memberships WHERE workspace_id = $1 ORDER BY (role = 'owner') DESC, created_at ASC LIMIT 1`,
      [workspaceId]
    );
    userId = owner?.user_id ?? null;
  }
  if (!userId) throw new ApiError(412, 'No member is available to receive this report.', 'no_member');
  const userRow = await queryOne<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [userId]);
  const userName = args.userName ?? userRow?.name ?? 'there';

  const route = await resolveRouteForRole(workspaceId, 'brain');
  if (!route) throw new ApiError(412, 'No AI provider is connected yet. Connect one in Settings → AI Connections to generate reports.', 'ai_not_configured');

  const overview = await getWorkspaceOverview(workspaceId, userId);
  const recentIdeas = await query<any>(
    `SELECT name, status, category, (analysis->>'overall_score')::float8 AS score FROM ideas
     WHERE workspace_id = $1 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2) ORDER BY updated_at DESC LIMIT 8`,
    [workspaceId, userId]
  );
  const projects = await query<any>(
    `SELECT p.name, p.status, p.target_date,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id)::int AS tasks,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done')::int AS done,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status <> 'done' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE)::int AS overdue
     FROM projects p WHERE p.workspace_id = $1 AND p.archived_at IS NULL ORDER BY p.updated_at DESC LIMIT 8`,
    [workspaceId]
  );
  const overdue = await query<any>(
    `SELECT t.title, t.priority, t.due_date, p.name AS project FROM tasks t JOIN projects p ON p.id = t.project_id
     WHERE t.workspace_id = $1 AND t.status <> 'done' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE ORDER BY t.due_date ASC LIMIT 8`,
    [workspaceId]
  );
  const cfg = PROMPTS[kind];
  const since = new Date(Date.now() - cfg.window * 86_400_000).toISOString();
  const periodActivity = await query<{ summary: string }>(
    `SELECT summary FROM activity_log WHERE workspace_id = $1 AND created_at >= $2 ORDER BY created_at DESC LIMIT 30`,
    [workspaceId, since]
  );
  const data = {
    period,
    date: dateInTz(ws.timezone),
    user: userName,
    counts: overview.counts,
    recent_activity: (periodActivity.length ? periodActivity.map((a) => a.summary) : overview.recent_activity.map((a) => a.summary)).slice(0, 12),
    pending_approvals: overview.pending_approvals.map((a) => a.summary),
    suggestions: overview.suggestions,
    ideas: recentIdeas,
    projects,
    overdue_tasks: overdue,
    agent_status: overview.agents.map((a) => ({ name: a.name, last_status: a.last_run?.status ?? 'never_run' })),
  };

  const res = await chatRole(
    workspaceId,
    'brain',
    {
      messages: [
        {
          role: 'system',
          content: `You are the Business Brain of AVEL BRAIN writing ${cfg.angle} for ${userName} at "${ws.name}".
Use ONLY the JSON workspace data provided. Never invent numbers, events, ideas or tasks. If data is missing, do not mention it.
Write in markdown with exactly these sections and keep the whole report under ${cfg.words} words:
${cfg.sections}
Be specific and direct. No greeting, no filler.`,
        },
        { role: 'user', content: `Workspace data:\n${JSON.stringify(data).slice(0, 9000)}` },
      ],
      temperature: 0.3,
    },
    { source: `report.${kind}` }
  );
  const text = res.text.trim();
  if (!text) throw new ApiError(502, 'The model returned an empty report. Try again.', 'ai_bad_output');
  const report: StoredReport = { date: period, text: text.slice(0, 5000), generated_at: new Date().toISOString() };
  const d = await db();
  await d.query(`UPDATE workspaces SET settings = COALESCE(settings, '{}'::jsonb) || $1::jsonb WHERE id = $2`, [JSON.stringify({ [key]: report }), workspaceId]);
  await logActivity({
    workspaceId,
    actorType: 'system',
    actorName: 'Business Brain',
    action: 'report.generated',
    entityType: 'workspace',
    entityId: workspaceId,
    summary: `${REPORT_LABELS[kind]} generated for ${period}${args.trigger === 'schedule' ? ' (scheduled)' : ''}`,
  });
  // Weekly digest email: when the scheduled weekly review is ready and SMTP is set up,
  // send it to the workspace owners (unless they turned the digest off).
  if (kind === 'weekly' && args.trigger === 'schedule' && ws.settings?.weekly_digest_email !== false) {
    try {
      const smtp = await getSmtpIntegration(workspaceId);
      if (smtp) {
        const owners = await query<{ email: string }>(
          `SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND m.role = 'owner'`,
          [workspaceId]
        );
        let sent = 0;
        for (const o of owners) {
          await sendEmailViaIntegration(workspaceId, {
            to: o.email,
            subject: `AVEL BRAIN weekly idea review — ${ws.name}`,
            text: report.text,
          });
          sent += 1;
        }
        if (sent > 0) {
          await logActivity({
            workspaceId,
            actorType: 'system',
            actorName: 'Business Brain',
            action: 'report.emailed',
            entityType: 'workspace',
            entityId: workspaceId,
            summary: `Weekly idea review emailed to ${sent} owner${sent === 1 ? '' : 's'} for ${period}`,
          });
        }
      }
    } catch (err) {
      console.warn('[briefing] weekly digest email failed:', err instanceof Error ? err.message.slice(0, 200) : err);
    }
  }
  return { report, cached: false, model: res.model };
}
