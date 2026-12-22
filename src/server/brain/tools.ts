import { z } from 'zod';
import type { ChatMessage, ToolDef } from '../ai/types';
import { createMemory } from './memory';
import { retrieveContext } from './retrieval';
import { getWorkspaceOverview } from '../workspace';
import { createIdea, getVisibleIdea, listIdeas } from '../ideas/service';
import { createProject, createTask, listProjects, listTasks } from '../projects';
import { query } from '../db';
import { MEMORY_CATEGORIES, IDEA_STATUSES, PRIORITIES } from '@/lib/types';

export interface BrainToolContext {
  workspaceId: string;
  userId: string;
  userName: string;
}

interface BrainTool extends ToolDef {
  run: (args: any, ctx: BrainToolContext) => Promise<unknown>;
  summarize: (args: any, result: any) => string;
}

const s = (description: string) => ({ type: 'string', description });
const sEnum = (values: readonly string[], description: string) => ({ type: 'string', enum: [...values], description });

function truncateJson(value: unknown, max = 6000): string {
  const text = JSON.stringify(value);
  return text.length > max ? text.slice(0, max) + '…(truncated)' : text;
}

const TOOLS: Record<string, BrainTool> = {
  search_knowledge: {
    name: 'search_knowledge',
    description: 'Search the workspace knowledge base (memories, documents, ideas) with permission-aware semantic and keyword retrieval. Use it to find more context before answering.',
    parameters: { type: 'object', properties: { query: s('What to search for') }, required: ['query'] },
    async run(args, ctx) {
      const q = z.string().min(2).parse(args?.query ?? '');
      const res = await retrieveContext({ workspaceId: ctx.workspaceId, userId: ctx.userId, query: q, limits: { memories: 5, chunks: 4, ideas: 4, projects: 0 }, includeProjects: false });
      return {
        mode: res.mode,
        memories: res.memories.map((m) => ({ id: m.id, category: m.category, title: m.title, excerpt: m.content.slice(0, 500), via: m.via })),
        documents: res.chunks.map((c) => ({ document: c.document_name, page: c.page, excerpt: c.content.slice(0, 600) })),
        ideas: res.ideas.map((i) => ({ id: i.id, name: i.name, status: i.status, category: i.category, description: i.snippet })),
      };
    },
    summarize: (a) => `Searched knowledge for “${String(a?.query ?? '').slice(0, 60)}”`,
  },
  get_workspace_overview: {
    name: 'get_workspace_overview',
    description: 'Get current workspace numbers: ideas by status, active projects, open and overdue tasks, documents, pending approvals and enabled agents.',
    parameters: { type: 'object', properties: {} },
    async run(_args, ctx) {
      const o = await getWorkspaceOverview(ctx.workspaceId, ctx.userId);
      return { workspace: o.workspace, counts: o.counts, pending_approvals: o.pending_approvals, suggestions: o.suggestions, ai_configured: o.ai_configured };
    },
    summarize: () => 'Read the workspace overview',
  },
  list_ideas: {
    name: 'list_ideas',
    description: 'List ideas in the workspace with id, name, status, category and short description.',
    parameters: { type: 'object', properties: { status: sEnum(IDEA_STATUSES, 'Optional status filter') } },
    async run(args, ctx) {
      const status = typeof args?.status === 'string' && (IDEA_STATUSES as readonly string[]).includes(args.status) ? args.status : undefined;
      const ideas = await listIdeas({ workspaceId: ctx.workspaceId, userId: ctx.userId, status, limit: 40 });
      return ideas.map((i) => ({
        id: i.id,
        name: i.name,
        status: i.status,
        category: i.category,
        description: (i.description || '').slice(0, 220),
        score: i.analysis?.overall_score ?? null,
        analyzed: !!i.analysis,
      }));
    },
    summarize: () => 'Listed ideas',
  },
  get_idea: {
    name: 'get_idea',
    description: 'Get all details and the latest analysis of one idea by its id.',
    parameters: { type: 'object', properties: { idea_id: s('The idea id (uuid)') }, required: ['idea_id'] },
    async run(args, ctx) {
      const id = z.string().min(8).parse(args?.idea_id ?? '');
      const idea = await getVisibleIdea(ctx.workspaceId, ctx.userId, id);
      if (!idea) return { error: 'Idea not found.' };
      return {
        id: idea.id,
        name: idea.name,
        status: idea.status,
        category: idea.category,
        description: idea.description,
        problem: idea.problem,
        solution: idea.solution,
        target_audience: idea.target_audience,
        business_model: idea.business_model,
        revenue_potential: idea.revenue_potential,
        risks: idea.risks,
        analysis_summary: idea.analysis ? { verdict: idea.analysis.verdict, overall_score: idea.analysis.overall_score, summary: idea.analysis.summary } : null,
      };
    },
    summarize: () => 'Read an idea',
  },
  list_projects: {
    name: 'list_projects',
    description: 'List projects with status, task counts and target dates.',
    parameters: { type: 'object', properties: {} },
    async run(_args, ctx) {
      const projects = await listProjects(ctx.workspaceId);
      return projects.slice(0, 30).map((p: any) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        description: (p.description || '').slice(0, 200),
        task_count: p.task_count,
        tasks_done: p.tasks_done,
        target_date: p.target_date,
      }));
    },
    summarize: () => 'Listed projects',
  },
  create_idea: {
    name: 'create_idea',
    description: 'Create a new idea in the workspace. Only use this when the user asks to capture, add or create an idea.',
    parameters: {
      type: 'object',
      properties: {
        name: s('Short idea name'),
        description: s('What the idea is, in 2-5 sentences'),
        category: s('Category such as SaaS, Services, Marketplace, AI & Automation'),
        problem: s('Problem being solved'),
        solution: s('Proposed solution'),
        target_audience: s('Who it is for'),
        business_model: s('How it makes money'),
      },
      required: ['name', 'description'],
    },
    async run(args, ctx) {
      const a = z.object({ name: z.string().min(2).max(160), description: z.string().min(5).max(8000), category: z.string().max(60).optional(), problem: z.string().max(4000).optional(), solution: z.string().max(4000).optional(), target_audience: z.string().max(2000).optional(), business_model: z.string().max(2000).optional() }).parse(args);
      const idea = await createIdea({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorName: 'Business Brain', input: { ...a, source: 'ai' } });
      return { id: idea.id, name: idea.name, status: idea.status };
    },
    summarize: (a, r) => `Created idea “${r?.name ?? a?.name ?? ''}”`,
  },
  create_memory: {
    name: 'create_memory',
    description: 'Store a durable fact, preference, decision or insight in the Central Brain memory. Only store information that is useful long-term.',
    parameters: {
      type: 'object',
      properties: {
        category: sEnum(MEMORY_CATEGORIES, 'Memory category'),
        title: s('Short title'),
        content: s('The fact, decision or insight in full'),
        visibility: sEnum(['private', 'workspace'], 'private = only the current user; workspace = shared with the team'),
      },
      required: ['category', 'title', 'content'],
    },
    async run(args, ctx) {
      const a = z.object({ category: z.enum(MEMORY_CATEGORIES), title: z.string().min(2).max(160), content: z.string().min(3).max(6000), visibility: z.enum(['private', 'workspace']).optional() }).parse(args);
      const m = await createMemory({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorName: 'Business Brain', category: a.category, title: a.title, content: a.content, visibility: a.visibility, sourceType: 'conversation', importance: 3 });
      return { id: m.id, title: m.title, category: m.category, visibility: m.visibility };
    },
    summarize: (a, r) => `Saved memory “${r?.title ?? a?.title ?? ''}”`,
  },
  create_task: {
    name: 'create_task',
    description: 'Create a task in an existing project. Requires a valid project_id — list projects first.',
    parameters: {
      type: 'object',
      properties: {
        project_id: s('Project id (uuid)'),
        title: s('Task title'),
        description: s('Details'),
        priority: sEnum(PRIORITIES, 'Priority'),
        due_date: s('Due date in YYYY-MM-DD format'),
      },
      required: ['project_id', 'title'],
    },
    async run(args, ctx) {
      const a = z.object({ project_id: z.string().min(8), title: z.string().min(2).max(180), description: z.string().max(4000).optional(), priority: z.enum(PRIORITIES).optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(args);
      const task = await createTask({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorName: 'Business Brain', input: { ...a, source: 'ai' } });
      return { id: task.id, title: task.title, project_id: task.project_id, status: task.status, priority: task.priority };
    },
    summarize: (a, r) => `Created task “${r?.title ?? a?.title ?? ''}”`,
  },
  create_project: {
    name: 'create_project',
    description: 'Create a new project, optionally from an existing idea. Only use when the user asks to start or create a project.',
    parameters: {
      type: 'object',
      properties: { name: s('Project name'), description: s('What the project will deliver'), idea_id: s('Optional idea id to link') },
      required: ['name'],
    },
    async run(args, ctx) {
      const a = z.object({ name: z.string().min(2).max(160), description: z.string().max(6000).optional(), idea_id: z.string().min(8).optional() }).parse(args);
      const project = await createProject({ workspaceId: ctx.workspaceId, userId: ctx.userId, actorType: 'agent', actorName: 'Business Brain', input: { name: a.name, description: a.description, idea_id: a.idea_id } });
      return { id: project.id, name: project.name, status: project.status };
    },
    summarize: (a, r) => `Created project “${r?.name ?? a?.name ?? ''}”`,
  },
  recent_decisions: {
    name: 'recent_decisions',
    description: 'List the most recent decisions stored in the workspace memory.',
    parameters: { type: 'object', properties: {} },
    async run(_args, ctx) {
      return query<any>(
        `SELECT id, title, content, created_at FROM memories WHERE workspace_id = $1 AND category = 'decision' AND deleted_at IS NULL AND archived_at IS NULL
         AND (visibility = 'workspace' OR owner_id = $2) ORDER BY updated_at DESC LIMIT 8`,
        [ctx.workspaceId, ctx.userId]
      );
    },
    summarize: () => 'Read recent decisions',
  },
};

export const BRAIN_TOOL_DEFS: ToolDef[] = Object.values(TOOLS).map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }));

export interface BrainToolResult {
  ok: boolean;
  content: string;
  summary: string;
}

export async function executeBrainTool(name: string, rawArgs: string, ctx: BrainToolContext): Promise<BrainToolResult> {
  const tool = TOOLS[name];
  if (!tool) return { ok: false, content: JSON.stringify({ error: `Unknown tool: ${name}` }), summary: `Unknown tool ${name}` };
  let args: unknown = {};
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    return { ok: false, content: JSON.stringify({ error: 'The tool arguments were not valid JSON.' }), summary: `Invalid arguments for ${name}` };
  }
  try {
    const result = await tool.run(args, ctx);
    const isErr = result && typeof result === 'object' && 'error' in (result as any);
    return {
      ok: !isErr,
      content: truncateJson(result),
      summary: tool.summarize(args as any, result),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Tool failed.';
    return { ok: false, content: JSON.stringify({ error: msg.slice(0, 400) }), summary: `${name} failed` };
  }
}

export function assistantToolMessage(content: string, toolCalls: { id: string; name: string; arguments: string }[]): ChatMessage {
  return { role: 'assistant', content, toolCalls };
}
