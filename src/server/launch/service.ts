import { z } from 'zod';
import { db, query, queryOne } from '../db';
import { ApiError, notFound } from '../http';
import { record } from '../events';
import { getVisibleIdea } from '../ideas/service';
import { normalizeCountry, countryName } from '@/lib/countries';
import {
  BUSINESS_TYPES,
  LEGAL_STRUCTURES,
  LAUNCH_STAGES,
  COMPLIANCE_STATUSES,
  REQUIREMENT_TYPES,
  legalAreaLabel,
  isValidDateOnly,
} from '@/lib/launch';
import { looksOfficial, looksOfficialForCountry } from './official';
import { simulate } from '../simulator/engine';
import { simulationInputsSchema } from '../simulator/schema';
import { buildLaunchTaskTemplates, type LaunchProfile } from './stages';

export interface LaunchRow {
  id: string;
  workspace_id: string;
  idea_id: string | null;
  name: string;
  concept: string;
  business_type: string;
  industry: string;
  legal_structure: string;
  founder_country: string;
  registration_country: string;
  operating_countries: string[];
  sales_countries: string[];
  sells_worldwide: boolean;
  remote: boolean;
  budget: number | null;
  currency: string;
  experience: string;
  customer_type: string;
  answers: Record<string, any>;
  current_stage: number;
  status: string;
  legal_research_status: string;
  legal_research_error: string | null;
  legal_research_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const TYPE_KEYS: Set<string> = new Set(BUSINESS_TYPES.map((b) => b.key));
const STRUCTURE_KEYS: Set<string> = new Set(LEGAL_STRUCTURES.map((b) => b.key));

function cleanCountries(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const raw of list.slice(0, 40)) {
    const code = normalizeCountry(String(raw ?? ''));
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

export const createLaunchSchema = z.object({
  name: z.string().trim().min(2).max(140),
  concept: z.string().trim().max(5000).optional().default(''),
  idea_id: z.string().uuid().nullable().optional(),
  business_type: z.string().max(40).optional(),
  industry: z.string().max(120).optional(),
  legal_structure: z.string().max(40).optional(),
  founder_country: z.string().max(80).optional(),
  registration_country: z.string().max(80).optional(),
  operating_countries: z.array(z.string()).max(30).optional(),
  sales_countries: z.array(z.string()).max(30).optional(),
  sells_worldwide: z.boolean().optional(),
  remote: z.boolean().optional(),
  budget: z.number().min(0).max(1e12).nullable().optional(),
  currency: z.string().max(8).optional(),
  experience: z.string().max(200).optional(),
  customer_type: z.string().max(300).optional(),
});

export async function listLaunches(workspaceId: string): Promise<any[]> {
  return query(
    `SELECT l.*, i.name AS idea_name,
       (SELECT count(*) FROM launch_tasks t WHERE t.launch_id = l.id)::int AS tasks_total,
       (SELECT count(*) FROM launch_tasks t WHERE t.launch_id = l.id AND t.status = 'done')::int AS tasks_done,
       (SELECT count(*) FROM compliance_requirements c WHERE c.launch_id = l.id)::int AS requirements_total,
       (SELECT count(*) FROM compliance_requirements c WHERE c.launch_id = l.id AND c.status = 'completed')::int AS requirements_completed,
       (SELECT count(*) FROM compliance_requirements c WHERE c.launch_id = l.id AND c.requirement_type = 'unverified')::int AS requirements_unverified,
       (SELECT count(*) FROM launch_documents d WHERE d.launch_id = l.id)::int AS documents_count
     FROM launch_projects l LEFT JOIN ideas i ON i.id = l.idea_id
     WHERE l.workspace_id = $1 ORDER BY l.created_at DESC`,
    [workspaceId]
  );
}

function profileFromRow(row: LaunchRow): LaunchProfile {
  return {
    name: row.name,
    concept: row.concept,
    idea_id: row.idea_id,
    business_type: row.business_type,
    industry: row.industry,
    legal_structure: row.legal_structure,
    founder_country: row.founder_country,
    registration_country: row.registration_country,
    operating_countries: row.operating_countries ?? [],
    sales_countries: row.sales_countries ?? [],
    sells_worldwide: row.sells_worldwide,
    remote: row.remote,
    budget: row.budget,
    currency: row.currency,
    experience: row.experience,
    customer_type: row.customer_type,
  };
}

async function requireLaunchRow(workspaceId: string, id: string): Promise<LaunchRow> {
  const row = await queryOne<LaunchRow>(`SELECT * FROM launch_projects WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!row) throw notFound('Launch project not found.');
  return row;
}

export async function createLaunch(args: {
  workspaceId: string;
  userId: string;
  userName?: string;
  defaultCurrency: string;
  input: z.infer<typeof createLaunchSchema>;
}): Promise<any> {
  const input = args.input;
  let ideaId: string | null = null;
  if (input.idea_id) {
    const idea = await getVisibleIdea(args.workspaceId, args.userId, input.idea_id);
    if (!idea) throw new ApiError(422, 'The linked idea was not found.');
    ideaId = idea.id;
  }
  const businessType = TYPE_KEYS.has(input.business_type ?? '') ? input.business_type! : 'undecided';
  const legalStructure = STRUCTURE_KEYS.has(input.legal_structure ?? '') ? input.legal_structure! : 'undecided';
  const founder = normalizeCountry(input.founder_country);
  const registration = normalizeCountry(input.registration_country);
  if (input.founder_country && !founder && input.founder_country.trim()) throw new ApiError(422, 'Select a valid founder country from the list.');
  if (input.registration_country && !registration && input.registration_country.trim()) throw new ApiError(422, 'Select a valid establishment country from the list.');
  const currency = (input.currency || args.defaultCurrency || 'USD').toUpperCase().slice(0, 8);
  const d = await db();
  const res = await d.query<LaunchRow>(
    `INSERT INTO launch_projects
      (workspace_id, idea_id, name, concept, business_type, industry, legal_structure, founder_country, registration_country,
       operating_countries, sales_countries, sells_worldwide, remote, budget, currency, experience, customer_type, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,$17,$18)
     RETURNING *`,
    [
      args.workspaceId,
      ideaId,
      input.name,
      input.concept ?? '',
      businessType,
      (input.industry ?? '').slice(0, 120),
      legalStructure,
      founder,
      registration,
      JSON.stringify(cleanCountries(input.operating_countries)),
      JSON.stringify(cleanCountries(input.sales_countries)),
      !!input.sells_worldwide,
      input.remote !== false,
      input.budget ?? null,
      currency,
      (input.experience ?? '').slice(0, 200),
      (input.customer_type ?? '').slice(0, 300),
      args.userId,
    ]
  );
  const row = res.rows[0];
  const templates = buildLaunchTaskTemplates(profileFromRow(row));
  let pos = 0;
  for (const t of templates) {
    await d.query(
      `INSERT INTO launch_tasks (workspace_id, launch_id, stage, title, detail, required, position) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [args.workspaceId, row.id, t.stage, t.title, t.detail, t.required, pos++]
    );
  }
  await record({
    workspaceId: args.workspaceId,
    actorId: args.userId,
    actorName: args.userName ?? null,
    action: 'launch.created',
    entityType: 'launch_project',
    entityId: row.id,
    summary: `Launch project created: ${row.name}`,
    brain: { type: 'launch.created', title: `Launch: ${row.name}`, detail: 'AVEL Launch roadmap created', entityType: 'launch_project', entityId: row.id, nodeKey: `launch:${row.id}`, weight: 2 },
  });
  return getLaunch(args.workspaceId, row.id, args.userId);
}

export async function getLaunch(workspaceId: string, id: string, viewerId?: string): Promise<any> {
  // A linked private idea is only joined when the viewing user owns it.
  const row = await queryOne<LaunchRow & { idea_name: string | null; idea_analysis: any }>(
    `SELECT l.*, i.name AS idea_name, i.analysis AS idea_analysis
     FROM launch_projects l
     LEFT JOIN ideas i ON i.id = l.idea_id AND i.workspace_id = l.workspace_id AND (i.visibility = 'workspace' OR i.owner_id = $3)
     WHERE l.id = $1 AND l.workspace_id = $2`,
    [id, workspaceId, viewerId ?? null]
  );
  if (!row) throw notFound('Launch project not found.');
  const tasks = await query<any>(`SELECT * FROM launch_tasks WHERE launch_id = $1 AND workspace_id = $2 ORDER BY stage ASC, position ASC, created_at ASC`, [id, workspaceId]);
  const requirements = await query<any>(`SELECT * FROM compliance_requirements WHERE launch_id = $1 AND workspace_id = $2 ORDER BY CASE requirement_type WHEN 'confirmed' THEN 0 WHEN 'conditional' THEN 1 WHEN 'recommended' THEN 2 ELSE 3 END, created_at DESC`, [id, workspaceId]);
  const documents = await query<any>(`SELECT * FROM launch_documents WHERE launch_id = $1 AND workspace_id = $2 ORDER BY created_at DESC`, [id, workspaceId]);
  const runs = await query<any>(`SELECT id, status, provider, queries, sources, sources_count, requirements_count, summary, error, created_at, finished_at FROM launch_research_runs WHERE launch_id = $1 AND workspace_id = $2 ORDER BY created_at DESC LIMIT 5`, [id, workspaceId]);

  const stageProgress = LAUNCH_STAGES.map((s) => {
    const st = tasks.filter((t) => t.stage === s.n);
    const done = st.filter((t) => t.status === 'done').length;
    const req = st.filter((t) => t.required);
    return {
      n: s.n,
      total: st.length,
      done,
      required_total: req.length,
      required_done: req.filter((t) => t.status === 'done').length,
      complete: req.length > 0 && req.every((t) => t.status === 'done'),
      percent: st.length ? Math.round((done / st.length) * 100) : 0,
      unlocked: s.n === 1 ? true : (() => {
        const prev = tasks.filter((t) => t.stage === s.n - 1 && t.required);
        return prev.length > 0 && prev.every((t) => t.status === 'done');
      })(),
    };
  });
  const totalDone = tasks.filter((t) => t.status === 'done').length;
  const progress = {
    total: tasks.length,
    done: totalDone,
    percent: tasks.length ? Math.round((totalDone / tasks.length) * 100) : 0,
    required_total: tasks.filter((t) => t.required).length,
    required_done: tasks.filter((t) => t.required && t.status === 'done').length,
    stages_complete: stageProgress.filter((s) => s.complete).length,
    current_stage: row.current_stage,
  };
  const complianceSummary = {
    total: requirements.length,
    by_type: Object.fromEntries(REQUIREMENT_TYPES.map((t) => [t, requirements.filter((r) => r.requirement_type === t).length])),
    by_status: Object.fromEntries(COMPLIANCE_STATUSES.map((s) => [s, requirements.filter((r) => r.status === s).length])),
    unverified: requirements.filter((r) => r.requirement_type === 'unverified' || r.status === 'awaiting_professional_review').length,
    open: requirements.filter((r) => !['completed'].includes(r.status)).length,
    stale: requirements.filter((r) => r.stale).length,
  };
  return { launch: row, tasks, requirements, documents, research_runs: runs, stage_progress: stageProgress, progress, compliance_summary: complianceSummary };
}

export async function updateLaunch(args: {
  workspaceId: string;
  id: string;
  userId: string;
  userName?: string;
  patch: Record<string, any>;
}): Promise<any> {
  const row = await requireLaunchRow(args.workspaceId, args.id);
  const p = args.patch ?? {};
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (col: string, val: unknown, cast = '') => {
    params.push(val);
    sets.push(`${col} = $${params.length}${cast}`);
  };
  if (typeof p.name === 'string' && p.name.trim().length >= 2) add('name', p.name.trim().slice(0, 140));
  if (typeof p.concept === 'string') add('concept', p.concept.slice(0, 5000));
  if (typeof p.business_type === 'string') add('business_type', TYPE_KEYS.has(p.business_type) ? p.business_type : 'undecided');
  if (typeof p.industry === 'string') add('industry', p.industry.slice(0, 120));
  if (typeof p.legal_structure === 'string') add('legal_structure', STRUCTURE_KEYS.has(p.legal_structure) ? p.legal_structure : 'undecided');
  if (typeof p.founder_country === 'string') add('founder_country', normalizeCountry(p.founder_country));
  if (typeof p.registration_country === 'string') add('registration_country', normalizeCountry(p.registration_country));
  if (Array.isArray(p.operating_countries)) add('operating_countries', JSON.stringify(cleanCountries(p.operating_countries)), '::jsonb');
  if (Array.isArray(p.sales_countries)) add('sales_countries', JSON.stringify(cleanCountries(p.sales_countries)), '::jsonb');
  if (typeof p.sells_worldwide === 'boolean') add('sells_worldwide', p.sells_worldwide);
  if (typeof p.remote === 'boolean') add('remote', p.remote);
  if (p.budget !== undefined) add('budget', p.budget === null || p.budget === '' ? null : Number(p.budget));
  if (typeof p.currency === 'string') add('currency', p.currency.toUpperCase().slice(0, 8));
  if (typeof p.experience === 'string') add('experience', p.experience.slice(0, 200));
  if (typeof p.customer_type === 'string') add('customer_type', p.customer_type.slice(0, 300));
  if (typeof p.status === 'string' && ['active', 'launched', 'paused', 'archived'].includes(p.status)) add('status', p.status);
  if (Number.isInteger(p.current_stage) && p.current_stage >= 1 && p.current_stage <= 10) add('current_stage', p.current_stage);
  if (p.answers && typeof p.answers === 'object' && !Array.isArray(p.answers)) add('answers', JSON.stringify(p.answers), '::jsonb');
  if (!sets.length) return getLaunch(args.workspaceId, args.id, args.userId);
  sets.push('updated_at = now()');
  params.push(args.id, args.workspaceId);
  const d = await db();
  await d.query(`UPDATE launch_projects SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND workspace_id = $${params.length}`, params);
  if (row && typeof p.status === 'string' && p.status === 'launched' && row.status !== 'launched') {
    await record({ workspaceId: args.workspaceId, actorId: args.userId, actorName: args.userName ?? null, action: 'launch.marked_launched', entityType: 'launch_project', entityId: args.id, summary: `Launch marked as launched: ${row.name}` });
  }
  return getLaunch(args.workspaceId, args.id, args.userId);
}

export async function addLaunchTask(args: { workspaceId: string; launchId: string; input: { stage?: number; title: string; detail?: string; required?: boolean } }): Promise<any> {
  await requireLaunchRow(args.workspaceId, args.launchId);
  const stage = Math.min(10, Math.max(1, Number(args.input.stage) || 1));
  const title = (args.input.title || '').trim().slice(0, 300);
  if (!title) throw new ApiError(422, 'Enter a task title.');
  const pos = await queryOne<{ n: number }>(`SELECT COALESCE(MAX(position), 0) + 1 AS n FROM launch_tasks WHERE launch_id = $1`, [args.launchId]);
  const d = await db();
  const res = await d.query(`INSERT INTO launch_tasks (workspace_id, launch_id, stage, title, detail, required, position) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [
    args.workspaceId,
    args.launchId,
    stage,
    title,
    (args.input.detail ?? '').slice(0, 2000),
    args.input.required !== false,
    pos?.n ?? 1,
  ]);
  return res.rows[0];
}

export async function updateLaunchTask(args: { workspaceId: string; launchId: string; taskId: string; userId: string; userName?: string; patch: Record<string, any> }): Promise<any> {
  const row = await queryOne<any>(`SELECT * FROM launch_tasks WHERE id = $1 AND launch_id = $2 AND workspace_id = $3`, [args.taskId, args.launchId, args.workspaceId]);
  if (!row) throw notFound('Task not found.');
  const p = args.patch ?? {};
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  if (typeof p.title === 'string' && p.title.trim()) add('title', p.title.trim().slice(0, 300));
  if (typeof p.detail === 'string') add('detail', p.detail.slice(0, 2000));
  if (typeof p.evidence === 'string') add('evidence', p.evidence.slice(0, 4000));
  if (typeof p.required === 'boolean') add('required', p.required);
  let becameDone = false;
  if (typeof p.status === 'string' && ['todo', 'in_progress', 'blocked', 'done'].includes(p.status)) {
    add('status', p.status);
    if (p.status === 'done') {
      add('completed_at', new Date().toISOString());
      add('completed_by', args.userId);
      becameDone = row.status !== 'done';
    } else {
      sets.push('completed_at = NULL, completed_by = NULL');
    }
  }
  if (!sets.length) return row;
  sets.push('updated_at = now()');
  params.push(args.taskId, args.workspaceId);
  const d = await db();
  const res = await d.query(`UPDATE launch_tasks SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND workspace_id = $${params.length} RETURNING *`, params);
  if (becameDone) {
    await record({ workspaceId: args.workspaceId, actorId: args.userId, actorName: args.userName ?? null, action: 'launch.task_completed', entityType: 'launch_task', entityId: args.taskId, summary: `Launch task completed: ${row.title}` });
  }
  return res.rows[0];
}

export async function deleteLaunchTask(workspaceId: string, launchId: string, taskId: string): Promise<void> {
  const d = await db();
  const res = await d.query(`DELETE FROM launch_tasks WHERE id = $1 AND launch_id = $2 AND workspace_id = $3`, [taskId, launchId, workspaceId]);
  if (!res.rowCount) throw notFound('Task not found.');
}

// ───────────────────────────── Compliance ─────────────────────────────

const URL_RE = /^https?:\/\//i;
const INITIAL_STATUSES = ['not_investigated', 'researching', 'action_required', 'waiting_for_documents', 'awaiting_professional_review', 'needs_renewal'];

export const addRequirementSchema = z.object({
  title: z.string().trim().min(2).max(240),
  country: z.string().max(80).optional(),
  area: z.string().max(60).optional(),
  summary: z.string().max(3000).optional(),
  applies_reason: z.string().max(2000).optional(),
  action: z.string().max(2000).optional(),
  requirement_type: z.string().optional(),
  confidence: z.enum(['high', 'medium', 'low']).optional(),
  deadline: z.string().nullable().optional(),
  source_title: z.string().max(300).optional(),
  source_url: z.string().max(1200).optional(),
  source_official: z.boolean().optional(),
  unresolved_questions: z.string().max(2000).optional(),
  responsible: z.string().max(160).optional(),
  status: z.string().optional(),
});

export async function addRequirement(args: { workspaceId: string; launchId: string; userId: string; userName?: string; input: z.infer<typeof addRequirementSchema> }): Promise<any> {
  await requireLaunchRow(args.workspaceId, args.launchId);
  const input = args.input;
  const url = (input.source_url ?? '').trim();
  if (url && !URL_RE.test(url)) throw new ApiError(422, 'Source URL must start with http:// or https://');
  if (input.deadline && !isValidDateOnly(input.deadline)) throw new ApiError(422, 'Deadline must be a real date in YYYY-MM-DD format.', 'invalid_date');
  const type = (REQUIREMENT_TYPES as readonly string[]).includes(String(input.requirement_type ?? '')) ? input.requirement_type! : 'unverified';
  if (input.status && !INITIAL_STATUSES.includes(input.status)) {
    if (input.status === 'verified_by_user' || input.status === 'completed') {
      throw new ApiError(422, 'Create the item first, then add evidence or a confirmation note before marking it verified or completed.', 'evidence_required');
    }
    throw new ApiError(422, 'Choose a valid starting status for a new compliance item.', 'invalid_status');
  }
  const status = (INITIAL_STATUSES.includes(String(input.status ?? '')) ? input.status! : 'not_investigated') as (typeof COMPLIANCE_STATUSES)[number];
  const country = normalizeCountry(input.country);
  // Official status is derived on the server; a client-supplied source_official flag is never trusted.
  const official = url ? looksOfficial(url) : false;
  if (type === 'confirmed' || type === 'conditional') {
    if (!url || !country || !looksOfficialForCountry(url, country)) {
      throw new ApiError(
        422,
        'Confirmed and conditional items need a government or regulator source link that matches the selected country. Use Unverified or Good practice for other sources.',
        'official_source_required'
      );
    }
  }
  const d = await db();
  const res = await d.query(
    `INSERT INTO compliance_requirements
      (workspace_id, launch_id, country, area, title, summary, applies_reason, action, requirement_type, confidence, status, deadline,
       source_title, source_url, sources, source_official, unchecked_source, checked_at, unresolved_questions, responsible, origin, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19,$20,'manual',$21) RETURNING *`,
    [
      args.workspaceId,
      args.launchId,
      country,
      (input.area ?? '').slice(0, 60),
      input.title,
      (input.summary ?? '').slice(0, 3000),
      (input.applies_reason ?? '').slice(0, 2000),
      (input.action ?? '').slice(0, 2000),
      type,
      input.confidence ?? 'low',
      status,
      input.deadline || null,
      (input.source_title ?? '').slice(0, 300),
      url,
      JSON.stringify(url ? [{ title: (input.source_title ?? '').slice(0, 300), url, official }] : []),
      official,
      !url,
      url ? new Date().toISOString() : null,
      (input.unresolved_questions ?? '').slice(0, 2000),
      (input.responsible ?? '').slice(0, 160),
      args.userId,
    ]
  );
  await record({ workspaceId: args.workspaceId, actorId: args.userId, actorName: args.userName ?? null, action: 'compliance.requirement_added', entityType: 'compliance_requirement', entityId: res.rows[0].id, summary: `Compliance item added: ${input.title}` });
  return res.rows[0];
}

export async function updateRequirement(args: { workspaceId: string; launchId: string; requirementId: string; userId: string; userName?: string; patch: Record<string, any> }): Promise<any> {
  const row = await queryOne<any>(`SELECT * FROM compliance_requirements WHERE id = $1 AND launch_id = $2 AND workspace_id = $3`, [args.requirementId, args.launchId, args.workspaceId]);
  if (!row) throw notFound('Compliance item not found.');
  const p = args.patch ?? {};
  const nextStatus = typeof p.status === 'string' && (COMPLIANCE_STATUSES as readonly string[]).includes(p.status) ? p.status : row.status;
  const nextEvidence = typeof p.evidence === 'string' ? p.evidence.trim().slice(0, 4000) : row.evidence;
  if (p.deadline !== undefined && p.deadline !== null && p.deadline !== '' && !isValidDateOnly(p.deadline)) {
    throw new ApiError(422, 'Deadline must be a real date in YYYY-MM-DD format.', 'invalid_date');
  }
  if (typeof p.requirement_type === 'string' && (REQUIREMENT_TYPES as readonly string[]).includes(p.requirement_type)) {
    if ((p.requirement_type === 'confirmed' || p.requirement_type === 'conditional') && (!row.source_url || !row.country || !looksOfficialForCountry(row.source_url, row.country))) {
      throw new ApiError(422, 'Confirmed and conditional items need a government or regulator source link that matches the item country.', 'official_source_required');
    }
  }
  const verification = nextStatus === 'verified_by_user' || nextStatus === 'completed';
  if (verification && !nextEvidence) {
    throw new ApiError(422, 'Add evidence or a confirmation note before marking this item verified or completed.');
  }
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  if (typeof p.title === 'string' && p.title.trim()) add('title', p.title.trim().slice(0, 240));
  if (typeof p.summary === 'string') add('summary', p.summary.slice(0, 3000));
  if (typeof p.action === 'string') add('action', p.action.slice(0, 2000));
  if (typeof p.unresolved_questions === 'string') add('unresolved_questions', p.unresolved_questions.slice(0, 2000));
  if (typeof p.responsible === 'string') add('responsible', p.responsible.slice(0, 160));
  if (typeof p.evidence === 'string') add('evidence', nextEvidence);
  if (typeof p.requirement_type === 'string' && (REQUIREMENT_TYPES as readonly string[]).includes(p.requirement_type)) add('requirement_type', p.requirement_type);
  if (typeof p.confidence === 'string' && ['high', 'medium', 'low'].includes(p.confidence)) add('confidence', p.confidence);
  if (p.deadline !== undefined) add('deadline', p.deadline || null);
  if (nextStatus !== row.status || p.status) {
    add('status', nextStatus);
    if (nextStatus === 'verified_by_user') {
      add('verified_by', args.userId);
      add('verified_at', new Date().toISOString());
      sets.push('completed_at = NULL, stale = false');
    } else if (nextStatus === 'completed') {
      add('verified_by', args.userId);
      add('verified_at', new Date().toISOString());
      add('completed_at', new Date().toISOString());
      sets.push('stale = false');
    } else {
      sets.push('verified_by = NULL, verified_at = NULL, completed_at = NULL');
    }
    if (nextStatus === 'not_investigated') add('stale', false);
  }
  if (!sets.length) return row;
  sets.push('updated_at = now()');
  params.push(args.requirementId, args.workspaceId);
  const d = await db();
  const res = await d.query(`UPDATE compliance_requirements SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND workspace_id = $${params.length} RETURNING *`, params);
  if (nextStatus !== row.status) {
    await record({ workspaceId: args.workspaceId, actorId: args.userId, actorName: args.userName ?? null, action: 'compliance.status_changed', entityType: 'compliance_requirement', entityId: args.requirementId, summary: `Compliance status "${row.title}" → ${nextStatus}`, meta: { previous: row.status, status: nextStatus } });
  }
  return res.rows[0];
}

export async function deleteRequirement(workspaceId: string, launchId: string, requirementId: string): Promise<void> {
  const d = await db();
  const res = await d.query(`DELETE FROM compliance_requirements WHERE id = $1 AND launch_id = $2 AND workspace_id = $3`, [requirementId, launchId, workspaceId]);
  if (!res.rowCount) throw notFound('Compliance item not found.');
}

// ───────────────────────────── Documents ─────────────────────────────

export async function updateLaunchDocument(args: { workspaceId: string; launchId: string; documentId: string; patch: Record<string, any> }): Promise<any> {
  const row = await queryOne<any>(`SELECT * FROM launch_documents WHERE id = $1 AND launch_id = $2 AND workspace_id = $3`, [args.documentId, args.launchId, args.workspaceId]);
  if (!row) throw notFound('Document not found.');
  const p = args.patch ?? {};
  const title = typeof p.title === 'string' && p.title.trim() ? p.title.trim().slice(0, 200) : row.title;
  const content = typeof p.content === 'string' ? p.content.slice(0, 200_000) : row.content;
  const status = typeof p.status === 'string' && ['draft', 'final'].includes(p.status) ? p.status : row.status;
  const d = await db();
  const res = await d.query(`UPDATE launch_documents SET title=$1, content=$2, status=$3, updated_at=now() WHERE id=$4 AND workspace_id=$5 RETURNING *`, [title, content, status, args.documentId, args.workspaceId]);
  return res.rows[0];
}

export async function deleteLaunchDocument(workspaceId: string, launchId: string, documentId: string): Promise<void> {
  const d = await db();
  const res = await d.query(`DELETE FROM launch_documents WHERE id = $1 AND launch_id = $2 AND workspace_id = $3`, [documentId, launchId, workspaceId]);
  if (!res.rowCount) throw notFound('Document not found.');
}

// ───────────────────────────── Context & finance helpers ─────────────────────────────

export function launchContextText(detail: any): string {
  const l = detail.launch;
  const tasks = detail.tasks as any[];
  const reqs = detail.requirements as any[];
  const lines = [
    `Launch project: ${l.name}`,
    `Concept: ${l.concept || '(not described)'}`,
    `Business type: ${l.business_type}; legal structure preference: ${l.legal_structure}; industry: ${l.industry || 'not specified'}`,
    `Founder country: ${countryName(l.founder_country) || 'not decided'}; registration country: ${countryName(l.registration_country) || 'not decided'}; operating countries: ${(l.operating_countries || []).map((c: string) => countryName(c)).join(', ') || 'none listed'}; sales markets: ${l.sells_worldwide ? 'worldwide' : (l.sales_countries || []).map((c: string) => countryName(c)).join(', ') || 'domestic/not specified'}`,
    `Remote operation: ${l.remote ? 'yes' : 'no'}; budget: ${l.budget != null ? `${l.currency} ${l.budget}` : 'not set'}; experience: ${l.experience || 'not specified'}; customer type: ${l.customer_type || 'not specified'}`,
    `Current stage: ${l.current_stage}/10; roadmap progress: ${detail.progress.done}/${detail.progress.total} tasks done (${detail.progress.percent}%).`,
    '',
    'Tasks not done:',
    ...tasks.filter((t) => t.status !== 'done').slice(0, 40).map((t) => `- [stage ${t.stage}${t.required ? ', required' : ''}] ${t.title} (${t.status})`),
    '',
    'Tracked compliance items:',
    ...(reqs.length
      ? reqs.slice(0, 30).map((r) => `- [${r.requirement_type}; status ${r.status}; ${countryName(r.country) || 'jurisdiction not set'}; ${legalAreaLabel(r.area)}] ${r.title}${r.source_url ? ` — source: ${r.source_url}` : ' — no source URL'}${r.unresolved_questions ? ` — open question: ${r.unresolved_questions}` : ''}`)
      : ['(none tracked yet — legal research has not produced any findings)']),
    '',
    'Documents:',
    ...(detail.documents.length ? detail.documents.map((d: any) => `- ${d.title} (${d.status})`) : ['(none generated yet)']),
    '',
    `Saved answers/notes: ${JSON.stringify(l.answers ?? {}).slice(0, 2500)}`,
  ];
  return lines.join('\n').slice(0, 9000);
}

export function computeLaunchFinance(answers: any): { summary: any; inputs: any } | null {
  const inputs = answers?.finance;
  if (!inputs || typeof inputs !== 'object') return null;
  const parsed = simulationInputsSchema.safeParse(inputs);
  if (!parsed.success) return null;
  const results = simulate(parsed.data as any);
  return { inputs: parsed.data, summary: results };
}
