import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query } from '@/server/db';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const members = await query<any>(
    `SELECT m.user_id, m.role, m.created_at AS joined_at, u.name, u.email,
            (SELECT count(*) FROM tasks t WHERE t.assignee_id = m.user_id AND t.workspace_id = m.workspace_id AND t.status <> 'done' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE)::int AS overdue_tasks,
            (SELECT count(*) FROM tasks t WHERE t.assignee_id = m.user_id AND t.workspace_id = m.workspace_id AND t.status <> 'done')::int AS open_tasks,
            (SELECT count(*) FROM ideas i WHERE i.owner_id = m.user_id AND i.workspace_id = m.workspace_id AND i.archived_at IS NULL)::int AS ideas_owned,
            (SELECT count(*) FROM projects p WHERE p.owner_id = m.user_id AND p.workspace_id = m.workspace_id AND p.archived_at IS NULL)::int AS projects_owned
     FROM memberships m JOIN users u ON u.id = m.user_id
     WHERE m.workspace_id = $1
     ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, m.created_at ASC`,
    [auth.workspace.id]
  );
  return ok({ members, workspace_kind: auth.workspace.kind });
});
