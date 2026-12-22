import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, notFound } from '@/server/http';
import { db, queryOne } from '@/server/db';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Simulation');
  const sim = await queryOne<any>(
    `SELECT s.*, u.name AS created_by_name, i.name AS idea_name FROM simulations s LEFT JOIN users u ON u.id = s.created_by LEFT JOIN ideas i ON i.id = s.idea_id WHERE s.id = $1 AND s.workspace_id = $2`,
    [id, auth.workspace.id]
  );
  if (!sim) throw notFound('Simulation not found.');
  return ok({ simulation: sim });
});

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Simulation');
    const body = await parseBody(req, z.object({ name: z.string().trim().min(1).max(120) }));
    const d = await db();
    const res = await d.query(`UPDATE simulations SET name = $1 WHERE id = $2 AND workspace_id = $3`, [body.name, id, auth.workspace.id]);
    if (!res.rowCount) throw notFound('Simulation not found.');
    return ok({ ok: true });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Simulation');
    const d = await db();
    const res = await d.query(`DELETE FROM simulations WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    if (!res.rowCount) throw notFound('Simulation not found.');
    return ok({ ok: true });
  },
  { role: 'editor' }
);
