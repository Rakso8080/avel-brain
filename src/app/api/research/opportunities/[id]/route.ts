import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { setOpportunityStatus } from '@/server/research/radar';

const schema = z.object({ status: z.enum(['new', 'saved', 'dismissed']) });

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Opportunity');
    const body = await parseBody(req, schema);
    await setOpportunityStatus(auth.workspace.id, auth.user.id, id, body.status);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
