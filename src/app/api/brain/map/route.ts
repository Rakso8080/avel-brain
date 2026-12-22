import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { brainMap } from '@/server/brain/map';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  return ok(await brainMap(auth.workspace.id, auth.user.id));
});
