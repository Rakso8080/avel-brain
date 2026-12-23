import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { deleteDecision, getDecision, updateDecision } from '@/server/decisions';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  context: z.string().max(6000).optional(),
  options: z.array(z.object({ label: z.string().trim().min(1).max(160), description: z.string().max(1200).optional() })).min(2).max(8).optional(),
  status: z.enum(['open', 'decided', 'deferred']).optional(),
  chosen_option: z.string().max(160).optional(),
  decision_note: z.string().max(4000).optional(),
  outcome_status: z.enum(['pending', 'positive', 'mixed', 'negative']).optional(),
  outcome_notes: z.string().max(4000).optional(),
  outcome_review_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export const GET = authed(async (_req, auth, params) => {
  const id = uuidParam(params.id, 'Decision');
  return ok({ decision: await getDecision(auth.workspace.id, id, auth.user.id) });
});

export const PATCH = authed(
  async (req, auth, params) => {
    const id = uuidParam(params.id, 'Decision');
    const patch = await parseBody(req, patchSchema);
    const decision = await updateDecision({ workspaceId: auth.workspace.id, id, userId: auth.user.id, userName: auth.user.name, patch });
    return ok({ decision });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (_req, auth, params) => {
    const id = uuidParam(params.id, 'Decision');
    await deleteDecision(auth.workspace.id, id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
