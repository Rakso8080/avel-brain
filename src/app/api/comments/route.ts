import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, parseQuery, uuidParam, notFound, isUuid } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { addComment, listComments } from '@/server/projects';
import { getVisibleIdea } from '@/server/ideas/service';

export const dynamic = 'force-dynamic';

const qSchema = z.object({ entity_type: z.enum(['project', 'task', 'idea', 'document']), entity_id: z.string() });
const postSchema = z.object({ entity_type: z.enum(['project', 'task', 'idea', 'document']), entity_id: z.string(), body: z.string().trim().min(1).max(4000) });

async function assertCanSee(workspaceId: string, userId: string, entityType: string, entityId: string, role: string): Promise<void> {
  if (!isUuid(entityId)) throw notFound('Item not found.');
  if (entityType === 'idea') {
    if (!(await getVisibleIdea(workspaceId, userId, entityId))) throw notFound('Idea not found.');
    return;
  }
  if (entityType === 'document') {
    const doc = await queryOne(`SELECT 1 FROM documents WHERE id = $1 AND workspace_id = $2 AND (visibility = 'workspace' OR owner_id = $3)`, [entityId, workspaceId, userId]);
    if (!doc) throw notFound('Document not found.');
    return;
  }
  if (entityType === 'project') {
    const p = await queryOne(`SELECT 1 FROM projects WHERE id = $1 AND workspace_id = $2`, [entityId, workspaceId]);
    if (!p) throw notFound('Project not found.');
    if (role === 'viewer') return;
    return;
  }
  const t = await queryOne(`SELECT 1 FROM tasks WHERE id = $1 AND workspace_id = $2`, [entityId, workspaceId]);
  if (!t) throw notFound('Task not found.');
}

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  await assertCanSee(auth.workspace.id, auth.user.id, q.entity_type, q.entity_id, auth.role);
  const comments = await listComments(auth.workspace.id, q.entity_type, q.entity_id);
  return ok({ comments });
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, postSchema);
    await assertCanSee(auth.workspace.id, auth.user.id, body.entity_type, body.entity_id, auth.role);
    const comment = await addComment(auth.workspace.id, auth.user.id, auth.user.name, body.entity_type, body.entity_id, body.body);
    return ok({ comment }, 201);
  },
  { role: 'editor' }
);
