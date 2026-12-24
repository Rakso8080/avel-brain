import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, parseQuery } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { queryOne } from '@/server/db';
import { generateReport } from '@/server/brain/briefing';
import type { WorkspaceSettings } from '@/lib/types';

export const dynamic = 'force-dynamic';

const postSchema = z.object({
  force: z.boolean().optional(),
  kind: z.enum(['daily', 'weekly', 'monthly']).optional(),
});
const getSchema = z.object({ kind: z.enum(['daily', 'weekly', 'monthly']).optional() });

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, getSchema);
  const ws = await queryOne<{ settings: WorkspaceSettings }>(`SELECT settings FROM workspaces WHERE id = $1`, [auth.workspace.id]);
  const s = ws?.settings ?? {};
  if (q.kind) {
    const key = q.kind === 'daily' ? 'briefing' : q.kind === 'weekly' ? 'weekly_review' : 'monthly_summary';
    return ok({ report: s[key] ?? null });
  }
  return ok({ briefing: s.briefing ?? null, weekly_review: s.weekly_review ?? null, monthly_summary: s.monthly_summary ?? null });
});

export const POST = authed(async (req, auth) => {
  rateLimit(req, 'briefing', 10, 300);
  const body = await parseBody(req, postSchema);
  const ws = await queryOne<{ timezone: string; name: string }>(`SELECT timezone, name FROM workspaces WHERE id = $1`, [auth.workspace.id]);
  const res = await generateReport({
    workspaceId: auth.workspace.id,
    userId: auth.user.id,
    userName: auth.user.name,
    workspaceName: ws?.name,
    timezone: ws?.timezone,
    kind: body.kind ?? 'daily',
    force: body.force,
    trigger: 'user',
  });
  return ok({ briefing: res.report, cached: res.cached, model: res.model });
});
