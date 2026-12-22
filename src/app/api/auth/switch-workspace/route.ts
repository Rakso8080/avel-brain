import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, forbidden } from '@/server/http';
import { setActiveWorkspace } from '@/server/auth';

const schema = z.object({ workspace_id: z.string().uuid() });

export const POST = authed(async (req, auth) => {
  const { workspace_id } = await parseBody(req, schema);
  if (!auth.workspaces.some((w) => w.id === workspace_id)) throw forbidden('You are not a member of that workspace.');
  await setActiveWorkspace(auth.sessionId, workspace_id);
  return ok({ ok: true });
});
