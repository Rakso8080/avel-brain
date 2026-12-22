import { z } from 'zod';
import type { ToolDef } from '../ai/types';
import { embedTexts, vectorLiteral } from '../ai/router';
import { db } from '../db';
import { getWorkspaceOverview } from '../workspace';
import { retrieveContext } from '../brain/retrieval';
import { createMemory } from '../brain/memory';
import { createIdea, getVisibleIdea, listIdeas, updateIdea } from '../ideas/service';
import { createProject, createTask, listProjects, listTasks } from '../projects';
import { simulate } from '../simulator/engine';
import { simulationInputsSchema } from '../simulator/schema';
import { gatherWebSources } from '../research/search';
import { IDEA_STATUSES, MEMORY_CATEGORIES } from '@/lib/types';

export interface AgentToolContext {
  workspaceId: string;
  userId: string;
  agentId: string;
  agentKey: string;
  agentName: string;
  runId: string;
  depth: number;
}

export interface AgentToolDef extends ToolDef {
  minAutonomy: number;
  sensitive?: boolean;
  summarize: (args: any, result: any) => string;
  run: (args: any, ctx: AgentToolContext) => Promise<unknown>;
}

const s = (description: string) => ({ type: 'string', description });
const sEnum = (values: readonly string[], description: string) => ({ type: 'string', enum: [...values], description });
const sNum = (description: string) => ({ type: 'number', description });

const SIM_INPUT_SCHEMA = {
  type: 'object',
  description: 'Business model inputs. For subscription: monthly_price, starting_customers, new_customers_per_month, monthly_growth_rate, monthly_churn_rate, cogs_per_customer_month. For one_time: unit_price, units_per_month, unit_growth_rate, cogs_per_unit. Growth rates and churn are percentages per month (e.g. 8 = 8%).',
  properties: {
    model: sEnum(['subscription', 'one_time'], 'Business model type'),
    months: sNum('Number of months (1-60)'),
    starting_cash: sNum('Starting cash'),
    monthly_price: sNum('Subscription price per customer per month'),
    starting_customers: sNum('Active customers at month 0'),
    new_customers_per_month: sNum('New customers in month 1'),
    monthly_growth_rate: sNum('Monthly growth of new customer volume, in %'),
    monthly_churn_rate: sNum('Monthly churn, in % of active customers'),
    cogs_per_customer_month: sNum('Variable cost per active customer per month'),
    unit_price: sNum('One-time price per unit'),
    units_per_month: sNum('Units sold in month 1'),
    unit_growth_rate: sNum('Monthly growth of unit sales, in %'),
    cogs_per_unit: sNum('Variable cost per unit'),
    fixed_costs_month: sNum('Fixed costs per month'),
    marketing_spend_month: sNum('Marketing spend per month'),
    currency: s('Currency code, e.g. USD'),
  },
  required: ['model', 'months', 'starting_cash', 'fixed_costs_month', 'marketing_spend_month'],
};

const adjust = (label: string) => ({
  type: 'object',
  description: `Adjustments for the ${label} scenario (multipliers, 1 = no change)`,
  properties: {
    volume_multiplier: sNum('Multiplier for new customers / units per month'),
    growth_multiplier: sNum('Multiplier for the growth rate'),
    price_multiplier: sNum('Multiplier for price'),
    cost_multiplier: sNum('Multiplier for costs'),
    churn_multiplier: sNum('Multiplier for churn'),
  },
  required: ['volume_multiplier', 'growth_multiplier', 'price_multiplier', 'cost_multiplier', 'churn_multiplier'],
});

export const AGENT_TOOLS: Record<string, AgentToolDef> = {
  search_knowledge: {
    name: 'search_knowledge',
    description: 'Search workspace memories, documents and ideas (permission-aware).',
    parameters: { type: 'object', properties: { query: s('Search query') }, required: ['query'] },
    minAutonomy: 1,
    summarize: (a) => `Searched knowledge: “${String(a?.query ?? '').slice(0, 60)}”`,
    async run(args, ctx) {
      const q = z.string().min(2).parse(args?.query ?? '');
      const res = await retrieveContext({ workspaceId: ctx.workspaceId, userId: ctx.userId, query: q, limits: { memories: 5, chunks: 4, ideas: 4, projects: 0 }, includeProjects: false });
      return {
        mode: res.mode,
        memories: res.memories.map((m) => ({ id: m.id, category: m.category, title: m.title, excerpt: m.content.slice(0, 600) })),
        documents: res.chunks.map((c) => ({ document: c.document_name, page: c.page, excerpt: c.content.slice(0, 700) })),
        ideas: res.ideas.map((i) => ({ id: i.id, name: i.name, status: i.status, category: i.category, excerpt: i.snippet })),
      };
    },
  },
  get_workspace_overview: {
    name: 'get_workspace_overview',
    description: 'Read workspace counts, active projects, pending approvals and suggestions.',
    parameters: { type: 'object', properties: {} },
    minAutonomy: 1,
    summarize: () => 'Read the workspace overview',
    async run(_args, ctx) {
      const o = await getWorkspaceOverview(ctx.workspaceId, ctx.userId);
      return { workspace: o.workspace, counts: o.counts, pending_approvals: o.pending_approvals, suggestions: o.suggestions };
    },
  },
  list_ideas: {
    name: 'list_ideas',
    description: 'List ideas with id, name, status, category, description and analysis score.',
    parameters: { type: 'object', properties: { status: sEnum(IDEA_STATUSES, 'Optional status filter') } },
    minAutonomy: 1,
    summarize: () => 'Listed ideas',
    async run(args, ctx) {
      const status = typeof args?.status === 'string' && (IDEA_STATUSES as readonly string[]).includes(args.status) ? args.status : undefined;
      const ideas = await listIdeas({ workspaceId: ctx.workspaceId, userId: ctx.userId, status, limit: 50 });
      return ideas.map((i) => ({ id: i.id, name: i.name, status: i.status, category: i.category, description: (i.description || '').slice(0, 260), score: i.analysis?.overall_score ?? null, analyzed: !!i.analysis }));
    },
  },
  get_idea: {
    name: 'get_idea',
    description: 'Read one idea in full, including its analysis summary.',
    parameters: { type: 'object', properties: { idea_id: s('Idea id (uuid)') }, required: ['idea_id'] },
    minAutonomy: 1,
    summarize: () => 'Read an idea',
    async run(args, ctx) {
      const id = z.string().min(8).parse(args?.idea_id ?? '');
      const idea = await getVisibleIdea(ctx.workspaceId, ctx.userId, id);
      if (!idea) return { error: 'Idea not found.' };
      return {
        id: idea.id, name: idea.name, status: idea.status, category: idea.category, description: idea.description, problem: idea.problem, solution: idea.solution,
        target_audience: idea.target_audience, business_model: idea.business_model, revenue_potential: idea.revenue_potential, risks: idea.risks,
        analysis: idea.analysis ? { verdict: idea.analysis.verdict, overall_score: idea.analysis.overall_score, summary: idea.analysis.summary, weaknesses: idea.analysis.weaknesses } : null,
      };
    },
  },
  list_projects: {
    name: 'list_projects',
    description: 'List projects with ids, status, task counts and target dates.',
    parameters: { type: 'object', properties: {} },
    minAutonomy: 1,
    summarize: () => 'Listed projects',
    async run(_args, ctx) {
      const projects = await listProjects(ctx.workspaceId);
      return projects.slice(0, 30).map((p: any) => ({ id: p.id, name: p.name, status: p.status, description: (p.description || '').slice(0, 220), task_count: p.task_count, tasks_done: p.tasks_done, target_date: p.target_date }));
    },
  },
  list_tasks: {
    name: 'list_tasks',
    description: 'List tasks, optionally filtered by project.',
    parameters: { type: 'object', properties: { project_id: s('Optional project id') } },
    minAutonomy: 1,
    summarize: () => 'Listed tasks',
    async run(args, ctx) {
      const projectId = typeof args?.project_id === 'string' && args.project_id.length >= 8 ? args.project_id : undefined;
      const tasks = await listTasks({ workspaceId: ctx.workspaceId, projectId, includeDone: false });
      return tasks.slice(0, 50).map((t: any) => ({ id: t.id, project_id: t.project_id, project: t.project_name, title: t.title, status: t.status, priority: t.priority, due_date: t.due_date }));
    },
  },
  create_memory: {
    name: 'create_memory',
    description: 'Save a durable finding, decision or insight to the Central Brain memory.',
    parameters: {
      type: 'object',
      properties: { category: sEnum(MEMORY_CATEGORIES, 'Memory category'), title: s('Short title'), content: s('Content'), visibility: sEnum(['private', 'workspace'], 'Who can see it') },
      required: ['category', 'title', 'content'],
    },
    minAutonomy: 2,
    summarize: (_a, r) => `Saved memory “${r?.title ?? ''}”`,
    async run(args, ctx) {
      const a = z.object({ category: z.enum(MEMORY_CATEGORIES), title: z.string().min(2).max(160), content: z.string().min(3).max(8000), visibility: z.enum(['private', 'workspace']).optional() }).parse(args);
      const m = await createMemory({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorId: ctx.agentId, actorName: ctx.agentName, category: a.category, title: a.title, content: a.content, visibility: a.visibility, sourceType: 'agent', sourceId: ctx.runId, importance: 3 });
      return { id: m.id, title: m.title, category: m.category, visibility: m.visibility };
    },
  },
  create_idea: {
    name: 'create_idea',
    description: 'Create a new idea in the workspace.',
    parameters: {
      type: 'object',
      properties: { name: s('Idea name'), description: s('Description'), category: s('Category'), problem: s('Problem'), solution: s('Solution'), target_audience: s('Target audience'), business_model: s('Business model') },
      required: ['name', 'description'],
    },
    minAutonomy: 2,
    summarize: (_a, r) => `Created idea “${r?.name ?? ''}”`,
    async run(args, ctx) {
      const a = z.object({ name: z.string().min(2).max(160), description: z.string().min(5).max(8000), category: z.string().max(60).optional(), problem: z.string().max(4000).optional(), solution: z.string().max(4000).optional(), target_audience: z.string().max(2000).optional(), business_model: z.string().max(2000).optional() }).parse(args);
      const idea = await createIdea({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorName: ctx.agentName, input: { ...a, source: 'ai' } });
      return { id: idea.id, name: idea.name, status: idea.status, category: idea.category };
    },
  },
  update_idea: {
    name: 'update_idea',
    description: 'Update specific fields of an existing idea (status, description, solution, business model, risks).',
    parameters: {
      type: 'object',
      properties: { idea_id: s('Idea id'), status: sEnum(IDEA_STATUSES, 'New status'), description: s('New description'), solution: s('New solution'), business_model: s('New business model'), risks: s('New risks') },
      required: ['idea_id'],
    },
    minAutonomy: 2,
    summarize: (a, r) => `Updated idea “${r?.name ?? ''}”`,
    async run(args, ctx) {
      const a = z.object({ idea_id: z.string().min(8), status: z.enum(IDEA_STATUSES).optional(), description: z.string().max(8000).optional(), solution: z.string().max(4000).optional(), business_model: z.string().max(2000).optional(), risks: z.string().max(2000).optional() }).parse(args);
      const { idea_id, ...patch } = a;
      const existing = await getVisibleIdea(ctx.workspaceId, ctx.userId, idea_id);
      if (!existing) return { error: 'Idea not found.' };
      const updated = await updateIdea({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorName: ctx.agentName, id: idea_id, patch, versionNote: `Updated by ${ctx.agentName}` });
      return { id: updated.id, name: updated.name, status: updated.status, version: updated.version };
    },
  },
  create_project: {
    name: 'create_project',
    description: 'Create a new project, optionally linked to an idea.',
    parameters: { type: 'object', properties: { name: s('Project name'), description: s('Description'), idea_id: s('Optional source idea id') }, required: ['name'] },
    minAutonomy: 2,
    summarize: (_a, r) => `Created project “${r?.name ?? ''}”`,
    async run(args, ctx) {
      const a = z.object({ name: z.string().min(2).max(160), description: z.string().max(6000).optional(), idea_id: z.string().min(8).optional() }).parse(args);
      const project = await createProject({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorName: ctx.agentName, input: { name: a.name, description: a.description, idea_id: a.idea_id } });
      return { id: project.id, name: project.name, status: project.status };
    },
  },
  create_task: {
    name: 'create_task',
    description: 'Create a task inside an existing project. Get project ids from list_projects first.',
    parameters: {
      type: 'object',
      properties: { project_id: s('Project id'), title: s('Task title'), description: s('Details'), priority: sEnum(['low', 'medium', 'high', 'urgent'], 'Priority'), due_date: s('Due date YYYY-MM-DD') },
      required: ['project_id', 'title'],
    },
    minAutonomy: 2,
    summarize: (_a, r) => `Created task “${r?.title ?? ''}”`,
    async run(args, ctx) {
      const a = z.object({ project_id: z.string().min(8), title: z.string().min(2).max(180), description: z.string().max(4000).optional(), priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(args);
      const task = await createTask({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorName: ctx.agentName, input: { ...a, source: 'ai' } });
      return { id: task.id, title: task.title, project_id: task.project_id, status: task.status };
    },
  },
  simulate_business: {
    name: 'simulate_business',
    description: 'Run the deterministic business simulator (revenue, costs, profit, cash, break-even, LTV/CAC) for base, best and worst scenarios, and save the simulation.',
    parameters: {
      type: 'object',
      properties: {
        name: s('Short name for this simulation'),
        idea_id: s('Optional related idea id'),
        currency: s('Currency code'),
        inputs: SIM_INPUT_SCHEMA,
        best: adjust('best'),
        worst: adjust('worst'),
      },
      required: ['inputs'],
    },
    minAutonomy: 2,
    summarize: (_a, r) => `Ran simulation (base profit ${r?.base?.profit ?? 'n/a'})`,
    async run(args, ctx) {
      const rawInputs = args?.inputs ?? {};
      const inputObj = {
        model: rawInputs.model === 'one_time' ? 'one_time' : 'subscription',
        months: Number(rawInputs.months ?? 24),
        starting_cash: Number(rawInputs.starting_cash ?? 0),
        monthly_price: Number(rawInputs.monthly_price ?? 0),
        starting_customers: Number(rawInputs.starting_customers ?? 0),
        new_customers_per_month: Number(rawInputs.new_customers_per_month ?? 0),
        monthly_growth_rate: Number(rawInputs.monthly_growth_rate ?? 0),
        monthly_churn_rate: Number(rawInputs.monthly_churn_rate ?? 0),
        cogs_per_customer_month: Number(rawInputs.cogs_per_customer_month ?? 0),
        unit_price: Number(rawInputs.unit_price ?? 0),
        units_per_month: Number(rawInputs.units_per_month ?? 0),
        unit_growth_rate: Number(rawInputs.unit_growth_rate ?? 0),
        cogs_per_unit: Number(rawInputs.cogs_per_unit ?? 0),
        fixed_costs_month: Number(rawInputs.fixed_costs_month ?? 0),
        marketing_spend_month: Number(rawInputs.marketing_spend_month ?? 0),
        currency: typeof rawInputs.currency === 'string' ? rawInputs.currency : typeof args?.currency === 'string' ? args.currency : 'USD',
        scenario_adjustments: {
          best: normalizeAdjust(args?.best, { volume_multiplier: 1.3, growth_multiplier: 1.25, price_multiplier: 1.05, cost_multiplier: 0.95, churn_multiplier: 0.85 }),
          worst: normalizeAdjust(args?.worst, { volume_multiplier: 0.7, growth_multiplier: 0.6, price_multiplier: 0.95, cost_multiplier: 1.1, churn_multiplier: 1.3 }),
        },
      };
      const parsed = simulationInputsSchema.parse(inputObj);
      const results = simulate(parsed as any);
      const base = results.scenarios[0];
      const name = typeof args?.name === 'string' && args.name.trim() ? args.name.trim().slice(0, 120) : `Simulation by ${ctx.agentName}`;
      let simulationId: string | null = null;
      try {
        const d = await db();
        let ideaId: string | null = null;
        if (typeof args?.idea_id === 'string' && args.idea_id.length >= 8) {
          const idea = await getVisibleIdea(ctx.workspaceId, ctx.userId, args.idea_id);
          ideaId = idea?.id ?? null;
        }
        const res = await d.query<{ id: string }>(
          `INSERT INTO simulations (workspace_id, idea_id, name, currency, inputs, results, created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7) RETURNING id`,
          [ctx.workspaceId, ideaId, name, parsed.currency || 'USD', JSON.stringify(parsed), JSON.stringify(results), ctx.userId]
        );
        simulationId = res.rows[0].id;
      } catch {
        simulationId = null;
      }
      const brief = results.scenarios.map((s) => ({ scenario: s.scenario, label: s.label, totals: s.totals, metrics: s.metrics, label_note: s.label_note }));
      return {
        simulation_id: simulationId,
        currency: parsed.currency || 'USD',
        base: { revenue: base.totals.revenue, profit: base.totals.profit, end_cash: base.totals.end_cash, monthly_break_even_month: base.metrics.monthly_break_even_month, funding_need: base.metrics.funding_need, ltv_cac_ratio: base.metrics.ltv_cac_ratio },
        scenarios: brief,
        notes: results.notes,
      };
    },
  },
  web_research: {
    name: 'web_research',
    description: 'Search the live web for real sources using the configured search provider. Returns titled sources with URLs and excerpts. Fails if no search provider is configured.',
    parameters: { type: 'object', properties: { query: s('Search query') }, required: ['query'] },
    minAutonomy: 3,
    summarize: (a, r) => `Searched the web for “${String(a?.query ?? '').slice(0, 50)}” (${Array.isArray(r?.sources) ? r.sources.length : 0} sources)`,
    async run(args, ctx) {
      const q = z.string().min(3).max(380).parse(args?.query ?? '');
      const res = await gatherWebSources(ctx.workspaceId, [q], { perQuery: 6, fetchPages: 2 });
      if (!res.available) return { error: res.error || 'Web search is not configured.' };
      return {
        query: q,
        sources: res.sources.map((src) => ({
          title: src.title,
          url: src.url,
          excerpt: (src.fetched ? src.page_text : src.snippet).slice(0, 900),
          full_page: src.fetched,
        })),
      };
    },
  },
  send_email: {
    name: 'send_email',
    description: 'Send an email to a recipient. This is a sensitive action: it is NOT sent immediately — it creates an approval request that the user must approve first.',
    parameters: { type: 'object', properties: { to: s('Recipient email address'), subject: s('Subject'), body: s('Plain-text body') }, required: ['to', 'subject', 'body'] },
    minAutonomy: 2,
    sensitive: true,
    summarize: (a) => `Requested approval to email ${String(a?.to ?? '')}`,
    async run() {
      throw new Error('send_email must be handled by the approval flow.');
    },
  },
  delegate_agent: {
    name: 'delegate_agent',
    description: 'Delegate a sub-task to another enabled agent (e.g. research, finance, critical, project). The agent runs in the background as a child task and its result appears in Activity.',
    parameters: { type: 'object', properties: { agent_key: sEnum(['ceo', 'research', 'finance', 'innovation', 'growth', 'project', 'critical'], 'Target agent key'), task: s('Clear task description for that agent') }, required: ['agent_key', 'task'] },
    minAutonomy: 4,
    summarize: (a, r) => `Delegated to ${r?.agent ?? a?.agent_key ?? 'agent'}`,
    async run() {
      throw new Error('delegate_agent must be handled by the agent runner.');
    },
  },
};

function normalizeAdjust(raw: any, defaults: { volume_multiplier: number; growth_multiplier: number; price_multiplier: number; cost_multiplier: number; churn_multiplier: number }) {
  const num = (v: any, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    volume_multiplier: num(raw?.volume_multiplier, defaults.volume_multiplier),
    growth_multiplier: num(raw?.growth_multiplier, defaults.growth_multiplier),
    price_multiplier: num(raw?.price_multiplier, defaults.price_multiplier),
    cost_multiplier: num(raw?.cost_multiplier, defaults.cost_multiplier),
    churn_multiplier: num(raw?.churn_multiplier, defaults.churn_multiplier),
  };
}

export function toolDefForLlm(t: AgentToolDef): ToolDef {
  return { name: t.name, description: t.description, parameters: t.parameters };
}

export function allowedAgentTools(agent: { tools: string[]; autonomy: number }): AgentToolDef[] {
  return agent.tools
    .map((name) => AGENT_TOOLS[name])
    .filter((t): t is AgentToolDef => !!t && t.minAutonomy <= agent.autonomy);
}

export { embedTexts, vectorLiteral };
