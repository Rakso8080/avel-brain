import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseQuery } from '@/server/http';
import { query } from '@/server/db';

export const dynamic = 'force-dynamic';

const qSchema = z.object({ q: z.string().trim().min(2).max(120) });

export const GET = authed(async (req, auth) => {
  const { q } = parseQuery(req, qSchema);
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const wsId = auth.workspace.id;
  const uid = auth.user.id;
  const [ideas, projects, documents, memories, tasks] = await Promise.all([
    query<any>(`SELECT id, name, status, category FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2) AND (name ILIKE $3 OR description ILIKE $3) ORDER BY updated_at DESC LIMIT 6`, [wsId, uid, like]),
    query<any>(`SELECT id, name, status FROM projects WHERE workspace_id = $1 AND archived_at IS NULL AND (name ILIKE $2 OR description ILIKE $2) ORDER BY updated_at DESC LIMIT 5`, [wsId, like]),
    query<any>(`SELECT id, name, folder, status FROM documents WHERE workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2) AND (name ILIKE $3 OR summary ILIKE $3) ORDER BY created_at DESC LIMIT 5`, [wsId, uid, like]),
    query<any>(`SELECT id, title, category FROM memories WHERE workspace_id = $1 AND deleted_at IS NULL AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2) AND (title ILIKE $3 OR content ILIKE $3) ORDER BY updated_at DESC LIMIT 5`, [wsId, uid, like]),
    query<any>(`SELECT t.id, t.title, t.status, t.project_id FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.workspace_id = $1 AND p.archived_at IS NULL AND t.title ILIKE $2 ORDER BY t.created_at DESC LIMIT 5`, [wsId, like]),
  ]);
  return ok({ ideas, projects, documents, memories, tasks });
});
