import { EventEmitter } from 'node:events';
import { db, query, queryOne } from './db';

/**
 * Neural activity feed.
 *
 * Every row is an operational signal recorded at the moment a real backend step happens
 * (request received, knowledge searched, tool ran, agent paused for approval, output ready).
 * The 3D brain consumes these rows through /api/brain/stream. Nothing here is simulated:
 * if no row is written, the brain stays idle.
 */

export type NeuralRegion = 'input' | 'knowledge' | 'research' | 'reasoning' | 'strategy' | 'finance' | 'execution' | 'output';
export type NeuralTone =
  | 'input'
  | 'knowledge'
  | 'research'
  | 'reasoning'
  | 'strategy'
  | 'finance'
  | 'execution'
  | 'output'
  | 'approval'
  | 'error'
  | 'neutral';
export type NeuralStatus = 'started' | 'progress' | 'complete' | 'failed' | 'waiting';

export const NEURAL_REGIONS: readonly NeuralRegion[] = ['input', 'knowledge', 'research', 'reasoning', 'strategy', 'finance', 'execution', 'output'];
export const NEURAL_TONES: readonly NeuralTone[] = ['input', 'knowledge', 'research', 'reasoning', 'strategy', 'finance', 'execution', 'output', 'approval', 'error', 'neutral'];
export const NEURAL_STATUSES: readonly NeuralStatus[] = ['started', 'progress', 'complete', 'failed', 'waiting'];

const g = globalThis as unknown as { __avelNeuralBus?: EventEmitter };

function bus(): EventEmitter {
  if (!g.__avelNeuralBus) {
    g.__avelNeuralBus = new EventEmitter();
    g.__avelNeuralBus.setMaxListeners(500);
  }
  return g.__avelNeuralBus;
}

/** Wake all open streams for a workspace so they read the new rows immediately. */
export function onNeuralWake(workspaceId: string, cb: () => void): () => void {
  const key = `ws:${workspaceId}`;
  bus().on(key, cb);
  return () => {
    bus().off(key, cb);
  };
}

export interface NeuralInput {
  workspaceId: string;
  kind: string;
  region: NeuralRegion;
  tone: NeuralTone;
  status: NeuralStatus;
  label: string;
  detail?: string | null;
  requestId?: string | null;
  opKey?: string | null;
  actorName?: string | null;
  agentKey?: string | null;
  entityType?: string | null;
  entityId?: string | null;
}

function clean(value: string | null | undefined, max: number): string | null {
  if (!value) return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
}

/** Record one neural signal. Errors are swallowed so visualisation never breaks real work. */
export async function emitNeural(e: NeuralInput): Promise<void> {
  try {
    const d = await db();
    await d.query(
      `INSERT INTO neural_events (workspace_id, request_id, op_key, kind, tone, status, region, label, detail, actor_name, agent_key, entity_type, entity_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        e.workspaceId,
        e.requestId ?? null,
        e.opKey ?? null,
        e.kind.slice(0, 60),
        (NEURAL_TONES as readonly string[]).includes(e.tone) ? e.tone : 'neutral',
        (NEURAL_STATUSES as readonly string[]).includes(e.status) ? e.status : 'progress',
        (NEURAL_REGIONS as readonly string[]).includes(e.region) ? e.region : 'reasoning',
        clean(e.label, 180) ?? e.kind.slice(0, 60),
        clean(e.detail, 220),
        clean(e.actorName, 80),
        clean(e.agentKey, 40),
        clean(e.entityType, 40),
        e.entityId ? String(e.entityId).slice(0, 80) : null,
      ]
    );
    bus().emit(`ws:${e.workspaceId}`);
  } catch (err) {
    console.warn('[neural] emit skipped:', err instanceof Error ? err.message.slice(0, 160) : 'unknown error');
  }
}

/** Which brain region each real agent works in. */
export function neuralRegionForAgent(key: string | null | undefined): NeuralRegion {
  switch ((key ?? '').toLowerCase()) {
    case 'ceo':
    case 'innovation':
    case 'growth':
      return 'strategy';
    case 'research':
      return 'research';
    case 'finance':
      return 'finance';
    case 'critical':
      return 'reasoning';
    case 'project':
      return 'execution';
    default:
      return 'execution';
  }
}

export interface NeuralToolRoute {
  region: NeuralRegion;
  tone: NeuralTone;
  label: string;
}

/** Map a real tool name to the region that performs its work. */
export function toolRoute(tool: string): NeuralToolRoute {
  switch (tool) {
    case 'search_knowledge':
      return { region: 'knowledge', tone: 'knowledge', label: 'Searching workspace knowledge' };
    case 'get_workspace_overview':
      return { region: 'knowledge', tone: 'knowledge', label: 'Reading workspace overview' };
    case 'list_ideas':
      return { region: 'knowledge', tone: 'knowledge', label: 'Listing ideas' };
    case 'get_idea':
      return { region: 'knowledge', tone: 'knowledge', label: 'Reading an idea' };
    case 'list_projects':
      return { region: 'knowledge', tone: 'knowledge', label: 'Listing projects' };
    case 'list_tasks':
      return { region: 'knowledge', tone: 'knowledge', label: 'Listing tasks' };
    case 'recent_decisions':
      return { region: 'knowledge', tone: 'knowledge', label: 'Reading recent decisions' };
    case 'web_research':
      return { region: 'research', tone: 'research', label: 'Researching the web' };
    case 'simulate_business':
      return { region: 'finance', tone: 'finance', label: 'Running a business simulation' };
    case 'create_memory':
      return { region: 'knowledge', tone: 'knowledge', label: 'Saving a memory' };
    case 'create_idea':
    case 'update_idea':
      return { region: 'strategy', tone: 'strategy', label: tool === 'create_idea' ? 'Creating an idea' : 'Updating an idea' };
    case 'create_project':
      return { region: 'execution', tone: 'execution', label: 'Creating a project' };
    case 'create_task':
      return { region: 'execution', tone: 'execution', label: 'Creating a task' };
    case 'send_email':
      return { region: 'execution', tone: 'execution', label: 'Preparing an email' };
    case 'delegate_agent':
      return { region: 'execution', tone: 'execution', label: 'Delegating to another agent' };
    default:
      return { region: 'execution', tone: 'execution', label: tool.replace(/_/g, ' ') || 'Running a tool' };
  }
}

export function toolName(tool: string): string {
  return toolRoute(tool).label;
}

export interface NeuralRow {
  id: number;
  kind: string;
  tone: NeuralTone;
  status: NeuralStatus;
  region: NeuralRegion;
  label: string;
  detail: string | null;
  request_id: string | null;
  op_key: string | null;
  actor_name: string | null;
  agent_key: string | null;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
}

const ROW_COLUMNS = `id, kind, tone, status, region, label, detail, request_id, op_key, actor_name, agent_key, entity_type, entity_id, created_at`;

function toRow(r: any): NeuralRow {
  return { ...r, id: Number(r.id) };
}

/** Next rows after a cursor, oldest first. */
export async function listNeuralAfter(workspaceId: string, afterId: number, limit = 120): Promise<NeuralRow[]> {
  const rows = await query<any>(
    `SELECT ${ROW_COLUMNS} FROM neural_events WHERE workspace_id = $1 AND id > $2 ORDER BY id ASC LIMIT $3`,
    [workspaceId, afterId, limit]
  );
  return rows.map(toRow);
}

export interface NeuralSnapshot {
  cursor: number;
  server_time: string;
  halted: boolean;
  recent: NeuralRow[];
  /** Operations still open from the event feed (chat reasoning, tools, documents, research, agents). */
  active_ops: NeuralRow[];
  active_runs: { id: string; task: string; status: string; trigger: string | null; created_at: string; started_at: string | null; agent_name: string | null; agent_key: string | null }[];
  pending_approvals: { id: string; action: string; summary: string; created_at: string }[];
}

/** Current backend state so a fresh client can rebuild the brain without replaying old animations. */
export async function neuralSnapshot(workspaceId: string): Promise<NeuralSnapshot> {
  const maxRow = await queryOne<{ id: string | null }>(`SELECT MAX(id)::text AS id FROM neural_events WHERE workspace_id = $1`, [workspaceId]);
  const recentRaw = await query<any>(`SELECT ${ROW_COLUMNS} FROM neural_events WHERE workspace_id = $1 ORDER BY id DESC LIMIT 12`, [workspaceId]);
  const runs = await query<any>(
    `SELECT r.id, r.task, r.status, r.trigger, r.created_at, r.started_at, a.name AS agent_name, a.key AS agent_key
     FROM agent_runs r LEFT JOIN agents a ON a.id = r.agent_id
     WHERE r.workspace_id = $1 AND r.status IN ('queued','running','waiting_approval') AND r.parent_run_id IS DISTINCT FROM r.id
     ORDER BY r.created_at DESC LIMIT 12`,
    [workspaceId]
  );
  const approvals = await query<any>(
    `SELECT id, action, summary, created_at FROM approvals WHERE workspace_id = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 12`,
    [workspaceId]
  );
  const ws = await queryOne<{ settings: { halt_agents?: boolean } | null }>(`SELECT settings FROM workspaces WHERE id = $1`, [workspaceId]);
  const opRaw = await query<any>(
    `SELECT DISTINCT ON (op_key) ${ROW_COLUMNS} FROM neural_events
     WHERE workspace_id = $1 AND op_key IS NOT NULL AND created_at > now() - interval '30 minutes'
     ORDER BY op_key, id DESC`,
    [workspaceId]
  );
  const activeOps = opRaw.map(toRow).filter((r) => r.status === 'started' || r.status === 'progress' || r.status === 'waiting');
  return {
    cursor: Number(maxRow?.id ?? 0),
    server_time: new Date().toISOString(),
    halted: !!ws?.settings?.halt_agents,
    recent: recentRaw.map(toRow).reverse(),
    active_ops: activeOps,
    active_runs: runs,
    pending_approvals: approvals,
  };
}

/** Keep the feed table small: drop rows older than three days. */
export async function cleanupNeuralEvents(): Promise<void> {
  await query(`DELETE FROM neural_events WHERE created_at < now() - interval '3 days'`);
  // Workspaces can set a data retention period. Apply it to logs and error records.
  const rows = await query<{ id: string; days: number }>(
    `SELECT id, (settings->>'retention_days')::int AS days FROM workspaces WHERE settings ? 'retention_days' AND (settings->>'retention_days') ~ '^[0-9]+$'`
  );
  for (const r of rows) {
    if (!r.days || r.days < 7) continue;
    await query(`DELETE FROM neural_events WHERE workspace_id = $1 AND created_at < now() - ($2::int * interval '1 day')`, [r.id, r.days]);
    await query(`DELETE FROM app_errors WHERE workspace_id = $1 AND created_at < now() - ($2::int * interval '1 day')`, [r.id, r.days]);
  }
}
