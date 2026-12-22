import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, notFound, forbidden, ApiError } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { record } from '@/server/events';

const patchSchema = z.object({ role: z.enum(['admin', 'editor', 'viewer']) });

export const PATCH = authed(
  async (req, auth, params: { userId: string }) => {
    const body = await parseBody(req, patchSchema);
    const target = await queryOne<{ user_id: string; role: string; name: string }>(
      `SELECT m.user_id, m.role, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND m.user_id = $2`,
      [auth.workspace.id, params.userId]
    );
    if (!target) throw notFound('Member not found.');
    if (target.role === 'owner') throw forbidden("The workspace owner's role cannot be changed.");
    if (auth.role !== 'owner' && (target.role === 'admin' || body.role === 'admin')) {
      throw forbidden('Only the workspace owner can promote or change administrators.');
    }
    const d = await db();
    await d.query(`UPDATE memberships SET role = $1 WHERE workspace_id = $2 AND user_id = $3`, [body.role, auth.workspace.id, params.userId]);
    await record({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'member.role_changed', entityType: 'user', entityId: params.userId, summary: `${target.name} is now ${body.role}` });
    return ok({ ok: true });
  },
  { role: 'admin' }
);

export const DELETE = authed(
  async (_req, auth, params: { userId: string }) => {
    const target = await queryOne<{ user_id: string; role: string; name: string }>(
      `SELECT m.user_id, m.role, u.name FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND m.user_id = $2`,
      [auth.workspace.id, params.userId]
    );
    if (!target) throw notFound('Member not found.');
    if (target.role === 'owner') throw forbidden('The workspace owner cannot be removed.');
    if (auth.role !== 'owner' && target.role === 'admin') throw forbidden('Only the workspace owner can remove an administrator.');
    if (target.user_id !== auth.user.id && auth.workspace.kind === 'personal') throw new ApiError(422, 'Personal workspaces have only one member.');
    const d = await db();
    await d.query(`DELETE FROM memberships WHERE workspace_id = $1 AND user_id = $2`, [auth.workspace.id, params.userId]);
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'member.removed',
      entityType: 'user',
      entityId: params.userId,
      summary: target.user_id === auth.user.id ? `${target.name} left the workspace` : `${target.name} was removed from the workspace`,
    });
    return ok({ ok: true, left: target.user_id === auth.user.id });
  },
  { role: 'admin' }
);
