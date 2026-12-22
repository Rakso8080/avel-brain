import { authed } from '@/server/route';
import { ok, notFound } from '@/server/http';
import { queryOne } from '@/server/db';
import { rateLimit } from '@/server/rate-limit';
import { retestProvider } from '@/server/onboarding';
import type { ProviderRow } from '@/server/ai/router';

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    rateLimit(req, 'provider-test', 30, 300);
    const provider = await queryOne<ProviderRow>(`SELECT * FROM providers WHERE id = $1 AND workspace_id = $2`, [params.id, auth.workspace.id]);
    if (!provider) throw notFound('Provider not found.');
    const result = await retestProvider(provider);
    return ok({ ok: true, models: result.models });
  },
  { role: 'admin' }
);
