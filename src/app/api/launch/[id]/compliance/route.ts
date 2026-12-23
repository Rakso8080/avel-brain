import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { addRequirement, addRequirementSchema, deleteRequirement, updateRequirement } from '@/server/launch/service';
import { recheckLaunchSources } from '@/server/launch/legal';

export const dynamic = 'force-dynamic';

const updateSchema = z.object({
  requirement_id: z.string().uuid(),
  status: z.string().optional(),
  evidence: z.string().max(4000).optional(),
  responsible: z.string().max(160).optional(),
  deadline: z.string().nullable().optional(),
  unresolved_questions: z.string().max(2000).optional(),
  title: z.string().trim().min(2).max(240).optional(),
  summary: z.string().max(3000).optional(),
  action: z.string().max(2000).optional(),
  requirement_type: z.string().optional(),
  confidence: z.enum(['high', 'medium', 'low']).optional(),
});

const deleteSchema = z.object({ requirement_id: z.string().uuid() });

export const POST = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, addRequirementSchema);
    const requirement = await addRequirement({ workspaceId: auth.workspace.id, launchId, userId: auth.user.id, userName: auth.user.name, input: body });
    return ok({ requirement }, 201);
  },
  { role: 'editor' }
);

export const PATCH = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, updateSchema);
    const { requirement_id, ...patch } = body;
    const requirement = await updateRequirement({ workspaceId: auth.workspace.id, launchId, requirementId: requirement_id, userId: auth.user.id, userName: auth.user.name, patch });
    return ok({ requirement });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, deleteSchema);
    await deleteRequirement(auth.workspace.id, launchId, body.requirement_id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);

/** On-demand source recheck. Real fetch + hash comparison; does not claim continuous monitoring. */
export const PUT = authed(
  async (_req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const result = await recheckLaunchSources({ workspaceId: auth.workspace.id, launchId, userId: auth.user.id, userName: auth.user.name });
    return ok(result);
  },
  { role: 'editor' }
);
