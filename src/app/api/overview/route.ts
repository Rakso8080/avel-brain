import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { getWorkspaceOverview } from '@/server/workspace';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const overview = await getWorkspaceOverview(auth.workspace.id, auth.user.id);
  return ok({
    ...overview,
    briefing: overview.settings?.briefing ?? null,
    halted: !!overview.settings?.halt_agents,
    halt_reason: overview.settings?.halt_reason ?? null,
    user: { id: auth.user.id, name: auth.user.name },
    role: auth.role,
  });
});
