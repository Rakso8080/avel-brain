import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, ApiError } from '@/server/http';
import { queryOne } from '@/server/db';
import { deleteProject, getProject, updateProject } from '@/server/projects';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  description: z.string().max(8000).optional(),
  status: z.enum(['active', 'paused', 'completed', 'archived']).optional(),
  owner_id: z.string().uuid().nullable().optional(),
  budget: z.number().min(0).max(1e12).nullable().optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  archived: z.boolean().optional(),
});

export const GET = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Project');
  return ok(await getProject(auth.workspace.id, id));
});

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Project');
    const body = await parseBody(req, patchSchema);
    if (body.owner_id) {
      const m = await queryOne(`SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2`, [auth.workspace.id, body.owner_id]);
      if (!m) throw new ApiError(422, 'The owner must be a member of this workspace.');
    }
    const { archived, ...patch } = body;
    let project: any;
    if (Object.keys(patch).length) project = await updateProject(auth.workspace.id, auth.user.id, id, patch, auth.user.name);
    if (archived !== undefined) {
      const { archiveProject } = await import('@/server/projects');
      project = await archiveProject(auth.workspace.id, auth.user.id, id, archived);
    }
    return ok({ project });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Project');
    await deleteProject(auth.workspace.id, auth.user.id, id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
