import { query, queryOne } from './db';
import { countryName } from '@/lib/countries';
import { legalAreaLabel } from '@/lib/launch';

export type TwinNodeType =
  | 'idea'
  | 'project'
  | 'task'
  | 'document'
  | 'memory'
  | 'agent'
  | 'opportunity'
  | 'simulation'
  | 'decision'
  | 'launch'
  | 'compliance';

export interface TwinNode {
  id: string;
  type: TwinNodeType;
  label: string;
  sublabel: string;
  href: string | null;
  size: number;
  meta: Record<string, any>;
  created_at: string | null;
}

export interface TwinLink {
  id: string;
  source: string;
  target: string;
  relation: string;
}

function key(type: string, id: string): string {
  return `${type}:${id}`;
}

/**
 * Build a permission-aware graph of the real workspace data. No synthetic nodes or links:
 * every node is a database row and every link is a foreign key or explicit saved relation.
 */
export async function getBusinessTwin(workspaceId: string, userId: string, role: string = 'viewer'): Promise<any> {
  const canReviewApprovals = role === 'owner' || role === 'admin';
  const ideas = await query<any>(
    `SELECT id, name, category, status, analysis, visibility, created_at, updated_at FROM ideas
     WHERE workspace_id=$1 AND archived_at IS NULL AND (visibility='workspace' OR owner_id=$2) ORDER BY updated_at DESC LIMIT 60`,
    [workspaceId, userId]
  );
  const projects = await query<any>(
    `SELECT p.id, p.name, p.description, p.status, p.idea_id, p.budget, p.currency, p.target_date, p.start_date, p.created_at,
            (SELECT count(*) FROM tasks t WHERE t.project_id=p.id)::int AS tasks_total,
            (SELECT count(*) FROM tasks t WHERE t.project_id=p.id AND t.status='done')::int AS tasks_done
     FROM projects p WHERE p.workspace_id=$1 AND p.archived_at IS NULL ORDER BY p.created_at DESC LIMIT 30`,
    [workspaceId]
  );

  const tasks = await query<any>(
    `SELECT id, project_id, title, status, priority, due_date, assignee_id, created_at FROM tasks WHERE workspace_id=$1 ORDER BY CASE WHEN status='done' THEN 1 ELSE 0 END, position ASC LIMIT 160`,
    [workspaceId]
  );
  const documents = await query<any>(
    `SELECT id, name, folder, status, project_id, idea_id, summary, created_at FROM documents
     WHERE workspace_id=$1 AND status='ready' AND (visibility='workspace' OR owner_id=$2) ORDER BY created_at DESC LIMIT 40`,
    [workspaceId, userId]
  );
  const memories = await query<any>(
    `SELECT id, title, category, visibility, created_at FROM memories
     WHERE workspace_id=$1 AND deleted_at IS NULL AND archived_at IS NULL AND (visibility='workspace' OR owner_id=$2) ORDER BY updated_at DESC LIMIT 40`,
    [workspaceId, userId]
  );
  const memoryLinks = await query<any>(
    `SELECT ml.id, ml.from_memory_id, ml.to_memory_id, ml.relation FROM memory_links ml
     JOIN memories a ON a.id=ml.from_memory_id JOIN memories b ON b.id=ml.to_memory_id
     WHERE ml.workspace_id=$1 AND a.deleted_at IS NULL AND b.deleted_at IS NULL
       AND (a.visibility='workspace' OR a.owner_id=$2) AND (b.visibility='workspace' OR b.owner_id=$2)
     LIMIT 60`,
    [workspaceId, userId]
  );
  const ideaLinks = await query<any>(
    `SELECT l.id, l.from_idea_id, l.to_idea_id, l.relation FROM idea_links l
     JOIN ideas a ON a.id=l.from_idea_id JOIN ideas b ON b.id=l.to_idea_id
     WHERE l.workspace_id=$1 AND a.archived_at IS NULL AND b.archived_at IS NULL
       AND (a.visibility='workspace' OR a.owner_id=$2) AND (b.visibility='workspace' OR b.owner_id=$2)
     LIMIT 80`,
    [workspaceId, userId]
  );
  const agents = await query<any>(
    `SELECT a.id, a.name, a.role_title, a.enabled, a.autonomy, a.tools, a.model_role,
            (SELECT count(*) FROM agent_runs r WHERE r.agent_id=a.id AND r.status IN ('queued','running','waiting_approval'))::int AS active_runs,
            (SELECT count(*) FROM agent_runs r WHERE r.agent_id=a.id AND r.status='completed')::int AS completed_runs
     FROM agents a WHERE a.workspace_id=$1 ORDER BY a.is_default DESC, a.created_at ASC`,
    [workspaceId]
  );
  // Pending approvals are admin-only (same rule as /api/approvals), so lower roles do not receive their action or summary.
  const approvals = canReviewApprovals
    ? await query<any>(
        `SELECT id, agent_id, action, summary, status, risk, created_at FROM approvals WHERE workspace_id=$1 AND status='pending' ORDER BY created_at DESC LIMIT 20`,
        [workspaceId]
      )
    : [];
  const opportunities = await query<any>(
    `SELECT id, title, status, market_relevance, confidence, confidence_score, created_at FROM opportunities WHERE workspace_id=$1 AND status <> 'dismissed' ORDER BY created_at DESC LIMIT 20`,
    [workspaceId]
  );
  const simulations = await query<any>(
    `SELECT id, name, idea_id, project_id, currency, inputs->>'model' AS model, results->'scenarios'->0->'totals' AS base_totals, created_at FROM simulations WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 20`,
    [workspaceId]
  );
  const decisions = await query<any>(
    `SELECT id, title, status, chosen_option, recommended_option, linked_idea_id, linked_project_id, linked_launch_id, outcome_status, created_at FROM decisions WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 30`,
    [workspaceId]
  );
  const launches = await query<any>(
    `SELECT id, name, concept, business_type, legal_structure, registration_country, founder_country, sales_countries, current_stage, status, idea_id, created_at FROM launch_projects WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 10`,
    [workspaceId]
  );
  const compliance = await query<any>(
    `SELECT id, launch_id, title, country, area, requirement_type, status, stale, source_url, created_at FROM compliance_requirements WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 80`,
    [workspaceId]
  );

  const nodes: TwinNode[] = [];
  const links: TwinLink[] = [];
  const ids = new Set<string>();
  const addNode = (n: TwinNode) => {
    if (ids.has(n.id)) return;
    ids.add(n.id);
    nodes.push(n);
  };
  const addLink = (source: string, target: string, relation: string) => {
    if (!ids.has(source) || !ids.has(target) || source === target) return;
    const id = `${source}->${target}:${relation}`;
    if (links.some((l) => l.id === id)) return;
    links.push({ id, source, target, relation });
  };

  launches.forEach((l) =>
    addNode({
      id: key('launch', l.id),
      type: 'launch',
      label: l.name,
      sublabel: `AVEL Launch · stage ${l.current_stage}/10`,
      href: `/launch/${l.id}`,
      size: 1.55,
      meta: {
        concept: l.concept,
        business_type: l.business_type,
        legal_structure: l.legal_structure,
        registration_country: countryName(l.registration_country) || 'Not decided',
        founder_country: countryName(l.founder_country) || 'Not decided',
        sales_markets: l.sales_countries?.length ? l.sales_countries.map((c: string) => countryName(c)).join(', ') : 'Domestic / not specified',
        stage: l.current_stage,
        status: l.status,
      },
      created_at: l.created_at,
    })
  );
  ideas.forEach((i) =>
    addNode({
      id: key('idea', i.id),
      type: 'idea',
      label: i.name,
      sublabel: `Idea · ${i.status} · ${i.category}`,
      href: `/ideas/${i.id}`,
      size: 1.25,
      meta: { status: i.status, category: i.category, visibility: i.visibility, score: i.analysis?.overall_score ?? null, verdict: i.analysis?.verdict ?? null, updated_at: i.updated_at },
      created_at: i.created_at,
    })
  );
  projects.forEach((p) =>
    addNode({
      id: key('project', p.id),
      type: 'project',
      label: p.name,
      sublabel: `Project · ${p.status}`,
      href: `/projects/${p.id}`,
      size: 1.35,
      meta: { status: p.status, description: p.description, budget: p.budget, currency: p.currency, tasks_total: p.tasks_total, tasks_done: p.tasks_done, target_date: p.target_date, start_date: p.start_date },
      created_at: p.created_at,
    })
  );
  tasks.forEach((t) =>
    addNode({
      id: key('task', t.id),
      type: 'task',
      label: t.title,
      sublabel: `Task · ${t.status}`,
      href: `/projects/${t.project_id}`,
      size: 0.7,
      meta: { status: t.status, priority: t.priority, due_date: t.due_date, project_id: t.project_id },
      created_at: t.created_at,
    })
  );
  documents.forEach((d) =>
    addNode({
      id: key('document', d.id),
      type: 'document',
      label: d.name,
      sublabel: `Document · ${d.folder}`,
      href: `/knowledge`,
      size: 0.95,
      meta: { folder: d.folder, status: d.status, summary: d.summary, project_id: d.project_id, idea_id: d.idea_id },
      created_at: d.created_at,
    })
  );
  memories.forEach((m) =>
    addNode({
      id: key('memory', m.id),
      type: 'memory',
      label: m.title,
      sublabel: `Memory · ${m.category}`,
      href: `/brain?tab=memories&id=${m.id}`,
      size: 0.78,
      meta: { category: m.category, visibility: m.visibility },
      created_at: m.created_at,
    })
  );
  agents.forEach((a) =>
    addNode({
      id: key('agent', a.id),
      type: 'agent',
      label: a.name,
      sublabel: `Agent · ${a.enabled ? 'enabled' : 'disabled'}`,
      href: `/agents`,
      size: 1.05,
      meta: { role_title: a.role_title, enabled: a.enabled, autonomy: a.autonomy, tools: a.tools, model_role: a.model_role, active_runs: a.active_runs, completed_runs: a.completed_runs, access_note: 'Tools listed here are the permissions configured for this agent. Read tools obey workspace access rules; sensitive actions need approval.' },
      created_at: null,
    })
  );
  approvals.forEach((a) =>
    addNode({
      id: key('task', `approval-${a.id}`),
      type: 'task',
      label: `Approval: ${a.action}`,
      sublabel: `Pending approval · risk ${a.risk}`,
      href: `/approvals`,
      size: 0.85,
      meta: { kind: 'approval', action: a.action, summary: a.summary, risk: a.risk, status: a.status },
      created_at: a.created_at,
    })
  );
  opportunities.forEach((o) =>
    addNode({
      id: key('opportunity', o.id),
      type: 'opportunity',
      label: o.title,
      sublabel: `Opportunity · ${o.status}`,
      href: `/discover`,
      size: 1.0,
      meta: { status: o.status, market_relevance: o.market_relevance, confidence: o.confidence, confidence_score: o.confidence_score },
      created_at: o.created_at,
    })
  );
  simulations.forEach((s) =>
    addNode({
      id: key('simulation', s.id),
      type: 'simulation',
      label: s.name,
      sublabel: `Simulation · ${s.model ?? 'model'}`,
      href: `/simulations`,
      size: 0.95,
      meta: { model: s.model, currency: s.currency, base_totals: s.base_totals },
      created_at: s.created_at,
    })
  );
  decisions.forEach((d) =>
    addNode({
      id: key('decision', d.id),
      type: 'decision',
      label: d.title,
      sublabel: `Decision · ${d.status}`,
      href: `/decisions`,
      size: 1.15,
      meta: { status: d.status, chosen_option: d.chosen_option, recommended_option: d.recommended_option, outcome_status: d.outcome_status },
      created_at: d.created_at,
    })
  );
  compliance.forEach((c) =>
    addNode({
      id: key('compliance', c.id),
      type: 'compliance',
      label: c.title,
      sublabel: `Compliance · ${c.requirement_type} · ${c.status}`,
      href: `/compliance`,
      size: 0.8,
      meta: { country: countryName(c.country) || 'Not set', area: legalAreaLabel(c.area), requirement_type: c.requirement_type, status: c.status, stale: c.stale, source_url: c.source_url },
      created_at: c.created_at,
    })
  );

  // Real relationships only.
  launches.forEach((l) => {
    if (l.idea_id) addLink(key('launch', l.id), key('idea', l.idea_id), 'built from idea');
  });
  compliance.forEach((c) => addLink(key('compliance', c.id), key('launch', c.launch_id), 'applies to'));
  projects.forEach((p) => {
    if (p.idea_id) addLink(key('project', p.id), key('idea', p.idea_id), 'executes idea');
  });
  tasks.forEach((t) => addLink(key('task', t.id), key('project', t.project_id), 'task of'));
  approvals.forEach((a) => {
    if (a.agent_id) addLink(key('task', `approval-${a.id}`), key('agent', a.agent_id), 'approval for');
  });
  documents.forEach((d) => {
    if (d.project_id) addLink(key('document', d.id), key('project', d.project_id), 'attached to project');
    if (d.idea_id) addLink(key('document', d.id), key('idea', d.idea_id), 'attached to idea');
  });
  simulations.forEach((s) => {
    if (s.idea_id) addLink(key('simulation', s.id), key('idea', s.idea_id), 'simulates idea');
    if (s.project_id) addLink(key('simulation', s.id), key('project', s.project_id), 'simulates project');
  });
  decisions.forEach((d) => {
    if (d.linked_idea_id) addLink(key('decision', d.id), key('idea', d.linked_idea_id), 'decides on idea');
    if (d.linked_project_id) addLink(key('decision', d.id), key('project', d.linked_project_id), 'decides on project');
    if (d.linked_launch_id) addLink(key('decision', d.id), key('launch', d.linked_launch_id), 'decides on launch');
  });
  ideaLinks.forEach((l) => {
    const a = key('idea', l.from_idea_id);
    const b = key('idea', l.to_idea_id);
    if (ids.has(a) && ids.has(b)) addLink(a, b, l.relation || 'related');
  });
  memoryLinks.forEach((l) => {
    const a = key('memory', l.from_memory_id);
    const b = key('memory', l.to_memory_id);
    if (ids.has(a) && ids.has(b)) addLink(a, b, l.relation || 'related');
  });

  const counts = await queryOne<any>(
    `SELECT
       (SELECT count(*) FROM ideas WHERE workspace_id=$1 AND archived_at IS NULL AND (visibility='workspace' OR owner_id=$2))::int AS ideas,
       (SELECT count(*) FROM projects WHERE workspace_id=$1 AND archived_at IS NULL)::int AS projects,
       (SELECT count(*) FROM tasks WHERE workspace_id=$1)::int AS tasks,
       (SELECT count(*) FROM documents WHERE workspace_id=$1 AND status='ready' AND (visibility='workspace' OR owner_id=$2))::int AS documents,
       (SELECT count(*) FROM decisions WHERE workspace_id=$1)::int AS decisions,
       (SELECT count(*) FROM launch_projects WHERE workspace_id=$1)::int AS launches,
       (SELECT count(*) FROM compliance_requirements WHERE workspace_id=$1)::int AS compliance_items`,
    [workspaceId, userId]
  );

  return {
    nodes,
    links,
    counts: counts ?? {},
    shown: { nodes: nodes.length, links: links.length },
    truncated: {
      ideas: (counts?.ideas ?? 0) > ideas.length,
      tasks: (counts?.tasks ?? 0) > tasks.length,
      compliance: (counts?.compliance_items ?? 0) > compliance.length,
      documents: (counts?.documents ?? 0) > documents.length,
    },
    generated_at: new Date().toISOString(),
  };
}
