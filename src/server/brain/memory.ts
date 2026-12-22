import crypto from 'node:crypto';
import { db, query, queryOne } from '../db';
import { record } from '../events';
import { notFound, ApiError } from '../http';
import { embedTexts, vectorLiteral } from '../ai/router';
import { MEMORY_CATEGORIES, MEMORY_CATEGORY_LABELS, type MemoryCategory } from '@/lib/types';

export interface MemoryRow {
  id: string;
  workspace_id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  owner_id: string | null;
  visibility: 'workspace' | 'private';
  source_type: string | null;
  source_id: string | null;
  importance: number;
  version: number;
  archived_at: string | null;
  deleted_at: string | null;
  embedding_model: string | null;
  created_at: string;
  updated_at: string;
}

export function defaultVisibility(category: MemoryCategory): 'private' | 'workspace' {
  return category === 'profile' || category === 'conversation' ? 'private' : 'workspace';
}

export async function tryEmbedMemory(workspaceId: string, id: string, title: string, content: string): Promise<boolean> {
  try {
    const res = await embedTexts(workspaceId, [`${title}\n${content}`], 'memory');
    if (!res || !res.vectors[0]) return false;
    const d = await db();
    await d.query(`UPDATE memories SET embedding = $1::vector, embedding_model = $2 WHERE id = $3`, [vectorLiteral(res.vectors[0]), res.model, id]);
    return true;
  } catch {
    return false;
  }
}

export interface CreateMemoryInput {
  workspaceId: string;
  userId: string | null;
  actorType?: 'user' | 'agent' | 'system';
  actorId?: string | null;
  actorName?: string | null;
  category: MemoryCategory;
  title: string;
  content: string;
  visibility?: 'private' | 'workspace';
  importance?: number;
  sourceType?: string | null;
  sourceId?: string | null;
  ownerId?: string | null;
  addEvent?: boolean;
  embed?: boolean;
}

export async function createMemory(input: CreateMemoryInput): Promise<MemoryRow> {
  if (!MEMORY_CATEGORIES.includes(input.category)) {
    throw new ApiError(422, `Unknown memory category: ${input.category}`);
  }
  const title = input.title.trim().slice(0, 200);
  const content = input.content.trim().slice(0, 20000);
  if (!title || !content) throw new ApiError(422, 'A memory needs a title and content.');
  const visibility = input.visibility ?? defaultVisibility(input.category);
  const ownerId = input.ownerId ?? input.userId ?? null;
  const id = crypto.randomUUID();
  const importance = Math.max(1, Math.min(5, Math.round(input.importance ?? 3)));
  const d = await db();
  await d.query(
    `INSERT INTO memories (id, workspace_id, category, title, content, owner_id, visibility, source_type, source_id, importance)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, input.workspaceId, input.category, title, content, ownerId, visibility, input.sourceType ?? null, input.sourceId ?? null, importance]
  );
  await d.query(
    `INSERT INTO memory_versions (memory_id, workspace_id, version, title, content, changed_by) VALUES ($1,$2,1,$3,$4,$5)`,
    [id, input.workspaceId, title, content, input.userId]
  );
  if (input.embed !== false) await tryEmbedMemory(input.workspaceId, id, title, content);
  await record({
    workspaceId: input.workspaceId,
    actorType: input.actorType ?? 'user',
    actorId: input.actorId ?? input.userId,
    actorName: input.actorName ?? null,
    action: 'memory.created',
    entityType: 'memory',
    entityId: id,
    summary: `Memory saved: ${title}`,
    meta: { category: input.category, visibility },
    brain:
      input.addEvent === false
        ? null
        : {
            type: 'memory.created',
            title: `Memory saved: ${title}`,
            detail: `${MEMORY_CATEGORY_LABELS[input.category]} · ${visibility === 'private' ? 'Private' : 'Workspace'}`,
            entityType: 'memory',
            entityId: id,
            nodeKey: `memory:${id}`,
          },
  });
  const row = await queryOne<MemoryRow>(`SELECT * FROM memories WHERE id = $1`, [id]);
  return row!;
}

export async function getVisibleMemory(workspaceId: string, userId: string, id: string, opts: { includeDeleted?: boolean; includeArchived?: boolean } = {}): Promise<MemoryRow | null> {
  const row = await queryOne<MemoryRow>(`SELECT * FROM memories WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!row) return null;
  if (row.visibility === 'private' && row.owner_id !== userId) return null;
  if (!opts.includeDeleted && row.deleted_at) return null;
  if (!opts.includeArchived && row.archived_at) return null;
  return row;
}

export interface UpdateMemoryInput {
  workspaceId: string;
  userId: string;
  id: string;
  title?: string;
  content?: string;
  category?: MemoryCategory;
  importance?: number;
  visibility?: 'private' | 'workspace';
  actorType?: 'user' | 'agent';
  actorName?: string | null;
}

export async function updateMemory(input: UpdateMemoryInput): Promise<MemoryRow> {
  const existing = await getVisibleMemory(input.workspaceId, input.userId, input.id);
  if (!existing) throw notFound('Memory not found.');
  const title = (input.title ?? existing.title).trim().slice(0, 200);
  const content = (input.content ?? existing.content).trim().slice(0, 20000);
  if (!title || !content) throw new ApiError(422, 'A memory needs a title and content.');
  const category = input.category ?? existing.category;
  if (!MEMORY_CATEGORIES.includes(category)) throw new ApiError(422, 'Unknown memory category.');
  const importance = input.importance != null ? Math.max(1, Math.min(5, Math.round(input.importance))) : existing.importance;
  const visibility = input.visibility ?? existing.visibility;
  const nextVersion = existing.version + 1;
  const d = await db();
  await d.query(
    `UPDATE memories SET title=$1, content=$2, category=$3, importance=$4, visibility=$5, version=$6, updated_at=now(), embedding=NULL, embedding_model=NULL WHERE id=$7 AND workspace_id=$8`,
    [title, content, category, importance, visibility, nextVersion, input.id, input.workspaceId]
  );
  await d.query(
    `INSERT INTO memory_versions (memory_id, workspace_id, version, title, content, changed_by) VALUES ($1,$2,$3,$4,$5,$6)`,
    [input.id, input.workspaceId, nextVersion, title, content, input.userId]
  );
  await tryEmbedMemory(input.workspaceId, input.id, title, content);
  await record({
    workspaceId: input.workspaceId,
    actorType: input.actorType ?? 'user',
    actorId: input.userId,
    actorName: input.actorName ?? null,
    action: 'memory.updated',
    entityType: 'memory',
    entityId: input.id,
    summary: `Memory updated: ${title}`,
    brain: { type: 'memory.updated', title: `Memory updated: ${title}`, entityType: 'memory', entityId: input.id, nodeKey: `memory:${input.id}` },
  });
  const row = await queryOne<MemoryRow>(`SELECT * FROM memories WHERE id = $1`, [input.id]);
  return row!;
}

export async function setMemoryFlags(
  workspaceId: string,
  userId: string,
  id: string,
  flags: { archived?: boolean; deleted?: boolean }
): Promise<MemoryRow> {
  const existing = await getVisibleMemory(workspaceId, userId, id, { includeDeleted: true, includeArchived: true });
  if (!existing) throw notFound('Memory not found.');
  const d = await db();
  if (flags.archived !== undefined) {
    await d.query(`UPDATE memories SET archived_at = ${flags.archived ? 'now()' : 'NULL'}, updated_at = now() WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  }
  if (flags.deleted !== undefined) {
    await d.query(`UPDATE memories SET deleted_at = ${flags.deleted ? 'now()' : 'NULL'}, updated_at = now() WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  }
  await record({
    workspaceId,
    action: flags.deleted === true ? 'memory.deleted' : flags.deleted === false ? 'memory.restored' : flags.archived ? 'memory.archived' : 'memory.unarchived',
    entityType: 'memory',
    entityId: id,
    summary: `${flags.deleted === true ? 'Memory deleted' : flags.deleted === false ? 'Memory restored' : flags.archived ? 'Memory archived' : 'Memory unarchived'}: ${existing.title}`,
    brain:
      flags.deleted === true
        ? { type: 'memory.deleted', title: `Memory deleted: ${existing.title}`, entityType: 'memory', entityId: id, nodeKey: `memory:${id}`, weight: 0.5 }
        : null,
  });
  const row = await queryOne<MemoryRow>(`SELECT * FROM memories WHERE id = $1`, [id]);
  return row!;
}

export async function purgeMemory(workspaceId: string, userId: string, id: string): Promise<void> {
  const existing = await getVisibleMemory(workspaceId, userId, id, { includeDeleted: true, includeArchived: true });
  if (!existing) throw notFound('Memory not found.');
  const d = await db();
  await d.query(`DELETE FROM memories WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  await record({
    workspaceId,
    action: 'memory.purged',
    entityType: 'memory',
    entityId: null,
    summary: `Memory permanently deleted: ${existing.title}`,
  });
}

export async function linkMemories(workspaceId: string, fromId: string, toId: string, relation = 'related'): Promise<void> {
  if (fromId === toId) return;
  const d = await db();
  await d.query(
    `INSERT INTO memory_links (workspace_id, from_memory_id, to_memory_id, relation) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
    [workspaceId, fromId, toId, relation]
  );
}

export interface ListMemoryFilter {
  workspaceId: string;
  userId: string;
  category?: MemoryCategory;
  q?: string;
  archived?: boolean;
  deleted?: boolean;
  limit?: number;
}

export async function listMemories(f: ListMemoryFilter): Promise<MemoryRow[]> {
  const params: unknown[] = [f.workspaceId, f.userId];
  let where = `workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2)`;
  where += f.deleted ? ` AND deleted_at IS NOT NULL` : ` AND deleted_at IS NULL`;
  where += f.archived ? ` AND archived_at IS NOT NULL` : ` AND archived_at IS NULL`;
  if (f.category) {
    params.push(f.category);
    where += ` AND category = $${params.length}`;
  }
  if (f.q?.trim()) {
    params.push(`%${f.q.trim().replace(/[%_]/g, '')}%`);
    where += ` AND (title ILIKE $${params.length} OR content ILIKE $${params.length})`;
  }
  params.push(Math.min(200, f.limit ?? 100));
  return query<MemoryRow>(`SELECT * FROM memories WHERE ${where} ORDER BY updated_at DESC LIMIT $${params.length}`, params);
}

export async function memoryVersions(workspaceId: string, userId: string, id: string) {
  const mem = await getVisibleMemory(workspaceId, userId, id, { includeDeleted: true, includeArchived: true });
  if (!mem) throw notFound('Memory not found.');
  return query<{ id: string; version: number; title: string; content: string; changed_by: string | null; created_at: string }>(
    `SELECT id, version, title, content, changed_by, created_at FROM memory_versions WHERE memory_id = $1 ORDER BY version DESC`,
    [id]
  );
}
