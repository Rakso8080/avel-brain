import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError, forbidden } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { isValidTimezone } from '@/server/onboarding';
import { record } from '@/server/events';
import { LANGUAGES } from '@/lib/types';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  language: z.string().max(8).optional(),
  timezone: z.string().max(80).optional(),
  currency: z.string().max(8).optional(),
  kind: z.enum(['personal', 'team']).optional(),
  schedule_reports: z.boolean().optional(),
  weekly_digest_email: z.boolean().optional(),
  backup_enabled: z.boolean().optional(),
  retention_days: z.number().int().min(7).max(3650).nullable().optional(),
});

export const GET = authed(async (_req, auth) => {
  return ok({ workspace: auth.workspace, role: auth.role });
});

export const PATCH = authed(
  async (req, auth) => {
    const body = await parseBody(req, patchSchema);
    const wsId = auth.workspace.id;
    const sets: string[] = [];
    const params: unknown[] = [];
    const push = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (body.name !== undefined) push('name', body.name);
    if (body.language !== undefined) {
      if (!LANGUAGES.some((l) => l.code === body.language)) throw new ApiError(422, 'Unsupported language.');
      push('language', body.language);
    }
    if (body.timezone !== undefined) {
      if (!isValidTimezone(body.timezone)) throw new ApiError(422, 'Unknown timezone. Pick a valid timezone such as Europe/Oslo or UTC.');
      push('timezone', body.timezone);
    }
    if (body.currency !== undefined) push('currency', body.currency.toUpperCase().slice(0, 8));
    if (body.kind !== undefined && body.kind !== auth.workspace.kind) {
      if (body.kind === 'personal') {
        const count = await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM memberships WHERE workspace_id = $1`, [wsId]);
        if ((count?.n ?? 0) > 1) throw new ApiError(422, 'Remove the other members before switching to a personal workspace.');
      }
      push('kind', body.kind);
    }
    const settingsPatch: Record<string, unknown> = {};
    if (body.schedule_reports !== undefined) settingsPatch.schedule_reports = body.schedule_reports;
    if (body.weekly_digest_email !== undefined) settingsPatch.weekly_digest_email = body.weekly_digest_email;
    if (body.backup_enabled !== undefined) settingsPatch.backup_enabled = body.backup_enabled;
    if (body.retention_days !== undefined) settingsPatch.retention_days = body.retention_days;
    if (sets.length) {
      params.push(wsId);
      const d = await db();
      await d.query(`UPDATE workspaces SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    }
    if (Object.keys(settingsPatch).length) {
      const d = await db();
      await d.query(`UPDATE workspaces SET settings = COALESCE(settings, '{}'::jsonb) || $1::jsonb WHERE id = $2`, [JSON.stringify(settingsPatch), wsId]);
    }
    if (sets.length || Object.keys(settingsPatch).length) {
      await record({ workspaceId: wsId, actorId: auth.user.id, actorName: auth.user.name, action: 'workspace.updated', entityType: 'workspace', entityId: wsId, summary: `Workspace settings updated` });
    }
    const ws = await queryOne(`SELECT id, name, kind, language, timezone, currency, settings FROM workspaces WHERE id = $1`, [wsId]);
    return ok({ workspace: ws });
  },
  { role: 'admin' }
);

export const DELETE = authed(
  async (req, auth) => {
    if (auth.role !== 'owner') throw forbidden('Only the workspace owner can delete the workspace.');
    const body = await parseBody(req, z.object({ confirm: z.string() }));
    if (body.confirm.trim() !== auth.workspace.name) throw new ApiError(422, 'Type the workspace name exactly to confirm deletion.');
    const d = await db();
    await d.query(`DELETE FROM workspaces WHERE id = $1`, [auth.workspace.id]);
    const remaining = await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM memberships WHERE user_id = $1`, [auth.user.id]);
    let accountDeleted = false;
    if ((remaining?.n ?? 0) === 0) {
      await d.query(`DELETE FROM users WHERE id = $1`, [auth.user.id]);
      accountDeleted = true;
    }
    return ok({ deleted: true, account_deleted: accountDeleted });
  },
  { role: 'admin' }
);
