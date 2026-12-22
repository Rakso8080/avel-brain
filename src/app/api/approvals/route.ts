import { authed } from '@/server/route';
import { ok } from '@/server/http';
import { query } from '@/server/db';

export const dynamic = 'force-dynamic';

export const GET = authed(
  async (_req, auth) => {
    const pending = await query<any>(
      `SELECT ap.*, a.name AS agent_name, a.avatar AS agent_avatar, a.key AS agent_key, r.task AS run_task, r.status AS run_status
       FROM approvals ap LEFT JOIN agents a ON a.id = ap.agent_id LEFT JOIN agent_runs r ON r.id = ap.agent_run_id
       WHERE ap.workspace_id = $1 AND ap.status = 'pending' ORDER BY ap.created_at DESC LIMIT 50`,
      [auth.workspace.id]
    );
    const decided = await query<any>(
      `SELECT ap.*, a.name AS agent_name, a.avatar AS agent_avatar, a.key AS agent_key, r.task AS run_task, u.name AS decided_by_name
       FROM approvals ap LEFT JOIN agents a ON a.id = ap.agent_id LEFT JOIN users u ON u.id = ap.decided_by LEFT JOIN agent_runs r ON r.id = ap.agent_run_id
       WHERE ap.workspace_id = $1 AND ap.status <> 'pending' ORDER BY ap.decided_at DESC NULLS LAST LIMIT 40`,
      [auth.workspace.id]
    );
    return ok({ pending, decided });
  },
  { role: 'admin' }
);
