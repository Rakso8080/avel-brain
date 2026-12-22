import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { IDEA_STATUSES } from '@/lib/types';
import {
  deleteIdea,
  findSimilarIdeas,
  getVisibleIdea,
  ideaLinksFor,
  requireVisibleIdea,
  updateIdea,
} from '@/server/ideas/service';
import { listComments } from '@/server/projects';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().max(20000).optional(),
  category: z.string().max(80).optional(),
  status: z.enum(IDEA_STATUSES).optional(),
  target_audience: z.string().max(4000).nullable().optional(),
  problem: z.string().max(4000).nullable().optional(),
  solution: z.string().max(4000).nullable().optional(),
  business_model: z.string().max(2000).nullable().optional(),
  revenue_potential: z.string().max(2000).nullable().optional(),
  startup_cost_estimate: z.string().max(2000).nullable().optional(),
  competition: z.string().max(2000).nullable().optional(),
  risks: z.string().max(2000).nullable().optional(),
  difficulty: z.number().int().min(1).max(5).nullable().optional(),
  visibility: z.enum(['workspace', 'private']).optional(),
  version_note: z.string().max(200).optional(),
});

export const GET = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Idea');
  const idea = await requireVisibleIdea(auth.workspace.id, auth.user.id, id);
  const similar = await findSimilarIdeas(auth.workspace.id, auth.user.id, id);
  const links = await ideaLinksFor(auth.workspace.id, auth.user.id, id);
  const comments = await listComments(auth.workspace.id, 'idea', id);
  const documents = await query<any>(
    `SELECT id, name, folder, status, summary, size, created_at FROM documents WHERE workspace_id = $1 AND idea_id = $2 AND (visibility = 'workspace' OR owner_id = $3) ORDER BY created_at DESC`,
    [auth.workspace.id, id, auth.user.id]
  );
  const project = await queryOne<any>(`SELECT id, name, status FROM projects WHERE workspace_id = $1 AND idea_id = $2 AND archived_at IS NULL LIMIT 1`, [auth.workspace.id, id]);
  const versionsCount = (await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM idea_versions WHERE idea_id = $1`, [id]))?.n ?? 0;
  return ok({ idea, similar, links, comments, documents, project, versions_count: versionsCount });
});

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Idea');
    const body = await parseBody(req, patchSchema);
    const { version_note, ...patch } = body;
    await requireVisibleIdea(auth.workspace.id, auth.user.id, id);
    const idea = await updateIdea({ workspaceId: auth.workspace.id, userId: auth.user.id, actorName: auth.user.name, id, patch, versionNote: version_note });
    return ok({ idea });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Idea');
    const idea = await getVisibleIdea(auth.workspace.id, auth.user.id, id);
    if (!idea) return ok({ ok: false }, 404);
    await deleteIdea(auth.workspace.id, auth.user.id, id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
