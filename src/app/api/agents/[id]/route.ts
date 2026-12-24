import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, notFound, ApiError } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { AGENT_TOOLS } from '@/server/agents/tools';
import { record } from '@/server/events';
import { MODEL_ROLES } from '@/lib/types';

const patchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role_title: z.string().trim().max(80).optional(),
  description: z.string().max(600).optional(),
  instructions: z.string().min(10).max(8000).optional(),
  avatar: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #63a6ff.').optional(),
  model_role: z.enum(MODEL_ROLES.map((r) => r.key) as [string, ...string[]]).optional(),
  tools: z.array(z.string()).max(30).optional(),
  autonomy: z.number().int().min(1).max(4).optional(),
  max_steps: z.number().int().min(1).max(20).optional(),
  daily_budget_usd: z.number().min(0).max(10000).nullable().optional(),
  max_runs_per_day: z.number().int().min(1).max(500).nullable().optional(),
  enabled: z.boolean().optional(),
});

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Agent');
    const body = await parseBody(req, patchSchema);
    const agent = await queryOne<any>(`SELECT * FROM agents WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    if (!agent) throw notFound('Agent not found.');
    if (body.tools) {
      const bad = body.tools.filter((t) => !AGENT_TOOLS[t]);
      if (bad.length) throw new ApiError(422, `Unknown tool(s): ${bad.join(', ')}`);
    }
    const sets: string[] = [];
    const vals: unknown[] = [];
    const push = (col: string, val: unknown) => {
      vals.push(val);
      sets.push(`${col} = $${vals.length}`);
    };
    if (body.name !== undefined) push('name', body.name);
    if (body.role_title !== undefined) push('role_title', body.role_title);
    if (body.description !== undefined) push('description', body.description);
    if (body.instructions !== undefined) push('instructions', body.instructions);
    if (body.avatar !== undefined) push('avatar', body.avatar);
    if (body.model_role !== undefined) push('model_role', body.model_role);
    if (body.tools !== undefined) push('tools', Array.from(new Set(body.tools)));
    if (body.autonomy !== undefined) push('autonomy', body.autonomy);
    if (body.max_steps !== undefined) push('max_steps', body.max_steps);
    if (body.daily_budget_usd !== undefined) push('daily_budget_usd', body.daily_budget_usd);
    if (body.max_runs_per_day !== undefined) push('max_runs_per_day', body.max_runs_per_day);
    if (body.enabled !== undefined) push('enabled', body.enabled);
    if (!sets.length) return ok({ agent });
    sets.push('updated_at = now()');
    vals.push(id, auth.workspace.id);
    const d = await db();
    await d.query(`UPDATE agents SET ${sets.join(', ')} WHERE id = $${vals.length - 1} AND workspace_id = $${vals.length}`, vals);
    const updated = await queryOne<any>(`SELECT * FROM agents WHERE id = $1`, [id]);
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'agent.updated',
      entityType: 'agent',
      entityId: id,
      summary: `Agent settings updated: ${updated.name}${body.autonomy !== undefined ? ` (autonomy level ${body.autonomy})` : ''}${body.enabled !== undefined ? (body.enabled ? ' · enabled' : ' · disabled') : ''}`,
    });
    return ok({ agent: updated });
  },
  { role: 'admin' }
);
