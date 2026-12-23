import { authed } from '@/server/route';
import { query, queryOne } from '@/server/db';

export const dynamic = 'force-dynamic';

/** Full JSON export of workspace data the requesting user is allowed to see. */
export const GET = authed(async (_req, auth) => {
  const wsId = auth.workspace.id;
  const uid = auth.user.id;
  const ideas = await query(`SELECT * FROM ideas WHERE workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2) ORDER BY created_at`, [wsId, uid]);
  const ideaVersionRows = await query(
    `SELECT v.* FROM idea_versions v JOIN ideas i ON i.id = v.idea_id WHERE v.workspace_id = $1 AND (i.visibility = 'workspace' OR i.owner_id = $2) ORDER BY v.idea_id, v.version`,
    [wsId, uid]
  );
  const ideaLinks = await query(
    `SELECT l.* FROM idea_links l JOIN ideas a ON a.id = l.from_idea_id JOIN ideas b ON b.id = l.to_idea_id
     WHERE l.workspace_id = $1 AND (a.visibility = 'workspace' OR a.owner_id = $2) AND (b.visibility = 'workspace' OR b.owner_id = $2)`,
    [wsId, uid]
  );
  const memories = await query(
    `SELECT id, category, title, content, owner_id, visibility, source_type, source_id, importance, version, archived_at, deleted_at, created_at, updated_at
     FROM memories WHERE workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2) ORDER BY created_at`,
    [wsId, uid]
  );
  const memoryVersions = await query(
    `SELECT mv.memory_id, mv.version, mv.title, mv.content, mv.created_at FROM memory_versions mv JOIN memories m ON m.id = mv.memory_id
     WHERE mv.workspace_id = $1 AND (m.visibility = 'workspace' OR m.owner_id = $2) ORDER BY mv.memory_id, mv.version`,
    [wsId, uid]
  );
  const projects = await query(`SELECT * FROM projects WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const tasks = await query(`SELECT * FROM tasks WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const milestones = await query(`SELECT * FROM milestones WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const comments = await query(`SELECT * FROM comments WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const documents = await query(
    `SELECT id, project_id, idea_id, folder, name, mime, size, status, error, summary, page_count, char_count, visibility, owner_id, created_at
     FROM documents WHERE workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2) ORDER BY created_at`,
    [wsId, uid]
  );
  const simulations = await query(`SELECT * FROM simulations WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const opportunities = await query(`SELECT * FROM opportunities WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const researchTopics = await query(`SELECT * FROM research_topics WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const agents = await query(`SELECT key, name, role_title, description, instructions, avatar, model_role, tools, autonomy, max_steps, enabled FROM agents WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const agentRuns = await query(`SELECT id, agent_id, parent_run_id, task, trigger, status, result, error, step_count, created_at, finished_at FROM agent_runs WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const approvals = await query(`SELECT id, agent_run_id, action, summary, payload, risk, status, decided_at, decision_note, created_at FROM approvals WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const conversations = await query(`SELECT id, title, created_at, updated_at FROM conversations WHERE workspace_id = $1 AND user_id = $2 ORDER BY created_at`, [wsId, uid]);
  const messages = await query(
    `SELECT m.conversation_id, m.role, m.content, m.citations, m.created_at FROM messages m JOIN conversations c ON c.id = m.conversation_id
     WHERE m.workspace_id = $1 AND c.user_id = $2 ORDER BY m.created_at`,
    [wsId, uid]
  );
  const members = await query(`SELECT u.name, u.email, m.role, m.created_at FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1`, [wsId]);
  const ws = await queryOne(`SELECT name, kind, language, timezone, currency, created_at FROM workspaces WHERE id = $1`, [wsId]);
  const launchProjects = await query(`SELECT * FROM launch_projects WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const launchTasks = await query(`SELECT * FROM launch_tasks WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const launchResearchRuns = await query(`SELECT * FROM launch_research_runs WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const launchDocuments = await query(`SELECT * FROM launch_documents WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const complianceRequirements = await query(`SELECT * FROM compliance_requirements WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);
  const decisions = await query(`SELECT * FROM decisions WHERE workspace_id = $1 ORDER BY created_at`, [wsId]);

  const data = {
    export_version: 2,
    exported_at: new Date().toISOString(),
    exported_by: { name: auth.user.name, email: auth.user.email },
    note: 'This export contains workspace-shared content and your own private items. Private items of other members are excluded. Uploaded files themselves are stored in the uploads directory on your server; this file lists their metadata, extracted summaries and extracted text chunks are not included.',
    workspace: ws,
    members,
    ideas,
    idea_versions: ideaVersionRows,
    idea_links: ideaLinks,
    memories,
    memory_versions: memoryVersions,
    projects,
    tasks,
    milestones,
    comments,
    documents,
    simulations,
    opportunities,
    research_topics: researchTopics,
    launch_projects: launchProjects,
    launch_tasks: launchTasks,
    launch_research_runs: launchResearchRuns,
    launch_documents: launchDocuments,
    compliance_requirements: complianceRequirements,
    decisions,
    agents,
    agent_runs: agentRuns,
    approvals,
    conversations: conversations.map((c: any) => ({ ...c, messages: messages.filter((m: any) => m.conversation_id === c.id) })),
  };
  const filename = `avel-brain-export-${new Date().toISOString().slice(0, 10)}.json`;
  return new Response(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}, { role: 'editor' });
