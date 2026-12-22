import { enqueue } from '../jobs';
import { queryOne } from '../db';

/** When a child agent run reaches a terminal state, schedule synthesis for its workflow parent. */
export async function enqueueWorkflowSynthesisForParent(childRunId: string): Promise<void> {
  const child = await queryOne<{ parent_run_id: string | null; status: string }>(`SELECT parent_run_id, status FROM agent_runs WHERE id = $1`, [childRunId]);
  if (!child?.parent_run_id) return;
  if (!['completed', 'failed', 'cancelled', 'stopped'].includes(child.status)) return;
  const parent = await queryOne<{ id: string; workspace_id: string; trigger: string; status: string }>(`SELECT id, workspace_id, trigger, status FROM agent_runs WHERE id = $1`, [child.parent_run_id]);
  if (!parent || parent.trigger !== 'workflow') return;
  if (['completed', 'failed', 'cancelled', 'stopped'].includes(parent.status)) return;
  await enqueue(parent.workspace_id, 'workflow.synthesize', { parentRunId: parent.id }, { runAfter: new Date(Date.now() + 1500), maxAttempts: 1 });
}
