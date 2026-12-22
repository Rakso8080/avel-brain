import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { saveCombination } from '@/server/ideas/analysis';

const schema = z.object({
  idea_ids: z.array(z.string().uuid()).min(1).max(5),
  combination: z.object({
    name: z.string().trim().min(2).max(160),
    description: z.string().max(10000).default(''),
    problem: z.string().max(4000).optional().default(''),
    solution: z.string().max(4000).optional().default(''),
    target_audience: z.string().max(2000).optional().default(''),
    business_model: z.string().max(2000).optional().default(''),
    category: z.string().max(80).optional().default(''),
    synergy: z.string().max(3000).optional().default(''),
    risks: z.array(z.string()).max(10).optional().default([]),
    next_step: z.string().max(1000).optional().default(''),
  }),
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, schema);
    const idea = await saveCombination({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      actorName: 'Business Brain',
      combination: body.combination,
      sourceIdeaIds: body.idea_ids,
    });
    return ok({ idea }, 201);
  },
  { role: 'editor' }
);
