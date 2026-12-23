import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { addLaunchTask, deleteLaunchTask, updateLaunchTask } from '@/server/launch/service';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  stage: z.number().int().min(1).max(10).optional(),
  title: z.string().trim().min(2).max(300),
  detail: z.string().max(2000).optional(),
  required: z.boolean().optional(),
});

const updateSchema = z.object({
  task_id: z.string().uuid(),
  title: z.string().trim().min(1).max(300).optional(),
  detail: z.string().max(2000).optional(),
  evidence: z.string().max(4000).optional(),
  required: z.boolean().optional(),
  status: z.enum(['todo', 'in_progress', 'blocked', 'done']).optional(),
});

const deleteSchema = z.object({ task_id: z.string().uuid() });

export const POST = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, createSchema);
    const task = await addLaunchTask({ workspaceId: auth.workspace.id, launchId, input: body });
    return ok({ task }, 201);
  },
  { role: 'editor' }
);

export const PATCH = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, updateSchema);
    const { task_id, ...patch } = body;
    const task = await updateLaunchTask({ workspaceId: auth.workspace.id, launchId, taskId: task_id, userId: auth.user.id, userName: auth.user.name, patch });
    return ok({ task });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, deleteSchema);
    await deleteLaunchTask(auth.workspace.id, launchId, body.task_id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
