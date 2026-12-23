import { authed } from '@/server/route';
import { ok, uuidParam } from '@/server/http';
import { startLegalResearch } from '@/server/launch/legal';

export const dynamic = 'force-dynamic';

export const POST = authed(
  async (_req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const run = await startLegalResearch({ workspaceId: auth.workspace.id, launchId, userId: auth.user.id, userName: auth.user.name });
    return ok({ run }, 202);
  },
  { role: 'editor' }
);
