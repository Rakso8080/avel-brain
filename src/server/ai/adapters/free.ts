import { FREE_AI_DEFAULT_MODEL, FREE_AI_MODELS } from '@/lib/free-ai';
import {
  ProviderError,
  type ChatRequest,
  type ChatResult,
  type ModelInfo,
  type ProviderAdapter,
  type ProviderConfig,
  type StreamSink,
} from '../types';
import { openAiCompatAdapter } from './openai';

interface FreeBackend {
  key: string;
  baseUrl: string;
  model: string;
}

/** Public, key-free OpenAI-compatible endpoints. Order is the normal preference. */
const BACKENDS: FreeBackend[] = [
  { key: 'pollinations', baseUrl: 'https://text.pollinations.ai/v1', model: 'openai-fast' },
  { key: 'kilo', baseUrl: 'https://ai-gateway.kilo.ai/api/v1', model: 'kilo-auto/free' },
  { key: 'ovh', baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', model: 'gpt-oss-120b' },
];

const COOLDOWN_KEY = '__avelFreeAiCooldowns';

function cooldowns(): Record<string, number> {
  const g = globalThis as unknown as Record<string, Record<string, number> | undefined>;
  if (!g[COOLDOWN_KEY]) g[COOLDOWN_KEY] = {};
  return g[COOLDOWN_KEY]!;
}

function cooldownFor(backend: FreeBackend, err: unknown): number {
  const status = err instanceof ProviderError ? err.status : undefined;
  if (backend.key === 'pollinations') {
    if (status === 402 || status === 429) return 32_000;
    if (status === 401 || status === 403) return 300_000;
    return 15_000;
  }
  if (backend.key === 'kilo') {
    if (status === 429) return 120_000;
    if (status === 401 || status === 403) return 300_000;
    return 20_000;
  }
  if (backend.key === 'ovh') {
    if (status === 429) return 65_000;
    if (status === 400 || status === 401 || status === 403) return 120_000;
    return 30_000;
  }
  return 20_000;
}

function markCooldown(backend: FreeBackend, err: unknown): void {
  const status = err instanceof ProviderError ? err.status : undefined;
  // A 400 is a request problem, not a reason to rest the backend.
  if (status === 400) return;
  cooldowns()[backend.key] = Date.now() + cooldownFor(backend, err);
}

function clearCooldown(key: string): void {
  delete cooldowns()[key];
}

/** Ready backends first (in normal order), then cooling ones ordered by soonest return. */
function backendsFor(model: string): FreeBackend[] {
  const wanted = (model || '').trim();
  if (wanted && wanted !== FREE_AI_DEFAULT_MODEL) {
    const exact = BACKENDS.find((b) => b.model === wanted);
    if (exact) return [exact];
  }
  const now = Date.now();
  const order = new Map(BACKENDS.map((b, i) => [b.key, i]));
  return [...BACKENDS].sort((a, b) => {
    const ra = Math.max(0, (cooldowns()[a.key] ?? 0) - now);
    const rb = Math.max(0, (cooldowns()[b.key] ?? 0) - now);
    if (ra === 0 && rb === 0) return (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0);
    if (ra === 0) return -1;
    if (rb === 0) return 1;
    return ra - rb;
  });
}

function innerConfig(backend: FreeBackend): ProviderConfig {
  // "custom" uses the OpenAI-compatible adapter without OpenAI-only request fields.
  return { id: 'free', kind: 'custom', label: `Free AI · ${backend.key}`, baseUrl: backend.baseUrl, apiKey: null };
}

function freeError(lastErr: unknown): ProviderError {
  const status = lastErr instanceof ProviderError ? lastErr.status : undefined;
  const detail = lastErr instanceof Error ? lastErr.message : '';
  const clean = detail
    .replace(/^the custom endpoint /i, 'the free endpoint ')
    .replace(/^the provider /i, 'the free endpoint ')
    .slice(0, 240);
  const message = clean
    ? `Free AI could not complete the request. ${clean}`
    : 'Free AI is busy right now. Try again in a minute, or connect your own AI key for steady speed.';
  return new ProviderError('free', message, { status, retryable: true });
}

async function runChat(
  _cfg: ProviderConfig,
  req: ChatRequest,
  stream: boolean,
  onEvent?: StreamSink
): Promise<ChatResult> {
  const list = backendsFor(req.model);
  let lastErr: unknown = null;
  for (const backend of list) {
    if (req.signal?.aborted) throw req.signal.reason ?? new Error('Request aborted');
    let emitted = false;
    try {
      const cfg = innerConfig(backend);
      const innerReq: ChatRequest = { ...req, model: backend.model };
      const sink: StreamSink | undefined = stream
        ? async (ev) => {
            if (ev.type === 'text' || ev.type === 'tool') emitted = true;
            await onEvent?.(ev);
          }
        : undefined;
      const res = stream
        ? await openAiCompatAdapter.streamChat(cfg, innerReq, sink!)
        : await openAiCompatAdapter.chat(cfg, innerReq);
      clearCooldown(backend.key);
      return res;
    } catch (err) {
      lastErr = err;
      if (req.signal?.aborted) throw err;
      if (stream && emitted) throw freeError(err);
      markCooldown(backend, err);
    }
  }
  throw freeError(lastErr);
}

async function listModels(_cfg: ProviderConfig): Promise<ModelInfo[]> {
  let reachable = false;
  let lastErr: unknown = null;
  for (const backend of backendsFor(FREE_AI_DEFAULT_MODEL)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('timeout')), 25_000);
    try {
      await openAiCompatAdapter.chat(innerConfig(backend), {
        model: backend.model,
        messages: [{ role: 'user', content: 'Reply with OK' }],
        temperature: 0,
        maxTokens: 16,
        signal: controller.signal,
      });
      reachable = true;
      clearCooldown(backend.key);
      break;
    } catch (err) {
      lastErr = err;
      markCooldown(backend, err);
    } finally {
      clearTimeout(timer);
    }
  }
  if (!reachable) {
    const detail = lastErr instanceof Error ? lastErr.message.slice(0, 180) : '';
    throw new ProviderError('free', `Free AI is not reachable right now.${detail ? ` ${detail}` : ''}`, { retryable: true });
  }
  return FREE_AI_MODELS.map((m) => ({ id: m.id, label: m.label, methods: ['chat'] }));
}

export const freeAdapter: ProviderAdapter = {
  kind: 'free',
  listModels,
  chat: (cfg, req) => runChat(cfg, req, false),
  streamChat: (cfg, req, onEvent) => runChat(cfg, req, true, onEvent),
  async embed() {
    throw new ProviderError(
      'free',
      'Free AI does not include embeddings. Choose keyword search, or add OpenAI, Gemini or Ollama for semantic memory.'
    );
  },
};
