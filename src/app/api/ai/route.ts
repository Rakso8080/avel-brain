import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { embeddingStatus, usageSummary, type ProviderRow } from '@/server/ai/router';
import { maskProvider } from '@/server/onboarding';
import { MODEL_ROLE_KEYS } from '@/lib/types';
import { sortModelsForUi } from '@/lib/model-choice';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const wsId = auth.workspace.id;
  const providerRows = await query<ProviderRow>(`SELECT * FROM providers WHERE workspace_id = $1 ORDER BY created_at ASC`, [wsId]);
  const providers = [];
  for (const p of providerRows) {
    const modelRows = await query<any>(`SELECT model_id, display_name, source, capabilities FROM provider_models WHERE provider_id = $1 ORDER BY model_id ASC`, [p.id]);
    const models = sortModelsForUi(modelRows, p.kind);
    providers.push({ ...(await maskProvider(p)), models });
  }
  const routeRows = await query<any>(`SELECT * FROM model_routes WHERE workspace_id = $1`, [wsId]);
  const byId = new Map(providerRows.map((p) => [p.id, p]));
  const routes: Record<string, any> = {};
  const brain = routeRows.find((r) => r.role === 'brain');
  for (const role of MODEL_ROLE_KEYS) {
    const r = routeRows.find((x) => x.role === role) ?? (role !== 'embeddings' && !routeRows.find((x) => x.role === role) ? brain : null);
    const primaryProvider = r?.provider_id ? byId.get(r.provider_id) : null;
    const fallbackProvider = r?.fallback_provider_id ? byId.get(r.fallback_provider_id) : null;
    const routeRow = routeRows.find((x) => x.role === role);
    routes[role] = {
      configured: !!(r?.provider_id && r?.model_id && primaryProvider),
      provider_id: routeRow?.provider_id ?? null,
      model_id: routeRow?.model_id ?? null,
      fallback_provider_id: routeRow?.fallback_provider_id ?? null,
      fallback_model_id: routeRow?.fallback_model_id ?? null,
      resolved: primaryProvider && r?.model_id ? { provider_id: primaryProvider.id, provider_label: primaryProvider.label, model_id: r.model_id, inherited_from_brain: !routeRow?.provider_id && role !== 'embeddings' } : null,
      fallback_resolved: fallbackProvider && r?.fallback_model_id ? { provider_id: fallbackProvider.id, provider_label: fallbackProvider.label, model_id: r.fallback_model_id } : null,
      fallback_configured: !!(routeRow?.fallback_provider_id && routeRow?.fallback_model_id),
    };
  }
  const usage = await usageSummary(wsId);
  const semantic = await embeddingStatus(wsId);
  const wsSettings = await queryOne<{ settings: any }>(`SELECT settings FROM workspaces WHERE id = $1`, [wsId]);
  return ok({
    providers,
    routes,
    usage,
    semantic,
    spending_limit_usd: wsSettings?.settings?.spending_limit_usd ?? null,
  });
});

export const runtime = 'nodejs';
