import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { startResearchRun } from '@/server/research/radar';

const schema = z.object({
  topic_id: z.string().uuid().optional(),
  query: z.string().trim().max(600).optional(),
});

export const POST = authed(
  async (req, auth) => {
    rateLimit(req, 'research-run', 15, 300);
    const body = await parseBody(req, schema);
    const run = await startResearchRun({ workspaceId: auth.workspace.id, userId: auth.user.id, topicId: body.topic_id ?? null, query: body.query });
    return ok({ run }, 202);
  },
  { role: 'editor' }
);
