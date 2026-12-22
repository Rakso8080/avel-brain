import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query } from '@/server/db';
import { usageSummary } from '@/server/ai/router';

export const dynamic = 'force-dynamic';

export const GET = authed(
  async (_req, auth) => {
    const wsId = auth.workspace.id;
    const byModel = await query<any>(
      `SELECT COALESCE(model, 'unknown') AS model, COALESCE(role, 'unknown') AS role, COUNT(*)::int AS requests,
              COALESCE(SUM(input_tokens),0)::int AS input_tokens, COALESCE(SUM(output_tokens),0)::int AS output_tokens,
              COALESCE(SUM(cost_usd),0)::float8 AS cost_usd, MAX(created_at) AS last_used
       FROM usage_events WHERE workspace_id = $1 GROUP BY model, role ORDER BY cost_usd DESC, requests DESC LIMIT 40`,
      [wsId]
    );
    const recent = await query<any>(
      `SELECT u.id, u.model, u.role, u.input_tokens, u.output_tokens, u.cost_usd, u.source, u.created_at, p.label AS provider_label
       FROM usage_events u LEFT JOIN providers p ON p.id = u.provider_id WHERE u.workspace_id = $1 ORDER BY u.created_at DESC LIMIT 30`,
      [wsId]
    );
    const daily = await query<any>(
      `SELECT to_char(created_at::date, 'YYYY-MM-DD') AS day, COUNT(*)::int AS requests, COALESCE(SUM(cost_usd),0)::float8 AS cost_usd
       FROM usage_events WHERE workspace_id = $1 AND created_at >= now() - interval '14 days' GROUP BY created_at::date ORDER BY day ASC`,
      [wsId]
    );
    const summary = await usageSummary(wsId);
    return ok({ summary, by_model: byModel, recent, daily });
  },
  { role: 'admin' }
);
