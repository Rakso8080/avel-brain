'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'framer-motion';
import { Activity, Boxes, Check, List, Play, Radio, Square, X } from 'lucide-react';
import clsx from 'clsx';
import { api, relativeTime } from '@/lib/client';
import type { AgentEffectiveStatus, SpaceAgent } from './AgentSpaceScene';
import { CORE_MODES, coreSignalsFromAgentState, deriveCoreMode } from '@/components/three/coreState';
import { hasWebGL, SceneBoundary } from '@/components/three/sceneGuards';
import { useMotionReduced } from '@/components/cosmos/motionPref';
import { CosmosViewTools } from '@/components/cosmos/CosmosTools';
import { CosmosActionPanel, type CosmosPanelNotice } from '@/components/cosmos/CosmosActionPanel';

const AgentSpaceScene = dynamic(() => import('./AgentSpaceScene'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-xs text-mist-400">
        <div className="relative h-14 w-14">
          <div className="absolute inset-0 animate-pulse rounded-full bg-azure-500/25 blur-xl" />
          <div className="absolute inset-3 rounded-lg border border-azure-300/40" />
        </div>
        Entering the AI Activity Space…
      </div>
    </div>
  ),
});

export const AGENT_STATUS_META: Record<AgentEffectiveStatus, { label: string; color: string; chip: string }> = {
  running: { label: 'Working', color: '#63a6ff', chip: 'text-azure-200 border-azure-400/25 bg-azure-500/10' },
  waiting_approval: { label: 'Needs approval', color: '#fbbf24', chip: 'text-amber-200 border-amber-400/25 bg-amber-400/10' },
  error: { label: 'Error', color: '#ff5d6c', chip: 'text-rose-200 border-rose-400/25 bg-rose-400/10' },
  idle: { label: 'Idle', color: '#7d8ea9', chip: 'text-mist-300 border-white/10 bg-white/[0.04]' },
  disabled: { label: 'Disabled', color: '#5f708a', chip: 'text-mist-500 border-white/[0.06] bg-white/[0.02]' },
};

export interface AgentRunSummary {
  id: string;
  status: string;
  task: string;
  agent_name?: string | null;
  created_at: string;
  finished_at?: string | null;
}

export function AgentSpace({
  agents,
  selectedId,
  onSelect,
  halted,
  recentRuns,
  onChanged,
}: {
  agents: SpaceAgent[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  halted: boolean;
  recentRuns: AgentRunSummary[];
  onChanged?: () => void;
}) {
  const [view, setView] = useState<'3d' | 'list'>('3d');
  const [can3d, setCan3d] = useState(false);
  const [failed, setFailed] = useState(false);
  const [task, setTask] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<CosmosPanelNotice | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<any[]>([]);
  const [approvalTick, setApprovalTick] = useState(0);
  const selectedAgent = agents.find((a) => a.id === selectedId) ?? null;
  const activeRun = selectedAgent
    ? recentRuns.find((r) => r.agent_name === selectedAgent.name && ['queued', 'running', 'waiting_approval'].includes(r.status))
    : undefined;
  const agentApprovals = selectedAgent ? pendingApprovals.filter((ap) => ap.agent_id === selectedAgent.id) : [];

  const reduced = useMotionReduced();
  useEffect(() => {
    const small = window.innerWidth < 768;
    const ok = hasWebGL() && !reduced;
    setCan3d(ok);
    setView(ok && !small ? '3d' : 'list');
  }, [reduced]);

  // Clear the task box and messages when another agent is picked.
  useEffect(() => {
    setTask('');
    setNotice(null);
  }, [selectedId]);

  // Pending approvals for the selected agent (only admins get the list).
  useEffect(() => {
    if (!selectedId) {
      setPendingApprovals([]);
      return;
    }
    let alive = true;
    api<{ pending: any[] }>('/api/approvals')
      .then((d) => {
        if (alive) setPendingApprovals(d.pending ?? []);
      })
      .catch(() => {
        if (alive) setPendingApprovals([]);
      });
    return () => {
      alive = false;
    };
  }, [selectedId, approvalTick]);

  async function runTask() {
    if (!selectedAgent || busy) return;
    const text = task.trim();
    if (text.length < 5) {
      setNotice({ tone: 'error', text: 'Describe the task in a few words first.' });
      return;
    }
    setBusy('run');
    setNotice(null);
    try {
      await api(`/api/agents/${selectedAgent.id}/run`, { method: 'POST', body: { task: text } });
      setTask('');
      setNotice({ tone: 'ok', text: 'Run started. Watch the agent moon for activity.' });
      onChanged?.();
    } catch (e) {
      setNotice({ tone: 'error', text: (e as Error)?.message || 'Could not start the run.' });
    }
    setBusy(null);
  }

  async function stopRun() {
    if (!activeRun || busy) return;
    setBusy('stop');
    setNotice(null);
    try {
      await api(`/api/agents/runs/${activeRun.id}/cancel`, { method: 'POST' });
      setNotice({ tone: 'ok', text: 'Run stopped.' });
      onChanged?.();
    } catch (e) {
      setNotice({ tone: 'error', text: (e as Error)?.message || 'Could not stop the run.' });
    }
    setBusy(null);
  }

  async function decideApproval(id: string, decision: 'approved' | 'rejected') {
    if (busy) return;
    setBusy(`ap-${id}`);
    setNotice(null);
    try {
      await api(`/api/approvals/${id}`, { method: 'PATCH', body: { decision } });
      setNotice({ tone: 'ok', text: decision === 'approved' ? 'Approved. The run can continue.' : 'Rejected. The agent was told.' });
      setApprovalTick((n) => n + 1);
      onChanged?.();
    } catch (e) {
      setNotice({ tone: 'error', text: (e as Error)?.message || 'Could not save the decision.' });
    }
    setBusy(null);
  }

  const use3d = view === '3d' && can3d && !failed;
  const active = agents.filter((a) => a.effective_status === 'running').length;
  const waiting = agents.filter((a) => a.effective_status === 'waiting_approval').length;
  const errors = agents.filter((a) => a.effective_status === 'error').length;
  const coreMode = deriveCoreMode(
    coreSignalsFromAgentState({
      halted,
      statuses: agents.map((a) => a.effective_status),
      runs: recentRuns,
      pendingApprovals: waiting,
    })
  );
  const coreMeta = CORE_MODES[coreMode];

  return (
    <div className="space-y-3">
      <div className="scene-frame relative overflow-hidden rounded-2xl">
        <span aria-hidden className="pointer-events-none absolute left-3 top-3 z-20 h-4 w-4 border-l border-t border-white/25" />
        <span aria-hidden className="pointer-events-none absolute right-3 top-3 z-20 h-4 w-4 border-r border-t border-white/25" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 z-20 h-4 w-4 border-b border-l border-white/15" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 z-20 h-4 w-4 border-b border-r border-white/15" />
        <div className="relative h-[500px] w-full sm:h-[620px]">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(var(--env-a),0.11),transparent_62%)]" />
          {use3d ? (
            <SceneBoundary onError={() => setFailed(true)}>
              <AgentSpaceScene agents={agents} selectedId={selectedId} onSelect={onSelect} halted={halted} mode={coreMode} />
            </SceneBoundary>
          ) : (
            <AgentListFallback agents={agents} selectedId={selectedId} onSelect={onSelect} />
          )}

          <div className="pointer-events-none absolute left-12 top-4 z-20 flex max-w-[calc(100%-11rem)] items-center gap-2 pr-1 sm:max-w-none">
            <p className="truncate font-mono text-[8px] font-medium uppercase tracking-[0.24em] text-[rgba(var(--env-a),0.86)]">Agent command space · live</p>
            <span className="hidden h-3 w-px bg-white/15 sm:block" />
            <span className="hidden items-center gap-1 font-mono text-[8px] uppercase tracking-[0.16em] text-mist-500 sm:inline-flex">
              <Radio size={10} className="text-azure-300" />
              {halted ? 'Emergency stop active' : `${active} working · ${waiting} waiting · ${errors} error${errors === 1 ? '' : 's'}`}
            </span>
          </div>

          <div className="absolute right-12 top-3.5 z-20 flex items-center gap-0.5 rounded-md border border-white/[0.07] bg-[#040910]/70 p-0.5 backdrop-blur">
            <button
              onClick={() => (can3d && !failed ? setView('3d') : undefined)}
              disabled={!can3d || failed}
              className={clsx('inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[10.5px] font-medium transition', use3d ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-100 disabled:opacity-40')}
              title={failed ? '3D scene could not start on this device' : can3d ? '3D activity space' : '3D is disabled by reduced-motion settings or missing WebGL'}
            >
              <Boxes size={12} /> 3D
            </button>
            <button
              onClick={() => setView('list')}
              className={clsx('inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[10.5px] font-medium transition', !use3d ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-100')}
            >
              <List size={12} /> List
            </button>
          </div>

          {use3d ? (
            <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 hidden -translate-x-1/2 whitespace-nowrap rounded-[4px] border border-white/[0.07] bg-[#040910]/70 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.16em] text-mist-400 backdrop-blur sm:block">
              Drag to orbit · Scroll to zoom · Click an agent to inspect
            </div>
          ) : null}
          {use3d ? (
            <CosmosViewTools
              items={agents.map((a) => ({ key: a.id, label: a.name, sub: a.role_title }))}
              onPick={(key) => onSelect(key)}
              selection={selectedId}
            />
          ) : null}
          {use3d && selectedAgent ? (
            <CosmosActionPanel
              eyebrow="Agent actions"
              title={selectedAgent.name}
              subtitle={`${selectedAgent.role_title} · ${AGENT_STATUS_META[selectedAgent.effective_status].label}`}
              accent={selectedAgent.avatar}
              onClose={() => onSelect(null)}
              notice={notice}
              actions={[
                {
                  key: 'run',
                  label: 'Run task',
                  icon: Play,
                  variant: 'primary',
                  onClick: runTask,
                  busy: busy === 'run',
                  disabled: !task.trim() || !selectedAgent.enabled || halted,
                  title: halted ? 'Emergency stop is active' : !selectedAgent.enabled ? 'This agent is disabled' : 'Start a real agent run',
                },
                {
                  key: 'stop',
                  label: 'Stop run',
                  icon: Square,
                  variant: 'danger',
                  onClick: stopRun,
                  busy: busy === 'stop',
                  disabled: !activeRun,
                  title: activeRun ? 'Cancel the active run' : 'No active run for this agent',
                },
              ]}
            >
              {selectedAgent.last_task ? (
                <p className="text-[11.5px] leading-relaxed text-mist-400">
                  <span className="text-mist-500">Last task: </span>
                  {selectedAgent.last_task}
                </p>
              ) : (
                <p className="text-[11.5px] leading-relaxed text-mist-500">No run yet. Give this agent a task below.</p>
              )}
              {activeRun ? (
                <p className="mt-2 rounded-lg border border-amber-300/25 bg-amber-400/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-100">
                  Running now: {activeRun.task.slice(0, 90)}
                </p>
              ) : null}
              <label htmlFor="agent-action-task" className="mt-3 block font-mono text-[8.5px] font-medium uppercase tracking-[0.18em] text-mist-500">
                New task
              </label>
              <textarea
                id="agent-action-task"
                value={task}
                onChange={(e) => setTask(e.target.value)}
                rows={2}
                placeholder="What should this agent do?"
                className="mt-1 w-full resize-none rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-[11.5px] text-mist-100 outline-none placeholder:text-mist-500 focus:border-azure-400/45"
              />
              {agentApprovals.length > 0 ? (
                <div className="mt-3">
                  <p className="font-mono text-[8.5px] font-medium uppercase tracking-[0.18em] text-amber-200/90">
                    Waiting approval ({agentApprovals.length})
                  </p>
                  <div className="mt-1.5 space-y-1.5">
                    {agentApprovals.slice(0, 3).map((ap) => (
                      <div key={ap.id} className="rounded-lg border border-amber-300/20 bg-amber-400/[0.06] px-2.5 py-2">
                        <p className="text-[11px] leading-snug text-mist-100">{ap.summary || ap.action}</p>
                        <div className="mt-1.5 flex gap-1.5">
                          <button
                            type="button"
                            disabled={busy === `ap-${ap.id}`}
                            onClick={() => decideApproval(ap.id, 'approved')}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300/35 bg-emerald-400/15 px-2 py-1 text-[10.5px] font-medium text-emerald-100 transition hover:bg-emerald-400/25 disabled:opacity-50"
                          >
                            <Check size={11} /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy === `ap-${ap.id}`}
                            onClick={() => decideApproval(ap.id, 'rejected')}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-300/30 bg-rose-400/10 px-2 py-1 text-[10.5px] font-medium text-rose-100 transition hover:bg-rose-400/20 disabled:opacity-50"
                          >
                            <X size={11} /> Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </CosmosActionPanel>
          ) : null}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 px-1 text-[11px] text-mist-400">
        <span
          aria-live="polite"
          className="inline-flex items-center gap-1.5 font-mono text-[9px] font-medium uppercase tracking-[0.16em]"
          style={{ color: coreMeta.color }}
          title={coreMeta.detail}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: coreMeta.color, boxShadow: `0 0 8px ${coreMeta.color}` }} />
          Core · {coreMeta.label}
        </span>
        <span aria-hidden className="h-3 w-px bg-white/10" />
        {(Object.keys(AGENT_STATUS_META) as AgentEffectiveStatus[]).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: AGENT_STATUS_META[s].color }} /> {AGENT_STATUS_META[s].label}
          </span>
        ))}
        <span className="ml-auto text-[10.5px] text-mist-500">Beams show agents connected to the central Brain. Moving particles track active agent runs.</span>
      </div>

      {/* Live ticker of runs */}
      {recentRuns.length > 0 ? (
        <div className="glass-subtle flex items-center gap-3 overflow-hidden rounded-xl px-3 py-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">
            <Activity size={12} className="text-azure-300" /> Recent runs
          </span>
          <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {recentRuns.slice(0, 6).map((r) => (
              <span key={r.id} className="chip shrink-0">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: r.status === 'completed' ? '#34d399' : r.status === 'failed' ? '#ff5d6c' : r.status === 'running' ? '#63a6ff' : '#fbbf24' }} />
                <span className="max-w-[160px] truncate">{r.agent_name || 'Team workflow'}: {r.task}</span>
                <span className="text-mist-500">{relativeTime(r.created_at)}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AgentListFallback({ agents, selectedId, onSelect }: { agents: SpaceAgent[]; selectedId: string | null; onSelect: (id: string | null) => void }) {
  return (
    <div className="h-full overflow-y-auto px-4 pb-8 pt-16 sm:px-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {agents.map((a) => {
          const meta = AGENT_STATUS_META[a.effective_status];
          return (
            <motion.button
              key={a.id}
              layout
              onClick={() => onSelect(selectedId === a.id ? null : a.id)}
              className={clsx(
                'flex items-start gap-3 rounded-2xl border p-4 text-left transition',
                selectedId === a.id ? 'border-azure-400/40 bg-azure-500/10' : 'border-white/[0.07] bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.05]'
              )}
            >
              <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10" style={{ background: `${a.avatar}22` }}>
                <span className="h-4 w-4 rotate-45 rounded-[3px]" style={{ background: a.avatar }} />
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-ink-900" style={{ background: meta.color }} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-[13.5px] font-semibold text-mist-50">{a.name}</span>
                <span className="block truncate text-[11px] text-mist-500">{a.role_title}</span>
                <span className={clsx('mt-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium', meta.chip)}>{meta.label}</span>
                {a.last_task ? <span className="mt-1.5 line-clamp-2 block text-[11px] leading-relaxed text-mist-400">{a.last_task}</span> : null}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
