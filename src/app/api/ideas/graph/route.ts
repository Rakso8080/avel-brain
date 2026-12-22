import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { ideaGraph } from '@/server/ideas/service';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const graph = await ideaGraph(auth.workspace.id, auth.user.id);
  return ok(graph);
});
