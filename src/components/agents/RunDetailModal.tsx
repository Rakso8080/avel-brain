'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, ChevronRight, Clock, GitBranch, ShieldAlert, Wrench, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, relativeTime } from '@/lib/client';
import { Badge, Button, InfoNote, Markdown, Modal, Skeleton, Spinner, toneForStatus, useToast } from '@/components/ui';

const ACTIVE = ['queued', 'running', 'waiting_approval'];

const STEP_TONE: Record<string, string> = {
  thought: 'border-azure-400/25 bg-azure-500/10 text-azure-200',
  tool: 'border-violet-400/25 bg-violet-500/10 text-violet-200',
  tool_result: 'border-white/10 bg-white/[0.04] text-mist-300',
  final: 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200',
  error: 'border-rose-400/25 bg-rose-500/10 text-rose-200',
  delegation: 'border-amber-400/25 bg-amber-500/10 text-amber-200',
};

function formatDuration(start: string, end: string): string {
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
  return `${Math.floor(ms / 3_600_000)}h ${Math.round((ms % 3_600_000) / 60_000)}m`;
}

function stepTypeLabel(type: string, tool?: string | null): string {
  const t = (type || '').toLowerCase();
  if (t === 'tool' || t === 'tool_call' || t === 'tool_use') return tool ? `Tool: ${tool}` : 'Tool call';
  return t.replace(/_/g, ' ');
}

function pretty(value: any): string {
  if (value == null || value === '') return '';
  if (typeof value === 'string') {
    const s = value.trim();
    if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
      try {
        return JSON.stringify(JSON.parse(s), null, 2);
      } catch {
        return value;
      }
    }
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function RunDetailModal({
  runId,
  onClose,
  onChanged,
  canWrite,
  onOpenRun,
}: {
  runId: string | null;
  onClose: () => void;
  onChanged: () => void;
  canWrite: boolean;
  onOpenRun?: (id: string) => void;
}) {
  const { success, error: toastError } = useToast();
  const [detail, setDetail] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const currentId = useRef<string | null>(null);
  const [openSteps, setOpenSteps] = useState<Record<string, boolean>>({});

  const load = useCallback(async (id: string) => {
    try {
      const res = await api<any>(`/api/agents/runs/${id}`);
      if (currentId.current === id) setDetail(res);
    } catch (err) {
      if (currentId.current === id) setError(errorMessage(err));
    } finally {
      if (currentId.current === id) setLoading(false);
    }
  }, []);

  useEffect(() => {
    currentId.current = runId;
    setDetail(null);
    setError(null);
    setConfirmStop(false);
    setOpenSteps({});
    if (!runId) return;
    setLoading(true);
    void load(runId);
  }, [runId, load]);

  const status: string = detail?.run?.status;
  const isActive = ACTIVE.includes(status);

  useEffect(() => {
    if (!runId || !isActive) return;
    const t = window.setInterval(async () => {
      await load(runId);
      onChanged();
    }, 2500);
    return () => window.clearInterval(t);
  }, [runId, isActive, load, onChanged]);

  async function cancelRun() {
    if (!runId || busy) return;
    if (!confirmStop) {
      setConfirmStop(true);
      return;
    }
    setBusy('cancel');
    try {
      await api(`/api/agents/runs/${runId}/cancel`, { method: 'POST' });
      success('Run cancelled', 'Pending approvals for this run were rejected.');
      setConfirmStop(false);
      await load(runId);
      onChanged();
    } catch (err) {
      toastError('Could not cancel run', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const run = detail?.run;
  const steps: any[] = detail?.steps ?? [];
  const approvals: any[] = detail?.approvals ?? [];
  const children: any[] = detail?.children ?? [];
  const parent = detail?.parent;
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');

  return (
    <Modal
      open={!!runId}
      onClose={onClose}
      size="lg"
      title={run ? `${run.agent_name || 'Team workflow'}` : 'Agent run'}
      description={run ? `${run.trigger === 'workflow' || !run.agent_id ? 'Orchestrated workflow' : run.trigger === 'schedule' ? 'Scheduled run' : run.trigger === 'delegation' ? 'Delegated by another agent' : 'Started by a user'} · ${formatDate(run.created_at, { withTime: true })}` : undefined}
      icon={GitBranch}
      footer={
        run ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {canWrite && isActive ? (
                <Button variant={confirmStop ? 'danger' : 'secondary'} size="sm" icon={Ban} loading={busy === 'cancel'} onClick={cancelRun}>
                  {confirmStop ? 'Confirm: stop this run' : 'Stop run'}
                </Button>
              ) : null}
              {pendingApprovals.length > 0 ? (
                <Link href="/approvals" onClick={onClose} className="btn btn-secondary btn-sm">
                  <ShieldAlert size={13} /> Review {pendingApprovals.length} pending approval{pendingApprovals.length === 1 ? '' : 's'}
                </Link>
              ) : null}
            </div>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : null
      }
    >
      {loading && !run ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error && !run ? (
        <InfoNote tone="red">{error}</InfoNote>
      ) : run ? (
        <div className="space-y-5">
          {/* Header */}
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={toneForStatus(run.status)} dot>
              {(run.status || '').replace(/_/g, ' ')}
            </Badge>
            {run.agent_avatar ? <span className="h-3 w-3 rounded-sm" style={{ background: run.agent_avatar }} /> : null}
            {run.agent_role ? <span className="text-[11.5px] text-mist-500">{run.agent_role}</span> : null}
            {run.step_count != null ? <span className="text-[11.5px] text-mist-500">· {run.step_count} step{run.step_count === 1 ? '' : 's'}</span> : null}
            {run.tool_count != null ? <span className="text-[11.5px] text-mist-500">· {run.tool_count} tool call{run.tool_count === 1 ? '' : 's'}</span> : null}
            {run.started_at && run.finished_at ? (
              <span className="text-[11.5px] text-mist-500">· {formatDuration(run.started_at, run.finished_at)}</span>
            ) : null}
            {Number(run.cost_usd) > 0 ? <span className="text-[11.5px] text-mist-500">· ${Number(run.cost_usd).toFixed(4)} AI cost</span> : null}
            {isActive ? (
              <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-azure-200">
                <Spinner size={11} /> Live — updates automatically
              </span>
            ) : null}
          </div>

          {parent ? (
            <button onClick={() => onOpenRun?.(parent.id)} className="flex w-full items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-left text-[12px] text-mist-300 transition hover:border-white/15">
              <ArrowLeft size={13} className="shrink-0 text-mist-500" />
              <span className="min-w-0 flex-1 truncate">
                Part of parent workflow: <span className="text-mist-100">{parent.task}</span>
              </span>
              <Badge tone={toneForStatus(parent.status)}>{(parent.status || '').replace(/_/g, ' ')}</Badge>
            </button>
          ) : null}

          <div>
            <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Task</p>
            <p className="whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-black/20 px-4 py-3 text-[13.5px] leading-relaxed text-mist-100">{run.task}</p>
          </div>

          {run.error ? (
            <InfoNote tone={run.status === 'failed' || run.status === 'stopped' ? 'red' : 'amber'} icon={AlertTriangle}>
              {run.error}
            </InfoNote>
          ) : null}

          {run.result ? (
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Result</p>
              <div className="prose-avel rounded-xl border border-emerald-400/15 bg-emerald-400/[0.04] px-4 py-3">
                <Markdown>{run.result}</Markdown>
              </div>
            </div>
          ) : null}

          {/* Approvals */}
          {approvals.length > 0 ? (
            <div>
              <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Approvals ({approvals.length})</p>
              <div className="space-y-2">
                {approvals.map((a) => (
                  <div key={a.id} className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] font-medium text-mist-50">{a.title || a.action_type}</p>
                      <Badge tone={a.status === 'approved' ? 'green' : a.status === 'rejected' ? 'red' : 'amber'} dot>
                        {a.status}
                      </Badge>
                    </div>
                    {a.description ? <p className="mt-1 text-[12.5px] leading-relaxed text-mist-300">{a.description}</p> : null}
                    {a.payload ? (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[11.5px] text-mist-400 hover:text-mist-100">View details</summary>
                        <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg border border-white/[0.06] bg-black/30 p-2.5 text-[11px] leading-relaxed text-mist-300">{pretty(a.payload)}</pre>
                      </details>
                    ) : null}
                    {a.decided_by_name || a.decision_note ? (
                      <p className="mt-1.5 text-[11px] text-mist-500">
                        {a.decided_by_name ? `Decided by ${a.decided_by_name}` : 'Decision recorded'}
                        {a.decided_at ? ` · ${relativeTime(a.decided_at)}` : ''}
                        {a.decision_note ? ` · “${a.decision_note}”` : ''}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Child runs */}
          {children.length > 0 ? (
            <div>
              <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Delegated runs ({children.length})</p>
              <div className="space-y-1.5">
                {children.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => onOpenRun?.(c.id)}
                    className="flex w-full items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5 text-left transition hover:border-white/15"
                  >
                    {c.agent_avatar ? <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c.agent_avatar }} /> : null}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-mist-100">{c.agent_name || 'Agent'}</span>
                      <span className="block truncate text-[11.5px] text-mist-400">{c.task}</span>
                    </span>
                    <Badge tone={toneForStatus(c.status)}>{(c.status || '').replace(/_/g, ' ')}</Badge>
                    <ChevronRight size={13} className="shrink-0 text-mist-500" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Steps timeline */}
          <div>
            <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Execution steps ({steps.length})</p>
            {steps.length === 0 ? (
              <p className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[12.5px] text-mist-400">
                {isActive ? (
                  <>
                    <Spinner size={13} /> The agent is starting. Steps will appear here as it works.
                  </>
                ) : (
                  'No steps were recorded for this run.'
                )}
              </p>
            ) : (
              <div className="space-y-2">
                {steps.map((s) => {
                  const t = (s.type || '').toLowerCase();
                  const tone = STEP_TONE[t] ?? 'border-white/10 bg-white/[0.04] text-mist-300';
                  const inputText = pretty(s.input);
                  const outputText = pretty(s.output);
                  const contentText = typeof s.content === 'string' ? s.content : pretty(s.content);
                  const isLong = (inputText?.length ?? 0) > 240 || (outputText?.length ?? 0) > 280 || (contentText?.length ?? 0) > 700;
                  const open = openSteps[s.id] ?? !isLong;
                  return (
                    <div key={s.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
                      <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-[10px] font-semibold tabular-nums text-mist-400">{s.idx + 1}</span>
                        <span className={clsx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium', tone)}>
                          {t === 'tool' || t === 'tool_call' ? <Wrench size={10} /> : t === 'error' ? <XCircle size={10} /> : t === 'final' ? <CheckCircle2 size={10} /> : null}
                          {stepTypeLabel(s.type, s.tool)}
                        </span>
                        <span className="ml-auto inline-flex items-center gap-1 text-[10.5px] text-mist-500">
                          <Clock size={10} /> {relativeTime(s.created_at)}
                        </span>
                        {isLong ? (
                          <button
                            onClick={() => setOpenSteps((prev) => ({ ...prev, [s.id]: !open }))}
                            className="text-[11px] font-medium text-azure-300 hover:text-azure-200"
                          >
                            {open ? 'Collapse' : 'Expand'}
                          </button>
                        ) : null}
                      </div>
                      {open ? (
                        <div className="space-y-2 border-t border-white/[0.05] px-3.5 py-2.5">
                          {contentText ? (
                            t === 'thought' || t === 'final' || t === 'message' ? (
                              <div className="prose-avel text-[12.5px]">
                                <Markdown>{contentText}</Markdown>
                              </div>
                            ) : (
                              <p className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-mist-200">{contentText}</p>
                            )
                          ) : null}
                          {inputText ? (
                            <div>
                              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-mist-500">Input</p>
                              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.06] bg-black/30 p-2.5 text-[11.5px] leading-relaxed text-mist-300">{inputText}</pre>
                            </div>
                          ) : null}
                          {outputText ? (
                            <div>
                              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-mist-500">{t === 'tool_result' ? 'Result' : 'Output'}</p>
                              <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.06] bg-black/30 p-2.5 text-[11.5px] leading-relaxed text-mist-300">{outputText}</pre>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-mist-500">
            Steps show the agent&apos;s real activity: its reasoning, the allowlisted tools it called, their results and any approvals requested. Agents cannot run shell commands or access the server filesystem.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}
