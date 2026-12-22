import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { resumeWorkspaceAgents } from '@/server/agents/runner';

export const POST = authed(
  async (_req, auth) => {
    await resumeWorkspaceAgents(auth.workspace.id, auth.user.id, auth.user.name);
    return ok({ ok: true, halted: false });
  },
  { role: 'admin' }
);
