import { query } from '../db';
import { embedTexts, embeddingStatus, vectorLiteral } from '../ai/router';
import type { Citation, MemoryCategory } from '@/lib/types';

const STOP = new Set(
  'the and for with that this from have what your about which would could should there their them they into over under when where will been were are was how why who its our you can does did not but all any more most some such than then also just like make made use used using need want get got let me my i a an of to in on is it be as at by or if do so we us he she his her has had no yes please tell show give find'.split(
    ' '
  )
);

export function buildTsQuery(q: string): string | null {
  const terms = Array.from(
    new Set(
      q
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((t) => t.length >= 2 && t.length <= 40 && !STOP.has(t))
    )
  ).slice(0, 12);
  if (!terms.length) return null;
  return terms.join(' | ');
}

export interface RetrievedMemory {
  id: string;
  category: MemoryCategory;
  title: string;
  snippet: string;
  content: string;
  score: number;
  via: 'semantic' | 'keyword' | 'hybrid' | 'recent';
  visibility: 'workspace' | 'private';
  source_type: string | null;
  source_id: string | null;
  importance: number;
  created_at: string;
}

export interface RetrievedChunk {
  id: string;
  document_id: string;
  document_name: string;
  chunk_index: number;
  page: number | null;
  content: string;
  score: number;
  via: 'semantic' | 'keyword' | 'hybrid';
}

export interface RetrievedIdea {
  id: string;
  name: string;
  snippet: string;
  status: string;
  category: string;
  score: number;
  via: 'semantic' | 'keyword' | 'hybrid' | 'recent';
}

export interface ProjectLite {
  id: string;
  name: string;
  status: string;
  description: string;
  target_date: string | null;
  open_tasks: number;
  total_tasks: number;
}

export interface ContextPackage {
  memories: RetrievedMemory[];
  chunks: RetrievedChunk[];
  ideas: RetrievedIdea[];
  projects: ProjectLite[];
  citations: Citation[];
  mode: 'hybrid' | 'keyword' | 'recent';
  semantic: boolean;
}

interface Scored<T> {
  row: T;
  score: number;
  via: 'semantic' | 'keyword' | 'hybrid' | 'recent';
}

function mergeScored<T extends { id: string }>(
  semantic: { row: T; score: number }[],
  keyword: { row: T; rank: number }[],
  limit: number
): Scored<T>[] {
  const map = new Map<string, Scored<T>>();
  for (const s of semantic) {
    map.set(s.row.id, { row: s.row, score: Math.max(0, s.score), via: 'semantic' });
  }
  for (const k of keyword) {
    const bonus = Math.min(0.25, Number(k.rank || 0) * 0.1);
    const cur = map.get(k.row.id);
    if (cur) {
      cur.score += bonus;
      cur.via = 'hybrid';
    } else {
      map.set(k.row.id, { row: k.row, score: 0.4 + bonus, via: 'keyword' });
    }
  }
  return [...map.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

function snippetOf(text: string, len = 220): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  return clean.length > len ? clean.slice(0, len - 1) + '…' : clean;
}

let tsQueryBroken = false;

async function safeQuery<T = any>(sql: string, params: unknown[]): Promise<T[]> {
  try {
    return await query<T>(sql, params);
  } catch (err) {
    console.warn('[retrieval] query failed:', err instanceof Error ? err.message.slice(0, 160) : err);
    return [];
  }
}

/**
 * Retrieve the most relevant, permission-filtered workspace knowledge for a query.
 * Uses pgvector semantic search when embeddings are configured, combined with full-text search.
 * Only items the user is allowed to see are ever returned.
 */
export async function retrieveContext(args: {
  workspaceId: string;
  userId: string;
  query: string;
  limits?: { memories?: number; chunks?: number; ideas?: number; projects?: number };
  includeProjects?: boolean;
  /** When true, only workspace-visible rows are returned, even if the caller owns private rows. Use this for shared artifacts such as decisions and launch documents. */
  workspaceOnly?: boolean;
}): Promise<ContextPackage> {
  const { workspaceId } = args;
  // A valid nil UUID matches no real owner, so every "workspace OR owner_id = $n" filter becomes workspace-only.
  const userId = args.workspaceOnly ? '00000000-0000-0000-0000-000000000000' : args.userId;
  const lim = { memories: 7, chunks: 6, ideas: 5, projects: 6, ...(args.limits ?? {}) };
  const q = (args.query || '').trim();
  const tsq = buildTsQuery(q);

  let vec: number[] | null = null;
  let vecModel: string | null = null;
  if (q.length >= 3) {
    const emb = await embedTexts(workspaceId, [q], 'retrieval');
    if (emb?.vectors[0]) {
      vec = emb.vectors[0];
      vecModel = emb.model;
    }
  }

  // ── Memories ─────────────────────────────────────────────
  const memSem: { row: any; score: number }[] = [];
  if (vec && vecModel) {
    const rows = await safeQuery(
      `SELECT id, category, title, content, visibility, source_type, source_id, importance, created_at, embedding_model,
              1 - (embedding <=> $2::vector) AS score
       FROM memories
       WHERE workspace_id = $1 AND deleted_at IS NULL AND archived_at IS NULL
         AND embedding IS NOT NULL AND embedding_model = $3
         AND (visibility = 'workspace' OR owner_id = $4)
       ORDER BY embedding <=> $2::vector LIMIT 16`,
      [workspaceId, vectorLiteral(vec), vecModel, userId]
    );
    for (const r of rows) memSem.push({ row: r, score: Number(r.score) });
  }
  const memKw: { row: any; rank: number }[] = [];
  if (tsq) {
    const rows = await safeQuery(
      `SELECT id, category, title, content, visibility, source_type, source_id, importance, created_at, embedding_model,
              ts_rank(to_tsvector('english', coalesce(title,'') || ' ' || coalesce(content,'')), to_tsquery('english', $3)) AS rank
       FROM memories
       WHERE workspace_id = $1 AND deleted_at IS NULL AND archived_at IS NULL
         AND (visibility = 'workspace' OR owner_id = $2)
         AND to_tsvector('english', coalesce(title,'') || ' ' || coalesce(content,'')) @@ to_tsquery('english', $3)
       ORDER BY rank DESC, importance DESC, updated_at DESC LIMIT 16`,
      [workspaceId, userId, tsq]
    );
    for (const r of rows) memKw.push({ row: r, rank: Number(r.rank) });
  }
  let memories: RetrievedMemory[] = mergeScored(memSem, memKw, lim.memories).map((s) => ({
    id: s.row.id,
    category: s.row.category,
    title: s.row.title,
    snippet: snippetOf(s.row.content),
    content: s.row.content,
    score: s.score,
    via: s.via,
    visibility: s.row.visibility,
    source_type: s.row.source_type,
    source_id: s.row.source_id,
    importance: s.row.importance,
    created_at: s.row.created_at,
  }));

  // ── Document chunks ──────────────────────────────────────
  const chSem: { row: any; score: number }[] = [];
  if (vec && vecModel) {
    const rows = await safeQuery(
      `SELECT c.id, c.document_id, c.chunk_index, c.page, c.content, d.name AS document_name,
              1 - (c.embedding <=> $2::vector) AS score
       FROM document_chunks c JOIN documents d ON d.id = c.document_id
       WHERE c.workspace_id = $1 AND d.status = 'ready' AND c.embedding IS NOT NULL AND c.embedding_model = $3
         AND (d.visibility = 'workspace' OR d.owner_id = $4)
       ORDER BY c.embedding <=> $2::vector LIMIT 14`,
      [workspaceId, vectorLiteral(vec), vecModel, userId]
    );
    for (const r of rows) chSem.push({ row: r, score: Number(r.score) });
  }
  const chKw: { row: any; rank: number }[] = [];
  if (tsq) {
    const rows = await safeQuery(
      `SELECT c.id, c.document_id, c.chunk_index, c.page, c.content, d.name AS document_name,
              ts_rank(to_tsvector('english', c.content), to_tsquery('english', $3)) AS rank
       FROM document_chunks c JOIN documents d ON d.id = c.document_id
       WHERE c.workspace_id = $1 AND d.status = 'ready'
         AND (d.visibility = 'workspace' OR d.owner_id = $2)
         AND to_tsvector('english', c.content) @@ to_tsquery('english', $3)
       ORDER BY rank DESC LIMIT 14`,
      [workspaceId, userId, tsq]
    );
    for (const r of rows) chKw.push({ row: r, rank: Number(r.rank) });
  }
  const chunks: RetrievedChunk[] = mergeScored(chSem, chKw, lim.chunks).map((s) => ({
    id: s.row.id,
    document_id: s.row.document_id,
    document_name: s.row.document_name,
    chunk_index: s.row.chunk_index,
    page: s.row.page ?? null,
    content: s.row.content,
    score: s.score,
    via: s.via === 'recent' ? 'keyword' : s.via,
  }));

  // ── Ideas ────────────────────────────────────────────────
  const ideaText = `coalesce(name,'') || ' ' || coalesce(description,'') || ' ' || coalesce(problem,'') || ' ' || coalesce(solution,'') || ' ' || coalesce(target_audience,'') || ' ' || coalesce(category,'')`;
  const idSem: { row: any; score: number }[] = [];
  if (vec && vecModel) {
    const rows = await safeQuery(
      `SELECT id, name, description, status, category, embedding_model, 1 - (embedding <=> $2::vector) AS score
       FROM ideas
       WHERE workspace_id = $1 AND archived_at IS NULL AND embedding IS NOT NULL AND embedding_model = $3
         AND (visibility = 'workspace' OR owner_id = $4)
       ORDER BY embedding <=> $2::vector LIMIT 12`,
      [workspaceId, vectorLiteral(vec), vecModel, userId]
    );
    for (const r of rows) idSem.push({ row: r, score: Number(r.score) });
  }
  const idKw: { row: any; rank: number }[] = [];
  if (tsq) {
    const rows = await safeQuery(
      `SELECT id, name, description, status, category, ts_rank(to_tsvector('english', ${ideaText}), to_tsquery('english', $3)) AS rank
       FROM ideas
       WHERE workspace_id = $1 AND archived_at IS NULL
         AND (visibility = 'workspace' OR owner_id = $2)
         AND to_tsvector('english', ${ideaText}) @@ to_tsquery('english', $3)
       ORDER BY rank DESC, updated_at DESC LIMIT 12`,
      [workspaceId, userId, tsq]
    );
    for (const r of rows) idKw.push({ row: r, rank: Number(r.rank) });
  }
  let ideas: RetrievedIdea[] = mergeScored(idSem, idKw, lim.ideas).map((s) => ({
    id: s.row.id,
    name: s.row.name,
    snippet: snippetOf(s.row.description || s.row.category || '', 200),
    status: s.row.status,
    category: s.row.category,
    score: s.score,
    via: s.via,
  }));

  let mode: ContextPackage['mode'] = vec ? 'hybrid' : 'keyword';

  // Recency fallback when nothing matched: the brain should still know recent context.
  if (!memories.length && !ideas.length && !chunks.length) {
    const recentMem = await safeQuery(
      `SELECT id, category, title, content, visibility, source_type, source_id, importance, created_at
       FROM memories WHERE workspace_id = $1 AND deleted_at IS NULL AND archived_at IS NULL
         AND (visibility = 'workspace' OR owner_id = $2)
       ORDER BY updated_at DESC LIMIT $3`,
      [workspaceId, userId, lim.memories]
    );
    memories = recentMem.map((r) => ({
      id: r.id,
      category: r.category,
      title: r.title,
      snippet: snippetOf(r.content),
      content: r.content,
      score: 0.1,
      via: 'recent' as const,
      visibility: r.visibility,
      source_type: r.source_type,
      source_id: r.source_id,
      importance: r.importance,
      created_at: r.created_at,
    }));
    if (!ideas.length) {
      const recentIdeas = await safeQuery(
        `SELECT id, name, description, status, category FROM ideas
         WHERE workspace_id = $1 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2)
         ORDER BY updated_at DESC LIMIT 3`,
        [workspaceId, userId]
      );
      ideas = recentIdeas.map((r) => ({
        id: r.id,
        name: r.name,
        snippet: snippetOf(r.description || '', 160),
        status: r.status,
        category: r.category,
        score: 0.05,
        via: 'recent' as const,
      }));
    }
    mode = 'recent';
  }

  // ── Projects ─────────────────────────────────────────────
  let projects: ProjectLite[] = [];
  if (args.includeProjects !== false) {
    projects = await safeQuery<ProjectLite>(
      `SELECT p.id, p.name, p.status, p.description, p.target_date,
              (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status <> 'done')::int AS open_tasks,
              (SELECT count(*) FROM tasks t WHERE t.project_id = p.id)::int AS total_tasks
       FROM projects p
       WHERE p.workspace_id = $1 AND p.archived_at IS NULL
       ORDER BY p.updated_at DESC LIMIT $2`,
      [workspaceId, lim.projects]
    );
  }

  const citations: Citation[] = [];
  for (const m of memories) {
    citations.push({ type: 'memory', id: m.id, title: m.title, snippet: snippetOf(m.content, 140) });
  }
  for (const c of chunks) {
    citations.push({
      type: 'document',
      id: c.id,
      doc_id: c.document_id,
      title: c.document_name,
      ref: c.page ? `p. ${c.page}` : `part ${c.chunk_index + 1}`,
      page: c.page,
      snippet: snippetOf(c.content, 140),
    });
  }
  for (const i of ideas) {
    citations.push({ type: 'idea', id: i.id, title: i.name, snippet: i.snippet });
  }

  return { memories, chunks, ideas, projects, citations, mode, semantic: !!vec };
}

/** Quick status for UI: is semantic memory active for this workspace? */
export async function retrievalStatus(workspaceId: string): Promise<{ semantic: boolean; model?: string }> {
  const s = await embeddingStatus(workspaceId);
  return { semantic: s.configured, model: s.model };
}
