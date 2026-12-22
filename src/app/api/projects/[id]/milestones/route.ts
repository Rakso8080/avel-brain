import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { createMilestone } from '@/server/projects';

const schema = z.object({
  title: z.string().trim().min(1).max(180),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    const projectId = uuidParam(params.id, 'Project');
    const body = await parseBody(req, schema);
    const milestone = await createMilestone(auth.workspace.id, auth.user.id, projectId, body);
    return ok({ milestone }, 201);
  },
  { role: 'editor' }
);
