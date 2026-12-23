import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, notFound } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { db, queryOne } from '@/server/db';
import { encryptSecret, maskKey, decryptSecret } from '@/server/crypto';
import { testProviderConnection, type ProviderRow } from '@/server/ai/router';
import { maskProvider, replaceModels } from '@/server/onboarding';
import { record } from '@/server/events';

const patchSchema = z.object({
  label: z.string().trim().min(1).max(80).optional(),
  base_url: z.string().trim().max(400).optional().nullable(),
  api_key: z.string().trim().max(500).optional(),
});

async function loadProvider(workspaceId: string, id: string): Promise<ProviderRow> {
  const p = await queryOne<ProviderRow>(`SELECT * FROM providers WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!p) throw notFound('Provider not found.');
  return p;
}

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    rateLimit(req, 'provider-test', 30, 300);
    const provider = await loadProvider(auth.workspace.id, params.id);
    const body = await parseBody(req, patchSchema);
    const d = await db();
    let label = provider.label;
    if (body.label !== undefined) label = body.label;
    const isFree = provider.kind === 'free';
    const editableBase = provider.kind === 'custom' || provider.kind === 'ollama';
    let baseUrl = provider.base_url;
    let keyEnc = provider.api_key_enc;
    let hint = provider.api_key_hint;
    let needTest = false;
    let newKey: string | null = null;
    if (editableBase && body.base_url !== undefined) {
      const next = (body.base_url || '').trim() || null;
      if (next !== provider.base_url) {
        baseUrl = next;
        needTest = true;
      }
    }
    if (!isFree && body.api_key !== undefined && body.api_key.trim() !== '') {
      newKey = body.api_key.trim();
      needTest = true;
    }
    if (needTest) {
      const keyForTest = newKey ?? decryptSecret(keyEnc) ?? '';
      const models = await testProviderConnection({ kind: provider.kind, baseUrl, apiKey: keyForTest });
      if (newKey) {
        keyEnc = encryptSecret(newKey);
        hint = maskKey(newKey);
      }
      await d.query(
        `UPDATE providers SET label = $1, base_url = $2, api_key_enc = $3, api_key_hint = $4, status = 'connected', last_error = NULL, last_tested_at = now() WHERE id = $5`,
        [label, baseUrl, keyEnc, hint, provider.id]
      );
      await replaceModels(provider.id, models);
      await record({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'provider.updated', entityType: 'provider', entityId: provider.id, summary: `Provider updated and tested: ${label}` });
    } else if (label !== provider.label) {
      await d.query(`UPDATE providers SET label = $1 WHERE id = $2`, [label, provider.id]);
    }
    const updated = await loadProvider(auth.workspace.id, provider.id);
    return ok({ provider: await maskProvider(updated) });
  },
  { role: 'admin' }
);

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const provider = await loadProvider(auth.workspace.id, params.id);
    const d = await db();
    await d.query(`DELETE FROM model_routes WHERE workspace_id = $1 AND (provider_id = $2 OR fallback_provider_id = $2)`, [auth.workspace.id, provider.id]);
    await d.query(`DELETE FROM providers WHERE id = $1 AND workspace_id = $2`, [provider.id, auth.workspace.id]);
    await record({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'provider.removed', entityType: 'provider', entityId: null, summary: `AI provider removed: ${provider.label}` });
    return ok({ ok: true });
  },
  { role: 'admin' }
);
