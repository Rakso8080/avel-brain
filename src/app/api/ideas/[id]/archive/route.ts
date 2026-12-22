import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { setIdeaArchived } from '@/server/ideas/service';

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Idea');
    const body = await parseBody(req, z.object({ archived: z.boolean() }));
    const idea = await setIdeaArchived(auth.workspace.id, auth.user.id, id, body.archived);
    return ok({ idea });
  },
  { role: 'editor' }
);
