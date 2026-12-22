import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { getConversationMessages } from '@/server/brain/chat';

export const dynamic = 'force-dynamic';

async function requireOwn(workspaceId: string, userId: string, id: string) {
  const conv = await queryOne<{ id: string; title: string }>(`SELECT id, title FROM conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3`, [id, workspaceId, userId]);
  if (!conv) return null;
  return conv;
}

export const GET = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Conversation');
  return ok(await getConversationMessages(auth.workspace.id, auth.user.id, id));
});

export const PATCH = authed(async (req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Conversation');
  const body = await parseBody(req, z.object({ title: z.string().trim().min(1).max(120) }));
  if (!(await requireOwn(auth.workspace.id, auth.user.id, id))) return ok({ error: 'Conversation not found.' }, 404);
  const d = await db();
  await d.query(`UPDATE conversations SET title = $1, updated_at = now() WHERE id = $2 AND workspace_id = $3 AND user_id = $4`, [body.title, id, auth.workspace.id, auth.user.id]);
  return ok({ ok: true });
});

export const DELETE = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Conversation');
  if (!(await requireOwn(auth.workspace.id, auth.user.id, id))) return ok({ error: 'Conversation not found.' }, 404);
  const d = await db();
  await d.query(`DELETE FROM conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3`, [id, auth.workspace.id, auth.user.id]);
  return ok({ ok: true });
});
