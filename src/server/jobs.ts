import { db } from './db';

export class PermanentJobError extends Error {
  permanent = true;
}

export interface Job {
  id: string;
  workspace_id: string | null;
  kind: string;
  payload: Record<string, any>;
  status: string;
  attempts: number;
  max_attempts: number;
  run_after: string;
}

export async function enqueue(
  workspaceId: string | null,
  kind: string,
  payload: Record<string, unknown> = {},
  opts: { runAfter?: Date; maxAttempts?: number } = {}
): Promise<string> {
  const d = await db();
  const runAfter = (opts.runAfter ?? new Date()).toISOString();
  const res = await d.query<{ id: string }>(
    `INSERT INTO jobs (workspace_id, kind, payload, run_after, max_attempts) VALUES ($1,$2,$3::jsonb,$4,$5) RETURNING id`,
    [workspaceId, kind, JSON.stringify(payload), runAfter, opts.maxAttempts ?? 2]
  );
  return res.rows[0].id;
}

/** Cancel queued jobs of the given kinds for a workspace (used by the Emergency Stop). */
export async function cancelQueuedJobs(workspaceId: string, kinds: string[]): Promise<number> {
  if (!kinds.length) return 0;
  const d = await db();
  const placeholders = kinds.map((_, i) => `$${i + 2}`).join(',');
  const res = await d.query(
    `UPDATE jobs SET status = 'cancelled', updated_at = now()
     WHERE workspace_id = $1 AND status = 'queued' AND kind IN (${placeholders})`,
    [workspaceId, ...kinds]
  );
  return res.rowCount;
}

/** Reset jobs that were left "running" by a crashed process. Called on worker start. */
export async function recoverStaleJobs(): Promise<void> {
  const d = await db();
  await d.query(
    `UPDATE jobs SET status = 'queued', locked_at = NULL, updated_at = now()
     WHERE status = 'running' AND locked_at < now() - interval '10 minutes'`
  );
}
