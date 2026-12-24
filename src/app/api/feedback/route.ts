import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, parseQuery, isUuid, notFound } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { record } from '@/server/events';

export const dynamic = 'force-dynamic';

const qSchema = z.object({
  project_id: z.string().optional(),
  idea_id: z.string().optional(),
});

const createSchema = z.object({
  project_id: z.string().uuid().nullable().optional(),
  idea_id: z.string().uuid().nullable().optional(),
  customer: z.string().trim().min(1).max(160).optional(),
  channel: z.enum(['note', 'email', 'call', 'interview', 'survey', 'other']).optional(),
  content: z.string().trim().min(1).max(4000),
  rating: z.number().int().min(1).max(5).nullable().optional(),
});

const SELECT = `SELECT f.id, f.project_id, f.idea_id, f.customer, f.channel, f.content, f.rating, f.created_by, f.created_at,
                       f.updated_at, u.name AS created_by_name, p.name AS project_name, i.name AS idea_name
                FROM customer_feedback f
                LEFT JOIN users u ON u.id = f.created_by
                LEFT JOIN projects p ON p.id = f.project_id
                LEFT JOIN ideas i ON i.id = f.idea_id`;

/** List customer feedback for the workspace, optionally filtered by project or idea. */
export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  const params: unknown[] = [auth.workspace.id];
  let where = `f.workspace_id = $1`;
  if (q.project_id && isUuid(q.project_id)) {
    params.push(q.project_id);
    where += ` AND f.project_id = $${params.length}`;
  }
  if (q.idea_id && isUuid(q.idea_id)) {
    params.push(q.idea_id);
    where += ` AND f.idea_id = $${params.length}`;
  }
  const feedback = await query(`${SELECT} WHERE ${where} ORDER BY f.created_at DESC LIMIT 200`, params);
  return ok({ feedback });
});

/** Add one piece of customer feedback and link it to a project or an idea. */
export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, createSchema);
    const wsId = auth.workspace.id;
    if (body.project_id) {
      const project = await queryOne(`SELECT 1 FROM projects WHERE id = $1 AND workspace_id = $2`, [body.project_id, wsId]);
      if (!project) throw notFound('Project not found.');
    }
    if (body.idea_id) {
      const idea = await queryOne(`SELECT 1 FROM ideas WHERE id = $1 AND workspace_id = $2`, [body.idea_id, wsId]);
      if (!idea) throw notFound('Idea not found.');
    }
    const customer = (body.customer || 'Customer').trim() || 'Customer';
    const channel = body.channel || 'note';
    const content = body.content.trim();
    const row = await queryOne<any>(
      `INSERT INTO customer_feedback (workspace_id, project_id, idea_id, customer, channel, content, rating, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, project_id, idea_id, customer, channel, content, rating, created_by, created_at, updated_at`,
      [wsId, body.project_id ?? null, body.idea_id ?? null, customer, channel, content, body.rating ?? null, auth.user.id]
    );
    await record({
      workspaceId: wsId,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'feedback.created',
      entityType: body.project_id ? 'project' : body.idea_id ? 'idea' : null,
      entityId: body.project_id ?? body.idea_id ?? null,
      summary: `Customer feedback from ${customer} (${channel})`,
      meta: body.project_id ? { project_id: body.project_id } : undefined,
    });
    return ok({ feedback: row }, 201);
  },
  { role: 'editor' }
);
