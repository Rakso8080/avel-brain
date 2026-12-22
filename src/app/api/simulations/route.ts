import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { db, query, queryOne } from '@/server/db';
import { record } from '@/server/events';
import { simulate } from '@/server/simulator/engine';
import { simulationInputsSchema } from '@/server/simulator/schema';
import { getVisibleIdea } from '@/server/ideas/service';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const simulations = await query<any>(
    `SELECT s.id, s.name, s.currency, s.idea_id, s.created_at, s.inputs->>'model' AS model,
            i.name AS idea_name, u.name AS created_by_name,
            s.results->'scenarios'->0->'totals' AS base_totals,
            s.results->'scenarios'->0->'metrics' AS base_metrics
     FROM simulations s LEFT JOIN ideas i ON i.id = s.idea_id LEFT JOIN users u ON u.id = s.created_by
     WHERE s.workspace_id = $1 ORDER BY s.created_at DESC LIMIT 100`,
    [auth.workspace.id]
  );
  return ok({ simulations });
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  idea_id: z.string().uuid().nullable().optional(),
  currency: z.string().max(8).optional(),
  inputs: simulationInputsSchema,
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, createSchema);
    let ideaId: string | null = null;
    if (body.idea_id) {
      const idea = await getVisibleIdea(auth.workspace.id, auth.user.id, body.idea_id);
      if (!idea) throw new ApiError(422, 'The selected idea was not found.');
      ideaId = idea.id;
    }
    const currency = (body.currency || body.inputs.currency || auth.workspace.currency || 'USD').toUpperCase().slice(0, 8);
    const inputs = { ...body.inputs, currency };
    const results = simulate(inputs as any);
    const d = await db();
    const res = await d.query<any>(
      `INSERT INTO simulations (workspace_id, idea_id, name, currency, inputs, results, created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7) RETURNING *`,
      [auth.workspace.id, ideaId, body.name, currency, JSON.stringify(inputs), JSON.stringify(results), auth.user.id]
    );
    const sim = res.rows[0];
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'simulation.saved',
      entityType: 'simulation',
      entityId: sim.id,
      summary: `Simulation saved: ${body.name}`,
      brain: { type: 'simulation.saved', title: `Simulation: ${body.name}`, detail: `Base case profit ${results.scenarios[0].totals.profit} ${currency}`, entityType: 'simulation', entityId: sim.id, nodeKey: `simulation:${sim.id}`, weight: 1.4 },
    });
    const full = await queryOne<any>(`SELECT s.*, u.name AS created_by_name, i.name AS idea_name FROM simulations s LEFT JOIN users u ON u.id = s.created_by LEFT JOIN ideas i ON i.id = s.idea_id WHERE s.id = $1`, [sim.id]);
    return ok({ simulation: full }, 201);
  },
  { role: 'editor' }
);
