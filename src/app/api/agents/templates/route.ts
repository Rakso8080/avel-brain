import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { logActivity } from '@/server/events';
import { AGENT_TEMPLATES } from '@/server/agents/templates';

export const dynamic = 'force-dynamic';

export const GET = authed(async () => ok({ templates: AGENT_TEMPLATES }));

const schema = z.object({ template: z.string().min(1).max(60) });

/** Create a new agent from a template. A unique key is generated when the template key is taken. */
export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, schema);
    const tpl = AGENT_TEMPLATES.find((t) => t.key === body.template);
    if (!tpl) return ok({ error: 'Unknown template.' }, 422);
    let key = tpl.key;
    const taken = await queryOne(`SELECT 1 FROM agents WHERE workspace_id = $1 AND key = $2`, [auth.workspace.id, key]);
    if (taken) key = `${tpl.key}_${Date.now().toString(36).slice(-4)}`;
    const d = await db();
    const res = await d.query<any>(
      `INSERT INTO agents (workspace_id, key, name, role_title, description, instructions, avatar, model_role, tools, autonomy, max_steps, enabled, is_default)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,false) RETURNING *`,
      [auth.workspace.id, key, tpl.name, tpl.role_title, tpl.description, tpl.instructions, tpl.avatar, tpl.model_role, tpl.tools, tpl.autonomy, tpl.max_steps]
    );
    const agent = res.rows[0];
    await logActivity({
      workspaceId: auth.workspace.id,
      actorType: 'user',
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'agent.created',
      entityType: 'agent',
      entityId: agent.id,
      summary: `Agent created from template: ${agent.name}`,
    });
    return ok({ agent }, 201);
  },
  { role: 'editor' }
);
