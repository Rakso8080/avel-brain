import { authed } from '@/server/route';
import { ok, notFound } from '@/server/http';
import { db, queryOne } from '@/server/db';

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const invite = await queryOne<{ id: string; email: string; accepted_at: string | null }>(`SELECT id, email, accepted_at FROM invites WHERE id = $1 AND workspace_id = $2`, [params.id, auth.workspace.id]);
    if (!invite) throw notFound('Invitation not found.');
    if (invite.accepted_at) throw notFound('This invitation was already accepted.');
    const d = await db();
    await d.query(`DELETE FROM invites WHERE id = $1 AND workspace_id = $2`, [params.id, auth.workspace.id]);
    return ok({ ok: true });
  },
  { role: 'admin' }
);
