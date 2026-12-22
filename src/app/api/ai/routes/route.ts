import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { record } from '@/server/events';
import { MODEL_ROLES } from '@/lib/types';

const schema = z.object({
  role: z.enum(MODEL_ROLES.map((r) => r.key) as [string, ...string[]]),
  provider_id: z.string().uuid().nullable(),
  model_id: z.string().trim().max(200).nullable().optional(),
  fallback_provider_id: z.string().uuid().nullable().optional(),
  fallback_model_id: z.string().trim().max(200).nullable().optional(),
});

async function checkProvider(workspaceId: string, id: string | null | undefined): Promise<void> {
  if (!id) return;
  const p = await queryOne(`SELECT id FROM providers WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!p) throw new ApiError(422, 'The selected provider does not exist in this workspace.');
}

export const PUT = authed(
  async (req, auth) => {
    const body = await parseBody(req, schema);
    const d = await db();
    const wsId = auth.workspace.id;
    if (!body.provider_id) {
      await d.query(`DELETE FROM model_routes WHERE workspace_id = $1 AND role = $2`, [wsId, body.role]);
      await record({ workspaceId: wsId, actorId: auth.user.id, actorName: auth.user.name, action: 'ai.route_updated', entityType: 'workspace', entityId: wsId, summary: `Model route cleared: ${body.role}` });
      return ok({ ok: true });
    }
    if (!body.model_id || !body.model_id.trim()) throw new ApiError(422, 'Choose a model for this role.');
    await checkProvider(wsId, body.provider_id);
    await checkProvider(wsId, body.fallback_provider_id);
    let fbProvider = body.fallback_provider_id ?? null;
    let fbModel = body.fallback_model_id?.trim() || null;
    if (fbProvider && !fbModel) throw new ApiError(422, 'Choose a fallback model too, or clear the fallback provider.');
    if (!fbProvider) fbModel = null;
    if (fbProvider === body.provider_id && fbModel === body.model_id.trim()) {
      fbProvider = null;
      fbModel = null;
    }
    await d.query(
      `INSERT INTO model_routes (workspace_id, role, provider_id, model_id, fallback_provider_id, fallback_model_id, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,now())
       ON CONFLICT (workspace_id, role) DO UPDATE SET provider_id = EXCLUDED.provider_id, model_id = EXCLUDED.model_id,
         fallback_provider_id = EXCLUDED.fallback_provider_id, fallback_model_id = EXCLUDED.fallback_model_id, updated_at = now()`,
      [wsId, body.role, body.provider_id, body.model_id.trim(), fbProvider, fbModel]
    );
    await record({ workspaceId: wsId, actorId: auth.user.id, actorName: auth.user.name, action: 'ai.route_updated', entityType: 'workspace', entityId: wsId, summary: `Model route updated: ${body.role} → ${body.model_id.trim()}${fbModel ? ` (fallback ${fbModel})` : ''}` });
    return ok({ ok: true });
  },
  { role: 'admin' }
);
