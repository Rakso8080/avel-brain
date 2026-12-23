import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { createDecision, decisionSchema, listDecisions } from '@/server/decisions';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const decisions = await listDecisions(auth.workspace.id, auth.user.id);
  return ok({ decisions });
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, decisionSchema);
    const decision = await createDecision({ workspaceId: auth.workspace.id, userId: auth.user.id, userName: auth.user.name, input: body });
    return ok({ decision }, 201);
  },
  { role: 'editor' }
);
