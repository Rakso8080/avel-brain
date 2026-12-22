import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { deleteTopic, updateTopic } from '@/server/research/radar';

const schema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  prompt: z.string().max(1000).optional(),
  schedule: z.enum(['manual', 'daily', 'weekly']).optional(),
  enabled: z.boolean().optional(),
});

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Topic');
    const body = await parseBody(req, schema);
    const topic = await updateTopic(auth.workspace.id, id, body);
    return ok({ topic });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Topic');
    await deleteTopic(auth.workspace.id, id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
