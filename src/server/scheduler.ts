import { query, queryOne } from './db';
import { enqueue } from './jobs';
import { resolveRouteForRole } from './ai/router';
import { REPORT_KEYS, reportPeriod, type ReportKind } from './brain/briefing';
import type { WorkspaceSettings } from '@/lib/types';

const KINDS: ReportKind[] = ['daily', 'weekly', 'monthly'];

/**
 * Queue scheduled reports (daily briefing, weekly idea review, monthly summary) for every
 * workspace with an AI route. A report is queued only once per period, and failed attempts are
 * not retried for two hours, so a broken provider cannot cause an endless queue.
 */
export async function scheduleDueReports(): Promise<void> {
  const workspaces = await query<{ id: string; timezone: string; settings: WorkspaceSettings }>(
    `SELECT id, timezone, settings FROM workspaces`
  );
  for (const ws of workspaces) {
    const settings = ws.settings ?? {};
    if (settings.schedule_reports === false) continue;
    const route = await resolveRouteForRole(ws.id, 'brain', { optional: true }).catch(() => null);
    if (!route) continue;
    for (const kind of KINDS) {
      const period = reportPeriod(kind, ws.timezone);
      const key = REPORT_KEYS[kind];
      const stored = settings[key] as { date?: string; text?: string } | undefined;
      if (stored && stored.date === period && stored.text) continue;
      const existing = await queryOne(
        `SELECT 1 FROM jobs
         WHERE workspace_id = $1 AND kind = 'report.generate' AND payload->>'kind' = $2 AND payload->>'period' = $3
           AND (status IN ('queued','running') OR (status = 'failed' AND updated_at > now() - interval '2 hours'))
         LIMIT 1`,
        [ws.id, kind, period]
      );
      if (existing) continue;
      const owner = await queryOne<{ user_id: string }>(
        `SELECT user_id FROM memberships WHERE workspace_id = $1 ORDER BY (role = 'owner') DESC, created_at ASC LIMIT 1`,
        [ws.id]
      );
      await enqueue(ws.id, 'report.generate', { kind, period, userId: owner?.user_id ?? null, trigger: 'schedule' }, { maxAttempts: 2 });
    }
  }
}

/** Queue one daily server backup per workspace (JSON snapshot in DATA_DIR/backups). */
export async function scheduleDueBackups(): Promise<void> {
  const workspaces = await query<{ id: string; timezone: string; settings: WorkspaceSettings }>(
    `SELECT id, timezone, settings FROM workspaces`
  );
  for (const ws of workspaces) {
    const settings = ws.settings ?? {};
    if (settings.backup_enabled === false) continue;
    let today: string;
    try {
      today = new Intl.DateTimeFormat('en-CA', { timeZone: ws.timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch {
      today = new Date().toISOString().slice(0, 10);
    }
    if (settings.last_backup_date === today) continue;
    const existing = await queryOne(
      `SELECT 1 FROM jobs
       WHERE workspace_id = $1 AND kind = 'backup.run' AND payload->>'date' = $2
         AND (status IN ('queued','running') OR (status = 'failed' AND updated_at > now() - interval '2 hours'))
       LIMIT 1`,
      [ws.id, today]
    );
    if (existing) continue;
    await enqueue(ws.id, 'backup.run', { workspaceId: ws.id, date: today }, { maxAttempts: 2 });
  }
}
