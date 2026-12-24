import { db } from './db';
import { workerEnabled } from './config';
import { PermanentJobError, recoverStaleJobs, type Job } from './jobs';
import { JOB_HANDLERS } from './job-handlers';
import { scheduleDueResearch } from './research/radar';
import { scheduleDueBackups, scheduleDueReports } from './scheduler';
import { enqueueWorkflowSynthesisForParent } from './agents/runner-helpers';
import { cleanupNeuralEvents } from './neural';

const g = globalThis as unknown as { __avelWorker?: boolean };

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function claimJob(): Promise<Job | null> {
  const d = await db();
  const res = await d.query<Job>(
    `UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
     WHERE id IN (
       SELECT id FROM jobs WHERE status = 'queued' AND run_after <= now() ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     RETURNING id, workspace_id, kind, payload, status, attempts, max_attempts, run_after`
  );
  return res.rows[0] ?? null;
}

async function completeJob(job: Job): Promise<void> {
  const d = await db();
  await d.query(`UPDATE jobs SET status = 'done', error = NULL, updated_at = now() WHERE id = $1`, [job.id]);
}

async function failJob(job: Job, err: unknown): Promise<void> {
  const d = await db();
  const permanent = err instanceof PermanentJobError;
  const willRetry = !permanent && job.attempts < job.max_attempts;
  const msg = (err instanceof Error ? err.message : String(err)).slice(0, 800);
  if (willRetry) {
    const runAfter = new Date(Date.now() + Math.min(60, 5 * job.attempts) * 1000).toISOString();
    await d.query(`UPDATE jobs SET status = 'queued', error = $1, run_after = $2, updated_at = now() WHERE id = $3`, [msg, runAfter, job.id]);
  } else {
    await d.query(`UPDATE jobs SET status = 'failed', error = $1, updated_at = now() WHERE id = $2`, [msg, job.id]);
  }
}

async function loop(): Promise<void> {
  let lastScheduled = 0;
  let lastReports = 0;
  let lastNeuralCleanup = 0;
  while (true) {
    try {
      if (Date.now() - lastScheduled > 15_000) {
        lastScheduled = Date.now();
        await scheduleDueResearch().catch((e) => console.warn('[worker] schedule error:', e instanceof Error ? e.message.slice(0, 160) : e));
        if (Date.now() - lastReports > 60_000) {
          lastReports = Date.now();
          await scheduleDueReports().catch((e) => console.warn('[worker] report schedule error:', e instanceof Error ? e.message.slice(0, 160) : e));
          await scheduleDueBackups().catch((e) => console.warn('[worker] backup schedule error:', e instanceof Error ? e.message.slice(0, 160) : e));
        }
        if (Date.now() - lastNeuralCleanup > 3_600_000) {
          lastNeuralCleanup = Date.now();
          await cleanupNeuralEvents().catch(() => undefined);
        }
      }
      const job = await claimJob();
      if (!job) {
        await sleep(1200);
        continue;
      }
      const handler = JOB_HANDLERS[job.kind];
      try {
        if (!handler) throw new PermanentJobError(`Unknown job kind: ${job.kind}`);
        await handler(job.payload ?? {});
        await completeJob(job);
        // A finished child agent may unblock a team-review workflow.
        if ((job.kind === 'agent.run' || job.kind === 'agent.resume') && job.payload?.runId) {
          await enqueueWorkflowSynthesisForParent(String(job.payload.runId)).catch(() => undefined);
        }
      } catch (err) {
        console.warn(`[worker] job ${job.kind} failed:`, err instanceof Error ? err.message.slice(0, 240) : err);
        await failJob(job, err);
        if (job.kind === 'agent.run' || job.kind === 'agent.resume') {
          // Even a failed child should let the workflow finish with the remaining reports.
          if (job.payload?.runId) await enqueueWorkflowSynthesisForParent(String(job.payload.runId)).catch(() => undefined);
        }
      }
    } catch (err) {
      console.error('[worker] loop error:', err instanceof Error ? err.message.slice(0, 240) : err);
      await sleep(2500);
    }
  }
}

/** Starts the in-process background worker (agents, research, document indexing). Idempotent. */
export async function startWorker(): Promise<void> {
  if (g.__avelWorker || !workerEnabled()) return;
  g.__avelWorker = true;
  try {
    await db();
    await recoverStaleJobs();
  } catch (err) {
    console.error('[worker] startup error:', err instanceof Error ? err.message : err);
  }
  void loop();
}
