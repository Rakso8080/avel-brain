/**
 * Real application states for the AVEL Intelligence Core.
 * Signals come only from persisted workspace data or live agent status.
 * The 3D core and its interface labels read the same source of truth.
 */
export type CoreMode =
  | 'idle'
  | 'thinking'
  | 'processing'
  | 'researching'
  | 'executing'
  | 'waiting_approval'
  | 'completed'
  | 'error';

export interface CoreModeMeta {
  /** Short UI label for the current state. */
  label: string;
  /** Primary state colour used by the core, light rig and floor. */
  color: string;
  /** Secondary colour for spectral shifts and counter-arcs. */
  accent: string;
  /** Calm baseline; 1 is fully active. */
  energy: number;
  /** Motion multiplier for orbits and ribbon cage. */
  speed: number;
  /** One-line explanation for aria labels and tooltips. */
  detail: string;
}

export const CORE_MODES: Record<CoreMode, CoreModeMeta> = {
  idle: {
    label: 'Idle',
    color: '#6fc3ff',
    accent: '#a195ff',
    energy: 0.28,
    speed: 0.45,
    detail: 'No agent work is in flight. The workspace is indexed and ready.',
  },
  thinking: {
    label: 'Thinking',
    color: '#b5a4ff',
    accent: '#80e4ff',
    energy: 0.55,
    speed: 0.78,
    detail: 'The system is reasoning over workspace context.',
  },
  processing: {
    label: 'Processing',
    color: '#6fd4ff',
    accent: '#8bffe6',
    energy: 0.68,
    speed: 0.92,
    detail: 'The system is processing records and connections.',
  },
  researching: {
    label: 'Researching',
    color: '#5ff0d2',
    accent: '#8e9dff',
    energy: 0.8,
    speed: 1.02,
    detail: 'A research task is gathering and indexing evidence.',
  },
  executing: {
    label: 'Executing',
    color: '#78ccff',
    accent: '#b79cff',
    energy: 1,
    speed: 1.2,
    detail: 'One or more agents are running real work.',
  },
  waiting_approval: {
    label: 'Waiting approval',
    color: '#ffbe6b',
    accent: '#ffe0a6',
    energy: 0.58,
    speed: 0.55,
    detail: 'A sensitive action is paused for human approval.',
  },
  completed: {
    label: 'Completed',
    color: '#6ff0c2',
    accent: '#c6ffe9',
    energy: 0.72,
    speed: 0.86,
    detail: 'A recent agent task finished successfully.',
  },
  error: {
    label: 'Error',
    color: '#ff6274',
    accent: '#ffb2bb',
    energy: 0.5,
    speed: 0.55,
    detail: 'The agent system is halted or an agent reported an error.',
  },
};

export interface CoreSignals {
  halted?: boolean;
  error?: number;
  waiting?: number;
  researching?: number;
  processing?: number;
  executing?: number;
  thinking?: number;
  completed?: number;
}

export interface CoreRunSnapshot {
  status?: string | null;
  finished_at?: string | null;
  created_at?: string | null;
}

/** A completion only counts as a live state for this long after it finishes. */
export const RECENT_COMPLETION_MS = 90_000;

/**
 * One shared selector for agent-backed core state. Command and Agent HQ both read
 * the same real signals here, so failed runs and fresh completions agree across modules.
 */
export function coreSignalsFromAgentState(input: {
  halted?: boolean;
  statuses?: string[];
  runs?: CoreRunSnapshot[];
  pendingApprovals?: number;
  activeRuns?: number;
  now?: number;
}): CoreSignals {
  const now = input.now ?? Date.now();
  const statuses = input.statuses ?? [];
  const runs = input.runs ?? [];
  const error =
    statuses.filter((s) => s === 'error').length + runs.filter((r) => r.status === 'failed' || r.status === 'error').length;
  const waiting = Math.max(input.pendingApprovals ?? 0, statuses.filter((s) => s === 'waiting_approval').length);
  const executing = Math.max(input.activeRuns ?? 0, statuses.filter((s) => s === 'running').length);
  const completedRecently = runs.some((r) => {
    if (r.status !== 'completed') return false;
    const stamp = new Date(r.finished_at ?? r.created_at ?? 0).getTime();
    return Number.isFinite(stamp) && now - stamp < RECENT_COMPLETION_MS;
  });
  return {
    halted: input.halted,
    error,
    waiting,
    executing,
    completed: !input.halted && completedRecently ? 1 : 0,
  };
}

/** Resolve one state from real signals. Higher-priority states win. */
export function deriveCoreMode(signals: CoreSignals): CoreMode {
  if (signals.halted || (signals.error ?? 0) > 0) return 'error';
  if ((signals.waiting ?? 0) > 0) return 'waiting_approval';
  if ((signals.researching ?? 0) > 0) return 'researching';
  if ((signals.processing ?? 0) > 0) return 'processing';
  if ((signals.executing ?? 0) > 0) return 'executing';
  if ((signals.thinking ?? 0) > 0) return 'thinking';
  if ((signals.completed ?? 0) > 0) return 'completed';
  return 'idle';
}
