import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { db, query, tx } from '@/server/db';
import { record } from '@/server/events';

export const dynamic = 'force-dynamic';

/** Tables included in an in-app backup. Order matters for foreign keys. */
const BACKUP_TABLES = ['ideas', 'projects', 'tasks', 'milestones', 'memories', 'comments', 'decisions'];

/** Admin backup download: all core workspace data as one JSON file. */
export const GET = authed(
  async (_req, auth) => {
    const wsId = auth.workspace.id;
    const tables: Record<string, unknown[]> = {};
    for (const table of BACKUP_TABLES) {
      tables[table] = await query(`SELECT * FROM ${table} WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
    }
    const data = {
      format: 'avel-brain-backup',
      version: 1,
      exported_at: new Date().toISOString(),
      workspace_id: wsId,
      workspace_name: auth.workspace.name,
      note: 'Restore into the same workspace. Restore replaces ideas, projects, tasks, milestones, memories, comments and decisions in this workspace with the rows in this file.',
      tables,
    };
    const filename = `avel-brain-backup-${new Date().toISOString().slice(0, 10)}.json`;
    return new Response(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  },
  { role: 'admin' }
);

const restoreSchema = z.object({
  confirm: z.literal('RESTORE'),
  data: z.object({
    format: z.literal('avel-brain-backup'),
    workspace_id: z.string(),
    tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
  }),
});

/** Admin restore: replace core workspace rows with the rows from a backup file. */
export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, restoreSchema);
    const wsId = auth.workspace.id;
    if (body.data.workspace_id !== wsId) {
      throw new ApiError(422, 'This backup belongs to another workspace. Restore it from that workspace.', 'wrong_workspace');
    }
    const d = await db();
    const colRows = await d.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [BACKUP_TABLES]
    );
    const colsByTable = new Map<string, Set<string>>();
    for (const r of colRows.rows) {
      if (!colsByTable.has(r.table_name)) colsByTable.set(r.table_name, new Set());
      colsByTable.get(r.table_name)!.add(r.column_name);
    }
    let restored = 0;
    try {
      await tx(async (t) => {
        for (const table of [...BACKUP_TABLES].reverse()) {
          await t.query(`DELETE FROM ${table} WHERE workspace_id = $1`, [wsId]);
        }
        for (const table of BACKUP_TABLES) {
          const allowed = colsByTable.get(table) ?? new Set<string>();
          const rows = body.data.tables[table] ?? [];
          for (const row of rows) {
            if (!row || typeof row !== 'object') continue;
            if (row.workspace_id !== wsId) continue;
            const cols = Object.keys(row).filter((c) => allowed.has(c));
            if (!cols.length) continue;
            const values = cols.map((c) => row[c] ?? null);
            const marks = cols.map((_, i) => `$${i + 1}`).join(',');
            await t.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${marks})`, values);
            restored += 1;
          }
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'unknown error';
      throw new ApiError(422, `Restore failed and nothing was changed: ${msg.slice(0, 300)}`, 'restore_failed');
    }
    await record({
      workspaceId: wsId,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'workspace.restored',
      entityType: 'workspace',
      entityId: wsId,
      summary: `Workspace restored from backup (${restored} rows)`,
    });
    return ok({ restored, tables: BACKUP_TABLES });
  },
  { role: 'admin' }
);
