import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { askLaunchAssistant } from '@/server/launch/documents';

export const dynamic = 'force-dynamic';

const schema = z.object({
  message: z.string().trim().min(1).max(4000),
  history: z
    .array(z.object({ role: z.string().max(20), content: z.string().max(8000) }))
    .max(20)
    .optional(),
  stage: z.number().int().min(1).max(10).optional(),
});

export const POST = authed(async (req, auth, params) => {
  const launchId = uuidParam(params.id, 'Launch project');
  const body = await parseBody(req, schema);
  const answer = await askLaunchAssistant({
    workspaceId: auth.workspace.id,
    launchId,
    userId: auth.user.id,
    message: body.message,
    history: body.history,
    stage: body.stage,
  });
  return ok(answer);
});
