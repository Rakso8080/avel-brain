import { authed } from '@/server/route';
import { ok, uuidParam } from '@/server/http';
import { ideaVersions } from '@/server/ideas/service';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Idea');
  const versions = await ideaVersions(auth.workspace.id, auth.user.id, id);
  return ok({ versions });
});
