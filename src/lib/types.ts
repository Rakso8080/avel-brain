// Shared domain constants and types (safe for client and server).

export type Role = 'owner' | 'admin' | 'editor' | 'viewer';
export const ROLES: Role[] = ['owner', 'admin', 'editor', 'viewer'];
export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Administrator',
  editor: 'Editor',
  viewer: 'Viewer',
};
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: 'Full control, including workspace deletion and ownership transfer.',
  admin: 'Manages workspace settings, AI connections, integrations, members and agents.',
  editor: 'Creates and edits ideas, projects, tasks, documents and runs the AI.',
  viewer: 'Read-only access to shared workspace content. Cannot change anything.',
};
export function canWrite(role: Role): boolean {
  return role !== 'viewer';
}
export function canManage(role: Role): boolean {
  return role === 'owner' || role === 'admin';
}
export function roleRank(role: Role): number {
  return { viewer: 0, editor: 1, admin: 2, owner: 3 }[role] ?? 0;
}

export const MEMORY_CATEGORIES = [
  'profile',
  'business',
  'idea',
  'project',
  'decision',
  'document',
  'team',
  'conversation',
  'research',
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];
export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  profile: 'User profile',
  business: 'Business',
  idea: 'Ideas',
  project: 'Projects',
  decision: 'Decisions',
  document: 'Documents',
  team: 'Team',
  conversation: 'Conversations',
  research: 'Research',
};
export const MEMORY_CATEGORY_COLORS: Record<MemoryCategory, string> = {
  profile: '#7fe3ff',
  business: '#63a6ff',
  idea: '#a78bfa',
  project: '#34d399',
  decision: '#fbbf24',
  document: '#94a3b8',
  team: '#f472b6',
  conversation: '#38bdf8',
  research: '#fb923c',
};

export const IDEA_STATUSES = ['seed', 'exploring', 'validated', 'building', 'parked', 'archived'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];
export const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  seed: 'Seed',
  exploring: 'Exploring',
  validated: 'Validated',
  building: 'Building',
  parked: 'Parked',
  archived: 'Archived',
};
export const IDEA_CATEGORIES = [
  'SaaS',
  'AI & Automation',
  'E-commerce',
  'Services',
  'Marketplace',
  'Content & Media',
  'Education',
  'Health & Wellbeing',
  'Finance',
  'Local Business',
  'Uncategorized',
];

export const TASK_STATUSES = ['todo', 'in_progress', 'blocked', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  blocked: 'Blocked',
  done: 'Done',
};
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PROJECT_STATUSES = ['active', 'paused', 'completed', 'archived'] as const;
export const SIMULATION_SCENARIOS = ['base', 'best', 'worst'] as const;

export const MODEL_ROLES = [
  { key: 'brain', label: 'Main Business Brain', description: 'Conversations, questions and reasoning over your workspace.' },
  { key: 'reasoning', label: 'Complex reasoning', description: 'Idea analysis, strategy, plans and deep reviews.' },
  { key: 'research', label: 'Research', description: 'Web research, opportunity extraction and market scans.' },
  { key: 'fast', label: 'Fast responses', description: 'Quick summaries, titles and lightweight helpers.' },
  { key: 'documents', label: 'Document analysis', description: 'Summaries of uploaded documents.' },
  { key: 'agents', label: 'Autonomous agents', description: 'Default model for agent runs.' },
  { key: 'embeddings', label: 'Embeddings (semantic memory)', description: 'Optional. Enables semantic search and similarity in memories and documents.' },
] as const;
export type ModelRoleKey = (typeof MODEL_ROLES)[number]['key'];
export const MODEL_ROLE_KEYS: ModelRoleKey[] = MODEL_ROLES.map((r) => r.key);

export type ProviderKind = 'free' | 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'custom';
export const PROVIDER_KINDS: ProviderKind[] = ['free', 'openai', 'anthropic', 'gemini', 'ollama', 'custom'];

export interface ProviderMeta {
  name: string;
  mark: string;
  tagline: string;
  description: string;
  needsKey: boolean;
  needsBaseUrl: boolean;
  defaultBaseUrl: string;
  keyLabel: string;
  keyUrl: string | null;
  steps: string[];
}

export const PROVIDER_META: Record<ProviderKind, ProviderMeta> = {
  free: {
    name: 'Free AI',
    mark: 'FR',
    tagline: 'No key needed · free models with automatic fallback',
    description: 'Use shared free models with no signup and no API key. AVEL BRAIN switches between free providers and uses Free AI automatically when your main AI fails or runs out of tokens.',
    needsKey: false,
    needsBaseUrl: false,
    defaultBaseUrl: '',
    keyLabel: 'No API key needed',
    keyUrl: null,
    steps: [
      'Nothing to sign up for — connect Free AI with one click.',
      'Requests go to public free AI endpoints (Pollinations, Kilo and OVHcloud) and switch to the next one when one is busy.',
      'Free AI is the automatic backup for your other providers, so work continues when tokens run out.',
      'Free services have shared rate limits and may log prompts. Connect your own key or local Ollama for private, faster and steadier use.',
    ],
  },
  openai: {
    name: 'OpenAI',
    mark: 'OA',
    tagline: 'GPT models, embeddings and tool use',
    description: 'Connect GPT models for the Business Brain, agents, analysis and semantic memory.',
    needsKey: true,
    needsBaseUrl: false,
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyLabel: 'OpenAI API key',
    keyUrl: 'https://platform.openai.com/api-keys',
    steps: [
      'Open the OpenAI Platform and sign in (or create an account).',
      'Go to API keys and choose "Create new secret key".',
      'Copy the key. It starts with "sk-".',
      'Return to AVEL BRAIN, paste the key below and click "Test connection".',
    ],
  },
  anthropic: {
    name: 'Anthropic',
    mark: 'AN',
    tagline: 'Claude models for reasoning and writing',
    description: 'Connect Claude models. Anthropic does not offer an embeddings API, so semantic memory needs another provider.',
    needsKey: true,
    needsBaseUrl: false,
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    keyLabel: 'Anthropic API key',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    steps: [
      'Open the Anthropic Console and sign in.',
      'Go to Settings → API keys and create a new key.',
      'Copy the key. It starts with "sk-ant-".',
      'Return to AVEL BRAIN, paste the key below and click "Test connection".',
    ],
  },
  gemini: {
    name: 'Google Gemini',
    mark: 'GM',
    tagline: 'Gemini models and embeddings',
    description: 'Connect Google AI Studio API keys for Gemini text, reasoning and embeddings.',
    needsKey: true,
    needsBaseUrl: false,
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyLabel: 'Google AI Studio API key',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    steps: [
      'Open Google AI Studio and sign in with your Google account.',
      'Choose "Get API key" and create a key in a project.',
      'Copy the key. It starts with "AIza".',
      'Return to AVEL BRAIN, paste the key below and click "Test connection".',
    ],
  },
  ollama: {
    name: 'Ollama (local models)',
    mark: 'OL',
    tagline: 'Run models on your own hardware',
    description: 'Use models running on your own machine or server through Ollama. No API key and no data leaves your infrastructure.',
    needsKey: false,
    needsBaseUrl: true,
    defaultBaseUrl: 'http://localhost:11434',
    keyLabel: 'API key (optional)',
    keyUrl: 'https://ollama.com/download',
    steps: [
      'Install Ollama on the machine that runs your models.',
      'Pull a tool-capable model, for example: ollama pull llama3.1',
      'If AVEL BRAIN runs in Docker, use http://host.docker.internal:11434 as the base URL.',
      'Enter the base URL below and click "Test connection".',
    ],
  },
  custom: {
    name: 'Custom OpenAI-compatible endpoint',
    mark: 'CX',
    tagline: 'LM Studio, vLLM, OpenRouter, Together and more',
    description: 'Connect any server that implements the OpenAI Chat Completions API. Enter its base URL (ending in /v1).',
    needsKey: true,
    needsBaseUrl: true,
    defaultBaseUrl: 'http://localhost:1234/v1',
    keyLabel: 'API key',
    keyUrl: null,
    steps: [
      'Start your OpenAI-compatible server (for example LM Studio, vLLM or LiteLLM).',
      'Enable its OpenAI-compatible API and find its base URL, usually ending in /v1.',
      'Create or copy the API key configured on that server.',
      'Enter the base URL and key below and click "Test connection".',
    ],
  },
};

export interface WorkspaceSettings {
  spending_limit_usd?: number | null;
  halt_agents?: boolean;
  briefing?: { date: string; text: string; generated_at: string } | null;
  onboarding_done?: boolean;
  halt_reason?: string | null;
  halt_at?: string | null;
  [key: string]: unknown;
}

export interface AutonomyLevel {
  level: number;
  name: string;
  description: string;
  detail: string;
}

export const AUTONOMY_LEVELS: AutonomyLevel[] = [
  {
    level: 1,
    name: 'Assistant',
    description: 'Answers questions and reads workspace data. Changes nothing.',
    detail: 'Read-only tools: search knowledge, list and read ideas, projects and tasks.',
  },
  {
    level: 2,
    name: 'Proactive',
    description: 'Can create internal records such as ideas, memories, tasks and projects.',
    detail: 'All Level 1 tools, plus creating ideas, memories, tasks, projects and simulations. Sensitive actions still need approval.',
  },
  {
    level: 3,
    name: 'Autonomous',
    description: 'Runs multi-step research and analysis on its own.',
    detail: 'All Level 2 tools, plus web research and deeper multi-step work. Sensitive actions still need approval.',
  },
  {
    level: 4,
    name: 'Executive',
    description: 'Can delegate work to other agents.',
    detail: 'All Level 3 tools, plus delegating tasks to other enabled agents. Sensitive actions still need approval.',
  },
];

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'nb', label: 'Norsk (Norwegian)' },
  { code: 'sv', label: 'Svenska (Swedish)' },
  { code: 'da', label: 'Dansk (Danish)' },
  { code: 'de', label: 'Deutsch (German)' },
  { code: 'fr', label: 'Français (French)' },
  { code: 'es', label: 'Español (Spanish)' },
  { code: 'pt', label: 'Português (Portuguese)' },
  { code: 'nl', label: 'Nederlands (Dutch)' },
  { code: 'it', label: 'Italiano (Italian)' },
  { code: 'pl', label: 'Polski (Polish)' },
  { code: 'uk', label: 'Українська (Ukrainian)' },
];

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'NOK', 'SEK', 'DKK', 'CHF', 'CAD', 'AUD', 'JPY', 'INR', 'BRL', 'PLN', 'ZAR'];

export const WEB_SEARCH_PROVIDERS = [
  { kind: 'tavily', name: 'Tavily', description: 'Search API built for AI agents. Free tier available.', keyUrl: 'https://app.tavily.com/home' },
  { kind: 'brave', name: 'Brave Search', description: 'Independent web index with a simple API.', keyUrl: 'https://brave.com/search/api/' },
  { kind: 'serper', name: 'Serper (Google)', description: 'Google search results through a simple API.', keyUrl: 'https://serper.dev' },
] as const;

export interface Citation {
  type: 'memory' | 'document' | 'idea' | 'project' | 'research';
  id: string;
  title: string;
  ref?: string;
  snippet?: string;
  doc_id?: string;
  page?: number | null;
}

export interface AnalysisDimension {
  key: string;
  label: string;
  score: number;
  level: 'low' | 'medium' | 'high';
  assessment: string;
  basis: 'evidence' | 'assumption' | 'estimate';
}

export interface IdeaAnalysis {
  summary: string;
  verdict: 'promising' | 'promising_with_risks' | 'weak' | 'insufficient_info';
  overall_score: number;
  dimensions: AnalysisDimension[];
  strengths: string[];
  weaknesses: string[];
  next_steps: string[];
  assumptions: string[];
  evidence_note: string;
  sources: { title: string; url: string }[];
  depth: 'quick' | 'deep';
  analyzed_at: string;
  model: string;
}

export const ANALYSIS_DIMENSIONS: { key: string; label: string }[] = [
  { key: 'market_opportunity', label: 'Market opportunity' },
  { key: 'competition', label: 'Competitive position' },
  { key: 'differentiation', label: 'Differentiation' },
  { key: 'demand', label: 'Potential demand' },
  { key: 'profitability', label: 'Profitability' },
  { key: 'scalability', label: 'Scalability' },
  { key: 'capital_requirements', label: 'Capital efficiency' },
  { key: 'execution_complexity', label: 'Ease of execution' },
  { key: 'risks', label: 'Risk profile' },
];

export interface SimulationInputs {
  currency?: string;
  model: 'subscription' | 'one_time';
  months: number;
  starting_cash: number;
  // subscription
  monthly_price: number;
  starting_customers: number;
  new_customers_per_month: number;
  monthly_growth_rate: number; // % per month, applied to new customer volume
  monthly_churn_rate: number; // % of active customers per month
  cogs_per_customer_month: number;
  // one-time
  unit_price: number;
  units_per_month: number;
  unit_growth_rate: number; // % per month
  cogs_per_unit: number;
  // shared
  fixed_costs_month: number;
  marketing_spend_month: number;
  scenario_adjustments: {
    best: ScenarioAdjust;
    worst: ScenarioAdjust;
  };
}

export interface ScenarioAdjust {
  volume_multiplier: number; // applied to new customers / units per month
  growth_multiplier: number; // applied to growth rate
  price_multiplier: number;
  cost_multiplier: number; // applied to cogs, fixed costs and marketing
  churn_multiplier: number; // subscription only
}

export interface SimulationMonth {
  month: number;
  customers: number;
  new_customers: number;
  churned: number;
  revenue: number;
  cogs: number;
  gross_profit: number;
  marketing: number;
  fixed_costs: number;
  profit: number;
  cash: number;
  cumulative_profit: number;
}

export interface ScenarioResult {
  scenario: 'base' | 'best' | 'worst';
  label: string;
  label_note: string;
  months: SimulationMonth[];
  totals: {
    revenue: number;
    cogs: number;
    gross_profit: number;
    marketing: number;
    fixed_costs: number;
    profit: number;
    end_cash: number;
    customers_end: number;
  };
  metrics: {
    gross_margin_pct: number | null;
    monthly_break_even_month: number | null;
    cumulative_break_even_month: number | null;
    lowest_cash: number;
    funding_need: number;
    ltv: number | null;
    cac: number | null;
    ltv_cac_ratio: number | null;
    cac_payback_months: number | null;
    annual_revenue_run_rate: number;
    customers_acquired: number;
  };
}

export interface SimulationResults {
  scenarios: ScenarioResult[];
  notes: string[];
}

export interface ProviderModelInfo {
  id: string;
  label?: string;
  source?: 'fetched' | 'manual';
  supportsTools?: boolean;
}

export interface UsageSummary {
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  requests: number;
  month_cost_usd: number;
  month_requests: number;
  limit_usd: number | null;
}
