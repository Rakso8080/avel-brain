import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { query, queryOne } from '@/server/db';
import { completeJson } from '@/server/ai/router';

export const maxDuration = 120;

const schema = z.object({ goal: z.string().max(2000).optional() });

const planSchema = z.object({
  summary: z.string().catch('').default(''),
  tasks: z
    .array(
      z.object({
        title: z.string().catch('').default(''),
        description: z.string().catch('').default(''),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).catch('medium'),
        due_in_days: z.number().min(0).max(365).nullable().catch(null),
      })
    )
    .max(14)
    .default([]),
  milestones: z
    .array(z.object({ title: z.string().catch('').default(''), due_in_days: z.number().min(1).max(365).nullable().catch(null) }))
    .max(5)
    .default([]),
});

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    rateLimit(req, 'project-plan', 15, 300);
    const id = uuidParam(params.id, 'Project');
    const { goal } = await parseBody(req, schema);
    const project = await queryOne<any>(`SELECT * FROM projects WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    if (!project) return ok({ error: 'Project not found.' }, 404);
    const idea = project.idea_id ? await queryOne<any>(`SELECT name, description, problem, solution, target_audience, business_model, risks FROM ideas WHERE id = $1`, [project.idea_id]) : null;
    const existing = await query<any>(`SELECT title, status FROM tasks WHERE project_id = $1 AND status <> 'done' ORDER BY created_at LIMIT 20`, [id]);
    const today = new Date().toISOString().slice(0, 10);
    const system = `You are a pragmatic delivery lead. Propose an executable project plan as JSON only. Never invent facts about the business. Every task must be concrete, small (under one day) and start with a verb. Create 5-10 tasks and 2-4 milestones with realistic due offsets in days from today.
JSON shape: {"summary": string, "tasks": [{"title": string, "description": string, "priority": "low"|"medium"|"high"|"urgent", "due_in_days": number|null}], "milestones": [{"title": string, "due_in_days": number|null}]}`;
    const user = `Today: ${today}\nProject: ${project.name}\nDescription: ${project.description || '(none)'}\nTarget date: ${project.target_date || '(none)'}\n${idea ? `Related idea: ${idea.name} — ${idea.description || ''}\nProblem: ${idea.problem || ''}\nSolution: ${idea.solution || ''}\nBusiness model: ${idea.business_model || ''}` : ''}\n${goal ? `Specific goal for this plan: ${goal}` : ''}\n\nExisting open tasks (do not duplicate):\n${existing.length ? existing.map((t) => `- ${t.title}`).join('\n') : '(none)'}`;
    const { data, model } = await completeJson(auth.workspace.id, 'reasoning', { system, user, schema: planSchema, source: 'project.plan', temperature: 0.4 });
    return ok({ plan: data, model });
  },
  { role: 'editor' }
);
