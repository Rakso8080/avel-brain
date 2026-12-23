/**
 * Shared model ranking used by the server (model lists, auto-heal, defaults) and
 * the UI (onboarding and settings selects). Lower scores are better.
 */

export interface ModelRef {
  id?: string;
  model_id?: string;
  label?: string | null;
  display_name?: string | null;
}

export function modelIdOf(m: ModelRef | null | undefined): string {
  return String(m?.model_id ?? m?.id ?? '');
}

const EMBEDDING_RE =
  /(?:^|[-_/.])(?:embed|embedding|embeddings)(?:[-_/.]|$)|text-embedding|nomic-embed|mxbai-embed|all-minilm|bge-|snowflake-arctic-embed/i;

const NON_CHAT_RE =
  /(?:^|[-_/.])(?:tts|speech|audio|transcribe|transcription|whisper|realtime|live|image|images|imagen|dall-?e|sora|veo|video|moderation|rerank|aqa|guard|safety|robotics)(?:[-_/.]|$)|computer-use|deep-research|search-preview|learnlm|nano-banana/i;

type KindKey = 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'custom' | 'free';

function normalizeKind(kind: string | undefined | null): KindKey {
  const k = String(kind || '').toLowerCase();
  if (k === 'openai' || k === 'anthropic' || k === 'gemini' || k === 'ollama' || k === 'free') return k;
  return 'custom';
}

const CHAT_PRIORITY: Record<KindKey, RegExp[]> = {
  free: [/^free-auto$/i, /^openai-fast$/i, /^kilo-auto\/free$/i, /^gpt-oss-120b$/i],
  gemini: [
    /^gemini-3\.5-flash-lite$/i,
    /^gemini-3\.8-flash$/i,
    /^gemini-4-hydrogen$/i,
    /^gemini-helium$/i,
    /^gemini-3\.6-flash$/i,
    /^gemini-3\.1-flash-lite$/i,
    /^gemini-3(?:\.\d+)?-flash-lite/i,
    /^gemini-3(?:\.\d+)?-flash/i,
    /^gemini-3/i,
    /^gemini-4/i,
  ],
  openai: [
    /^gpt-6-luna$/i,
    /^gpt-6(?!-)/i,
    /^gpt-5\.4-mini$/i,
    /^gpt-5\.4(?!-)/i,
    /^gpt-5\.1(?!-)/i,
    /^gpt-5-mini$/i,
    /^gpt-5-nano$/i,
    /^gpt-5(?!-)/i,
    /^gpt-4\.1-mini$/i,
    /^gpt-4\.1(?!-)/i,
    /^gpt-4o-mini$/i,
    /^gpt-4o(?!-)/i,
    /^o4-mini/i,
    /^o3-mini/i,
    /^gpt-4/i,
  ],
  anthropic: [
    /^claude-haiku-5[.-]5/i,
    /^claude-sonnet-5[.-]5/i,
    /^claude-opus-5[.-]5/i,
    /^claude-haiku-5/i,
    /^claude-sonnet-5/i,
    /^claude-opus-5/i,
    /^claude-haiku-4[.-]5/i,
    /^claude-sonnet-4[.-]5/i,
    /^claude-opus-4/i,
    /^claude-/i,
  ],
  ollama: [
    /^llama3\.3/i,
    /^llama3\.2/i,
    /^llama3\.1/i,
    /^qwen3/i,
    /^qwen2\.5/i,
    /^gpt-oss/i,
    /^deepseek/i,
    /^mistral/i,
    /^gemma/i,
    /^phi/i,
    /^command/i,
    /^glm/i,
    /^llama/i,
    /^qwen/i,
  ],
  custom: [
    /(?:^|\/)gpt-oss/i,
    /(?:^|\/)llama-?3/i,
    /(?:^|\/)qwen/i,
    /(?:^|\/)deepseek/i,
    /(?:^|\/)mistral/i,
    /(?:^|\/)gemini-3\.5-flash-lite/i,
    /(?:^|\/)gpt-4o-mini/i,
    /(?:^|\/)claude/i,
    /free/i,
  ],
};

const EMBEDDING_PRIORITY: Record<KindKey, RegExp[]> = {
  gemini: [/^gemini-embedding-2$/i, /^gemini-embedding-001$/i, /^text-embedding-004$/i, /^gemini-embedding/i],
  openai: [/^text-embedding-3-small$/i, /^text-embedding-3-large$/i, /^text-embedding-ada/i, /embedding/i],
  ollama: [/nomic-embed-text/i, /mxbai-embed-large/i, /bge-m3/i, /all-minilm/i, /embed/i],
  custom: [/embedding/i],
  anthropic: [],
  free: [],
};

export function isEmbeddingModel(id: string): boolean {
  return EMBEDDING_RE.test(String(id || ''));
}

export function isNonChatModel(id: string): boolean {
  return NON_CHAT_RE.test(String(id || ''));
}

/** Models that providers retired for new users and that should not be picked by default. */
export function isLegacyDefaultModel(id: string, kind?: string | null): boolean {
  const k = normalizeKind(kind);
  const name = String(id || '');
  if (k === 'gemini') return /^gemini-(?:1|2)(?:[.\-]|$)/i.test(name) || /^gemini-pro/i.test(name);
  if (k === 'openai') return /^gpt-3(?:\.5)?/i.test(name);
  if (k === 'anthropic') return /^claude-(?:2|3)/i.test(name);
  return false;
}

function priorityIndex(id: string, list: RegExp[]): number {
  for (let i = 0; i < list.length; i++) {
    if (list[i].test(id)) return i;
  }
  return 100;
}

export function modelScore(id: string, kind?: string | null): number {
  const name = String(id || '');
  if (!name) return 2000;
  const k = normalizeKind(kind);
  if (isEmbeddingModel(name)) return 900;
  if (isNonChatModel(name)) return 950;
  let score = priorityIndex(name, CHAT_PRIORITY[k]);
  if (/preview|experimental|\bexp\b|beta|alpha|canary|nightly/i.test(name)) score += 12;
  if (isLegacyDefaultModel(name, k)) score += 40;
  return score;
}

function embeddingScore(id: string, kind?: string | null): number {
  const k = normalizeKind(kind);
  return priorityIndex(String(id || ''), EMBEDDING_PRIORITY[k]);
}

export function sortModelsForUi<T extends ModelRef>(models: T[], kind?: string | null): T[] {
  return [...models].sort((a, b) => {
    const ai = modelIdOf(a);
    const bi = modelIdOf(b);
    return modelScore(ai, kind) - modelScore(bi, kind) || ai.localeCompare(bi);
  });
}

/** Sort adapter ModelInfo items ({ id, label }) by recommendation for this provider kind. */
export function sortModelInfos<T extends { id: string }>(models: T[], kind?: string | null): T[] {
  return [...models].sort((a, b) => modelScore(a.id, kind) - modelScore(b.id, kind) || a.id.localeCompare(b.id));
}

/** Models usable for a role, best first. Embeddings roles only show embedding models. */
export function filterModelsForRole<T extends ModelRef>(models: T[], kind: string | null | undefined, role: string): T[] {
  const list = Array.isArray(models) ? models : [];
  if (role === 'embeddings') {
    return list
      .filter((m) => isEmbeddingModel(modelIdOf(m)))
      .sort((a, b) => embeddingScore(modelIdOf(a), kind) - embeddingScore(modelIdOf(b), kind) || modelIdOf(a).localeCompare(modelIdOf(b)));
  }
  return sortModelsForUi(
    list.filter((m) => {
      const id = modelIdOf(m);
      return !!id && !isEmbeddingModel(id) && !isNonChatModel(id);
    }),
    kind
  );
}

/** Pick the recommended chat model, optionally skipping one model id. */
export function pickBestModel<T extends ModelRef>(models: T[], kind?: string | null, excludeId?: string): string {
  const list = filterModelsForRole(models, kind, 'brain');
  const pick = excludeId ? list.find((m) => modelIdOf(m) !== excludeId) : list[0];
  return pick ? modelIdOf(pick) : '';
}

/** Pick the recommended embedding model (empty string when the provider has none). */
export function pickBestEmbeddingModel<T extends ModelRef>(models: T[], kind?: string | null): string {
  const list = filterModelsForRole(models, kind, 'embeddings');
  return list[0] ? modelIdOf(list[0]) : '';
}
