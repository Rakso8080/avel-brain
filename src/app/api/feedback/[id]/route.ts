import { authed } from '@/server/route';
import { ok, uuidParam, notFound } from '@/server/http';
import { queryOne } from '@/server/db';
import { record } from '@/server/events';

export const dynamic = 'force-dynamic';

/** Delete one customer feedback entry from this workspace. */
export const DELETE = authed(
  async (_req, auth, params) => {
    const id = uuidParam(params.id, 'Feedback');
    const row = await queryOne<{ id: string; customer: string; project_id: string | null }>(
      `SELECT id, customer, project_id FROM customer_feedback WHERE id = $1 AND workspace_id = $2`,
      [id, auth.workspace.id]
    );
    if (!row) throw notFound('Feedback not found.');
    await queryOne(`DELETE FROM customer_feedback WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'feedback.deleted',
      entityType: row.project_id ? 'project' : null,
      entityId: row.project_id,
      summary: `Customer feedback from ${row.customer} deleted`,
      meta: row.project_id ? { project_id: row.project_id } : undefined,
    });
    return ok({ ok: true });
  },
  { role: 'editor' }
);
