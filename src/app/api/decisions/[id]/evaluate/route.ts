import { authed } from '@/server/route';
import { ok, uuidParam } from '@/server/http';
import { evaluateDecision } from '@/server/decisions';

export const dynamic = 'force-dynamic';

export const POST = authed(
  async (_req, auth, params) => {
    const id = uuidParam(params.id, 'Decision');
    const decision = await evaluateDecision({ workspaceId: auth.workspace.id, id, userId: auth.user.id, userName: auth.user.name });
    return ok({ decision });
  },
  { role: 'editor' }
);
