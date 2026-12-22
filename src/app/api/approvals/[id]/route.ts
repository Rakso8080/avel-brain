import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { decideApproval } from '@/server/agents/runner';

const schema = z.object({ decision: z.enum(['approved', 'rejected']), note: z.string().max(1000).optional().nullable() });

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Approval');
    const body = await parseBody(req, schema);
    const result = await decideApproval({ workspaceId: auth.workspace.id, userId: auth.user.id, userName: auth.user.name, approvalId: id, decision: body.decision, note: body.note ?? null });
    return ok(result);
  },
  { role: 'admin' }
);
