import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseQuery } from '@/server/http';
import { query } from '@/server/db';

export const dynamic = 'force-dynamic';

const qSchema = z.object({ since: z.string().max(40).optional() });

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  const since = q.since && !Number.isNaN(Date.parse(q.since)) ? new Date(q.since).toISOString() : new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const events = await query<any>(
    `SELECT id, type, title, detail, node_key, entity_type, entity_id, weight, created_at
     FROM brain_events WHERE workspace_id = $1 AND created_at > $2::timestamptz ORDER BY created_at ASC LIMIT 50`,
    [auth.workspace.id, since]
  );
  return ok({ events, server_time: new Date().toISOString() });
});
