import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { getAuth } from '@/server/auth';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  return ok({
    user: auth.user,
    workspace: auth.workspace,
    role: auth.role,
    workspaces: auth.workspaces,
  });
});
