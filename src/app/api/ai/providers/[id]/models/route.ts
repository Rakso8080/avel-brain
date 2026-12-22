import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, notFound } from '@/server/http';
import { db, queryOne } from '@/server/db';

const schema = z.object({ model_id: z.string().trim().min(1).max(160) });

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    const provider = await queryOne(`SELECT id FROM providers WHERE id = $1 AND workspace_id = $2`, [params.id, auth.workspace.id]);
    if (!provider) throw notFound('Provider not found.');
    const body = await parseBody(req, schema);
    const d = await db();
    await d.query(
      `INSERT INTO provider_models (provider_id, model_id, source, capabilities) VALUES ($1,$2,'manual','{}'::jsonb)
       ON CONFLICT (provider_id, model_id) DO UPDATE SET source = 'manual'`,
      [params.id, body.model_id]
    );
    return ok({ ok: true }, 201);
  },
  { role: 'admin' }
);
