import { processDocument } from './knowledge/ingest';
import { processResearchRun } from './research/radar';
import { executeAgentRun, resumeAgentRun } from './agents/runner';
import { synthesizeWorkflow } from './agents/orchestrator';
import { extractConversationMemories } from './brain/extract-memory';
import { processLegalResearch } from './launch/legal';
import { generateReport, type ReportKind } from './brain/briefing';
import { createWorkspaceBackup } from './backups';

export type JobHandler = (payload: Record<string, any>) => Promise<void>;

export const JOB_HANDLERS: Record<string, JobHandler> = {
  'document.ingest': async (p) => {
    await processDocument(String(p.documentId ?? ''));
  },
  'research.run': async (p) => {
    await processResearchRun(String(p.runId ?? ''), p.userId ? String(p.userId) : null);
  },
  'agent.run': async (p) => {
    await executeAgentRun(String(p.runId ?? ''));
  },
  'agent.resume': async (p) => {
    await resumeAgentRun(String(p.runId ?? ''));
  },
  'workflow.synthesize': async (p) => {
    await synthesizeWorkflow(String(p.parentRunId ?? ''));
  },
  'memory.extract': async (p) => {
    await extractConversationMemories(String(p.conversationId ?? ''), p.userId ? String(p.userId) : null);
  },
  'launch.legal_research': async (p) => {
    await processLegalResearch(String(p.runId ?? ''));
  },
  'backup.run': async (p) => {
    const id = String(p.workspaceId ?? '');
    if (!id) return;
    await createWorkspaceBackup(id);
  },
  'report.generate': async (p) => {
    const id = String(p.workspaceId ?? '');
    if (!id) return;
    const kind: ReportKind = p.kind === 'weekly' || p.kind === 'monthly' ? p.kind : 'daily';
    await generateReport({
      workspaceId: id,
      userId: p.userId ? String(p.userId) : null,
      kind,
      force: !!p.force,
      trigger: p.trigger === 'schedule' ? 'schedule' : 'user',
    });
  },
};
