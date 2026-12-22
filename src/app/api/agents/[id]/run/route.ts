import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, notFound, ApiError } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { queryOne } from '@/server/db';
import { createAgentRun, isWorkspaceHalted } from '@/server/agents/runner';
import { resolveRouteForRole } from '@/server/ai/router';

const schema = z.object({ task: z.string().trim().min(5, 'Describe the task in a few words.').max(8000) });

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    rateLimit(req, 'agent-run', 20, 60);
    const id = uuidParam(params.id, 'Agent');
    const agent = await queryOne<any>(`SELECT * FROM agents WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    if (!agent) throw notFound('Agent not found.');
    if (!agent.enabled) throw new ApiError(422, `${agent.name} is disabled. Enable it first.`, 'agent_disabled');
    if (await isWorkspaceHalted(auth.workspace.id)) {
      throw new ApiError(409, 'Agents are halted by the emergency stop. Lift the stop before starting new work.', 'agents_halted');
    }
    const route = await resolveRouteForRole(auth.workspace.id, 'brain', { optional: true });
    if (!route) throw new ApiError(412, 'No AI provider is connected yet. Connect one in Settings → AI Connections.', 'ai_not_configured');
    const { task } = await parseBody(req, schema);
    const run = await createAgentRun({ workspaceId: auth.workspace.id, agentId: agent.id, task, userId: auth.user.id, trigger: 'user' });
    return ok({ run }, 202);
  },
  { role: 'editor' }
);
