import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { getBusinessTwin } from '@/server/twin';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const twin = await getBusinessTwin(auth.workspace.id, auth.user.id, auth.role);
  return ok(twin);
});
