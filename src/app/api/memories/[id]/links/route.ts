import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, ApiError, notFound } from '@/server/http';
import { getVisibleMemory, linkMemories } from '@/server/brain/memory';

const schema = z.object({ to_memory_id: z.string().uuid(), relation: z.string().max(40).optional() });

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Memory');
    const body = await parseBody(req, schema);
    if (body.to_memory_id === id) throw new ApiError(422, 'A memory cannot be linked to itself.');
    const from = await getVisibleMemory(auth.workspace.id, auth.user.id, id);
    const to = await getVisibleMemory(auth.workspace.id, auth.user.id, body.to_memory_id);
    if (!from || !to) throw notFound('Memory not found.');
    await linkMemories(auth.workspace.id, id, to.id, body.relation || 'related');
    await linkMemories(auth.workspace.id, to.id, id, body.relation || 'related');
    return ok({ ok: true }, 201);
  },
  { role: 'editor' }
);
