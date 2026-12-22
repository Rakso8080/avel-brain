import { authed } from '@/server/route';
import { ok, uuidParam, notFound, ApiError } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { DEFAULT_AGENTS } from '@/server/workspace';
import { record } from '@/server/events';

export const POST = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Agent');
    const agent = await queryOne<any>(`SELECT * FROM agents WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    if (!agent) throw notFound('Agent not found.');
    if (!agent.is_default) throw new ApiError(422, 'Only the default agents have a factory configuration to reset.');
    const def = DEFAULT_AGENTS.find((a) => a.key === agent.key);
    if (!def) throw new ApiError(422, 'No default configuration was found for this agent.');
    const d = await db();
    await d.query(
      `UPDATE agents SET name=$1, role_title=$2, description=$3, instructions=$4, avatar=$5, model_role=$6, tools=$7, autonomy=$8, max_steps=$9, enabled=true, updated_at=now() WHERE id=$10 AND workspace_id=$11`,
      [def.name, def.role_title, def.description, def.instructions, def.avatar, def.model_role, def.tools, def.autonomy, def.max_steps, id, auth.workspace.id]
    );
    await record({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'agent.reset', entityType: 'agent', entityId: id, summary: `Agent reset to defaults: ${def.name}` });
    const updated = await queryOne<any>(`SELECT * FROM agents WHERE id = $1`, [id]);
    return ok({ agent: updated });
  },
  { role: 'admin' }
);
