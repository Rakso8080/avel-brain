import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { resolveRouteForRole } from '@/server/ai/router';
import { getWebSearchIntegration } from '@/server/research/search';
import { listOpportunities, listRuns, listTopics } from '@/server/research/radar';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const wsId = auth.workspace.id;
  const [topics, runs, opportunities, ai, search] = await Promise.all([
    listTopics(wsId),
    listRuns(wsId),
    listOpportunities(wsId),
    resolveRouteForRole(wsId, 'research', { optional: true }),
    getWebSearchIntegration(wsId),
  ]);
  return ok({
    topics,
    runs,
    opportunities,
    ready: {
      ai_configured: !!ai,
      ai_provider: ai ? `${ai.primary.providerLabel} · ${ai.primary.model}` : null,
      search_configured: !!search,
      search_provider: search?.name ?? null,
    },
  });
});
