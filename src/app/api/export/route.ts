import { z } from 'zod';
import { authed } from '@/server/route';
import { parseQuery, ApiError } from '@/server/http';
import { query } from '@/server/db';
import { toCsv } from '@/server/csv';

export const dynamic = 'force-dynamic';

const qSchema = z.object({
  type: z.enum(['ideas', 'projects', 'tasks', 'memories', 'activity']),
});

/** CSV export for ideas, projects, tasks, memories and the audit log (activity). */
export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  const wsId = auth.workspace.id;
  const uid = auth.user.id;
  const isAdmin = auth.role === 'admin' || auth.role === 'owner';
  let rows: Record<string, unknown>[] = [];
  if (q.type === 'ideas') {
    rows = await query(`SELECT * FROM ideas WHERE workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2) ORDER BY created_at`, [wsId, uid]);
  } else if (q.type === 'projects') {
    rows = await query(`SELECT * FROM projects WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  } else if (q.type === 'tasks') {
    rows = await query(`SELECT * FROM tasks WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  } else if (q.type === 'memories') {
    rows = await query(`SELECT * FROM memories WHERE workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2) ORDER BY created_at`, [wsId, uid]);
  } else {
    if (!isAdmin) throw new ApiError(403, 'Only workspace administrators can export the audit log.', 'forbidden');
    rows = await query(`SELECT * FROM activity_log WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  }
  const csv = toCsv(rows);
  const filename = `avel-brain-${q.type}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
});
