import type { ZodTypeAny, z } from 'zod';
import { db, query, queryOne } from '../db';
import { decryptSecret } from '../crypto';
import { ApiError } from '../http';
import { getAdapter } from './adapters';
import { estimateCostUsd } from './pricing';
import {
  ProviderError,
  type ChatRequest,
  type ChatResult,
  type ModelInfo,
  type ProviderAdapter,
  type ProviderConfig,
  type StreamEvent,
  type StreamSink,
  type Usage,
} from './types';
import type { ModelRoleKey, ProviderKind, UsageSummary, WorkspaceSettings } from '@/lib/types';

export class AiNotConfiguredError extends ApiError {
  constructor(message: string, details?: unknown) {
    super(412, message, 'ai_not_configured', details);
  }
}
export class AiLimitError extends ApiError {
  constructor(message: string) {
    super(402, message, 'spending_limit');
  }
}

export interface ProviderRow {
  id: string;
  workspace_id: string;
  kind: ProviderKind;
  label: string;
  base_url: string | null;
  api_key_enc: string | null;
  api_key_hint: string | null;
  status: string;
  last_error: string | null;
  last_tested_at: string | null;
  created_by: string | null;
  created_at: string;
}

export function configFromRow(row: Pick<ProviderRow, 'id' | 'kind' | 'label' | 'base_url' | 'api_key_enc'>): ProviderConfig {
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    baseUrl: row.base_url,
    apiKey: decryptSecret(row.api_key_enc),
  };
}

export interface ResolvedModel {
  providerId: string;
  providerKind: ProviderKind;
  providerLabel: string;
  model: string;
  config: ProviderConfig;
}

export interface ResolvedRoute {
  role: ModelRoleKey;
  primary: ResolvedModel;
  fallback: ResolvedModel | null;
}

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof ProviderError) return new ApiError(502, err.message, 'ai_provider_error', { retryable: err.retryable });
  const msg = err instanceof Error ? err.message : 'The AI provider request failed.';
  return new ApiError(502, `The AI request failed: ${msg}`, 'ai_provider_error');
}

/**
 * Resolve the provider + model for a task role, with optional fallback.
 * Returns null when `optional` is set and nothing is configured.
 */
export async function resolveRouteForRole(
  workspaceId: string,
  role: ModelRoleKey,
  opts: { optional?: boolean } = {}
): Promise<ResolvedRoute | null> {
  const rows = await query<{
    role: string;
    provider_id: string | null;
    model_id: string | null;
    fallback_provider_id: string | null;
    fallback_model_id: string | null;
  }>(`SELECT role, provider_id, model_id, fallback_provider_id, fallback_model_id FROM model_routes WHERE workspace_id = $1`, [workspaceId]);
  const byRole = new Map(rows.map((r) => [r.role, r]));
  const providerRows = await query<ProviderRow>(`SELECT * FROM providers WHERE workspace_id = $1`, [workspaceId]);
  const providers = new Map(providerRows.map((p) => [p.id, p]));

  const make = (providerId: string | null | undefined, modelId: string | null | undefined): ResolvedModel | null => {
    if (!providerId || !modelId) return null;
    const p = providers.get(providerId);
    if (!p) return null;
    return {
      providerId: p.id,
      providerKind: p.kind,
      providerLabel: p.label,
      model: modelId,
      config: configFromRow(p),
    };
  };

  const pickRole = role === 'embeddings' ? 'embeddings' : byRole.has(role) && byRole.get(role)?.provider_id ? role : 'brain';
  const route = byRole.get(pickRole);

  let primary = make(route?.provider_id, route?.model_id);
  let fallback = make(route?.fallback_provider_id, route?.fallback_model_id);

  // If the role has no route but a brain route exists, use the brain route as primary for text roles.
  if (!primary && role !== 'embeddings' && pickRole !== 'brain') {
    const brain = byRole.get('brain');
    primary = make(brain?.provider_id, brain?.model_id);
    fallback = fallback ?? make(brain?.fallback_provider_id, brain?.fallback_model_id);
  }

  if (!primary) {
    if (opts.optional) return null;
    if (role === 'embeddings') {
      throw new AiNotConfiguredError(
        'No embeddings model is configured. Add one under Settings → AI Connections to enable semantic search.'
      );
    }
    throw new AiNotConfiguredError(
      'No AI provider is connected yet. Open Settings → AI Connections to connect OpenAI, Anthropic, Gemini, Ollama or a custom endpoint.'
    );
  }
  return { role, primary, fallback };
}

export async function assertWithinLimit(workspaceId: string): Promise<void> {
  const ws = await queryOne<{ settings: WorkspaceSettings }>(`SELECT settings FROM workspaces WHERE id = $1`, [workspaceId]);
  const limit = Number(ws?.settings?.spending_limit_usd ?? 0);
  if (!Number.isFinite(limit) || limit <= 0) return;
  const row = await queryOne<{ spend: number }>(
    `SELECT COALESCE(SUM(cost_usd), 0)::float8 AS spend FROM usage_events
     WHERE workspace_id = $1 AND created_at >= date_trunc('month', now())`,
    [workspaceId]
  );
  const spend = Number(row?.spend ?? 0);
  if (spend >= limit) {
    throw new AiLimitError(
      `The monthly AI spending limit of $${limit.toFixed(2)} is reached (estimated spend: $${spend.toFixed(2)}). Raise the limit in Settings → AI Connections or wait for the next month.`
    );
  }
}

export async function recordUsage(args: {
  workspaceId: string;
  providerId: string | null;
  model: string;
  role: string;
  usage: Usage;
  source?: string;
}): Promise<number> {
  const { cost } = estimateCostUsd(args.model, args.usage.inputTokens, args.usage.outputTokens);
  const d = await db();
  await d.query(
    `INSERT INTO usage_events (workspace_id, provider_id, model, role, input_tokens, output_tokens, cost_usd, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [args.workspaceId, args.providerId, args.model, args.role, args.usage.inputTokens, args.usage.outputTokens, cost, args.source ?? null]
  );
  return cost;
}

export interface RoleChatResult extends ChatResult {
  providerId: string;
  model: string;
  providerLabel: string;
  usedFallback: boolean;
  costUsd: number;
}

export async function chatRole(
  workspaceId: string,
  role: ModelRoleKey,
  req: Omit<ChatRequest, 'model'>,
  opts: { source?: string; optional?: boolean } = {}
): Promise<RoleChatResult> {
  const route = await resolveRouteForRole(workspaceId, role, { optional: opts.optional });
  if (!route) throw new AiNotConfiguredError('No AI provider is configured.');
  await assertWithinLimit(workspaceId);
  const candidates: { m: ResolvedModel; fb: boolean }[] = [
    { m: route.primary, fb: false },
    ...(route.fallback ? [{ m: route.fallback, fb: true }] : []),
  ];
  let lastErr: unknown = null;
  for (const c of candidates) {
    try {
      const adapter = getAdapter(c.m.providerKind);
      const res = await adapter.chat(c.m.config, { ...req, model: c.m.model });
      const costUsd = await recordUsage({
        workspaceId,
        providerId: c.m.providerId,
        model: c.m.model,
        role,
        usage: res.usage,
        source: opts.source,
      });
      return {
        ...res,
        providerId: c.m.providerId,
        providerLabel: c.m.providerLabel,
        model: c.m.model,
        usedFallback: c.fb,
        costUsd,
      };
    } catch (err) {
      lastErr = err;
    }
  }
  throw toApiError(lastErr);
}

export async function streamRole(
  workspaceId: string,
  role: ModelRoleKey,
  req: Omit<ChatRequest, 'model'>,
  onEvent: StreamSink,
  opts: { source?: string } = {}
): Promise<RoleChatResult> {
  const route = await resolveRouteForRole(workspaceId, role);
  if (!route) throw new AiNotConfiguredError('No AI provider is configured.');
  await assertWithinLimit(workspaceId);
  const candidates: { m: ResolvedModel; fb: boolean }[] = [
    { m: route.primary, fb: false },
    ...(route.fallback ? [{ m: route.fallback, fb: true }] : []),
  ];
  let lastErr: unknown = null;
  for (const c of candidates) {
    let emitted = false;
    try {
      const adapter = getAdapter(c.m.providerKind);
      const res = await adapter.streamChat(c.m.config, { ...req, model: c.m.model }, async (ev) => {
        if (ev.type === 'text' || ev.type === 'tool') emitted = true;
        await onEvent(ev);
      });
      const costUsd = await recordUsage({
        workspaceId,
        providerId: c.m.providerId,
        model: c.m.model,
        role,
        usage: res.usage,
        source: opts.source,
      });
      return {
        ...res,
        providerId: c.m.providerId,
        providerLabel: c.m.providerLabel,
        model: c.m.model,
        usedFallback: c.fb,
        costUsd,
      };
    } catch (err) {
      lastErr = err;
      if (emitted) throw toApiError(err);
    }
  }
  throw toApiError(lastErr);
}

export function parseJsonLoose(text: string): unknown {
  let t = (text ?? '').trim();
  if (!t) return null;
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch {
    /* continue */
  }
  const firstBrace = t.indexOf('{');
  const firstBracket = t.indexOf('[');
  let start = -1;
  let end = -1;
  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    start = firstBrace;
    end = t.lastIndexOf('}');
  } else if (firstBracket !== -1) {
    start = firstBracket;
    end = t.lastIndexOf(']');
  }
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(t.slice(start, end + 1));
    } catch {
      /* continue */
    }
  }
  return null;
}

/** Ask a model for structured JSON and validate it. Retries once on invalid output. */
export async function completeJson<S extends ZodTypeAny>(
  workspaceId: string,
  role: ModelRoleKey,
  args: { system: string; user: string; schema: S; source?: string; temperature?: number; maxTokens?: number }
): Promise<{ data: z.infer<S>; model: string; providerId: string; costUsd: number }> {
  const baseMessages = [
    { role: 'system' as const, content: args.system },
    { role: 'user' as const, content: args.user },
  ];
  const first = await chatRole(workspaceId, role, {
    messages: baseMessages,
    json: true,
    temperature: args.temperature ?? 0.2,
    maxTokens: args.maxTokens,
  }, { source: args.source });
  let parsed = parseJsonLoose(first.text);
  let checked = args.schema.safeParse(parsed);
  let cost = first.costUsd;
  let model = first.model;
  if (!checked.success) {
    const retry = await chatRole(workspaceId, role, {
      messages: [
        ...baseMessages,
        { role: 'assistant' as const, content: first.text.slice(0, 2000) || '{}' },
        {
          role: 'user' as const,
          content:
            'Your previous reply did not match the required JSON structure. Reply again with ONLY one valid JSON object that follows the required structure exactly. Do not add comments or markdown.',
        },
      ],
      json: true,
      temperature: 0,
    }, { source: args.source });
    cost += retry.costUsd;
    model = retry.model;
    parsed = parseJsonLoose(retry.text);
    checked = args.schema.safeParse(parsed);
  }
  if (!checked.success) {
    throw new ApiError(
      502,
      'The AI model returned a response that could not be read as structured data. Try again, or choose a stronger model for this task in Settings → AI Connections.',
      'ai_bad_output'
    );
  }
  return { data: checked.data, model, providerId: first.providerId, costUsd: cost };
}

export interface EmbedResult {
  vectors: number[][];
  model: string;
  providerId: string;
}

/** Generate embeddings for texts. Returns null when embeddings are not configured or fail. */
export async function embedTexts(workspaceId: string, texts: string[], source = 'embeddings'): Promise<EmbedResult | null> {
  if (!texts.length) return { vectors: [], model: '', providerId: '' };
  const route = await resolveRouteForRole(workspaceId, 'embeddings', { optional: true });
  if (!route) return null;
  try {
    const adapter = getAdapter(route.primary.providerKind);
    const vectors: number[][] = [];
    const batchSize = 64;
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize).map((t) => (t || ' ').slice(0, 24000));
      const res = await adapter.embed(route.primary.config, route.primary.model, batch);
      if (!Array.isArray(res) || res.length !== batch.length) throw new Error('The embeddings response was incomplete.');
      vectors.push(...res);
    }
    const inputTokens = Math.ceil(texts.reduce((n, t) => n + t.length, 0) / 4);
    await recordUsage({
      workspaceId,
      providerId: route.primary.providerId,
      model: route.primary.model,
      role: 'embeddings',
      usage: { inputTokens, outputTokens: 0, estimated: true },
      source,
    });
    return { vectors, model: route.primary.model, providerId: route.primary.providerId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[embeddings] generation failed, falling back to keyword search:', msg.slice(0, 200));
    return null;
  }
}

export async function embeddingStatus(workspaceId: string): Promise<{ configured: boolean; model?: string; providerLabel?: string }> {
  const route = await resolveRouteForRole(workspaceId, 'embeddings', { optional: true });
  if (!route) return { configured: false };
  return { configured: true, model: route.primary.model, providerLabel: route.primary.providerLabel };
}

export function vectorLiteral(vec: number[]): string {
  return `[${vec.map((v) => (Number.isFinite(v) ? Number(v.toFixed(6)) : 0)).join(',')}]`;
}

export async function testProviderConnection(input: {
  kind: ProviderKind;
  baseUrl?: string | null;
  apiKey?: string | null;
}): Promise<ModelInfo[]> {
  const kind = input.kind;
  const apiKey = (input.apiKey ?? '').trim();
  const baseUrl = (input.baseUrl ?? '').trim().replace(/\/+$/, '');
  if (kind !== 'ollama' && !apiKey) {
    throw new ApiError(422, 'Enter the API key first.', 'missing_key');
  }
  if ((kind === 'custom' || kind === 'ollama') && !baseUrl) {
    throw new ApiError(422, 'Enter the base URL of your endpoint first.', 'missing_base_url');
  }
  if (baseUrl) {
    try {
      const u = new URL(baseUrl);
      if (!/^https?:$/.test(u.protocol)) throw new Error('bad protocol');
    } catch {
      throw new ApiError(422, 'The base URL must be a full http:// or https:// address.', 'bad_base_url');
    }
  }
  const adapter: ProviderAdapter = getAdapter(kind);
  const cfg: ProviderConfig = { id: 'test', kind, label: kind, baseUrl: baseUrl || null, apiKey: apiKey || null };
  try {
    const models = await adapter.listModels(cfg);
    if (!models.length) {
      throw new ApiError(
        422,
        'The connection works, but the endpoint returned no models. Load or install at least one model on the provider, then test again.',
        'no_models'
      );
    }
    return models;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof ProviderError) {
      let msg = err.message;
      if (err.message.includes('Could not reach the provider') && kind === 'ollama') {
        msg += ' If AVEL BRAIN runs in Docker, use http://host.docker.internal:11434 instead of localhost.';
      }
      throw new ApiError(502, msg, 'provider_error');
    }
    throw new ApiError(502, err instanceof Error ? err.message : 'Connection test failed.', 'provider_error');
  }
}

export async function usageSummary(workspaceId: string): Promise<UsageSummary> {
  const all = await queryOne<{ input_tokens: number; output_tokens: number; cost_usd: number; requests: number }>(
    `SELECT COALESCE(SUM(input_tokens),0)::int AS input_tokens, COALESCE(SUM(output_tokens),0)::int AS output_tokens,
            COALESCE(SUM(cost_usd),0)::float8 AS cost_usd, COUNT(*)::int AS requests
     FROM usage_events WHERE workspace_id = $1`,
    [workspaceId]
  );
  const month = await queryOne<{ cost_usd: number; requests: number }>(
    `SELECT COALESCE(SUM(cost_usd),0)::float8 AS cost_usd, COUNT(*)::int AS requests
     FROM usage_events WHERE workspace_id = $1 AND created_at >= date_trunc('month', now())`,
    [workspaceId]
  );
  const ws = await queryOne<{ settings: WorkspaceSettings }>(`SELECT settings FROM workspaces WHERE id = $1`, [workspaceId]);
  const limit = ws?.settings?.spending_limit_usd;
  return {
    input_tokens: all?.input_tokens ?? 0,
    output_tokens: all?.output_tokens ?? 0,
    cost_usd: Number(all?.cost_usd ?? 0),
    requests: all?.requests ?? 0,
    month_cost_usd: Number(month?.cost_usd ?? 0),
    month_requests: month?.requests ?? 0,
    limit_usd: limit != null && Number(limit) > 0 ? Number(limit) : null,
  };
}

export type { StreamEvent };
