import { authed } from '@/server/route';
import { ok, uuidParam, notFound, ApiError } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { logActivity } from '@/server/events';

const TERMINAL = ['completed', 'failed', 'cancelled', 'stopped'];

export const POST = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Run');
    const run = await queryOne<any>(`SELECT * FROM agent_runs WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    if (!run) throw notFound('Run not found.');
    if (TERMINAL.includes(run.status)) throw new ApiError(409, 'This run has already finished.', 'already_done');
    const d = await db();
    await d.query(`UPDATE agent_runs SET status = 'cancelled', finished_at = now(), error = $1, state = NULL WHERE id = $2`, [`Cancelled by ${auth.user.name}`, id]);
    await d.query(`UPDATE approvals SET status = 'rejected', decided_by = $1, decided_at = now(), decision_note = 'Run cancelled' WHERE agent_run_id = $2 AND status = 'pending'`, [auth.user.id, id]);
    if (run.trigger === 'workflow' && !run.agent_id) {
      await d.query(`UPDATE agent_runs SET status = 'cancelled', finished_at = now(), error = 'Parent workflow cancelled', state = NULL WHERE parent_run_id = $1 AND id <> $1 AND status IN ('queued','waiting_approval')`, [id]);
    }
    await logActivity({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'agent.cancelled', entityType: 'agent_run', entityId: id, summary: `Run cancelled: ${String(run.task).slice(0, 80)}` });
    return ok({ ok: true });
  },
  { role: 'editor' }
);
