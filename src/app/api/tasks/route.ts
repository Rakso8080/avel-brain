import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, parseQuery, isUuid } from '@/server/http';
import { createTask, listTasks } from '@/server/projects';

export const dynamic = 'force-dynamic';

const qSchema = z.object({
  project_id: z.string().optional(),
  assignee_id: z.string().optional(),
  status: z.enum(['todo', 'in_progress', 'blocked', 'done']).optional(),
  q: z.string().max(120).optional(),
  include_done: z.enum(['1', '0']).optional(),
});

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  const tasks = await listTasks({
    workspaceId: auth.workspace.id,
    projectId: q.project_id && isUuid(q.project_id) ? q.project_id : undefined,
    assigneeId: q.assignee_id && isUuid(q.assignee_id) ? q.assignee_id : undefined,
    status: q.status,
    q: q.q,
    includeDone: q.include_done !== '0',
  });
  return ok({ tasks });
});

const createSchema = z.object({
  project_id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(8000).optional(),
  status: z.enum(['todo', 'in_progress', 'blocked', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  assignee_id: z.string().uuid().nullable().optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, createSchema);
    const task = await createTask({ workspaceId: auth.workspace.id, userId: auth.user.id, actorName: auth.user.name, input: { ...body, source: 'user' } });
    return ok({ task }, 201);
  },
  { role: 'editor' }
);
