import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError, notFound } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { db, queryOne } from '@/server/db';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import { record } from '@/server/events';
import {
  normalizeSearchBaseUrl,
  testWebSearchIntegration,
  sendSmtpTest,
  type IntegrationRow,
  type WebSearchKind,
} from '@/server/research/search';

const WEB_KINDS: WebSearchKind[] = ['tavily', 'brave', 'serper'];
const WEB_NAMES: Record<string, string> = { tavily: 'Tavily', brave: 'Brave Search', serper: 'Serper' };

const webSchema = z.object({
  api_key: z.string().trim().max(400).optional(),
  /** Optional API base URL, for example a self-hosted search proxy or a local mock provider in tests. */
  base_url: z.string().trim().max(400).optional(),
});
const smtpSchema = z.object({
  host: z.string().trim().min(1).max(200),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean().optional(),
  user: z.string().trim().max(200).optional(),
  pass: z.string().max(400).optional(),
  from: z.string().trim().email().max(200),
});

function isWeb(kind: string): kind is WebSearchKind {
  return (WEB_KINDS as string[]).includes(kind);
}

export const PUT = authed(
  async (req, auth, params: { kind: string }) => {
    rateLimit(req, 'integration-test', 30, 300);
    const wsId = auth.workspace.id;
    const kind = params.kind;
    const d = await db();
    if (isWeb(kind)) {
      const body = await parseBody(req, webSchema);
      const existing = await queryOne<IntegrationRow>(`SELECT * FROM integrations WHERE workspace_id = $1 AND kind = $2`, [wsId, kind]);
      let key = body.api_key?.trim() || '';
      if (!key && existing?.secret_enc) {
        try {
          key = JSON.parse(decryptSecret(existing.secret_enc) || '{}').api_key || '';
        } catch {
          key = '';
        }
      }
      if (!key) throw new ApiError(422, 'Enter the API key for this search provider.', 'missing_key');
      const baseUrl = body.base_url !== undefined ? normalizeSearchBaseUrl(body.base_url) : normalizeSearchBaseUrl(existing?.config?.base_url);
      try {
        await testWebSearchIntegration(kind, key, baseUrl);
      } catch (err) {
        if (existing) await d.query(`UPDATE integrations SET status = 'error', last_error = $1, last_tested_at = now() WHERE id = $2`, [(err instanceof Error ? err.message : 'Test failed').slice(0, 400), existing.id]);
        throw err;
      }
      // Only one web search provider is active at a time: connecting a new one replaces the old one.
      await d.query(`DELETE FROM integrations WHERE workspace_id = $1 AND kind = ANY($2::text[]) AND kind <> $3`, [wsId, WEB_KINDS, kind]);
      await d.query(
        `INSERT INTO integrations (workspace_id, kind, status, config, secret_enc, last_tested_at) VALUES ($1,$2,'connected',$3::jsonb,$4,now())
         ON CONFLICT (workspace_id, kind) DO UPDATE SET status='connected', config=EXCLUDED.config, secret_enc=EXCLUDED.secret_enc, last_error=NULL, last_tested_at=now()`,
        [wsId, kind, JSON.stringify(baseUrl ? { base_url: baseUrl } : {}), encryptSecret(JSON.stringify({ api_key: key }))]
      );
      await record({ workspaceId: wsId, actorId: auth.user.id, actorName: auth.user.name, action: 'integration.connected', entityType: 'integration', entityId: null, summary: `Web search connected: ${WEB_NAMES[kind]}` });
      return ok({ ok: true });
    }
    if (kind === 'smtp') {
      const body = await parseBody(req, smtpSchema);
      const existing = await queryOne<IntegrationRow>(`SELECT * FROM integrations WHERE workspace_id = $1 AND kind = 'smtp'`, [wsId]);
      let pass = body.pass ?? '';
      if (!pass && existing?.secret_enc) {
        try {
          pass = JSON.parse(decryptSecret(existing.secret_enc) || '{}').pass || '';
        } catch {
          pass = '';
        }
      }
      if (body.user && !pass) throw new ApiError(422, 'Enter the SMTP password (or app password) for this user.', 'missing_pass');
      const smtp = { host: body.host, port: body.port, secure: !!body.secure, user: body.user ?? '', from: body.from };
      try {
        await sendSmtpTest(smtp, pass);
      } catch (err) {
        if (existing) await d.query(`UPDATE integrations SET status = 'error', last_error = $1, last_tested_at = now() WHERE id = $2`, [(err instanceof Error ? err.message : 'Test failed').slice(0, 400), existing.id]);
        throw err;
      }
      await d.query(
        `INSERT INTO integrations (workspace_id, kind, status, config, secret_enc, last_tested_at) VALUES ($1,'smtp','connected',$2::jsonb,$3,now())
         ON CONFLICT (workspace_id, kind) DO UPDATE SET status='connected', config=EXCLUDED.config, secret_enc=EXCLUDED.secret_enc, last_error=NULL, last_tested_at=now()`,
        [wsId, JSON.stringify(smtp), encryptSecret(JSON.stringify({ pass }))]
      );
      await record({ workspaceId: wsId, actorId: auth.user.id, actorName: auth.user.name, action: 'integration.connected', entityType: 'integration', entityId: null, summary: `Email (SMTP) connected: ${body.host}` });
      return ok({ ok: true });
    }
    throw notFound('Unknown integration type.');
  },
  { role: 'admin' }
);

/** Re-test the stored credentials. */
export const POST = authed(
  async (req, auth, params: { kind: string }) => {
    rateLimit(req, 'integration-test', 30, 300);
    const wsId = auth.workspace.id;
    const kind = params.kind;
    const row = await queryOne<IntegrationRow>(`SELECT * FROM integrations WHERE workspace_id = $1 AND kind = $2`, [wsId, kind]);
    if (!row) throw notFound('This integration is not configured yet.');
    const d = await db();
    try {
      if (isWeb(kind as WebSearchKind)) {
        const key = JSON.parse(decryptSecret(row.secret_enc) || '{}').api_key || '';
        await testWebSearchIntegration(kind as WebSearchKind, key, normalizeSearchBaseUrl(row.config?.base_url));
      } else if (kind === 'smtp') {
        await sendSmtpTest(
          { host: String(row.config?.host ?? ''), port: Number(row.config?.port) || 587, secure: !!row.config?.secure, user: String(row.config?.user ?? ''), from: String(row.config?.from ?? '') },
          JSON.parse(decryptSecret(row.secret_enc) || '{}').pass || ''
        );
      } else {
        throw notFound('Unknown integration type.');
      }
      await d.query(`UPDATE integrations SET status = 'connected', last_error = NULL, last_tested_at = now() WHERE id = $1`, [row.id]);
      return ok({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test failed.';
      await d.query(`UPDATE integrations SET status = 'error', last_error = $1, last_tested_at = now() WHERE id = $2`, [msg.slice(0, 400), row.id]);
      throw err;
    }
  },
  { role: 'admin' }
);

export const DELETE = authed(
  async (_req, auth, params: { kind: string }) => {
    const wsId = auth.workspace.id;
    const kind = params.kind;
    if (!isWeb(kind) && kind !== 'smtp') throw notFound('Unknown integration type.');
    const row = await queryOne<IntegrationRow>(`SELECT * FROM integrations WHERE workspace_id = $1 AND kind = $2`, [wsId, kind]);
    if (!row) throw notFound('This integration is not configured.');
    const d = await db();
    await d.query(`DELETE FROM integrations WHERE id = $1`, [row.id]);
    await record({ workspaceId: wsId, actorId: auth.user.id, actorName: auth.user.name, action: 'integration.removed', entityType: 'integration', entityId: null, summary: `Integration removed: ${kind}` });
    return ok({ ok: true });
  },
  { role: 'admin' }
);
