/**
 * Shared model for the AVEL BRAIN neural visualisation.
 *
 * Regions map one-to-one to real application capabilities. Tones map one-to-one to
 * real backend event families. Nothing in the 3D scene exists without a region or
 * a signal here.
 */

export type RegionKey = 'input' | 'knowledge' | 'research' | 'reasoning' | 'strategy' | 'finance' | 'execution' | 'output';

export type ToneKey = 'input' | 'knowledge' | 'research' | 'reasoning' | 'strategy' | 'finance' | 'execution' | 'output' | 'approval' | 'error' | 'neutral';

export type NeuralStatus = 'started' | 'progress' | 'complete' | 'failed' | 'waiting';

export interface RegionDef {
  key: RegionKey;
  index: number;
  number: string;
  name: string;
  short: string;
  purpose: string;
  color: string;
  /** One or two anatomical cluster centres inside the brain volume. */
  centers: [number, number, number][];
  /** Radius of the local illumination around each centre (world units). */
  sigma: number;
  /** Where the region label pill sits in the 3D scene. */
  labelAt: [number, number, number];
  /** Region page in the app. */
  href: string;
  hrefLabel: string;
  /** Real information sources this region reads or writes. */
  sources: string[];
  /** Agents that perform work in this region. */
  agents: string[];
}

export const REGIONS: RegionDef[] = [
  {
    key: 'input',
    index: 0,
    number: '01',
    name: 'Input Cortex',
    short: 'Input',
    purpose: 'Receives your messages, agent tasks, uploaded files and outside requests.',
    color: '#8ecbff',
    centers: [[0, 0.05, 0.72]],
    sigma: 0.3,
    labelAt: [-0.72, 0.48, 0.88],
    href: '/brain',
    hrefLabel: 'Open Central Brain',
    sources: ['Brain chat messages', 'Agent task requests', 'Uploaded documents'],
    agents: ['Task intake for all agents'],
  },
  {
    key: 'knowledge',
    index: 1,
    number: '02',
    name: 'Knowledge Memory',
    short: 'Knowledge',
    purpose: 'Retrieves company documents, memories, decisions, projects and stored knowledge.',
    color: '#3fd6c4',
    centers: [
      [-0.48, -0.18, 0.02],
      [0.48, -0.18, 0.02],
    ],
    sigma: 0.34,
    labelAt: [-0.55, -0.86, 0.2],
    href: '/knowledge',
    hrefLabel: 'Open Knowledge',
    sources: ['Documents and indexed chunks', 'Memories', 'Ideas', 'Recent decisions'],
    agents: ['Research Agent', 'CEO Agent'],
  },
  {
    key: 'research',
    index: 2,
    number: '03',
    name: 'Research Cortex',
    short: 'Research',
    purpose: 'Handles external web research, Opportunity Radar runs and legal source research.',
    color: '#7c9cff',
    centers: [
      [-0.36, 0.3, -0.44],
      [0.36, 0.3, -0.44],
    ],
    sigma: 0.32,
    labelAt: [0.78, 0.66, -0.86],
    href: '/discover',
    hrefLabel: 'Open Opportunity Radar',
    sources: ['Web search integration', 'Research sources and pages', 'Official legal sources'],
    agents: ['Research Agent', 'Opportunity Radar', 'AVEL Launch'],
  },
  {
    key: 'reasoning',
    index: 3,
    number: '04',
    name: 'Reasoning Core',
    short: 'Reasoning',
    purpose: 'Connects information, evaluates relationships and forms conclusions with the model.',
    color: '#b58cff',
    centers: [[0, 0.08, 0.02]],
    sigma: 0.46,
    labelAt: [1.2, 0.06, -0.55],
    href: '/brain',
    hrefLabel: 'Open Central Brain',
    sources: ['Workspace context', 'Tool results', 'Conversation history'],
    agents: ['Critical Agent', 'CEO Agent'],
  },
  {
    key: 'strategy',
    index: 4,
    number: '05',
    name: 'Strategy Region',
    short: 'Strategy',
    purpose: 'Handles business strategy, ideas, growth, planning and team reviews.',
    color: '#e8eeff',
    centers: [
      [-0.34, 0.36, 0.36],
      [0.34, 0.36, 0.36],
    ],
    sigma: 0.34,
    labelAt: [-0.72, 0.8, 0.35],
    href: '/agents',
    hrefLabel: 'Open Agents',
    sources: ['Ideas and analyses', 'Projects and plans', 'Team review reports'],
    agents: ['CEO Agent', 'Growth Agent', 'Innovation Agent'],
  },
  {
    key: 'finance',
    index: 5,
    number: '06',
    name: 'Financial Cortex',
    short: 'Finance',
    purpose: 'Runs business simulations and processes budgets, costs and performance numbers.',
    color: '#f0b27a',
    centers: [[-0.4, 0.02, 0.3]],
    sigma: 0.3,
    labelAt: [-1.38, -0.24, 0.22],
    href: '/simulations',
    hrefLabel: 'Open Simulator',
    sources: ['Business simulator', 'Project budgets', 'Workspace numbers'],
    agents: ['Finance Agent'],
  },
  {
    key: 'execution',
    index: 6,
    number: '07',
    name: 'Execution Region',
    short: 'Execution',
    purpose: 'Coordinates agents, tools, workflows, tasks and actions that need your approval.',
    color: '#4f7dff',
    centers: [[0.18, -0.46, -0.5]],
    sigma: 0.36,
    labelAt: [0.75, -0.95, -0.35],
    href: '/agents',
    hrefLabel: 'Open Agents',
    sources: ['Agent runs and tool steps', 'Tasks and projects', 'Approval queue'],
    agents: ['Project Agent', 'All agents'],
  },
  {
    key: 'output',
    index: 7,
    number: '08',
    name: 'Output Cortex',
    short: 'Output',
    purpose: 'Forms answers, reports, reviews and completed results for you.',
    color: '#ffffff',
    centers: [[0, 0.48, -0.18]],
    sigma: 0.38,
    labelAt: [0.06, 0.88, -0.16],
    href: '/activity',
    hrefLabel: 'Open Activity',
    sources: ['Brain answers', 'Agent reports', 'Briefings', 'Indexed documents'],
    agents: ['CEO Agent', 'All agents'],
  },
];

export const REGION_BY_KEY: Record<RegionKey, RegionDef> = Object.fromEntries(REGIONS.map((r) => [r.key, r])) as Record<RegionKey, RegionDef>;

export const TONES: Record<ToneKey, { label: string; color: string; hint: string }> = {
  input: { label: 'Instruction', color: '#8ecbff', hint: 'Your message or task enters the brain' },
  knowledge: { label: 'Knowledge', color: '#3fd6c4', hint: 'Workspace documents, memories and data' },
  research: { label: 'Research', color: '#7c9cff', hint: 'External web and source research' },
  reasoning: { label: 'Reasoning', color: '#b58cff', hint: 'Model reasoning and analysis' },
  strategy: { label: 'Strategy', color: '#e8eeff', hint: 'Ideas, planning and team review' },
  finance: { label: 'Finance', color: '#f0b27a', hint: 'Simulations and financial checks' },
  execution: { label: 'Execution', color: '#4f7dff', hint: 'Agents, tools and workflows' },
  output: { label: 'Output', color: '#ffffff', hint: 'Answers, reports and completed work' },
  approval: { label: 'Approval', color: '#ffd98f', hint: 'Waiting for your decision' },
  error: { label: 'Error', color: '#ff6b7a', hint: 'A real step failed or work is halted' },
  neutral: { label: 'System', color: '#9fb4cc', hint: 'System state change' },
};

export const TONE_KEYS: ToneKey[] = ['input', 'knowledge', 'research', 'reasoning', 'strategy', 'finance', 'execution', 'output', 'approval', 'error'];

export function toneColor(tone: string): string {
  return (TONES as Record<string, { color: string }>)[tone]?.color ?? TONES.neutral.color;
}

export interface NeuralEvent {
  id: number;
  kind: string;
  tone: ToneKey;
  status: NeuralStatus;
  region: RegionKey;
  label: string;
  detail: string | null;
  request_id: string | null;
  op_key: string | null;
  actor_name: string | null;
  agent_key: string | null;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
}

export interface NeuralOp {
  key: string;
  region: RegionKey;
  tone: ToneKey;
  status: 'active' | 'waiting';
  label: string;
  detail: string | null;
  agentKey: string | null;
  agentName: string | null;
  startedAt: number;
  updatedAt: number;
}

export type NeuralPhase = 'idle' | 'working' | 'waiting' | 'error' | 'completed' | 'halted';

export const PHASE_META: Record<NeuralPhase, { label: string; color: string; detail: string }> = {
  idle: { label: 'Idle', color: '#8fb2d6', detail: 'No real work is in flight. The brain stays calm.' },
  working: { label: 'Working', color: '#5ec4ff', detail: 'Real AI work is running now.' },
  waiting: { label: 'Waiting for approval', color: '#ffc266', detail: 'An agent paused until you approve or reject an action.' },
  error: { label: 'Error', color: '#ff6b7a', detail: 'A recent real step failed.' },
  completed: { label: 'Completed', color: '#7ce3c4', detail: 'A real step finished just now.' },
  halted: { label: 'Halted', color: '#ff6b7a', detail: 'The emergency stop is active. Agents cannot run.' },
};

export function regionForAgent(key: string | null | undefined): RegionKey {
  switch ((key ?? '').toLowerCase()) {
    case 'ceo':
    case 'innovation':
    case 'growth':
      return 'strategy';
    case 'research':
      return 'research';
    case 'finance':
      return 'finance';
    case 'critical':
      return 'reasoning';
    case 'project':
      return 'execution';
    default:
      return 'execution';
  }
}

export type SignalEnd = RegionKey | 'outside';

/** Where a real event sends a signal: the source region that hands work on, and the region that receives it. */
export function signalRoute(e: Pick<NeuralEvent, 'tone' | 'status' | 'region' | 'kind'>): { from: SignalEnd; to: SignalEnd } | null {
  if (e.kind.startsWith('system.')) return null;
  if (e.kind === 'reasoning.streaming') return { from: 'reasoning', to: 'output' };
  if (e.tone === 'approval') {
    if (e.status === 'waiting') return null;
    return { from: 'execution', to: 'reasoning' };
  }
  if (e.status === 'failed' || e.tone === 'error') {
    return { from: e.region, to: 'output' };
  }
  if (e.status === 'started' || e.status === 'progress') {
    const startFrom: Record<RegionKey, SignalEnd> = {
      input: 'outside',
      knowledge: 'input',
      research: 'reasoning',
      strategy: 'reasoning',
      finance: 'reasoning',
      reasoning: 'input',
      execution: 'reasoning',
      output: 'reasoning',
    };
    return { from: startFrom[e.region], to: e.region };
  }
  if (e.status === 'complete') {
    const next: Record<RegionKey, SignalEnd> = {
      input: 'reasoning',
      knowledge: 'reasoning',
      research: 'reasoning',
      strategy: 'reasoning',
      finance: 'reasoning',
      reasoning: 'output',
      execution: 'output',
      output: 'outside',
    };
    return { from: e.region, to: next[e.region] };
  }
  return null;
}

/** Resolve one honest global phase from real operations and events. */
export function derivePhase(ops: Iterable<NeuralOp>, newestEvent: NeuralEvent | null, halted: boolean, now: number): NeuralPhase {
  if (halted) return 'halted';
  let waiting = false;
  let active = 0;
  for (const op of ops) {
    if (op.status === 'waiting') waiting = true;
    else active += 1;
  }
  if (waiting) return 'waiting';
  if (active > 0) return 'working';
  if (newestEvent) {
    const t = Date.parse(newestEvent.created_at);
    if (Number.isFinite(t)) {
      const age = now - t;
      if (newestEvent.status === 'failed' && newestEvent.tone !== 'approval' && age < 15_000) return 'error';
      if (newestEvent.status === 'complete' && age < 8_000) return 'completed';
    }
  }
  return 'idle';
}

export function relativeAge(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const sec = Math.max(0, Math.round((now - t) / 1000));
  if (sec < 5) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
