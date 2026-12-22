import crypto from 'node:crypto';
import { db, query, queryOne } from './db';
import { ApiError, notFound } from './http';
import { record } from './events';
import { getVisibleIdea, requireVisibleIdea, updateIdea } from './ideas/service';

export interface ProjectRow {
  id: string;
  workspace_id: string;
  idea_id: string | null;
  name: string;
  description: string;
  status: string;
  owner_id: string | null;
  budget: string | number | null;
  currency: string | null;
  start_date: string | null;
  target_date: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface TaskRow {
  id: string;
  workspace_id: string;
  project_id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  assignee_id: string | null;
  due_date: string | null;
  position: number;
  source: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

const PROJECT_STATUSES = ['active', 'paused', 'completed', 'archived'];
const TASK_STATUSES_ = ['todo', 'in_progress', 'blocked', 'done'];
const PRIORITIES_ = ['low', 'medium', 'high', 'urgent'];

export async function createProject(args: {
  workspaceId: string;
  userId: string | null;
  actorType?: 'user' | 'agent' | 'system';
  actorName?: string | null;
  input: {
    name: string;
    description?: string;
    idea_id?: string | null;
    status?: string;
    owner_id?: string | null;
    budget?: number | null;
    currency?: string | null;
    start_date?: string | null;
    target_date?: string | null;
  };
}): Promise<ProjectRow> {
  const name = (args.input.name || '').trim().slice(0, 180);
  if (!name) throw new ApiError(422, 'A project needs a name.');
  const status = args.input.status && PROJECT_STATUSES.includes(args.input.status) ? args.input.status : 'active';
  let ideaId: string | null = null;
  if (args.input.idea_id) {
    const idea = args.userId ? await getVisibleIdea(args.workspaceId, args.userId, args.input.idea_id) : await queryOne<any>(`SELECT id FROM ideas WHERE id=$1 AND workspace_id=$2`, [args.input.idea_id, args.workspaceId]);
    if (!idea) throw new ApiError(422, 'The selected idea was not found.');
    ideaId = args.input.idea_id;
  }
  const ws = await queryOne<{ currency: string }>(`SELECT currency FROM workspaces WHERE id = $1`, [args.workspaceId]);
  const id = crypto.randomUUID();
  const d = await db();
  await d.query(
    `INSERT INTO projects (id, workspace_id, idea_id, name, description, status, owner_id, budget, currency, start_date, target_date, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      id,
      args.workspaceId,
      ideaId,
      name,
      (args.input.description || '').trim().slice(0, 10000),
      status,
      args.input.owner_id ?? args.userId,
      args.input.budget ?? null,
      args.input.currency || ws?.currency || 'USD',
      args.input.start_date || null,
      args.input.target_date || null,
      args.userId,
    ]
  );
  await record({
    workspaceId: args.workspaceId,
    actorType: args.actorType ?? 'user',
    actorId: args.userId,
    actorName: args.actorName ?? null,
    action: 'project.created',
    entityType: 'project',
    entityId: id,
    summary: `Project created: ${name}`,
    meta: { project_id: id },
    brain: { type: 'project.created', title: `Project created: ${name}`, detail: 'Execution started', entityType: 'project', entityId: id, nodeKey: `project:${id}`, weight: 2 },
  });
  return (await queryOne<ProjectRow>(`SELECT * FROM projects WHERE id = $1`, [id]))!;
}

export async function listProjects(workspaceId: string, opts: { includeArchived?: boolean } = {}) {
  return query<any>(
    `SELECT p.*, u.name AS owner_name, i.name AS idea_name,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id)::int AS task_count,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done')::int AS tasks_done,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status <> 'done' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE)::int AS tasks_overdue
     FROM projects p
     LEFT JOIN users u ON u.id = p.owner_id
     LEFT JOIN ideas i ON i.id = p.idea_id
     WHERE p.workspace_id = $1 ${opts.includeArchived ? '' : 'AND p.archived_at IS NULL'}
     ORDER BY (p.status = 'active') DESC, p.updated_at DESC`,
    [workspaceId]
  );
}

export async function getProject(workspaceId: string, id: string) {
  const project = await queryOne<any>(
    `SELECT p.*, u.name AS owner_name, i.name AS idea_name,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id)::int AS task_count,
            (SELECT count(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done')::int AS tasks_done
     FROM projects p LEFT JOIN users u ON u.id = p.owner_id LEFT JOIN ideas i ON i.id = p.idea_id
     WHERE p.workspace_id = $1 AND p.id = $2`,
    [workspaceId, id]
  );
  if (!project) throw notFound('Project not found.');
  const tasks = await query<any>(
    `SELECT t.*, u.name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
     WHERE t.workspace_id = $1 AND t.project_id = $2 ORDER BY t.position ASC, t.created_at ASC`,
    [workspaceId, id]
  );
  const milestones = await query<any>(`SELECT * FROM milestones WHERE workspace_id = $1 AND project_id = $2 ORDER BY due_date NULLS LAST, created_at ASC`, [workspaceId, id]);
  const comments = await listComments(workspaceId, 'project', id);
  const documents = await query<any>(
    `SELECT id, name, folder, status, size, mime, summary, created_at FROM documents WHERE workspace_id = $1 AND project_id = $2 ORDER BY created_at DESC`,
    [workspaceId, id]
  );
  const activity = await query<any>(
    `SELECT id, actor_type, actor_name, action, summary, created_at FROM activity_log
     WHERE workspace_id = $1 AND (entity_id = $2 OR meta->>'project_id' = $2::text) ORDER BY created_at DESC LIMIT 20`,
    [workspaceId, id]
  );
  return { project, tasks, milestones, comments, documents, activity };
}

export async function updateProject(workspaceId: string, userId: string, id: string, patch: Record<string, any>, actorName?: string | null): Promise<ProjectRow> {
  const existing = await queryOne<ProjectRow>(`SELECT * FROM projects WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!existing) throw notFound('Project not found.');
  const sets: string[] = [];
  const params: unknown[] = [];
  const push = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  if (patch.name !== undefined) {
    const v = String(patch.name).trim().slice(0, 180);
    if (!v) throw new ApiError(422, 'A project needs a name.');
    push('name', v);
  }
  if (patch.description !== undefined) push('description', String(patch.description).slice(0, 10000));
  if (patch.status !== undefined) {
    if (!PROJECT_STATUSES.includes(patch.status)) throw new ApiError(422, 'Unknown project status.');
    push('status', patch.status);
  }
  if (patch.owner_id !== undefined) push('owner_id', patch.owner_id || null);
  if (patch.budget !== undefined) push('budget', patch.budget === '' || patch.budget == null ? null : Number(patch.budget));
  if (patch.currency !== undefined) push('currency', patch.currency || null);
  if (patch.start_date !== undefined) push('start_date', patch.start_date || null);
  if (patch.target_date !== undefined) push('target_date', patch.target_date || null);
  if (!sets.length) return existing;
  sets.push('updated_at = now()');
  params.push(id, workspaceId);
  const d = await db();
  await d.query(`UPDATE projects SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND workspace_id = $${params.length}`, params);
  const updated = (await queryOne<ProjectRow>(`SELECT * FROM projects WHERE id = $1`, [id]))!;
  await record({
    workspaceId,
    actorId: userId,
    actorName: actorName ?? null,
    action: 'project.updated',
    entityType: 'project',
    entityId: id,
    summary: `Project updated: ${updated.name}`,
    meta: { project_id: id },
  });
  return updated;
}

export async function archiveProject(workspaceId: string, userId: string, id: string, archived: boolean): Promise<ProjectRow> {
  const existing = await queryOne<ProjectRow>(`SELECT * FROM projects WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!existing) throw notFound('Project not found.');
  const d = await db();
  await d.query(`UPDATE projects SET archived_at = ${archived ? 'now()' : 'NULL'}, updated_at = now() WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  await record({ workspaceId, actorId: userId, action: archived ? 'project.archived' : 'project.restored', entityType: 'project', entityId: id, summary: `${archived ? 'Project archived' : 'Project restored'}: ${existing.name}`, meta: { project_id: id } });
  return (await queryOne<ProjectRow>(`SELECT * FROM projects WHERE id = $1`, [id]))!;
}

export async function deleteProject(workspaceId: string, userId: string, id: string): Promise<void> {
  const existing = await queryOne<ProjectRow>(`SELECT * FROM projects WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!existing) throw notFound('Project not found.');
  const d = await db();
  await d.query(`DELETE FROM projects WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  await record({ workspaceId, actorId: userId, action: 'project.deleted', entityType: 'project', entityId: null, summary: `Project deleted: ${existing.name}` });
}

export async function listTasks(args: { workspaceId: string; projectId?: string; assigneeId?: string; status?: string; q?: string; includeDone?: boolean }) {
  const params: unknown[] = [args.workspaceId];
  let where = `t.workspace_id = $1`;
  if (args.projectId) {
    params.push(args.projectId);
    where += ` AND t.project_id = $${params.length}`;
  }
  if (args.assigneeId) {
    params.push(args.assigneeId);
    where += ` AND t.assignee_id = $${params.length}`;
  }
  if (args.status) {
    params.push(args.status);
    where += ` AND t.status = $${params.length}`;
  } else if (args.includeDone === false) {
    where += ` AND t.status <> 'done'`;
  }
  if (args.q?.trim()) {
    params.push(`%${args.q.trim().replace(/[%_]/g, '')}%`);
    where += ` AND (t.title ILIKE $${params.length} OR t.description ILIKE $${params.length})`;
  }
  return query<any>(
    `SELECT t.*, p.name AS project_name, u.name AS assignee_name
     FROM tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN users u ON u.id = t.assignee_id
     WHERE ${where}
     ORDER BY (t.status = 'done') ASC, CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, t.due_date NULLS LAST, t.created_at DESC
     LIMIT 400`,
    params
  );
}

async function requireProject(workspaceId: string, projectId: string): Promise<ProjectRow> {
  const p = await queryOne<ProjectRow>(`SELECT * FROM projects WHERE id = $1 AND workspace_id = $2`, [projectId, workspaceId]);
  if (!p) throw notFound('Project not found.');
  return p;
}

export async function createTask(args: {
  workspaceId: string;
  userId: string | null;
  actorType?: 'user' | 'agent' | 'system';
  actorName?: string | null;
  input: { project_id: string; title: string; description?: string; status?: string; priority?: string; assignee_id?: string | null; due_date?: string | null; source?: string };
}): Promise<TaskRow> {
  const project = await requireProject(args.workspaceId, args.input.project_id);
  const title = (args.input.title || '').trim().slice(0, 200);
  if (!title) throw new ApiError(422, 'A task needs a title.');
  const status = args.input.status && TASK_STATUSES_.includes(args.input.status) ? args.input.status : 'todo';
  const priority = args.input.priority && PRIORITIES_.includes(args.input.priority) ? args.input.priority : 'medium';
  if (args.input.assignee_id) {
    const member = await queryOne(`SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2`, [args.workspaceId, args.input.assignee_id]);
    if (!member) throw new ApiError(422, 'The assignee is not a member of this workspace.');
  }
  const pos = await queryOne<{ max: number }>(`SELECT COALESCE(MAX(position), 0)::int AS max FROM tasks WHERE project_id = $1`, [project.id]);
  const id = crypto.randomUUID();
  const d = await db();
  await d.query(
    `INSERT INTO tasks (id, workspace_id, project_id, title, description, status, priority, assignee_id, due_date, position, source, created_by, completed_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,${status === 'done' ? 'now()' : 'NULL'})`,
    [id, args.workspaceId, project.id, title, (args.input.description || '').slice(0, 8000), status, priority, args.input.assignee_id ?? null, args.input.due_date || null, (pos?.max ?? 0) + 1, args.input.source ?? (args.actorType === 'agent' ? 'ai' : 'user'), args.userId]
  );
  await d.query(`UPDATE projects SET updated_at = now() WHERE id = $1`, [project.id]);
  await record({
    workspaceId: args.workspaceId,
    actorType: args.actorType ?? 'user',
    actorId: args.userId,
    actorName: args.actorName ?? null,
    action: 'task.created',
    entityType: 'task',
    entityId: id,
    summary: `Task created: ${title} (${project.name})`,
    meta: { project_id: project.id },
  });
  return (await queryOne<TaskRow>(`SELECT * FROM tasks WHERE id = $1`, [id]))!;
}

export async function updateTask(workspaceId: string, userId: string, id: string, patch: Record<string, any>, actorName?: string | null): Promise<TaskRow> {
  const existing = await queryOne<TaskRow>(`SELECT * FROM tasks WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!existing) throw notFound('Task not found.');
  const sets: string[] = [];
  const params: unknown[] = [];
  const push = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  if (patch.title !== undefined) {
    const v = String(patch.title).trim().slice(0, 200);
    if (!v) throw new ApiError(422, 'A task needs a title.');
    push('title', v);
  }
  if (patch.description !== undefined) push('description', String(patch.description).slice(0, 8000));
  if (patch.status !== undefined) {
    if (!TASK_STATUSES_.includes(patch.status)) throw new ApiError(422, 'Unknown task status.');
    push('status', patch.status);
    push('completed_at', patch.status === 'done' ? new Date().toISOString() : null);
  }
  if (patch.priority !== undefined) {
    if (!PRIORITIES_.includes(patch.priority)) throw new ApiError(422, 'Unknown priority.');
    push('priority', patch.priority);
  }
  if (patch.assignee_id !== undefined) {
    if (patch.assignee_id) {
      const member = await queryOne(`SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2`, [workspaceId, patch.assignee_id]);
      if (!member) throw new ApiError(422, 'The assignee is not a member of this workspace.');
    }
    push('assignee_id', patch.assignee_id || null);
  }
  if (patch.due_date !== undefined) push('due_date', patch.due_date || null);
  if (!sets.length) return existing;
  sets.push('updated_at = now()');
  params.push(id, workspaceId);
  const d = await db();
  await d.query(`UPDATE tasks SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND workspace_id = $${params.length}`, params);
  await d.query(`UPDATE projects SET updated_at = now() WHERE id = $1`, [existing.project_id]);
  const updated = (await queryOne<TaskRow>(`SELECT * FROM tasks WHERE id = $1`, [id]))!;
  const doneNow = existing.status !== 'done' && updated.status === 'done';
  await record({
    workspaceId,
    actorId: userId,
    actorName: actorName ?? null,
    action: doneNow ? 'task.completed' : 'task.updated',
    entityType: 'task',
    entityId: id,
    summary: `${doneNow ? 'Task completed' : 'Task updated'}: ${updated.title}`,
    meta: { project_id: existing.project_id },
    brain: doneNow ? { type: 'task.completed', title: `Task completed: ${updated.title}`, entityType: 'task', entityId: id, nodeKey: `project:${existing.project_id}`, weight: 1.2 } : null,
  });
  return updated;
}

export async function deleteTask(workspaceId: string, userId: string, id: string): Promise<void> {
  const existing = await queryOne<TaskRow>(`SELECT * FROM tasks WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!existing) throw notFound('Task not found.');
  const d = await db();
  await d.query(`DELETE FROM tasks WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  await record({ workspaceId, actorId: userId, action: 'task.deleted', entityType: 'task', entityId: null, summary: `Task deleted: ${existing.title}`, meta: { project_id: existing.project_id } });
}

export async function createMilestone(workspaceId: string, userId: string, projectId: string, input: { title: string; due_date?: string | null }) {
  await requireProject(workspaceId, projectId);
  const title = (input.title || '').trim().slice(0, 180);
  if (!title) throw new ApiError(422, 'A milestone needs a title.');
  const d = await db();
  const res = await d.query<any>(
    `INSERT INTO milestones (workspace_id, project_id, title, due_date) VALUES ($1,$2,$3,$4) RETURNING *`,
    [workspaceId, projectId, title, input.due_date || null]
  );
  await record({ workspaceId, actorId: userId, action: 'milestone.created', entityType: 'project', entityId: projectId, summary: `Milestone added: ${title}`, meta: { project_id: projectId } });
  return res.rows[0];
}

export async function updateMilestone(workspaceId: string, userId: string, id: string, patch: { title?: string; due_date?: string | null; status?: string }) {
  const existing = await queryOne<any>(`SELECT * FROM milestones WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!existing) throw notFound('Milestone not found.');
  const title = patch.title !== undefined ? patch.title.trim().slice(0, 180) || existing.title : existing.title;
  const due = patch.due_date !== undefined ? patch.due_date || null : existing.due_date;
  const status = patch.status === 'done' ? 'done' : patch.status === 'open' ? 'open' : existing.status;
  const d = await db();
  await d.query(`UPDATE milestones SET title=$1, due_date=$2, status=$3 WHERE id=$4 AND workspace_id=$5`, [title, due, status, id, workspaceId]);
  return (await queryOne<any>(`SELECT * FROM milestones WHERE id = $1`, [id]))!;
}

export async function deleteMilestone(workspaceId: string, userId: string, id: string) {
  const existing = await queryOne<any>(`SELECT * FROM milestones WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!existing) throw notFound('Milestone not found.');
  const d = await db();
  await d.query(`DELETE FROM milestones WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
}

async function assertCommentEntity(workspaceId: string, userId: string, entityType: string, entityId: string): Promise<void> {
  if (entityType === 'project') {
    const p = await queryOne(`SELECT 1 FROM projects WHERE id = $1 AND workspace_id = $2`, [entityId, workspaceId]);
    if (!p) throw notFound('Project not found.');
  } else if (entityType === 'idea') {
    const idea = await getVisibleIdea(workspaceId, userId, entityId);
    if (!idea) throw notFound('Idea not found.');
  } else if (entityType === 'task') {
    const t = await queryOne(`SELECT 1 FROM tasks WHERE id = $1 AND workspace_id = $2`, [entityId, workspaceId]);
    if (!t) throw notFound('Task not found.');
  } else if (entityType === 'document') {
    const doc = await queryOne<any>(`SELECT 1 FROM documents WHERE id = $1 AND workspace_id = $2 AND (visibility = 'workspace' OR owner_id = $3)`, [entityId, workspaceId, userId]);
    if (!doc) throw notFound('Document not found.');
  } else {
    throw new ApiError(422, 'Comments are not supported for this item.');
  }
}

export async function addComment(workspaceId: string, userId: string, authorName: string, entityType: string, entityId: string, body: string) {
  const text = (body || '').trim().slice(0, 4000);
  if (!text) throw new ApiError(422, 'Write a comment first.');
  await assertCommentEntity(workspaceId, userId, entityType, entityId);
  const d = await db();
  const res = await d.query<any>(
    `INSERT INTO comments (workspace_id, entity_type, entity_id, author_id, body) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [workspaceId, entityType, entityId, userId, text]
  );
  await record({ workspaceId, actorId: userId, actorName: authorName, action: 'comment.created', entityType, entityId, summary: `${authorName} commented on a ${entityType}` });
  return res.rows[0];
}

export async function listComments(workspaceId: string, entityType: string, entityId: string) {
  return query<any>(
    `SELECT c.*, u.name AS author_name FROM comments c LEFT JOIN users u ON u.id = c.author_id
     WHERE c.workspace_id = $1 AND c.entity_type = $2 AND c.entity_id = $3 ORDER BY c.created_at ASC`,
    [workspaceId, entityType, entityId]
  );
}

/** Convert an idea into an executable project. */
export async function convertIdeaToProject(args: { workspaceId: string; userId: string; ideaId: string; actorName?: string | null }) {
  const idea = await requireVisibleIdea(args.workspaceId, args.userId, args.ideaId);
  const existing = await queryOne<ProjectRow>(`SELECT * FROM projects WHERE workspace_id = $1 AND idea_id = $2 AND archived_at IS NULL LIMIT 1`, [args.workspaceId, idea.id]);
  if (existing) return { project: existing, created: false, idea };
  const description = [idea.description, idea.solution ? `Solution: ${idea.solution}` : '', idea.business_model ? `Business model: ${idea.business_model}` : '', idea.target_audience ? `Target audience: ${idea.target_audience}` : '']
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 8000);
  const project = await createProject({
    workspaceId: args.workspaceId,
    userId: args.userId,
    actorType: 'user',
    actorName: args.actorName,
    input: { name: idea.name, description, idea_id: idea.id },
  });
  let updatedIdea = idea;
  if (idea.status !== 'building' && idea.status !== 'archived') {
    updatedIdea = await updateIdea({ workspaceId: args.workspaceId, userId: args.userId, id: idea.id, patch: { status: 'building' }, versionNote: 'Converted to a project', addEvent: false });
  }
  await record({
    workspaceId: args.workspaceId,
    actorId: args.userId,
    actorName: args.actorName ?? null,
    action: 'idea.converted',
    entityType: 'project',
    entityId: project.id,
    summary: `Idea “${idea.name}” converted to a project`,
    meta: { project_id: project.id, idea_id: idea.id },
    brain: { type: 'idea.converted', title: `Idea → Project: ${idea.name}`, detail: 'Execution started', entityType: 'project', entityId: project.id, nodeKey: `idea:${idea.id}`, weight: 2 },
  });
  return { project, created: true, idea: updatedIdea };
}
