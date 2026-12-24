'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Ban,
  Bot,
  CheckCircle2,
  ChevronRight,
  GitBranch,
  ListChecks,
  Pencil,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  Sparkles,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, relativeTime, useApi } from '@/lib/client';
import { MODEL_ROLES, type ModelRoleKey } from '@/lib/types';
import { Badge, Button, Card, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Select, Skeleton, Spinner, Textarea, toneForStatus, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { AgentSpace, AGENT_STATUS_META } from '@/components/agents/AgentSpace';
import type { AgentEffectiveStatus, SpaceAgent } from '@/components/agents/AgentSpaceScene';
import { RunDetailModal } from '@/components/agents/RunDetailModal';

function effectiveStatus(agent: any): AgentEffectiveStatus {
  if (!agent.enabled) return 'disabled';
  const lr = agent.last_run;
  if (lr && (lr.status === 'queued' || lr.status === 'running' || lr.status === 'waiting_approval')) {
    return lr.status === 'waiting_approval' ? 'waiting_approval' : 'running';
  }
  if ((agent.active_runs ?? 0) > 0) return 'running';
  if (lr && lr.status === 'failed') {
    const t = new Date(lr.finished_at || lr.created_at || 0).getTime();
    if (Number.isFinite(t) && Date.now() - t < 24 * 3600 * 1000) return 'error';
  }
  return 'idle';
}

function toolsOf(agent: any): string[] {
  if (Array.isArray(agent?.tools)) return agent.tools;
  if (typeof agent?.tools === 'string') {
    try {
      const v = JSON.parse(agent.tools);
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }
  return [];
}

function toolLabel(name: string): string {
  return name.replace(/_/g, ' ');
}

function effectiveRoleKey(role: string): string {
  if (role === 'owner' || role === 'admin') return 'admin';
  if (role === 'editor') return 'editor';
  return 'viewer';
}

function AgentsInner() {
  const sp = useSearchParams();
  const { me, canWrite, canManage } = useAuth();
  const { success, error: toastError } = useToast();
  const agentsApi = useApi<any>('/api/agents');
  const runsApi = useApi<{ runs: any[] }>('/api/agents/runs?limit=30');
  const [selectedId, setSelectedId] = useState<string | null>(sp.get('agent') ?? sp.get('sel'));
  const [runId, setRunId] = useState<string | null>(sp.get('run'));
  const [runModalAgent, setRunModalAgent] = useState<any | null>(null);
  const [configAgent, setConfigAgent] = useState<any | null>(null);
  const [resetAgent, setResetAgent] = useState<any | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [haltOpen, setHaltOpen] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const [toggleBusy, setToggleBusy] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [runFilter, setRunFilter] = useState<'all' | 'active' | 'completed' | 'problems'>('all');

  const data = agentsApi.data;
  const agents: any[] = data?.agents ?? [];
  const tools: any[] = data?.tools ?? [];
  const autonomyLevels: any[] = data?.autonomy_levels ?? [];
  const runs: any[] = runsApi.data?.runs ?? [];
  const halted: boolean = !!data?.halted;
  const aiConfigured: boolean = !!data?.ai_configured;

  const refreshAll = useCallback(() => {
    agentsApi.refresh();
    runsApi.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll while the tab is visible so live runs and statuses stay current.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshAll();
    }, 4000);
    return () => window.clearInterval(t);
  }, [refreshAll]);

  const spaceAgents: SpaceAgent[] = useMemo(
    () =>
      agents.map((a) => ({
        id: a.id,
        key: a.key,
        name: a.name,
        role_title: a.role_title,
        avatar: a.avatar || '#63a6ff',
        autonomy: a.autonomy,
        enabled: !!a.enabled,
        effective_status: effectiveStatus(a),
        last_status: a.last_run?.status ?? null,
        last_task: a.last_run?.task ?? null,
        active_runs: a.active_runs ?? 0,
      })),
    [agents]
  );

  const selected = agents.find((a) => a.id === selectedId) || null;

  useEffect(() => {
    if (selectedId) setShowInstructions(false);
  }, [selectedId]);

  const filteredRuns = useMemo(() => {
    if (runFilter === 'all') return runs;
    if (runFilter === 'active') return runs.filter((r) => ['queued', 'running', 'waiting_approval'].includes(r.status));
    if (runFilter === 'completed') return runs.filter((r) => r.status === 'completed');
    return runs.filter((r) => ['failed', 'cancelled', 'stopped'].includes(r.status));
  }, [runs, runFilter]);

  const activeCount = spaceAgents.filter((a) => a.effective_status === 'running' || a.effective_status === 'waiting_approval').length;

  async function toggleEnabled(agent: any) {
    if (!canManage || toggleBusy) return;
    setToggleBusy(agent.id);
    try {
      await api(`/api/agents/${agent.id}`, { method: 'PATCH', body: { enabled: !agent.enabled } });
      success(agent.enabled ? `${agent.name} disabled` : `${agent.name} enabled`);
      refreshAll();
    } catch (err) {
      toastError('Could not update agent', errorMessage(err));
    } finally {
      setToggleBusy(null);
    }
  }

  async function doReset() {
    if (!resetAgent || resetBusy) return;
    setResetBusy(true);
    try {
      await api(`/api/agents/${resetAgent.id}/reset`, { method: 'POST' });
      success('Agent reset to defaults', `${resetAgent.name} now uses its factory instructions, tools and autonomy level.`);
      setResetAgent(null);
      refreshAll();
    } catch (err) {
      toastError('Could not reset agent', errorMessage(err));
    } finally {
      setResetBusy(false);
    }
  }

  async function resumeHalt() {
    if (resumeBusy) return;
    setResumeBusy(true);
    try {
      await api('/api/agents/resume-halt', { method: 'POST' });
      success('Emergency stop lifted', 'Agents can be started again.');
      refreshAll();
    } catch (err) {
      toastError('Could not lift emergency stop', errorMessage(err));
    } finally {
      setResumeBusy(false);
    }
  }

  const canRun = canWrite && aiConfigured && !halted;

  if (agentsApi.error && !data) {
    return (
      <div>
        <PageHeader eyebrow="AI System" title="Agents" />
        <ErrorState message={agentsApi.error} onRetry={refreshAll} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="AI System"
        title="Agents"
        description="A coordinated team of specialised AI agents connected to your Business Brain. Every run, tool call and approval is real and recorded in your workspace."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refreshAll}>
              Refresh
            </Button>
            {canWrite ? (
              <Button variant="secondary" size="sm" icon={Sparkles} onClick={() => setTemplateOpen(true)}>
                Templates
              </Button>
            ) : null}
            {canWrite ? (
              <Button variant="secondary" size="sm" icon={Users} onClick={() => setTeamOpen(true)} disabled={!aiConfigured || halted}>
                Team review
              </Button>
            ) : null}
            {canManage && !halted ? (
              <Button variant="danger" size="sm" icon={Ban} onClick={() => setHaltOpen(true)}>
                Emergency stop
              </Button>
            ) : null}
          </>
        }
      />

      {halted ? (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/[0.07] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={17} className="mt-0.5 shrink-0 text-rose-300" />
            <div>
              <p className="text-[13.5px] font-semibold text-rose-100">Emergency stop is active — all agent work is halted</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-rose-100/70">
                New runs cannot start and queued work is paused.
                {data?.halt_reason ? ` Reason: “${data.halt_reason}”.` : ''}
                {data?.halt_at ? ` Stopped ${relativeTime(data.halt_at)}.` : ''}
              </p>
            </div>
          </div>
          {canManage ? (
            <Button variant="secondary" size="sm" icon={Power} loading={resumeBusy} onClick={resumeHalt} className="shrink-0">
              Lift emergency stop
            </Button>
          ) : (
            <span className="shrink-0 text-[11.5px] text-rose-100/70">An administrator can lift the stop.</span>
          )}
        </div>
      ) : null}

      {!aiConfigured ? (
        <div className="mb-5">
          <InfoNote tone="amber" icon={Sparkles}>
            <span className="font-medium">No AI provider is connected.</span> Agents need a working AI connection to run. You can still inspect and configure them.{' '}
            <Link href="/settings/ai" className="font-medium underline">
              Connect AI in Settings
            </Link>
            .
          </InfoNote>
        </div>
      ) : null}

      {agentsApi.loading && !data ? (
        <div className="space-y-4">
          <Skeleton className="h-[440px] rounded-3xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      ) : agents.length === 0 ? (
        <Card className="rounded-3xl">
          <div className="flex flex-col items-center px-4 py-14 text-center">
            <Bot size={24} className="text-mist-500" />
            <p className="mt-3 font-display text-[16px] font-semibold text-mist-100">No agents in this workspace</p>
            <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-mist-400">The default agent team is created when a workspace is set up. Refresh, or contact your administrator.</p>
          </div>
        </Card>
      ) : (
        <>
          {/* AI Activity Space */}
          <AgentSpace agents={spaceAgents} selectedId={selectedId} onSelect={setSelectedId} halted={halted} recentRuns={data?.recent_runs ?? []} onChanged={refreshAll} />

          {/* Selected agent detail OR agent grid */}
          <div className="mt-5">
            {selected ? (
              <Card className="rounded-3xl">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10" style={{ background: `${selected.avatar || '#63a6ff'}22` }}>
                      <span className="h-5 w-5 rotate-45 rounded-[4px]" style={{ background: selected.avatar || '#63a6ff' }} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-[19px] font-semibold tracking-tight text-mist-50">{selected.name}</h2>
                        <Badge tone="neutral">L{selected.autonomy} · {autonomyLevels.find((l) => l.level === selected.autonomy)?.name || 'Custom'}</Badge>
                        {(() => {
                          const st = effectiveStatus(selected);
                          const meta = AGENT_STATUS_META[st];
                          return <span className={clsx('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium', meta.chip)}><span className="h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} />{meta.label}</span>;
                        })()}
                        {selected.is_default ? <Badge tone="violet">Default team</Badge> : null}
                      </div>
                      <p className="mt-0.5 text-[12.5px] text-mist-400">{selected.role_title}</p>
                      <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-mist-300">{selected.description}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {canWrite ? (
                      <Button variant="primary" size="sm" icon={Play} disabled={!canRun || !selected.enabled} onClick={() => setRunModalAgent(selected)} title={!aiConfigured ? 'Connect an AI provider first' : halted ? 'Emergency stop is active' : !selected.enabled ? 'Agent is disabled' : undefined}>
                        Run task
                      </Button>
                    ) : null}
                    {canManage ? (
                      <>
                        <Button variant="secondary" size="sm" icon={Settings2} onClick={() => setConfigAgent(selected)}>
                          Configure
                        </Button>
                        <Button variant="ghost" size="sm" icon={Power} loading={toggleBusy === selected.id} onClick={() => toggleEnabled(selected)}>
                          {selected.enabled ? 'Disable' : 'Enable'}
                        </Button>
                      </>
                    ) : null}
                    <button onClick={() => setSelectedId(null)} className="rounded-lg p-2 text-mist-500 transition hover:bg-white/[0.06] hover:text-mist-100" aria-label="Close agent details">
                      <X size={15} />
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: 'Model role', value: MODEL_ROLES.find((r) => r.key === selected.model_role)?.label || selected.model_role || 'Agents default' },
                    { label: 'Max steps per run', value: String(selected.max_steps ?? '—') },
                    { label: 'Tools allowed', value: `${toolsOf(selected).length} of ${tools.length}` },
                    { label: 'Status', value: selected.enabled ? 'Enabled' : 'Disabled' },
                  ].map((m) => (
                    <div key={m.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
                      <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-mist-500">{m.label}</p>
                      <p className="mt-1 truncate text-[13px] font-medium text-mist-100">{m.value}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <div>
                    <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Tool permissions</p>
                    <div className="flex flex-wrap gap-1.5">
                      {toolsOf(selected).length === 0 ? (
                        <span className="text-[12px] text-mist-400">No tools enabled — this agent can only think and answer.</span>
                      ) : (
                        toolsOf(selected).map((t) => {
                          const meta = tools.find((x) => x.name === t);
                          return (
                            <span key={t} className="chip capitalize" title={meta?.description}>
                              <Wrench size={10} /> {toolLabel(t)}
                              {meta?.sensitive ? <ShieldAlert size={10} className="text-amber-300" /> : null}
                            </span>
                          );
                        })
                      )}
                    </div>
                    {toolsOf(selected).some((t) => tools.find((x) => x.name === t)?.sensitive) ? (
                      <p className="mt-2 text-[11px] leading-relaxed text-mist-500">
                        <ShieldAlert size={10} className="mr-1 inline text-amber-300" /> Tools marked with a shield always require explicit approval in Approvals before they execute.
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <button onClick={() => setShowInstructions((v) => !v)} className="mb-2 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500 hover:text-mist-200">
                      Instructions {showInstructions ? <ChevronRight size={11} className="rotate-90 transition" /> : <ChevronRight size={11} className="transition" />}
                    </button>
                    {showInstructions ? (
                      <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-black/20 px-3.5 py-3 text-[12px] leading-relaxed text-mist-300">{selected.instructions || 'No custom instructions.'}</div>
                    ) : (
                      <p className="line-clamp-2 text-[12px] leading-relaxed text-mist-500">{selected.instructions || 'No custom instructions.'}</p>
                    )}
                  </div>
                </div>

                {selected.last_run ? (
                  <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[12px] text-mist-400">
                        <span className="font-medium text-mist-200">Latest run</span>
                        <Badge tone={toneForStatus(selected.last_run.status)}>{(selected.last_run.status || '').replace(/_/g, ' ')}</Badge>
                        <span>{relativeTime(selected.last_run.created_at)}</span>
                      </p>
                      <p className="mt-1 truncate text-[12.5px] text-mist-200">{selected.last_run.task}</p>
                      {selected.last_run.error ? <p className="mt-0.5 line-clamp-2 text-[11.5px] text-rose-300">{selected.last_run.error}</p> : null}
                    </div>
                    <Button variant="secondary" size="sm" icon={GitBranch} onClick={() => setRunId(selected.last_run.id)} className="shrink-0">
                      Open run
                    </Button>
                  </div>
                ) : (
                  <p className="mt-4 text-[12px] text-mist-500">This agent has not run yet. Give it a task to see its reasoning, tool calls and results.</p>
                )}

                {canManage && selected.is_default ? (
                  <div className="mt-4 flex justify-end border-t border-white/[0.06] pt-3.5">
                    <button onClick={() => setResetAgent(selected)} className="inline-flex items-center gap-1.5 text-[11.5px] text-mist-500 transition hover:text-rose-300">
                      <RotateCcw size={12} /> Reset to factory settings
                    </button>
                  </div>
                ) : null}
              </Card>
            ) : (
              <div>
                <div className="mb-2.5 flex items-center justify-between px-1">
                  <h2 className="font-display text-[14px] font-semibold text-mist-50">Agent team</h2>
                  <span className="text-[11.5px] text-mist-500">Select an agent in the space above or from this list</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {agents.map((a) => {
                    const st = effectiveStatus(a);
                    const meta = AGENT_STATUS_META[st];
                    return (
                      <button
                        key={a.id}
                        onClick={() => setSelectedId(a.id)}
                        className="glass glass-hover flex items-start gap-3 rounded-2xl p-4 text-left"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10" style={{ background: `${a.avatar || '#63a6ff'}22` }}>
                          <span className="h-4 w-4 rotate-45 rounded-[3px]" style={{ background: a.avatar || '#63a6ff' }} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate font-display text-[13.5px] font-semibold text-mist-50">{a.name}</span>
                            <span className={clsx('ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium', meta.chip)}>
                              <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} /> {meta.label}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-mist-500">{a.role_title} · L{a.autonomy}</span>
                          <span className="mt-1.5 line-clamp-2 block text-[12px] leading-relaxed text-mist-400">{a.last_run?.task || a.description}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Runs */}
          <Card className="mt-5 rounded-3xl" padded={false}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-[15px] font-semibold text-mist-50">Runs</h2>
                {activeCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-azure-200">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-azure-300" /> {activeCount} active
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['all', 'All'],
                    ['active', 'Active'],
                    ['completed', 'Completed'],
                    ['problems', 'Failed & stopped'],
                  ] as const
                ).map(([k, l]) => (
                  <button
                    key={k}
                    onClick={() => setRunFilter(k)}
                    className={clsx('rounded-full px-2.5 py-1 text-[11px] font-medium transition', runFilter === k ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-100')}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {runsApi.loading && !runsApi.data ? (
              <div className="space-y-2 p-4">
                <Skeleton className="h-12 rounded-xl" />
                <Skeleton className="h-12 rounded-xl" />
              </div>
            ) : filteredRuns.length === 0 ? (
              <div className="flex flex-col items-center px-4 py-10 text-center">
                <ListChecks size={22} className="text-mist-500" />
                <p className="mt-3 font-display text-[14px] font-semibold text-mist-100">{runs.length === 0 ? 'No agent runs yet' : 'No runs match this filter'}</p>
                <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-mist-400">
                  {runs.length === 0
                    ? 'Select an agent above and give it a task, or start a Team review to have the leadership agents analyse a subject together.'
                    : 'Try another filter to see other runs.'}
                </p>
              </div>
            ) : (
              <div>
                {filteredRuns.map((r, i) => (
                  <button
                    key={r.id}
                    onClick={() => setRunId(r.id)}
                    className={clsx('flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03] sm:px-5', i > 0 && 'border-t border-white/[0.05]')}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rotate-45 rounded-[2px]" style={{ background: r.agent_avatar || '#63a6ff' }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-[12.5px] font-medium text-mist-100">{r.agent_name || 'Team workflow'}</span>
                        <span className="text-[11px] text-mist-500">
                          {r.trigger === 'workflow' || !r.agent_id ? 'workflow' : r.trigger} · {relativeTime(r.created_at)}
                          {r.agent_id ? ` · ${r.step_count ?? 0} steps` : ''}
                        </span>
                        {r.pending_approvals > 0 ? <Badge tone="amber">{r.pending_approvals} pending approval</Badge> : null}
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-mist-300">{r.task}</span>
                      {r.error ? <span className="mt-0.5 block truncate text-[11px] text-rose-300">{r.error}</span> : null}
                    </span>
                    <Badge tone={toneForStatus(r.status)} dot>
                      {(r.status || '').replace(/_/g, ' ')}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {/* Run task modal */}
      <RunTaskModal
        agent={runModalAgent}
        onClose={() => setRunModalAgent(null)}
        onStarted={(id) => {
          setRunModalAgent(null);
          refreshAll();
          if (id) setRunId(id);
        }}
      />

      {/* Config modal */}
      <AgentConfigModal
        agent={configAgent}
        tools={tools}
        autonomyLevels={autonomyLevels}
        onClose={() => setConfigAgent(null)}
        onSaved={() => {
          setConfigAgent(null);
          refreshAll();
        }}
      />

      {/* Team review modal */}
      <TeamReviewModal
        open={teamOpen}
        onClose={() => setTeamOpen(false)}
        onStarted={(id) => {
          setTeamOpen(false);
          refreshAll();
          if (id) setRunId(id);
        }}
      />

      {/* Agent templates modal */}
      <TemplateModal
        open={templateOpen}
        onClose={() => setTemplateOpen(false)}
        onCreated={() => {
          refreshAll();
        }}
      />

      {/* Reset modal */}
      <Modal
        open={!!resetAgent}
        onClose={() => setResetAgent(null)}
        title="Reset agent to factory settings"
        icon={RotateCcw}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetAgent(null)} disabled={resetBusy}>
              Cancel
            </Button>
            <Button variant="danger" icon={RotateCcw} loading={resetBusy} onClick={doReset}>
              Reset agent
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">
          Reset <span className="font-medium text-mist-50">{resetAgent?.name}</span>? Its name, instructions, tools, model role, autonomy level and step limit return to the default configuration and it is re-enabled. Past runs are kept.
        </p>
      </Modal>

      {/* Halt modal */}
      <HaltModal
        open={haltOpen}
        onClose={() => setHaltOpen(false)}
        onHalted={() => {
          setHaltOpen(false);
          refreshAll();
        }}
      />

      <RunDetailModal runId={runId} onClose={() => setRunId(null)} onChanged={refreshAll} canWrite={canWrite} onOpenRun={(id) => setRunId(id)} />
    </div>
  );
}

/* ---------- Run task ---------- */
function RunTaskModal({ agent, onClose, onStarted }: { agent: any | null; onClose: () => void; onStarted: (runId?: string) => void }) {
  const { error: toastError } = useToast();
  const [task, setTask] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (agent) {
      setTask('');
      setError(null);
    }
  }, [agent]);

  async function start() {
    if (!agent || busy) return;
    setError(null);
    if (task.trim().length < 5) {
      setError('Describe the task in a few words so the agent knows what to do.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ run: { id: string } }>(`/api/agents/${agent.id}/run`, { body: { task: task.trim() } });
      onStarted(res.run?.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const examples: Record<string, string[]> = {
    ceo: ['Review our active projects and recommend what to prioritise this week', 'Assess the biggest risks in our current strategy'],
    research: ['Research the market for our newest idea and list sources', 'Find three competitors and what customers complain about'],
    finance: ['Build a 24-month financial model for our newest idea', 'Review our pricing assumptions and suggest improvements'],
    innovation: ['Propose three ways to improve our strongest idea', 'Combine our two most similar ideas into one stronger concept'],
    growth: ['Suggest a launch plan for our next release', 'Identify the best acquisition channels for our target audience'],
    project: ['Plan the next two weeks for our most important project', 'Create tasks to validate our riskiest assumption'],
    critical: ['Find weaknesses in our current business plan', 'Challenge the assumptions behind our newest idea analysis'],
  };

  return (
    <Modal
      open={!!agent}
      onClose={onClose}
      title={agent ? `Run task with ${agent.name}` : 'Run task'}
      description={agent ? `${agent.role_title} · Autonomy level ${agent.autonomy} · up to ${agent.max_steps} steps` : undefined}
      icon={Play}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={Play} loading={busy} onClick={start}>
            Start run
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <Field label="Task" hint="The agent works step by step with its allowed tools. Sensitive actions wait for your approval.">
          <Textarea value={task} onChange={(e) => setTask(e.target.value)} rows={4} placeholder="What should this agent do?" maxLength={8000} autoFocus />
        </Field>
        {agent && examples[agent.key]?.length ? (
          <div>
            <p className="mb-1.5 text-[11px] font-medium text-mist-500">Try an example</p>
            <div className="flex flex-col gap-1.5">
              {examples[agent.key].map((ex) => (
                <button key={ex} onClick={() => setTask(ex)} className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-left text-[12px] text-mist-300 transition hover:border-azure-400/30 hover:text-mist-100">
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <p className="text-[11.5px] leading-relaxed text-mist-500">Tool actions allowed at level {agent?.autonomy ?? 1}: {toolsForLevel(agent?.autonomy ?? 1)}. You can stop a run at any time from its detail view.</p>
      </div>
    </Modal>
  );
}

function toolsForLevel(level: number): string {
  if (level <= 1) return 'read-only workspace tools';
  if (level === 2) return 'workspace reads and internal writes (ideas, tasks, memories, simulations)';
  if (level === 3) return 'workspace tools plus web research';
  return 'all allowed tools including delegating to other agents — external actions like email still need approval';
}

/* ---------- Agent config ---------- */
function AgentConfigModal({
  agent,
  tools,
  autonomyLevels,
  onClose,
  onSaved,
}: {
  agent: any | null;
  tools: any[];
  autonomyLevels: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { success } = useToast();
  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [avatar, setAvatar] = useState('#63a6ff');
  const [modelRole, setModelRole] = useState('');
  const [autonomy, setAutonomy] = useState(2);
  const [maxSteps, setMaxSteps] = useState(8);
  const [dailyBudget, setDailyBudget] = useState('');
  const [maxRuns, setMaxRuns] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [selectedTools, setSelectedTools] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!agent) return;
    setName(agent.name || '');
    setRoleTitle(agent.role_title || '');
    setDescription(agent.description || '');
    setInstructions(agent.instructions || '');
    setAvatar(agent.avatar || '#63a6ff');
    setModelRole(agent.model_role || '');
    setAutonomy(agent.autonomy ?? 2);
    setMaxSteps(agent.max_steps ?? 8);
    setDailyBudget(agent.daily_budget_usd != null ? String(agent.daily_budget_usd) : '');
    setMaxRuns(agent.max_runs_per_day != null ? String(agent.max_runs_per_day) : '');
    setEnabled(!!agent.enabled);
    setSelectedTools(toolsOf(agent));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent?.id]);

  if (!agent) return null;

  const currentLevel = autonomyLevels.find((l) => l.level === autonomy);

  function toggleTool(t: string) {
    setSelectedTools((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }

  async function save() {
    if (busy) return;
    setError(null);
    if (name.trim().length < 2) return setError('The agent name needs at least 2 characters.');
    if (instructions.trim().length < 10) return setError('Instructions need at least 10 characters.');
    setBusy(true);
    try {
      await api(`/api/agents/${agent.id}`, {
        method: 'PATCH',
        body: {
          name: name.trim(),
          role_title: roleTitle.trim(),
          description: description.trim(),
          instructions: instructions.trim(),
          avatar,
          model_role: modelRole || undefined,
          autonomy,
          max_steps: Math.max(1, Math.min(20, Math.round(maxSteps))),
          daily_budget_usd: dailyBudget.trim() === '' ? null : Math.max(0, Number(dailyBudget) || 0),
          max_runs_per_day: maxRuns.trim() === '' ? null : Math.max(1, Math.round(Number(maxRuns) || 1)),
          enabled,
          tools: selectedTools,
        },
      });
      success('Agent updated', `${name.trim()} now runs with the new configuration.`);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={!!agent}
      onClose={onClose}
      size="lg"
      title={`Configure ${agent.name}`}
      description="Changes apply to future runs. Existing runs and their history are kept."
      icon={Settings2}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={CheckCircle2} loading={busy} onClick={save}>
            Save configuration
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <Field label="Role title">
            <Input value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} maxLength={80} placeholder="e.g. Market Research Analyst" />
          </Field>
        </div>
        <Field label="Description" hint="Shown in the agent team and used to help other agents understand this agent's role.">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={600} />
        </Field>
        <Field label="Instructions" hint="System prompt for this agent: its expertise, how it should work, and what it must avoid.">
          <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={6} maxLength={8000} className="font-mono text-[12px]" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Avatar colour">
            <div className="flex items-center gap-2">
              <input type="color" value={avatar} onChange={(e) => setAvatar(e.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-white/10 bg-transparent p-1" aria-label="Avatar colour" />
              <Input value={avatar} onChange={(e) => setAvatar(e.target.value)} maxLength={7} className="font-mono text-[12px]" />
            </div>
          </Field>
          <Field label="Model role" hint="Which routed model the agent uses.">
            <Select value={modelRole} onChange={(e) => setModelRole(e.target.value)}>
              <option value="">Use “Autonomous agents” route</option>
              {MODEL_ROLES.filter((r) => r.key !== 'embeddings').map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Max steps per run" hint="1–20">
            <Input type="number" min={1} max={20} value={maxSteps} onChange={(e) => setMaxSteps(Number(e.target.value) || 1)} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Daily AI budget (USD)" hint="Stop the agent for today when its AI cost reaches this amount. Empty means no budget limit.">
            <Input type="number" min={0} step="0.01" value={dailyBudget} onChange={(e) => setDailyBudget(e.target.value)} placeholder="No limit" />
          </Field>
          <Field label="Max runs per day" hint="Stop new runs for today after this count. Empty means no run limit.">
            <Input type="number" min={1} max={500} value={maxRuns} onChange={(e) => setMaxRuns(e.target.value)} placeholder="No limit" />
          </Field>
        </div>

        <div>
          <Field label="Autonomy level" hint={currentLevel?.detail || currentLevel?.description || ''}>
            <Select value={String(autonomy)} onChange={(e) => { setAutonomy(Number(e.target.value)); if (modelRole === ('' as any)) setModelRole(''); }}>
              {autonomyLevels.map((l) => (
                <option key={l.level} value={l.level}>
                  Level {l.level} — {l.name}: {l.description}
                </option>
              ))}
            </Select>
          </Field>
          {currentLevel ? <p className="mt-1.5 text-[11.5px] leading-relaxed text-mist-500">{currentLevel.detail}</p> : null}
        </div>

        <div>
          <p className="mb-2 text-[12px] font-medium text-mist-200">Tool permissions</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {tools.map((t) => {
              const checked = selectedTools.includes(t.name);
              const blocked = (t.min_autonomy ?? 1) > autonomy;
              return (
                <label
                  key={t.name}
                  className={clsx(
                    'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition',
                    checked ? 'border-azure-400/30 bg-azure-500/[0.07]' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15'
                  )}
                >
                  <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-azure-500" checked={checked} onChange={() => toggleTool(t.name)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12.5px] font-medium capitalize text-mist-50">{toolLabel(t.name)}</span>
                      <span className={clsx('rounded-full border px-1.5 py-px text-[9.5px] font-medium', blocked ? 'border-amber-400/25 bg-amber-400/10 text-amber-200' : 'border-white/10 text-mist-500')}>L{t.min_autonomy}+</span>
                      {t.sensitive ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-rose-400/25 bg-rose-400/10 px-1.5 py-px text-[9.5px] font-medium text-rose-200">
                          <ShieldAlert size={9} /> approval
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-mist-400">{t.description}</span>
                    {blocked && checked ? <span className="mt-1 block text-[10.5px] text-amber-300/90">Needs autonomy level {t.min_autonomy} — this tool will be unavailable at level {autonomy}.</span> : null}
                  </span>
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-mist-500">Tools run server-side with allowlisted handlers. Agents never get shell or filesystem access. Tools marked “approval” always pause for a human decision.</p>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Agent templates ---------- */
function TemplateModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { success, error: toastError } = useToast();
  const [templates, setTemplates] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    api<any>('/api/agents/templates')
      .then((res) => setTemplates(res.templates || []))
      .catch((err) => setError(errorMessage(err)));
  }, [open]);

  async function applyTemplate(key: string) {
    if (busy) return;
    setBusy(key);
    try {
      await api('/api/agents/templates', { body: { template: key } });
      success('Agent created from template', 'You can edit its instructions, tools and limits at any time.');
      onCreated();
      onClose();
    } catch (err) {
      toastError('Could not create agent', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Agent templates"
      description="Start with a ready-made agent for common jobs. Each template sets instructions, tools, autonomy and a step limit; you can change all of it after."
      icon={Sparkles}
      footer={<Button variant="secondary" onClick={onClose}>Close</Button>}
    >
      {error ? <InfoNote tone="red">{error}</InfoNote> : null}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {templates.map((t) => (
          <div key={t.key} className="flex flex-col rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
            <div className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 shrink-0 rotate-45 rounded-[3px]" style={{ background: t.avatar || '#63a6ff' }} />
              <span className="font-display text-[13px] font-semibold text-mist-50">{t.name}</span>
            </div>
            <p className="mt-1.5 flex-1 text-[12px] leading-relaxed text-mist-400">{t.description}</p>
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] text-mist-500">L{t.autonomy} · up to {t.max_steps} steps</span>
              <Button variant="secondary" size="sm" loading={busy === t.key} onClick={() => applyTemplate(t.key)}>
                Use template
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ---------- Team review ---------- */
function TeamReviewModal({ open, onClose, onStarted }: { open: boolean; onClose: () => void; onStarted: (runId?: string) => void }) {
  const [subject, setSubject] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSubject('');
      setError(null);
    }
  }, [open]);

  async function start() {
    if (busy) return;
    setError(null);
    if (subject.trim().length < 4) {
      setError('Describe what the team should review.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<any>('/api/agents/team-review', { body: { subject: subject.trim() } });
      const id = res?.run?.id || res?.parent?.id || res?.run_id || res?.id || undefined;
      onStarted(typeof id === 'string' ? id : undefined);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start a team review"
      description="The leadership agents analyse the subject from their own perspectives and the CEO agent synthesises one joint recommendation."
      icon={Users}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={Users} loading={busy} onClick={start}>
            Start team review
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <Field label="What should the team review?" hint="Be specific: name the idea, project or decision. The team uses your workspace knowledge as context.">
          <Textarea value={subject} onChange={(e) => setSubject(e.target.value)} rows={4} placeholder="e.g. Should we prioritise the customer portal or the marketplace idea next quarter?" maxLength={1000} autoFocus />
        </Field>
        <InfoNote>A team review runs several agents and may take a few minutes and use a noticeable amount of AI tokens. You can follow progress live in the run view and stop it at any time.</InfoNote>
      </div>
    </Modal>
  );
}

/* ---------- Emergency stop ---------- */
function HaltModal({ open, onClose, onHalted }: { open: boolean; onClose: () => void; onHalted: () => void }) {
  const { error: toastError } = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (open) {
      setReason('');
      setConfirm(false);
    }
  }, [open]);

  async function halt() {
    if (busy) return;
    if (!confirm) {
      setConfirm(true);
      return;
    }
    setBusy(true);
    try {
      await api('/api/agents/halt', { body: { reason: reason.trim() || undefined } });
      onHalted();
    } catch (err) {
      toastError('Could not stop agents', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Emergency stop"
      description="Immediately halts all running and queued agent workflows in this workspace."
      icon={Ban}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" icon={Ban} loading={busy} onClick={halt}>
            {confirm ? 'Confirm: halt all agents' : 'Halt all agents'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <InfoNote tone="amber" icon={ShieldAlert}>
          The emergency stop pauses all agent activity, blocks new runs and keeps pending approvals on hold. Nothing is deleted. An administrator can lift the stop later from the Agents page or the banner at the top of the app.
        </InfoNote>
        <Field label="Reason (optional)" hint="Stored with the halt event in the activity log.">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Unexpected output quality — reviewing agent settings" maxLength={300} />
        </Field>
      </div>
    </Modal>
  );
}

export default function AgentsPage() {
  return (
    <Suspense fallback={null}>
      <AgentsInner />
    </Suspense>
  );
}
