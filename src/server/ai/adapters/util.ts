import type { ProviderKind } from '@/lib/types';
import { ProviderError, type StreamSink, type ToolCall } from '../types';

export function trimBase(url: string | null | undefined, fallback: string): string {
  return (url && url.trim() ? url.trim() : fallback).replace(/\/+$/, '');
}

const PROVIDER_NAMES: Record<ProviderKind, string> = {
  free: 'Free AI',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
  ollama: 'Ollama',
  custom: 'the custom endpoint',
};

export function providerName(kind: ProviderKind): string {
  return PROVIDER_NAMES[kind];
}

export function extractErrorMessage(body: string): string {
  const text = body.trim();
  if (!text) return '';
  try {
    const j = JSON.parse(text);
    const msg =
      j?.error?.message ||
      (typeof j?.error === 'string' ? j.error : null) ||
      j?.message ||
      j?.detail ||
      (Array.isArray(j) ? j[0]?.error?.message || j[0]?.message : null);
    if (typeof msg === 'string') return msg.slice(0, 400);
  } catch {
    /* not JSON */
  }
  // Avoid returning giant HTML error pages.
  return text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300);
}

export function httpProviderError(kind: ProviderKind, status: number, body: string): ProviderError {
  const name = providerName(kind);
  const detail = extractErrorMessage(body);
  const lower = detail.toLowerCase();
  let friendly: string;
  let retryable = false;
  if (status === 401 || status === 403) {
    friendly = `The API key was rejected by ${name}. Check that the key is correct and has the required permissions.`;
  } else if (status === 402 || lower.includes('insufficient_quota') || lower.includes('insufficient credits') || lower.includes('exceeded your current quota') || lower.includes('credit balance')) {
    friendly = `${name} reports insufficient credits or quota for this request. Add credits or raise your limit with the provider.`;
  } else if (status === 429) {
    friendly = `${name} rate-limited the request. Wait a moment and try again.`;
    retryable = true;
  } else if (status === 404) {
    friendly = `${name} could not find the requested resource or model. Check the model name and base URL.`;
  } else if (status === 400) {
    friendly = `${name} rejected the request: ${detail || 'bad request'}`;
  } else if (status >= 500) {
    friendly = `${name} had a server error (HTTP ${status}). Try again shortly.`;
    retryable = true;
  } else {
    friendly = `${name} returned HTTP ${status}${detail ? `: ${detail}` : ''}`;
  }
  if (detail && status !== 400 && !friendly.includes(detail) && status !== 401 && status !== 403) {
    friendly += ` (${detail})`;
  }
  return new ProviderError(kind, friendly, { status, retryable });
}

export interface FetchOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function providerFetch(url: string, init: RequestInit, opts: FetchOptions = {}): Promise<Response> {
  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
  const onAbort = () => controller.abort(opts.signal?.reason);
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort(opts.signal.reason);
    else opts.signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    const e = err as { message?: string; name?: string };
    if (opts.signal?.aborted) throw err;
    if (controller.signal.aborted || e?.name === 'TimeoutError' || e?.name === 'AbortError' || /timeout/i.test(e?.message ?? '')) {
      throw new ProviderError('custom', `The provider did not answer within ${Math.round(timeoutMs / 1000)} seconds. Check the base URL and network access.`, { retryable: true });
    }
    throw new ProviderError('custom', `Could not reach the provider at ${safeHost(url)}. Check the base URL and network access. (${e?.message ?? 'network error'})`, { retryable: true });
  } finally {
    clearTimeout(timer);
    if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
  }
}

export function safeHost(url: string): string {
  try {
    const u = new URL(url);
    return u.origin;
  } catch {
    return 'the configured URL';
  }
}

/** Parse a server-sent-events stream, calling onData for each complete event's data payload. */
export async function readSse(res: Response, onData: (data: string) => void | Promise<void>): Promise<void> {
  if (!res.body) throw new Error('The response has no stream body.');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const processBlock = async (block: string) => {
    const dataLines: string[] = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/\r$/, '');
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length) {
      const payload = dataLines.join('\n');
      if (payload && payload !== '[DONE]') await onData(payload);
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      await processBlock(block);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) await processBlock(buffer);
}

/** Read newline-delimited JSON (Ollama streaming). */
export async function readNdjson(res: Response, onLine: (obj: any) => void): Promise<void> {
  if (!res.body) throw new Error('The response has no stream body.');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const flush = (line: string) => {
    const t = line.trim();
    if (!t) return;
    try {
      onLine(JSON.parse(t));
    } catch {
      /* ignore malformed keep-alive lines */
    }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      flush(line);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) flush(buffer);
}

export function tryParseJson<T = any>(text: string): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function newCallId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadToolAccumulator() {
  const map = new Map<number, { id: string; name: string; args: string }>();
  return {
    add(index: number, part: { id?: string; name?: string; argsDelta?: string }) {
      const cur = map.get(index) ?? { id: '', name: '', args: '' };
      if (part.id) cur.id = part.id;
      if (part.name) cur.name = cur.name ? cur.name + part.name : part.name;
      if (part.argsDelta) cur.args += part.argsDelta;
      map.set(index, cur);
    },
    finish(prefix: string): ToolCall[] {
      return [...map.entries()]
        .sort((a, b) => a[0] - b[0])
        .filter(([, v]) => v.name)
        .map(([i, v]) => ({ id: v.id || newCallId(`${prefix}_${i}`), name: v.name, arguments: v.args || '{}' }));
    },
  };
}

export function emitToolStart(onEvent: StreamSink, name: string) {
  return onEvent({ type: 'tool', name });
}
