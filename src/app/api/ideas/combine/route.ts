import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { combineIdeas } from '@/server/ideas/analysis';

export const maxDuration = 120;

const schema = z.object({ idea_ids: z.array(z.string().uuid()).min(2).max(5) });

export const POST = authed(
  async (req, auth) => {
    rateLimit(req, 'idea-ai', 20, 300);
    const { idea_ids } = await parseBody(req, schema);
    const result = await combineIdeas(auth.workspace.id, auth.user.id, idea_ids);
    return ok(result);
  },
  { role: 'editor' }
);
