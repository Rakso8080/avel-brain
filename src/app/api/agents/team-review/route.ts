import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { startTeamReview } from '@/server/agents/orchestrator';

const schema = z.object({ subject: z.string().trim().min(4, 'Describe what the team should review.').max(1000) });

export const POST = authed(
  async (req, auth) => {
    rateLimit(req, 'team-review', 10, 300);
    const body = await parseBody(req, schema);
    const result = await startTeamReview({ workspaceId: auth.workspace.id, userId: auth.user.id, userName: auth.user.name, subject: body.subject });
    return ok(result, 202);
  },
  { role: 'editor' }
);
