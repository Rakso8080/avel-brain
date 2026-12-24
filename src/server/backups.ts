import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { dataDir } from './config';
import { db, query, queryOne } from './db';
import { logActivity } from './events';

/**
 * Automatic server-side backups.
 *
 * The worker saves one gzip JSON snapshot per workspace per day into DATA_DIR/backups.
 * The snapshot holds workspace rows (ideas, projects, tasks, memories, launch data,
 * decisions, sources, feedback, ...). Uploaded files are not included; keep UPLOAD_DIR
 * on a persistent volume. Only the newest BACKUP_KEEP files per workspace are kept.
 */
export const BACKUP_TABLES = [
  'ideas',
  'idea_versions',
  'idea_links',
  'memories',
  'memory_versions',
  'projects',
  'tasks',
  'milestones',
  'comments',
  'documents',
  'simulations',
  'opportunities',
  'research_topics',
  'launch_projects',
  'launch_tasks',
  'launch_research_runs',
  'launch_documents',
  'compliance_requirements',
  'decisions',
  'agents',
  'agent_runs',
  'approvals',
  'conversations',
  'messages',
  'sources',
  'customer_feedback',
] as const;

const BACKUP_KEEP = 14;

export interface BackupFile {
  name: string;
  size: number;
  modified_at: string;
}

export function backupsDir(): string {
  return path.join(dataDir(), 'backups');
}

function dateInTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** List saved server backups, newest first. */
export function listBackups(): BackupFile[] {
  const dir = backupsDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json.gz'))
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, size: st.size, modified_at: st.mtime.toISOString() };
    })
    .sort((a, b) => (a.modified_at < b.modified_at ? 1 : -1));
}

function pruneOld(prefix: string): void {
  const files = listBackups().filter((f) => f.name.startsWith(prefix));
  for (const f of files.slice(BACKUP_KEEP)) {
    try {
      fs.unlinkSync(path.join(backupsDir(), f.name));
    } catch {
      /* ignore */
    }
  }
}

/** Write one gzip JSON snapshot for a workspace and update its last-backup markers. */
export async function createWorkspaceBackup(workspaceId: string): Promise<{ file: string; bytes: number; rows: number }> {
  const ws = await queryOne<{ id: string; name: string; timezone: string }>(
    `SELECT id, name, timezone FROM workspaces WHERE id = $1`,
    [workspaceId]
  );
  if (!ws) throw new Error('Workspace not found for backup.');
  const tables: Record<string, unknown[]> = {};
  let rows = 0;
  for (const table of BACKUP_TABLES) {
    try {
      const res = await query(`SELECT * FROM ${table} WHERE workspace_id = $1`, [workspaceId]);
      tables[table] = res;
      rows += res.length;
    } catch (err) {
      // Older installations may not have every table yet; skip missing ones.
      if (!/does not exist/i.test(err instanceof Error ? err.message : String(err))) throw err;
      tables[table] = [];
    }
  }
  const members = await query(
    `SELECT u.name, u.email, m.role, m.created_at FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1`,
    [workspaceId]
  );
  const now = new Date();
  const payload = {
    format: 'avel-brain-server-backup',
    export_version: 3,
    created_at: now.toISOString(),
    workspace: { id: ws.id, name: ws.name },
    members,
    tables,
  };
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
  const dir = backupsDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const prefix = `avel-${ws.id.slice(0, 8)}-`;
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = `${prefix}${stamp}.json.gz`;
  fs.writeFileSync(path.join(dir, file), gz, { mode: 0o600 });
  pruneOld(prefix);

  const d = await db();
  await d.query(`UPDATE workspaces SET settings = COALESCE(settings, '{}'::jsonb) || $1::jsonb WHERE id = $2`, [
    JSON.stringify({ last_backup_date: dateInTz(ws.timezone), last_backup_file: file, last_backup_at: now.toISOString() }),
    workspaceId,
  ]);
  await logActivity({
    workspaceId,
    actorType: 'system',
    actorName: 'Backup',
    action: 'backup.created',
    entityType: 'workspace',
    entityId: workspaceId,
    summary: `Server backup saved: ${file} (${rows} rows, ${Math.max(1, Math.round(gz.length / 1024))} KB)`,
  });
  return { file, bytes: gz.length, rows };
}
