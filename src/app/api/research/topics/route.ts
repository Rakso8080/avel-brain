import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { createTopic } from '@/server/research/radar';

const schema = z.object({
  name: z.string().trim().min(2).max(160),
  prompt: z.string().max(1000).optional(),
  schedule: z.enum(['manual', 'daily', 'weekly']).optional(),
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, schema);
    const topic = await createTopic({ workspaceId: auth.workspace.id, userId: auth.user.id, ...body });
    return ok({ topic }, 201);
  },
  { role: 'editor' }
);
