import crypto from 'node:crypto';
import { db, query, queryOne } from '../db';
import { ApiError, notFound } from '../http';
import { record } from '../events';
import { embedTexts, vectorLiteral } from '../ai/router';
import { IDEA_STATUSES, type IdeaStatus } from '@/lib/types';

export interface IdeaRow {
  id: string;
  workspace_id: string;
  owner_id: string | null;
  visibility: 'workspace' | 'private';
  name: string;
  description: string;
  category: string;
  status: IdeaStatus;
  target_audience: string | null;
  problem: string | null;
  solution: string | null;
  business_model: string | null;
  revenue_potential: string | null;
  startup_cost_estimate: string | null;
  competition: string | null;
  risks: string | null;
  difficulty: number | null;
  source: string;
  ai_summary: string | null;
  analysis: any | null;
  archived_at: string | null;
  embedding_model: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export const IDEA_FIELDS = [
  'name',
  'description',
  'category',
  'status',
  'target_audience',
  'problem',
  'solution',
  'business_model',
  'revenue_potential',
  'startup_cost_estimate',
  'competition',
  'risks',
  'difficulty',
  'visibility',
] as const;

export type IdeaFieldKey = (typeof IDEA_FIELDS)[number];

const STOP = new Set('the and for with that this from your you are our its into their them they will have has had can could would should about more most some such than then also just like make made use used using need want get got let a an of to in on is it be as at by or if do we us he she his her not no yes app platform tool service business idea'.split(' '));

function tokens(text: string): Set<string> {
  return new Set(
    (text || '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((t) => t.length > 2 && !STOP.has(t))
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

export function lexicalSimilarity(a: { name: string; description?: string | null; problem?: string | null; solution?: string | null }, b: typeof a): number {
  const nameJ = jaccard(tokens(a.name), tokens(b.name));
  const allA = tokens(`${a.name} ${a.description ?? ''} ${a.problem ?? ''} ${a.solution ?? ''}`);
  const allB = tokens(`${b.name} ${b.description ?? ''} ${b.problem ?? ''} ${b.solution ?? ''}`);
  const bodyJ = jaccard(allA, allB);
  return Math.round(Math.max(nameJ, nameJ * 0.6 + bodyJ * 0.4) * 1000) / 1000;
}

function ideaEmbeddingText(i: Partial<IdeaRow>): string {
  return [i.name, i.description, i.category, i.problem, i.solution, i.target_audience, i.business_model, i.revenue_potential]
    .filter(Boolean)
    .join('\n')
    .slice(0, 8000);
}

export async function tryEmbedIdea(workspaceId: string, id: string, idea: Partial<IdeaRow>): Promise<boolean> {
  try {
    const res = await embedTexts(workspaceId, [ideaEmbeddingText(idea)], 'idea');
    if (!res || !res.vectors[0]) return false;
    const d = await db();
    await d.query(`UPDATE ideas SET embedding = $1::vector, embedding_model = $2 WHERE id = $3`, [vectorLiteral(res.vectors[0]), res.model, id]);
    return true;
  } catch {
    return false;
  }
}

export interface IdeaInput {
  name: string;
  description?: string;
  category?: string;
  status?: IdeaStatus;
  target_audience?: string | null;
  problem?: string | null;
  solution?: string | null;
  business_model?: string | null;
  revenue_potential?: string | null;
  startup_cost_estimate?: string | null;
  competition?: string | null;
  risks?: string | null;
  difficulty?: number | null;
  visibility?: 'workspace' | 'private';
  source?: string;
}

function snapshotOf(i: IdeaRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of IDEA_FIELDS) out[k] = (i as any)[k] ?? null;
  out.ai_summary = i.ai_summary ?? null;
  return out;
}

export async function createIdea(args: {
  workspaceId: string;
  userId: string | null;
  actorType?: 'user' | 'agent' | 'system';
  actorName?: string | null;
  input: IdeaInput;
  versionNote?: string;
  connect?: boolean;
}): Promise<IdeaRow> {
  const inp = args.input;
  const name = (inp.name || '').trim().slice(0, 180);
  if (!name) throw new ApiError(422, 'An idea needs a name.');
  const status = inp.status && IDEA_STATUSES.includes(inp.status) ? inp.status : 'seed';
  const id = crypto.randomUUID();
  const d = await db();
  await d.query(
    `INSERT INTO ideas (id, workspace_id, owner_id, visibility, name, description, category, status, target_audience, problem, solution,
                        business_model, revenue_potential, startup_cost_estimate, competition, risks, difficulty, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
    [
      id,
      args.workspaceId,
      args.userId,
      inp.visibility === 'private' ? 'private' : 'workspace',
      name,
      (inp.description || '').trim().slice(0, 20000),
      (inp.category || 'Uncategorized').trim().slice(0, 80) || 'Uncategorized',
      status,
      inp.target_audience?.trim() || null,
      inp.problem?.trim() || null,
      inp.solution?.trim() || null,
      inp.business_model?.trim() || null,
      inp.revenue_potential?.trim() || null,
      inp.startup_cost_estimate?.trim() || null,
      inp.competition?.trim() || null,
      inp.risks?.trim() || null,
      inp.difficulty != null ? Math.max(1, Math.min(5, Math.round(inp.difficulty))) : null,
      inp.source || 'manual',
    ]
  );
  const row = (await queryOne<IdeaRow>(`SELECT * FROM ideas WHERE id = $1`, [id]))!;
  await d.query(
    `INSERT INTO idea_versions (workspace_id, idea_id, version, snapshot, note, created_by) VALUES ($1,$2,1,$3::jsonb,$4,$5)`,
    [args.workspaceId, id, JSON.stringify(snapshotOf(row)), args.versionNote || 'Initial version', args.userId]
  );
  await tryEmbedIdea(args.workspaceId, id, row);
  await record({
    workspaceId: args.workspaceId,
    actorType: args.actorType ?? 'user',
    actorId: args.userId,
    actorName: args.actorName ?? null,
    action: 'idea.created',
    entityType: 'idea',
    entityId: id,
    summary: `Idea captured: ${name}`,
    meta: { category: row.category, source: row.source },
    brain: {
      type: 'idea.created',
      title: `Idea captured: ${name}`,
      detail: `${row.category} · ${row.status}`,
      entityType: 'idea',
      entityId: id,
      nodeKey: `idea:${id}`,
      weight: 2,
    },
  });
  if (args.connect !== false && args.userId) {
    await syncIdeaLinks(args.workspaceId, args.userId, id).catch(() => undefined);
  }
  return row;
}

export async function getVisibleIdea(workspaceId: string, userId: string, id: string): Promise<IdeaRow | null> {
  const row = await queryOne<IdeaRow>(`SELECT * FROM ideas WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!row) return null;
  if (row.visibility === 'private' && row.owner_id !== userId) return null;
  return row;
}

export async function requireVisibleIdea(workspaceId: string, userId: string, id: string): Promise<IdeaRow> {
  const idea = await getVisibleIdea(workspaceId, userId, id);
  if (!idea) throw notFound('Idea not found.');
  return idea;
}

export interface IdeaPatch {
  name?: string;
  description?: string;
  category?: string;
  status?: IdeaStatus;
  target_audience?: string | null;
  problem?: string | null;
  solution?: string | null;
  business_model?: string | null;
  revenue_potential?: string | null;
  startup_cost_estimate?: string | null;
  competition?: string | null;
  risks?: string | null;
  difficulty?: number | null;
  visibility?: 'workspace' | 'private';
}

export async function updateIdea(args: {
  workspaceId: string;
  userId: string | null;
  actorType?: 'user' | 'agent' | 'system';
  actorName?: string | null;
  id: string;
  patch: IdeaPatch;
  versionNote?: string;
  connect?: boolean;
  addEvent?: boolean;
}): Promise<IdeaRow> {
  const existing = await queryOne<IdeaRow>(`SELECT * FROM ideas WHERE id = $1 AND workspace_id = $2`, [args.id, args.workspaceId]);
  if (!existing) throw notFound('Idea not found.');
  if (existing.visibility === 'private' && args.userId && existing.owner_id !== args.userId) throw notFound('Idea not found.');
  const p = args.patch;
  const sets: string[] = [];
  const params: unknown[] = [];
  const push = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  if (p.name !== undefined) {
    const v = p.name.trim().slice(0, 180);
    if (!v) throw new ApiError(422, 'An idea needs a name.');
    if (v !== existing.name) push('name', v);
  }
  if (p.description !== undefined) push('description', p.description.slice(0, 20000));
  if (p.category !== undefined) push('category', p.category.trim().slice(0, 80) || 'Uncategorized');
  if (p.status !== undefined) {
    if (!IDEA_STATUSES.includes(p.status)) throw new ApiError(422, 'Unknown idea status.');
    push('status', p.status);
  }
  for (const key of ['target_audience', 'problem', 'solution', 'business_model', 'revenue_potential', 'startup_cost_estimate', 'competition', 'risks'] as const) {
    if (p[key] !== undefined) push(key, p[key] === null ? null : String(p[key]).slice(0, 8000));
  }
  if (p.difficulty !== undefined) push('difficulty', p.difficulty == null ? null : Math.max(1, Math.min(5, Math.round(p.difficulty))));
  if (p.visibility !== undefined) push('visibility', p.visibility === 'private' ? 'private' : 'workspace');

  const contentChanged = sets.some((s) => !s.startsWith('visibility') && !s.startsWith('status'));
  let row = existing;
  const d = await db();
  if (sets.length) {
    if (contentChanged) {
      // Snapshot the previous content under its current version (if not already stored).
      const prevSnap = await queryOne(`SELECT 1 FROM idea_versions WHERE idea_id = $1 AND version = $2`, [args.id, existing.version]);
      if (!prevSnap) {
        await d.query(
          `INSERT INTO idea_versions (workspace_id, idea_id, version, snapshot, note, created_by) VALUES ($1,$2,$3,$4::jsonb,$5,$6)`,
          [args.workspaceId, args.id, existing.version, JSON.stringify(snapshotOf(existing)), 'Version before change', args.userId]
        );
      }
      params.push(existing.version + 1);
      sets.push(`version = $${params.length}`);
    }
    sets.push(`updated_at = now()`);
    params.push(args.id, args.workspaceId);
    await d.query(`UPDATE ideas SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND workspace_id = $${params.length}`, params);
    row = (await queryOne<IdeaRow>(`SELECT * FROM ideas WHERE id = $1`, [args.id]))!;
    await d.query(
      `INSERT INTO idea_versions (workspace_id, idea_id, version, snapshot, note, created_by) VALUES ($1,$2,$3,$4::jsonb,$5,$6)`,
      [args.workspaceId, args.id, row.version, JSON.stringify(snapshotOf(row)), args.versionNote || (contentChanged ? 'Updated' : 'Status changed'), args.userId]
    );
    if (contentChanged) {
      await d.query(`UPDATE ideas SET embedding = NULL, embedding_model = NULL WHERE id = $1`, [args.id]);
      await tryEmbedIdea(args.workspaceId, args.id, row);
    }
    if (args.addEvent !== false) {
      await record({
        workspaceId: args.workspaceId,
        actorType: args.actorType ?? 'user',
        actorId: args.userId,
        actorName: args.actorName ?? null,
        action: 'idea.updated',
        entityType: 'idea',
        entityId: args.id,
        summary: `Idea updated: ${row.name}`,
        brain: {
          type: 'idea.updated',
          title: `Idea updated: ${row.name}`,
          detail: `${row.category} · ${row.status}`,
          entityType: 'idea',
          entityId: args.id,
          nodeKey: `idea:${args.id}`,
        },
      });
    }
    if (contentChanged && args.connect !== false && args.userId) {
      await syncIdeaLinks(args.workspaceId, args.userId, args.id).catch(() => undefined);
    }
  }
  return row;
}

export async function setIdeaArchived(workspaceId: string, userId: string, id: string, archived: boolean): Promise<IdeaRow> {
  const idea = await getVisibleIdea(workspaceId, userId, id);
  if (!idea) throw notFound('Idea not found.');
  const d = await db();
  await d.query(`UPDATE ideas SET archived_at = ${archived ? 'now()' : 'NULL'}, updated_at = now() WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  await record({
    workspaceId,
    action: archived ? 'idea.archived' : 'idea.restored',
    entityType: 'idea',
    entityId: id,
    summary: `${archived ? 'Idea archived' : 'Idea restored'}: ${idea.name}`,
    brain: { type: archived ? 'idea.archived' : 'idea.restored', title: `${archived ? 'Idea archived' : 'Idea restored'}: ${idea.name}`, entityType: 'idea', entityId: id, nodeKey: `idea:${id}`, weight: 0.5 },
  });
  return (await queryOne<IdeaRow>(`SELECT * FROM ideas WHERE id = $1`, [id]))!;
}

export async function deleteIdea(workspaceId: string, userId: string, id: string): Promise<void> {
  const idea = await getVisibleIdea(workspaceId, userId, id);
  if (!idea) throw notFound('Idea not found.');
  const d = await db();
  await d.query(`DELETE FROM ideas WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  await record({
    workspaceId,
    action: 'idea.deleted',
    entityType: 'idea',
    entityId: null,
    summary: `Idea deleted: ${idea.name}`,
  });
}

export async function listIdeas(args: {
  workspaceId: string;
  userId: string;
  status?: string;
  category?: string;
  q?: string;
  includeArchived?: boolean;
  limit?: number;
}): Promise<IdeaRow[]> {
  const params: unknown[] = [args.workspaceId, args.userId];
  let where = `workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2)`;
  if (!args.includeArchived) where += ` AND archived_at IS NULL`;
  if (args.status) {
    params.push(args.status);
    where += ` AND status = $${params.length}`;
  }
  if (args.category) {
    params.push(args.category);
    where += ` AND category = $${params.length}`;
  }
  if (args.q?.trim()) {
    params.push(`%${args.q.trim().replace(/[%_]/g, '')}%`);
    where += ` AND (name ILIKE $${params.length} OR description ILIKE $${params.length} OR problem ILIKE $${params.length})`;
  }
  params.push(Math.min(300, args.limit ?? 200));
  return query<IdeaRow>(`SELECT * FROM ideas WHERE ${where} ORDER BY updated_at DESC LIMIT $${params.length}`, params);
}

export async function ideaVersions(workspaceId: string, userId: string, id: string) {
  await requireVisibleIdea(workspaceId, userId, id);
  return query<{ id: string; version: number; snapshot: Record<string, any>; note: string | null; created_at: string; created_by: string | null; author_name: string | null }>(
    `SELECT v.id, v.version, v.snapshot, v.note, v.created_at, v.created_by, u.name AS author_name
     FROM idea_versions v LEFT JOIN users u ON u.id = v.created_by
     WHERE v.idea_id = $1 AND v.workspace_id = $2 ORDER BY v.version DESC, v.created_at DESC`,
    [id, workspaceId]
  );
}

export interface SimilarIdea {
  id: string;
  name: string;
  status: string;
  category: string;
  score: number;
  method: 'semantic' | 'keyword';
  duplicate?: boolean;
}

const SEMANTIC_SIMILAR_MIN = 0.62;
const SEMANTIC_AUTO_LINK = 0.82;
const SEMANTIC_DUPLICATE = 0.9;
const KEYWORD_AUTO_LINK = 0.45;
const KEYWORD_DUPLICATE = 0.7;

export async function findSimilarIdeas(workspaceId: string, userId: string, ideaId: string): Promise<SimilarIdea[]> {
  const idea = await getVisibleIdea(workspaceId, userId, ideaId);
  if (!idea) return [];
  const out: SimilarIdea[] = [];
  const embRow = await queryOne<{ embedding: string | null; embedding_model: string | null }>(
    `SELECT embedding::text AS embedding, embedding_model FROM ideas WHERE id = $1`,
    [ideaId]
  );
  let usedSemantic = false;
  if (embRow?.embedding && embRow.embedding_model) {
    const rows = await query<any>(
      `SELECT id, name, status, category, 1 - (embedding <=> $2::vector) AS score
       FROM ideas WHERE workspace_id = $1 AND id <> $3 AND archived_at IS NULL
         AND embedding IS NOT NULL AND embedding_model = $4 AND (visibility = 'workspace' OR owner_id = $5)
       ORDER BY embedding <=> $2::vector LIMIT 10`,
      [workspaceId, embRow.embedding, ideaId, embRow.embedding_model, userId]
    );
    usedSemantic = rows.length > 0;
    for (const r of rows) {
      const score = Math.round(Number(r.score) * 1000) / 1000;
      if (score >= SEMANTIC_SIMILAR_MIN) {
        out.push({ id: r.id, name: r.name, status: r.status, category: r.category, score, method: 'semantic', duplicate: score >= SEMANTIC_DUPLICATE });
      }
    }
  }
  if (!usedSemantic) {
    const others = await query<IdeaRow>(
      `SELECT * FROM ideas WHERE workspace_id = $1 AND id <> $2 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $3) LIMIT 300`,
      [workspaceId, ideaId, userId]
    );
    for (const o of others) {
      // Do not leak private ideas of other users through similarity scores.
      if (o.visibility === 'private' && o.owner_id !== userId) continue;
      const score = lexicalSimilarity(idea, o);
      if (score >= 0.2) out.push({ id: o.id, name: o.name, status: o.status, category: o.category, score, method: 'keyword', duplicate: score >= KEYWORD_DUPLICATE });
    }
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, 6);
}

/** Create 'similar' links for strongly related ideas and emit connection events. */
export async function syncIdeaLinks(workspaceId: string, userId: string, ideaId: string): Promise<number> {
  const idea = await getVisibleIdea(workspaceId, userId, ideaId);
  if (!idea) return 0;
  const similar = await findSimilarIdeas(workspaceId, userId, ideaId);
  const d = await db();
  let created = 0;
  for (const s of similar.slice(0, 3)) {
    const autoLink = s.method === 'semantic' ? s.score >= SEMANTIC_AUTO_LINK : s.score >= KEYWORD_AUTO_LINK;
    if (!autoLink) continue;
    const [a, b] = [ideaId, s.id].sort();
    const res = await d.query(
      `INSERT INTO idea_links (workspace_id, from_idea_id, to_idea_id, relation, score) VALUES ($1,$2,$3,'similar',$4)
       ON CONFLICT (from_idea_id, to_idea_id, relation) DO NOTHING`,
      [workspaceId, a, b, s.score]
    );
    if (res.rowCount > 0) {
      created += 1;
      await record({
        workspaceId,
        action: 'idea.connected',
        entityType: 'idea',
        entityId: ideaId,
        summary: `Connected "${idea.name}" with "${s.name}"`,
        brain: {
          type: 'connection.created',
          title: `Connection: ${idea.name} ↔ ${s.name}`,
          detail: `${s.method === 'semantic' ? 'Semantic' : 'Keyword'} similarity ${(s.score * 100).toFixed(0)}%`,
          entityType: 'idea',
          entityId: ideaId,
          nodeKey: `idea:${ideaId}`,
          weight: 1.5,
        },
      });
    }
  }
  return created;
}

export async function createIdeaLink(workspaceId: string, fromId: string, toId: string, relation: string): Promise<void> {
  if (fromId === toId) return;
  const d = await db();
  const [a, b] = [fromId, toId].sort();
  await d.query(
    `INSERT INTO idea_links (workspace_id, from_idea_id, to_idea_id, relation) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
    [workspaceId, a, b, relation]
  );
}

export async function removeIdeaLink(workspaceId: string, linkId: string): Promise<void> {
  const d = await db();
  await d.query(`DELETE FROM idea_links WHERE id = $1 AND workspace_id = $2`, [linkId, workspaceId]);
}

export interface IdeaLinkView {
  id: string;
  from_idea_id: string;
  to_idea_id: string;
  from_name: string;
  to_name: string;
  relation: string;
  score: number | null;
  created_at: string;
}

export async function ideaLinksFor(workspaceId: string, userId: string, ideaId: string): Promise<IdeaLinkView[]> {
  return query<IdeaLinkView>(
    `SELECT l.id, l.from_idea_id, l.to_idea_id, a.name AS from_name, b.name AS to_name, l.relation, l.score, l.created_at
     FROM idea_links l
     JOIN ideas a ON a.id = l.from_idea_id JOIN ideas b ON b.id = l.to_idea_id
     WHERE l.workspace_id = $1 AND (l.from_idea_id = $2 OR l.to_idea_id = $2)
       AND (a.visibility = 'workspace' OR a.owner_id = $3)
       AND (b.visibility = 'workspace' OR b.owner_id = $3)
     ORDER BY l.created_at DESC`,
    [workspaceId, ideaId, userId]
  );
}

export async function ideaGraph(workspaceId: string, userId: string) {
  const ideas = await query<any>(
    `SELECT id, name, category, status, LEFT(COALESCE(description,''), 280) AS description, version, updated_at, created_at,
            (analysis->>'overall_score')::float8 AS score
     FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2)
     ORDER BY created_at ASC`,
    [workspaceId, userId]
  );
  const links = await query<any>(
    `SELECT l.id, l.from_idea_id AS source, l.to_idea_id AS target, l.relation, l.score
     FROM idea_links l
     JOIN ideas a ON a.id = l.from_idea_id JOIN ideas b ON b.id = l.to_idea_id
     WHERE l.workspace_id = $1 AND a.archived_at IS NULL AND b.archived_at IS NULL
       AND (a.visibility = 'workspace' OR a.owner_id = $2) AND (b.visibility = 'workspace' OR b.owner_id = $2)`,
    [workspaceId, userId]
  );
  return { ideas, links };
}

/** Pairwise duplicate and near-duplicate detection across visible ideas. */
export async function findIdeaDuplicates(workspaceId: string, userId: string) {
  const ideas = await query<{ id: string; name: string; description: string | null; problem: string | null; solution: string | null; embedding: string | null; embedding_model: string | null }>(
    `SELECT id, name, description, problem, solution, embedding::text AS embedding, embedding_model
     FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2) LIMIT 300`,
    [workspaceId, userId]
  );
  const pairs: { a: { id: string; name: string }; b: { id: string; name: string }; score: number; method: 'semantic' | 'keyword'; duplicate: boolean }[] = [];
  const byModel = new Map<string, { idea: (typeof ideas)[number]; vec: number[] }[]>();
  for (const i of ideas) {
    if (!i.embedding || !i.embedding_model) continue;
    let vec: number[];
    try {
      vec = JSON.parse(i.embedding);
    } catch {
      continue;
    }
    if (!Array.isArray(vec) || !vec.length) continue;
    const arr = byModel.get(i.embedding_model) ?? [];
    arr.push({ idea: i, vec });
    byModel.set(i.embedding_model, arr);
  }
  const semanticPairs = new Set<string>();
  for (const arr of byModel.values()) {
    for (let x = 0; x < arr.length; x++) {
      for (let y = x + 1; y < arr.length; y++) {
        const s = cosine(arr[x].vec, arr[y].vec);
        if (s >= SEMANTIC_SIMILAR_MIN) {
          const a = arr[x].idea;
          const b = arr[y].idea;
          pairs.push({ a: { id: a.id, name: a.name }, b: { id: b.id, name: b.name }, score: Math.round(s * 1000) / 1000, method: 'semantic', duplicate: s >= SEMANTIC_DUPLICATE });
          semanticPairs.add(pairKey(a.id, b.id));
        }
      }
    }
  }
  // Keyword comparison for ideas without embeddings (or not covered above).
  for (let x = 0; x < ideas.length; x++) {
    for (let y = x + 1; y < ideas.length; y++) {
      if (semanticPairs.has(pairKey(ideas[x].id, ideas[y].id))) continue;
      if (ideas[x].embedding && ideas[y].embedding && ideas[x].embedding_model === ideas[y].embedding_model) continue;
      const s = lexicalSimilarity(ideas[x], ideas[y]);
      if (s >= 0.35) {
        pairs.push({ a: { id: ideas[x].id, name: ideas[x].name }, b: { id: ideas[y].id, name: ideas[y].name }, score: s, method: 'keyword', duplicate: s >= KEYWORD_DUPLICATE });
      }
    }
  }
  pairs.sort((p, q) => q.score - p.score);
  return { pairs: pairs.slice(0, 30), compared: ideas.length, semantic: byModel.size > 0 };
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
