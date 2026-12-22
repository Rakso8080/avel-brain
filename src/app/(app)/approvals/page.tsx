'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, CheckCircle2, Clock, ExternalLink, GitBranch, Lock, RefreshCw, ShieldAlert, ShieldCheck, X, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { formatDate, relativeTime, useApi } from '@/lib/client';
import { api, errorMessage } from '@/lib/client';
import { Badge, Button, Card, EmptyState, ErrorState, InfoNote, Modal, PageHeader, Skeleton, Textarea, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

function payloadRows(payload: any): { key: string; value: string }[] {
  if (payload == null) return [];
  let obj = payload;
  if (typeof payload === 'string') {
    try {
      obj = JSON.parse(payload);
    } catch {
      return [{ key: 'Details', value: payload }];
    }
  }
  if (typeof obj !== 'object' || Array.isArray(obj)) return [{ key: 'Details', value: JSON.stringify(obj) }];
  return Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([key, value]) => ({ key: key.replace(/_/g, ' '), value: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }));
}

const RISK_TONE: Record<string, 'red' | 'amber' | 'blue' | 'neutral'> = { high: 'red', medium: 'amber', low: 'blue' };

export default function ApprovalsPage() {
  const { canManage } = useAuth();
  const { success, error: toastError } = useToast();
  const approvalsApi = useApi<{ pending: any[]; decided: any[] }>('/api/approvals');
  const [tab, setTab] = useState<'pending' | 'decided'>('pending');
  const [decisionTarget, setDecisionTarget] = useState<{ approval: any; decision: 'approved' | 'rejected' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pending: any[] = approvalsApi.data?.pending ?? [];
  const decided: any[] = approvalsApi.data?.decided ?? [];

  const refresh = useCallback(() => approvalsApi.refresh(), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 5000);
    return () => window.clearInterval(t);
  }, [refresh]);

  // Auto-switch to pending if new ones arrive and the user is on the decided tab.
  const pendingCount = pending.length;

  function openDecision(approval: any, decision: 'approved' | 'rejected') {
    setDecisionTarget({ approval, decision });
    setNote('');
    setError(null);
  }

  async function submitDecision() {
    if (!decisionTarget || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/approvals/${decisionTarget.approval.id}`, {
        method: 'PATCH',
        body: { decision: decisionTarget.decision, note: note.trim() || null },
      });
      success(
        decisionTarget.decision === 'approved' ? 'Action approved' : 'Action rejected',
        decisionTarget.decision === 'approved' ? 'The agent run will continue and perform the action.' : 'The agent was told the action was rejected and will adapt or finish.'
      );
      setDecisionTarget(null);
      refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // Access: the API requires admin. Show a clear explanation for other roles.
  if (approvalsApi.error && !approvalsApi.data) {
    return (
      <div>
        <PageHeader eyebrow="AI System" title="Approvals" />
        {!canManage ? (
          <Card className="rounded-3xl">
            <EmptyState
              icon={Lock}
              title="Approvals are for administrators"
              description="Approving or rejecting an agent's sensitive action requires administrator access. Ask a workspace owner or administrator to review pending approvals."
              action={
                <Link href="/agents" className="btn btn-secondary btn-sm">
                  <GitBranch size={14} /> View agent runs
                </Link>
              }
            />
          </Card>
        ) : (
          <ErrorState message={approvalsApi.error} onRetry={refresh} />
        )}
      </div>
    );
  }

  const list = tab === 'pending' ? pending : decided;

  return (
    <div>
      <PageHeader
        eyebrow="AI System"
        title="Approvals"
        description="Sensitive external actions always stop here for a human decision. Agents cannot send email, publish content or take other high-risk actions without explicit approval."
        actions={
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refresh}>
            Refresh
          </Button>
        }
      />

      <div className="mb-5">
        <InfoNote icon={ShieldCheck}>
          <span className="font-medium">How approvals work.</span> When an agent wants to perform a sensitive action, its run pauses with status “waiting approval”. Approving lets the run continue and execute the action. Rejecting sends the decision back to the agent, which adapts or finishes without it. Every decision is recorded with who decided and when.
        </InfoNote>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setTab('pending')}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition',
            tab === 'pending' ? 'border-amber-400/45 bg-amber-400/15 text-amber-100' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
          )}
        >
          <Clock size={13} /> Pending
          <span className={clsx('tabular-nums', tab === 'pending' ? 'text-amber-200/80' : 'text-mist-600')}>{pendingCount}</span>
        </button>
        <button
          onClick={() => setTab('decided')}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition',
            tab === 'decided' ? 'border-azure-400/45 bg-azure-500/15 text-azure-100' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
          )}
        >
          <CheckCircle2 size={13} /> Decided
          <span className={clsx('tabular-nums', tab === 'decided' ? 'text-azure-200/80' : 'text-mist-600')}>{decided.length}</span>
        </button>
      </div>

      {approvalsApi.loading && !approvalsApi.data ? (
        <div className="space-y-3">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
      ) : list.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={tab === 'pending' ? ShieldCheck : CheckCircle2}
            title={tab === 'pending' ? 'No pending approvals' : 'No decisions recorded yet'}
            description={
              tab === 'pending'
                ? 'When an agent requests a sensitive action, it appears here and the run pauses until you approve or reject it.'
                : 'Approved and rejected actions are listed here with who decided, when, and any note they left.'
            }
            action={
              tab === 'pending' ? (
                <Link href="/agents" className="btn btn-secondary btn-sm">
                  <GitBranch size={14} /> Go to Agents
                </Link>
              ) : undefined
            }
          />
        </Card>
      ) : tab === 'pending' ? (
        <div className="space-y-4">
          {pending.map((a) => {
            const rows = payloadRows(a.payload);
            return (
              <Card key={a.id} className="rounded-2xl border-amber-400/15">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10" style={{ background: `${a.agent_avatar || '#63a6ff'}22` }}>
                      <span className="h-4 w-4 rotate-45 rounded-[3px]" style={{ background: a.agent_avatar || '#63a6ff' }} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={RISK_TONE[a.risk] ?? 'amber'} dot>
                          {a.risk || 'medium'} risk
                        </Badge>
                        <span className="chip capitalize">{String(a.action || 'action').replace(/_/g, ' ')}</span>
                        <span className="text-[11.5px] text-mist-500">requested {relativeTime(a.created_at)}</span>
                      </div>
                      <h3 className="mt-2 font-display text-[16px] font-semibold leading-snug tracking-tight text-mist-50">{a.summary || 'Action requires approval'}</h3>
                      <p className="mt-1 text-[12.5px] text-mist-400">
                        Requested by <span className="font-medium text-mist-200">{a.agent_name || 'An agent'}</span>
                        {a.run_task ? (
                          <>
                            {' '}
                            during run: <span className="text-mist-300">“{a.run_task}”</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button variant="primary" size="sm" icon={Check} onClick={() => openDecision(a, 'approved')}>
                      Approve
                    </Button>
                    <Button variant="danger" size="sm" icon={X} onClick={() => openDecision(a, 'rejected')}>
                      Reject
                    </Button>
                  </div>
                </div>

                {rows.length > 0 ? (
                  <div className="mt-4 rounded-xl border border-white/[0.06] bg-black/20">
                    {rows.map((r, i) => (
                      <div key={r.key} className={clsx('grid gap-1 px-4 py-2.5 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-3', i > 0 && 'border-t border-white/[0.05]')}>
                        <span className="text-[11px] font-semibold uppercase tracking-[0.1em] capitalize text-mist-500">{r.key}</span>
                        <pre className="whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed text-mist-200">{r.value}</pre>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="mt-3.5 flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-3">
                  {a.agent_run_id ? (
                    <Link href={`/agents?run=${a.agent_run_id}`} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-azure-300 hover:text-azure-200">
                      <GitBranch size={13} /> View the paused run <ExternalLink size={11} />
                    </Link>
                  ) : null}
                  <Link href="/agents" className="inline-flex items-center gap-1.5 text-[12px] text-mist-400 hover:text-mist-100">
                    Open Agents
                  </Link>
                  <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-amber-200/80">
                    <AlertTriangle size={11} /> The run stays paused until you decide.
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="glass overflow-hidden rounded-2xl">
          {decided.map((a, i) => (
            <div key={a.id} className={clsx('flex items-start gap-3 px-4 py-3.5', i > 0 && 'border-t border-white/[0.05]')}>
              <span className={clsx('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', a.status === 'approved' ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300' : 'border-rose-400/25 bg-rose-400/10 text-rose-300')}>
                {a.status === 'approved' ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-medium text-mist-50">{a.summary || a.action}</span>
                  <Badge tone={a.status === 'approved' ? 'green' : 'red'}>{a.status}</Badge>
                </div>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-mist-500">
                  <span>{a.agent_name || 'Agent'}</span>
                  <span>·</span>
                  <span>
                    decided {a.decided_by_name ? `by ${a.decided_by_name}` : ''} {a.decided_at ? relativeTime(a.decided_at) : ''}
                  </span>
                  <span title={a.decided_at ? formatDate(a.decided_at, { withTime: true }) : ''} />
                </p>
                {a.decision_note ? <p className="mt-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-[12px] leading-relaxed text-mist-300">Note: {a.decision_note}</p> : null}
              </div>
              {a.agent_run_id ? (
                <Link href={`/agents?run=${a.agent_run_id}`} className="mt-0.5 shrink-0 rounded-lg p-1.5 text-mist-500 transition hover:bg-white/[0.06] hover:text-azure-200" title="Open run" aria-label="Open run">
                  <ExternalLink size={13} />
                </Link>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {/* Decision modal */}
      <Modal
        open={!!decisionTarget}
        onClose={() => setDecisionTarget(null)}
        title={decisionTarget?.decision === 'approved' ? 'Approve this action?' : 'Reject this action?'}
        description={
          decisionTarget?.decision === 'approved'
            ? 'The agent run continues and performs the requested action immediately, using your connected integrations.'
            : 'The action will not be performed. The agent is informed and adapts or finishes its run.'
        }
        icon={decisionTarget?.decision === 'approved' ? ShieldCheck : ShieldAlert}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDecisionTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant={decisionTarget?.decision === 'approved' ? 'primary' : 'danger'} icon={decisionTarget?.decision === 'approved' ? Check : X} loading={busy} onClick={submitDecision}>
              {decisionTarget?.decision === 'approved' ? 'Approve & continue run' : 'Reject action'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {error ? <InfoNote tone="red">{error}</InfoNote> : null}
          {decisionTarget ? (
            <div className="rounded-xl border border-white/[0.06] bg-black/20 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-mist-500">Requested action</p>
              <p className="mt-1 text-[13.5px] font-medium text-mist-50">{decisionTarget.approval.summary || decisionTarget.approval.action}</p>
              {decisionTarget.approval.run_task ? <p className="mt-1 text-[12px] text-mist-400">From run: “{decisionTarget.approval.run_task}”</p> : null}
              {(() => {
                const rows = payloadRows(decisionTarget.approval.payload);
                if (!rows.length) return null;
                return (
                  <div className="mt-2.5 space-y-1.5 border-t border-white/[0.06] pt-2.5">
                    {rows.map((r) => (
                      <p key={r.key} className="text-[12px] leading-relaxed text-mist-300">
                        <span className="capitalize text-mist-500">{r.key}:</span> <span className="whitespace-pre-wrap break-words">{r.value}</span>
                      </p>
                    ))}
                  </div>
                );
              })()}
            </div>
          ) : null}
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-mist-200" htmlFor="decision-note">
              Note (optional)
            </label>
            <Textarea
              id="decision-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder={decisionTarget?.decision === 'approved' ? 'e.g. Approved for the beta cohort only' : 'e.g. Check the recipient list and try again'}
              maxLength={1000}
            />
            <p className="mt-1.5 text-[11.5px] text-mist-500">The note is stored with the decision and shown to the agent, which can use it to adjust its work.</p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
