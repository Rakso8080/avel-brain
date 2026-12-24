import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { notFound } from '@/server/http';
import { getLaunch, updateLaunch } from '@/server/launch/service';
import { record } from '@/server/events';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  concept: z.string().max(5000).optional(),
  business_type: z.string().max(40).optional(),
  industry: z.string().max(120).optional(),
  legal_structure: z.string().max(40).optional(),
  founder_country: z.string().max(80).optional(),
  registration_country: z.string().max(80).optional(),
  operating_countries: z.array(z.string()).max(30).optional(),
  sales_countries: z.array(z.string()).max(30).optional(),
  sells_worldwide: z.boolean().optional(),
  remote: z.boolean().optional(),
  budget: z.number().min(0).max(1e12).nullable().optional(),
  currency: z.string().max(8).optional(),
  experience: z.string().max(200).optional(),
  customer_type: z.string().max(300).optional(),
  current_stage: z.number().int().min(1).max(10).optional(),
  status: z.enum(['active', 'launched', 'paused', 'archived']).optional(),
  answers: z.record(z.string(), z.any()).optional(),
});

export const GET = authed(async (_req, auth, params) => {
  const id = uuidParam(params.id, 'Launch project');
  const detail = await getLaunch(auth.workspace.id, id, auth.user.id);
  return ok(detail);
});

export const PATCH = authed(
  async (req, auth, params) => {
    const id = uuidParam(params.id, 'Launch project');
    const patch = await parseBody(req, patchSchema);
    const detail = await updateLaunch({ workspaceId: auth.workspace.id, id, userId: auth.user.id, userName: auth.user.name, patch });
    return ok(detail);
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (_req, auth, params) => {
    const id = uuidParam(params.id, 'Launch project');
    const row = await queryOne<{ name: string }>(`SELECT name FROM launch_projects WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    if (!row) throw notFound('Launch project not found.');
    const d = await db();
    await d.query(`DELETE FROM launch_projects WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    await record({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'launch.deleted', entityType: 'launch_project', entityId: null, summary: `Launch project deleted: ${row.name}` });
    return ok({ ok: true });
  },
  { role: 'editor' }
);
