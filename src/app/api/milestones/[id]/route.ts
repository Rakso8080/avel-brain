import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { deleteMilestone, updateMilestone } from '@/server/projects';

const schema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  status: z.enum(['open', 'done']).optional(),
});

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Milestone');
    const body = await parseBody(req, schema);
    const milestone = await updateMilestone(auth.workspace.id, auth.user.id, id, body);
    return ok({ milestone });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Milestone');
    await deleteMilestone(auth.workspace.id, auth.user.id, id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
