import { authed } from '@/server/route';
import { ok, uuidParam } from '@/server/http';
import { removeIdeaLink } from '@/server/ideas/service';

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const linkId = uuidParam(params.id, 'Link');
    await removeIdeaLink(auth.workspace.id, linkId);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
