import { query, queryOne } from '../db';
import { embeddingStatus } from '../ai/router';
import { MEMORY_CATEGORY_COLORS } from '@/lib/types';

export interface BrainNode {
  key: string;
  type: 'memory' | 'idea';
  id: string;
  label: string;
  category: string;
  color: string;
  visibility: string;
  importance: number;
  updated_at: string;
  created_at: string;
  score?: number | null;
  status?: string;
}

export interface BrainLink {
  source: string;
  target: string;
  relation: string;
}

export interface BrainEventView {
  id: string;
  type: string;
  title: string;
  detail: string | null;
  node_key: string | null;
  entity_type: string | null;
  entity_id: string | null;
  weight: number;
  created_at: string;
}

export async function brainMap(workspaceId: string, userId: string) {
  const memories = await query<any>(
    `SELECT id, category, title, visibility, importance, created_at, updated_at, source_type, source_id
     FROM memories WHERE workspace_id = $1 AND deleted_at IS NULL AND archived_at IS NULL
       AND (visibility = 'workspace' OR owner_id = $2)
     ORDER BY updated_at DESC LIMIT 250`,
    [workspaceId, userId]
  );
  const ideas = await query<any>(
    `SELECT id, name, category, status, visibility, created_at, updated_at, (analysis->>'overall_score')::float8 AS score
     FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL AND (visibility = 'workspace' OR owner_id = $2)
     ORDER BY updated_at DESC LIMIT 150`,
    [workspaceId, userId]
  );
  const nodes: BrainNode[] = [];
  const memIds = new Set<string>();
  for (const m of memories) {
    memIds.add(m.id);
    nodes.push({
      key: `memory:${m.id}`,
      type: 'memory',
      id: m.id,
      label: m.title,
      category: m.category,
      color: MEMORY_CATEGORY_COLORS[m.category as keyof typeof MEMORY_CATEGORY_COLORS] ?? '#63a6ff',
      visibility: m.visibility,
      importance: m.importance ?? 3,
      updated_at: m.updated_at,
      created_at: m.created_at,
    });
  }
  const ideaIds = new Set<string>();
  for (const i of ideas) {
    ideaIds.add(i.id);
    nodes.push({
      key: `idea:${i.id}`,
      type: 'idea',
      id: i.id,
      label: i.name,
      category: 'idea',
      color: '#a78bfa',
      visibility: i.visibility,
      importance: i.score != null ? Math.max(2, Math.min(5, Math.round(Number(i.score) / 2))) : 3,
      updated_at: i.updated_at,
      created_at: i.created_at,
      score: i.score != null ? Number(i.score) : null,
      status: i.status,
    });
  }
  const links: BrainLink[] = [];
  const seen = new Set<string>();
  const addLink = (source: string, target: string, relation: string) => {
    if (source === target) return;
    const k = `${source}|${target}|${relation}`;
    if (seen.has(k)) return;
    seen.add(k);
    links.push({ source, target, relation });
  };
  const memLinks = await query<any>(
    `SELECT l.from_memory_id, l.to_memory_id, l.relation FROM memory_links l
     JOIN memories a ON a.id = l.from_memory_id JOIN memories b ON b.id = l.to_memory_id
     WHERE l.workspace_id = $1 AND a.deleted_at IS NULL AND b.deleted_at IS NULL
       AND (a.visibility = 'workspace' OR a.owner_id = $2) AND (b.visibility = 'workspace' OR b.owner_id = $2) LIMIT 500`,
    [workspaceId, userId]
  );
  for (const l of memLinks) {
    if (memIds.has(l.from_memory_id) && memIds.has(l.to_memory_id)) addLink(`memory:${l.from_memory_id}`, `memory:${l.to_memory_id}`, l.relation);
  }
  const ideaLinks = await query<any>(
    `SELECT l.from_idea_id, l.to_idea_id, l.relation FROM idea_links l
     JOIN ideas a ON a.id = l.from_idea_id JOIN ideas b ON b.id = l.to_idea_id
     WHERE l.workspace_id = $1 AND a.archived_at IS NULL AND b.archived_at IS NULL
       AND (a.visibility = 'workspace' OR a.owner_id = $2) AND (b.visibility = 'workspace' OR b.owner_id = $2) LIMIT 500`,
    [workspaceId, userId]
  );
  for (const l of ideaLinks) {
    if (ideaIds.has(l.from_idea_id) && ideaIds.has(l.to_idea_id)) addLink(`idea:${l.from_idea_id}`, `idea:${l.to_idea_id}`, l.relation);
  }
  // Derived links: memories that were created from an idea / document / research run.
  for (const m of memories) {
    if (m.source_type === 'idea' && m.source_id && ideaIds.has(m.source_id)) addLink(`memory:${m.id}`, `idea:${m.source_id}`, 'about');
    if (m.source_type === 'research' && m.source_id) addLink(`memory:${m.id}`, `research:${m.source_id}`, 'from_research');
  }

  const events = await query<BrainEventView>(
    `SELECT id, type, title, detail, node_key, entity_type, entity_id, weight, created_at FROM brain_events
     WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 40`,
    [workspaceId]
  );
  const lastRow = await queryOne<{ t: string | null }>(
    `SELECT GREATEST(
       (SELECT MAX(updated_at) FROM memories WHERE workspace_id = $1 AND deleted_at IS NULL),
       (SELECT MAX(updated_at) FROM ideas WHERE workspace_id = $1 AND archived_at IS NULL),
       (SELECT MAX(created_at) FROM brain_events WHERE workspace_id = $1)
     ) AS t`,
    [workspaceId]
  );
  const sem = await embeddingStatus(workspaceId);
  const categoryCounts: Record<string, number> = {};
  for (const m of memories) categoryCounts[m.category] = (categoryCounts[m.category] ?? 0) + 1;
  if (ideas.length) categoryCounts.idea = ideas.length;

  return {
    nodes,
    links,
    events,
    stats: {
      memories: memories.length,
      ideas: ideas.length,
      links: links.length,
      by_category: categoryCounts,
      last_indexed_at: lastRow?.t ?? null,
      semantic: sem.configured,
      embedding_model: sem.model ?? null,
    },
  };
}
