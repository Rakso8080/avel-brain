import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { db } from '@/server/db';
import { record } from '@/server/events';

const schema = z.object({ spending_limit_usd: z.number().min(0).max(1_000_000).nullable() });

export const PUT = authed(
  async (req, auth) => {
    const body = await parseBody(req, schema);
    const limit = body.spending_limit_usd && body.spending_limit_usd > 0 ? Math.round(body.spending_limit_usd * 100) / 100 : null;
    const d = await db();
    await d.query(`UPDATE workspaces SET settings = COALESCE(settings, '{}'::jsonb) || $1::jsonb WHERE id = $2`, [JSON.stringify({ spending_limit_usd: limit }), auth.workspace.id]);
    await record({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'ai.limit_updated', entityType: 'workspace', entityId: auth.workspace.id, summary: limit ? `Monthly AI spending limit set to $${limit}` : 'Monthly AI spending limit removed' });
    return ok({ ok: true, spending_limit_usd: limit });
  },
  { role: 'admin' }
);
