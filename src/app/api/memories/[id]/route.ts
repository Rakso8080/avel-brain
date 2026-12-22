import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, notFound } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { getVisibleMemory, memoryVersions, updateMemory } from '@/server/brain/memory';
import { MEMORY_CATEGORIES } from '@/lib/types';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Memory');
  const memory = await getVisibleMemory(auth.workspace.id, auth.user.id, id, { includeDeleted: true, includeArchived: true });
  if (!memory) throw notFound('Memory not found.');
  const versions = await memoryVersions(auth.workspace.id, auth.user.id, id);
  const links = await query<any>(
    `SELECT l.id, l.relation, l.created_at, l.from_memory_id, l.to_memory_id,
            CASE WHEN l.from_memory_id = $2 THEN l.to_memory_id ELSE l.from_memory_id END AS other_id,
            CASE WHEN l.from_memory_id = $2 THEN b.title ELSE a.title END AS other_title
     FROM memory_links l JOIN memories a ON a.id = l.from_memory_id JOIN memories b ON b.id = l.to_memory_id
     WHERE l.workspace_id = $1 AND (l.from_memory_id = $2 OR l.to_memory_id = $2)
       AND (a.visibility = 'workspace' OR a.owner_id = $3) AND (b.visibility = 'workspace' OR b.owner_id = $3)
       AND a.deleted_at IS NULL AND b.deleted_at IS NULL`,
    [auth.workspace.id, id, auth.user.id]
  );
  return ok({ memory, versions, links });
});

const patchSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  content: z.string().trim().min(3).max(20000).optional(),
  category: z.enum(MEMORY_CATEGORIES).optional(),
  importance: z.number().int().min(1).max(5).optional(),
  visibility: z.enum(['workspace', 'private']).optional(),
});

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Memory');
    const body = await parseBody(req, patchSchema);
    const memory = await updateMemory({ workspaceId: auth.workspace.id, userId: auth.user.id, id, ...body, actorName: auth.user.name });
    return ok({ memory });
  },
  { role: 'editor' }
);
