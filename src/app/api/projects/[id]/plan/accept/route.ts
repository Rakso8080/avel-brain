import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { queryOne } from '@/server/db';
import { createMilestone, createTask } from '@/server/projects';
import { record } from '@/server/events';

const schema = z.object({
  tasks: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(180),
        description: z.string().max(4000).optional(),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
        due_in_days: z.number().min(0).max(365).nullable().optional(),
      })
    )
    .max(14)
    .default([]),
  milestones: z
    .array(z.object({ title: z.string().trim().min(2).max(180), due_in_days: z.number().min(1).max(365).nullable().optional() }))
    .max(5)
    .default([]),
});

function dateFromOffset(days: number | null | undefined): string | null {
  if (days == null) return null;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + Math.round(days));
  return d.toISOString().slice(0, 10);
}

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    const projectId = uuidParam(params.id, 'Project');
    const body = await parseBody(req, schema);
    const project = await queryOne(`SELECT id FROM projects WHERE id = $1 AND workspace_id = $2`, [projectId, auth.workspace.id]);
    if (!project) return ok({ error: 'Project not found.' }, 404);
    let tasksCreated = 0;
    let milestonesCreated = 0;
    for (const t of body.tasks) {
      await createTask({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        actorName: auth.user.name,
        input: { project_id: projectId, title: t.title, description: t.description, priority: t.priority, due_date: dateFromOffset(t.due_in_days), source: 'ai' },
      });
      tasksCreated += 1;
    }
    for (const m of body.milestones) {
      await createMilestone(auth.workspace.id, auth.user.id, projectId, { title: m.title, due_date: dateFromOffset(m.due_in_days) });
      milestonesCreated += 1;
    }
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'project.plan_accepted',
      entityType: 'project',
      entityId: projectId,
      summary: `Accepted AI plan: ${tasksCreated} task(s), ${milestonesCreated} milestone(s) added`,
      meta: { project_id: projectId },
    });
    return ok({ ok: true, tasks_created: tasksCreated, milestones_created: milestonesCreated }, 201);
  },
  { role: 'editor' }
);
