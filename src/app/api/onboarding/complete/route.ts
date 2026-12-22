import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { db } from '@/server/db';
import { record } from '@/server/events';

export const POST = authed(async (_req, auth) => {
  const d = await db();
  await d.query(`UPDATE workspaces SET settings = COALESCE(settings, '{}'::jsonb) || '{"onboarding_done": true}'::jsonb WHERE id = $1`, [auth.workspace.id]);
  await record({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'onboarding.completed', entityType: 'workspace', entityId: auth.workspace.id, summary: 'Onboarding completed. Business Brain is ready.' });
  return ok({ ok: true });
});
