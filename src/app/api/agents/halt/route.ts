import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { haltWorkspaceAgents } from '@/server/agents/runner';

const schema = z.object({ reason: z.string().trim().max(300).optional().default('') });

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, schema);
    await haltWorkspaceAgents(auth.workspace.id, auth.user.id, auth.user.name, body.reason);
    return ok({ ok: true, halted: true });
  },
  { role: 'admin' }
);
