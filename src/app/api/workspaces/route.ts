import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { db, tx } from '@/server/db';
import { setActiveWorkspace } from '@/server/auth';
import { bootstrapWorkspace } from '@/server/workspace';
import { record } from '@/server/events';

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(['personal', 'team']).default('personal'),
});

export const POST = authed(async (req, auth) => {
  const body = await parseBody(req, schema);
  const existing = auth.workspaces.length;
  if (existing >= 10) throw new ApiError(422, 'Workspace limit reached.');
  const created = await tx(async (t) => {
    const w = await t.query<{ id: string }>(
      `INSERT INTO workspaces (name, kind, language, timezone, currency, created_by, settings) VALUES ($1,$2,$3,$4,$5,$6,'{}'::jsonb) RETURNING id`,
      [body.name, body.kind, auth.workspace.language, auth.workspace.timezone, auth.workspace.currency, auth.user.id]
    );
    const id = w.rows[0].id;
    await t.query(`INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1,$2,'owner')`, [id, auth.user.id]);
    return id;
  });
  await bootstrapWorkspace(created, auth.user.id);
  await setActiveWorkspace(auth.sessionId, created);
  await record({ workspaceId: created, actorId: auth.user.id, actorName: auth.user.name, action: 'workspace.created', entityType: 'workspace', entityId: created, summary: `Workspace “${body.name}” created` });
  return ok({ ok: true, workspace_id: created }, 201);
});
