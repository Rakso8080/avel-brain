import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query } from '@/server/db';
import { decryptSecret, maskKey } from '@/server/crypto';
import type { IntegrationRow } from '@/server/research/search';

export const dynamic = 'force-dynamic';

const WEB_ORDER = ['tavily', 'brave', 'serper'] as const;

export const GET = authed(
  async (_req, auth) => {
    const rows = await query<IntegrationRow>(`SELECT * FROM integrations WHERE workspace_id = $1`, [auth.workspace.id]);
    const byKind = new Map(rows.map((r) => [r.kind, r]));
    let active: string | null = null;
    for (const k of WEB_ORDER) {
      if (byKind.has(k)) {
        active = k;
        break;
      }
    }
    const webItems = WEB_ORDER.map((kind) => {
      const r = byKind.get(kind);
      let hint: string | null = null;
      if (r?.secret_enc) {
        try {
          const key = JSON.parse(decryptSecret(r.secret_enc) || '{}').api_key;
          if (key) hint = maskKey(String(key));
        } catch {
          hint = null;
        }
      }
      return {
        kind,
        configured: !!r,
        active: active === kind,
        status: r?.status ?? 'untested',
        key_hint: hint,
        last_tested_at: r?.last_tested_at ?? null,
        last_error: r?.last_error ?? null,
      };
    });
    const smtpRow = byKind.get('smtp');
    let passHint: string | null = null;
    if (smtpRow?.secret_enc) {
      try {
        const pass = JSON.parse(decryptSecret(smtpRow.secret_enc) || '{}').pass;
        if (pass) passHint = '••••••••';
      } catch {
        passHint = null;
      }
    }
    return ok({
      web_search: { active_kind: active, items: webItems },
      smtp: smtpRow
        ? {
            configured: true,
            status: smtpRow.status,
            config: { host: smtpRow.config?.host ?? '', port: smtpRow.config?.port ?? 587, secure: !!smtpRow.config?.secure, user: smtpRow.config?.user ?? '', from: smtpRow.config?.from ?? '' },
            pass_hint: passHint,
            last_tested_at: smtpRow.last_tested_at,
            last_error: smtpRow.last_error,
          }
        : { configured: false, status: 'untested', config: { host: '', port: 587, secure: false, user: '', from: '' }, pass_hint: null, last_tested_at: null, last_error: null },
    });
  },
  { role: 'admin' }
);
