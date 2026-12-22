import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { findIdeaDuplicates } from '@/server/ideas/service';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  return ok(await findIdeaDuplicates(auth.workspace.id, auth.user.id));
});
