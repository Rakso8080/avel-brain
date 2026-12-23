import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { createLaunch, createLaunchSchema, listLaunches } from '@/server/launch/service';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const launches = await listLaunches(auth.workspace.id);
  return ok({ launches });
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, createLaunchSchema);
    const detail = await createLaunch({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      userName: auth.user.name,
      defaultCurrency: auth.workspace.currency,
      input: body,
    });
    return ok(detail, 201);
  },
  { role: 'editor' }
);
