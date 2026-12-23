import { db, queryOne } from '../db';
import { FREE_AI_LABEL, FREE_AI_MODELS } from '@/lib/free-ai';

/**
 * Make sure the workspace has the built-in Free AI provider (one per workspace).
 * Existing installations get it from migration 004; new workspaces get it here.
 */
export async function ensureFreeProvider(workspaceId: string, userId?: string | null): Promise<string> {
  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM providers WHERE workspace_id = $1 AND kind = 'free' ORDER BY created_at ASC LIMIT 1`,
    [workspaceId]
  );
  if (existing) return existing.id;
  const d = await db();
  const res = await d.query<{ id: string }>(
    `INSERT INTO providers (workspace_id, kind, label, base_url, status, last_tested_at, created_by)
     VALUES ($1, 'free', $2, NULL, 'connected', now(), $3) RETURNING id`,
    [workspaceId, FREE_AI_LABEL, userId ?? null]
  );
  const providerId = res.rows[0].id;
  for (const m of FREE_AI_MODELS) {
    await d.query(
      `INSERT INTO provider_models (provider_id, model_id, display_name, source, capabilities)
       VALUES ($1, $2, $3, 'fetched', $4::jsonb)
       ON CONFLICT (provider_id, model_id) DO NOTHING`,
      [providerId, m.id, m.label, JSON.stringify({ methods: ['chat'] })]
    );
  }
  return providerId;
}
