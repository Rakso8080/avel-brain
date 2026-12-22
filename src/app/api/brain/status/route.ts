import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { embeddingStatus, resolveRouteForRole } from '@/server/ai/router';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const wsId = auth.workspace.id;
  const uid = auth.user.id;
  const route = await resolveRouteForRole(wsId, 'brain', { optional: true });
  const semantic = await embeddingStatus(wsId);
  const counts = await query<any>(
    `SELECT category, count(*)::int AS n FROM memories
     WHERE workspace_id = $1 AND deleted_at IS NULL AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2)
     GROUP BY category ORDER BY category`,
    [wsId, uid]
  );
  const docs = await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM documents WHERE workspace_id = $1 AND status = 'ready'`, [wsId]);
  const ideas = await queryOne<{ n: number; analyzed: number }>(
    `SELECT count(*)::int AS n, count(analysis)::int AS analyzed FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2)`,
    [wsId, uid]
  );
  const lastEvent = await queryOne<{ t: string | null }>(`SELECT MAX(created_at) AS t FROM brain_events WHERE workspace_id = $1`, [wsId]);
  return ok({
    ai: route ? { configured: true, provider: route.primary.providerLabel, model: route.primary.model, fallback: route.fallback ? `${route.fallback.providerLabel} · ${route.fallback.model}` : null } : { configured: false },
    semantic,
    memory_by_category: counts,
    documents_ready: docs?.n ?? 0,
    ideas: ideas?.n ?? 0,
    ideas_analyzed: ideas?.analyzed ?? 0,
    last_event_at: lastEvent?.t ?? null,
  });
});
