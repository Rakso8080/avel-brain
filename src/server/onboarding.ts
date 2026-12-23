import { db, queryOne, tx } from './db';
import { ApiError } from './http';
import { hashPassword, validatePassword, createSession } from './auth';
import { encryptSecret, maskKey } from './crypto';
import { testProviderConnection, type ProviderRow } from './ai/router';
import { decryptSecret } from './crypto';
import { bootstrapWorkspace } from './workspace';
import { record } from './events';
import { z } from 'zod';
import { LANGUAGES, PROVIDER_KINDS, type ProviderKind } from '@/lib/types';

export const onboardingWorkspaceSchema = z.object({
  owner_name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(10).max(200),
  workspace_name: z.string().trim().min(1).max(120),
  kind: z.enum(['personal', 'team']).default('personal'),
  language: z.string().max(8).default('en'),
  timezone: z.string().max(80).default('UTC'),
  currency: z.string().max(8).default('USD'),
});

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export async function setupState(): Promise<{ setup_complete: boolean }> {
  const row = await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM users`);
  return { setup_complete: (row?.n ?? 0) > 0 };
}

/** First-launch account + workspace creation. Only allowed while the installation has no users. */
export async function createFirstAccount(input: z.infer<typeof onboardingWorkspaceSchema>) {
  validatePassword(input.password);
  if (!isValidTimezone(input.timezone)) throw new ApiError(422, 'Unknown timezone. Pick a valid timezone.');
  const language = LANGUAGES.some((l) => l.code === input.language) ? input.language : 'en';
  const passwordHash = await hashPassword(input.password);
  const result = await tx(async (t) => {
    const existing = await t.query<{ n: number }>(`SELECT count(*)::int AS n FROM users`);
    if ((existing.rows[0]?.n ?? 0) > 0) throw new ApiError(409, 'This installation is already set up. Sign in instead.', 'already_setup');
    const u = await t.query<{ id: string }>(
      `INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) RETURNING id`,
      [input.email, input.owner_name, passwordHash]
    );
    const userId = u.rows[0].id;
    const w = await t.query<{ id: string }>(
      `INSERT INTO workspaces (name, kind, language, timezone, currency, created_by, settings) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id`,
      [input.workspace_name, input.kind, language, input.timezone, input.currency.toUpperCase().slice(0, 8), userId, JSON.stringify({ onboarding_done: false })]
    );
    const workspaceId = w.rows[0].id;
    await t.query(`INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1,$2,'owner')`, [workspaceId, userId]);
    return { userId, workspaceId };
  });
  await bootstrapWorkspace(result.workspaceId, result.userId);
  await createSession(result.userId, result.workspaceId);
  await record({ workspaceId: result.workspaceId, actorType: 'user', actorId: result.userId, actorName: input.owner_name, action: 'workspace.created', entityType: 'workspace', entityId: result.workspaceId, summary: `Workspace “${input.workspace_name}” created` });
  return { user_id: result.userId, workspace_id: result.workspaceId };
}

export const addProviderSchema = z.object({
  kind: z.enum(PROVIDER_KINDS as [ProviderKind, ...ProviderKind[]]),
  label: z.string().trim().max(80).optional(),
  base_url: z.string().trim().max(400).optional().nullable(),
  api_key: z.string().trim().max(500).optional().nullable(),
});

/** Validate a provider connection for real, then store it with the key encrypted. */
export async function addProvider(workspaceId: string, userId: string, input: z.infer<typeof addProviderSchema>): Promise<ProviderRow> {
  if (input.kind === 'free') {
    const existingFree = await queryOne<{ id: string }>(`SELECT id FROM providers WHERE workspace_id = $1 AND kind = 'free' LIMIT 1`, [workspaceId]);
    if (existingFree) throw new ApiError(409, 'Free AI is already connected to this workspace.', 'free_ai_exists');
  }
  const existing = await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM providers WHERE workspace_id = $1`, [workspaceId]);
  if ((existing?.n ?? 0) >= 12) throw new ApiError(422, 'Provider limit reached (12 per workspace). Remove an unused provider first.');
  const models = await testProviderConnection({ kind: input.kind, baseUrl: input.base_url, apiKey: input.api_key });
  const label = (input.label || '').trim() || defaultLabel(input.kind, input.base_url || '');
  const apiKey = (input.api_key || '').trim();
  const d = await db();
  const inserted = await d.query<ProviderRow>(
    `INSERT INTO providers (workspace_id, kind, label, base_url, api_key_enc, api_key_hint, status, last_tested_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,'connected',now(),$7) RETURNING *`,
    [workspaceId, input.kind, label, (input.base_url || '').trim() || null, apiKey ? encryptSecret(apiKey) : null, apiKey ? maskKey(apiKey) : null, userId]
  );
  const provider = inserted.rows[0];
  await replaceModels(provider.id, models);
  await record({ workspaceId, actorId: userId, action: 'provider.connected', entityType: 'provider', entityId: provider.id, summary: `AI provider connected: ${label} (${models.length} models)` });
  return provider;
}

export function defaultLabel(kind: ProviderKind, baseUrl: string): string {
  if (kind === 'free') return 'Free AI';
  if (kind === 'openai') return 'OpenAI';
  if (kind === 'anthropic') return 'Anthropic';
  if (kind === 'gemini') return 'Google Gemini';
  if (kind === 'ollama') return 'Ollama (local)';
  try {
    return `Custom · ${new URL(baseUrl).host}`.slice(0, 80);
  } catch {
    return 'Custom endpoint';
  }
}

export async function replaceModels(providerId: string, models: { id: string; label?: string; methods?: string[] }[]): Promise<void> {
  const d = await db();
  await d.query(`DELETE FROM provider_models WHERE provider_id = $1 AND source = 'fetched'`, [providerId]);
  for (const m of models.slice(0, 400)) {
    await d.query(
      `INSERT INTO provider_models (provider_id, model_id, display_name, source, capabilities) VALUES ($1,$2,$3,'fetched',$4::jsonb)
       ON CONFLICT (provider_id, model_id) DO UPDATE SET display_name = EXCLUDED.display_name, source = 'fetched', capabilities = EXCLUDED.capabilities`,
      [providerId, m.id, m.label ?? null, JSON.stringify({ methods: m.methods ?? [] })]
    );
  }
}

/** Re-test a stored provider with its saved (decrypted) credentials. */
export async function retestProvider(provider: ProviderRow): Promise<{ models: number }> {
  const d = await db();
  try {
    const apiKey = decryptSecret(provider.api_key_enc) ?? '';
    const models = await testProviderConnection({ kind: provider.kind, baseUrl: provider.base_url, apiKey });
    await d.query(`UPDATE providers SET status = 'connected', last_error = NULL, last_tested_at = now() WHERE id = $1`, [provider.id]);
    await replaceModels(provider.id, models);
    return { models: models.length };
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Connection test failed.';
    await d.query(`UPDATE providers SET status = 'error', last_error = $1, last_tested_at = now() WHERE id = $2`, [msg.slice(0, 500), provider.id]);
    throw new ApiError(err instanceof ApiError ? err.status : 502, msg, 'provider_error');
  }
}

export async function maskProvider(row: ProviderRow) {
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    base_url: row.base_url,
    api_key_hint: row.api_key_hint,
    has_key: !!row.api_key_enc,
    status: row.status,
    last_error: row.last_error,
    last_tested_at: row.last_tested_at,
    created_at: row.created_at,
  };
}
