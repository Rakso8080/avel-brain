import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError, isUuid } from '@/server/http';
import { createProject, listProjects } from '@/server/projects';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const projects = await listProjects(auth.workspace.id);
  return ok({ projects });
});

const projectCreateSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().max(8000).optional(),
  idea_id: z.string().uuid().nullable().optional(),
  status: z.enum(['active', 'paused', 'completed', 'archived']).optional(),
  owner_id: z.string().uuid().nullable().optional(),
  budget: z.number().min(0).max(1e12).nullable().optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, projectCreateSchema);
    if (body.owner_id) {
      if (!isUuid(body.owner_id)) throw new ApiError(422, 'Invalid owner.');
      const { queryOne } = await import('@/server/db');
      const m = await queryOne(`SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2`, [auth.workspace.id, body.owner_id]);
      if (!m) throw new ApiError(422, 'The owner must be a member of this workspace.');
    }
    const project = await createProject({ workspaceId: auth.workspace.id, userId: auth.user.id, actorName: auth.user.name, input: body });
    return ok({ project }, 201);
  },
  { role: 'editor' }
);
