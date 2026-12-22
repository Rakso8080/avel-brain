import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { analyzeIdea } from '@/server/ideas/analysis';

export const maxDuration = 120;

const schema = z.object({ depth: z.enum(['quick', 'deep']).default('quick') });

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    rateLimit(req, 'idea-analyze', 14, 300);
    const id = uuidParam(params.id, 'Idea');
    const body = await parseBody(req, schema);
    const result = await analyzeIdea({ workspaceId: auth.workspace.id, userId: auth.user.id, ideaId: id, depth: body.depth });
    return ok({ analysis: result.analysis, idea: result.idea });
  },
  { role: 'editor' }
);
