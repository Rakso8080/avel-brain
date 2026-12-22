import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, parseQuery } from '@/server/http';
import { createIdea, listIdeas } from '@/server/ideas/service';
import { IDEA_STATUSES } from '@/lib/types';

export const dynamic = 'force-dynamic';

const listSchema = z.object({
  status: z.enum(IDEA_STATUSES).optional(),
  category: z.string().max(80).optional(),
  q: z.string().max(120).optional(),
  archived: z.enum(['1', '0']).optional(),
});

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, listSchema);
  const ideas = await listIdeas({
    workspaceId: auth.workspace.id,
    userId: auth.user.id,
    status: q.status,
    category: q.category,
    q: q.q,
    includeArchived: q.archived === '1',
    limit: 300,
  });
  return ok({ ideas });
});

const ideaCreateSchema = z.object({
  name: z.string().trim().min(2, 'Give the idea a name (at least 2 characters).').max(160),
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
  source: z.enum(['manual', 'voice', 'document', 'link', 'image', 'ai', 'research']).optional(),
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, ideaCreateSchema);
    const idea = await createIdea({ workspaceId: auth.workspace.id, userId: auth.user.id, actorName: auth.user.name, input: body });
    return ok({ idea }, 201);
  },
  { role: 'editor' }
);
