import { sortModelInfos } from '@/lib/model-choice';
import {
  ProviderError,
  type ChatMessage,
  type ChatRequest,
  type ChatResult,
  type ModelInfo,
  type ProviderAdapter,
  type ProviderConfig,
  type StreamSink,
  type ToolCall,
} from '../types';
import {
  estimateTokens,
  httpProviderError,
  loadToolAccumulator,
  providerFetch,
  readSse,
  trimBase,
  tryParseJson,
} from './util';

const DEFAULT_BASE = 'https://api.openai.com/v1';

function base(cfg: ProviderConfig): string {
  return trimBase(cfg.baseUrl, DEFAULT_BASE);
}

function headers(cfg: ProviderConfig): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (cfg.apiKey) h.authorization = `Bearer ${cfg.apiKey}`;
  return h;
}

function toOpenAiMessages(messages: ChatMessage[]): any[] {
  return messages.map((m) => {
    if (m.role === 'assistant') {
      const msg: any = { role: 'assistant', content: m.content || null };
      if (m.toolCalls?.length) {
        msg.tool_calls = m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: tc.arguments || '{}' },
        }));
      }
      return msg;
    }
    if (m.role === 'tool') {
      return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
    }
    return { role: m.role, content: m.content };
  });
}

function buildBody(cfg: ProviderConfig, req: ChatRequest, stream: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: req.model,
    messages: toOpenAiMessages(req.messages),
  };
  if (req.tools?.length) {
    body.tools = req.tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    body.tool_choice = 'auto';
  }
  if (typeof req.temperature === 'number') body.temperature = req.temperature;
  if (req.json) body.response_format = { type: 'json_object' };
  if (stream) {
    body.stream = true;
    if (cfg.kind === 'openai') body.stream_options = { include_usage: true };
  }
  return body;
}

function contentToText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : ''))
      .join('');
  }
  return '';
}

async function listModels(cfg: ProviderConfig): Promise<ModelInfo[]> {
  const res = await providerFetch(`${base(cfg)}/models`, { headers: headers(cfg) }, { timeoutMs: 30_000 });
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());
  const data = tryParseJson<any>(await res.text());
  const arr: any[] = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : Array.isArray(data) ? data : [];
  const out: ModelInfo[] = [];
  for (const item of arr) {
    const id = typeof item === 'string' ? item : item?.id || item?.name || item?.model;
    if (!id || typeof id !== 'string') continue;
    out.push({ id: id.replace(/^models\//, ''), label: typeof item?.name === 'string' && item.name !== id ? item.name : undefined });
  }
  return sortModelInfos(out, cfg.kind);
}

async function doChat(cfg: ProviderConfig, req: ChatRequest, stream: boolean, onEvent?: StreamSink): Promise<ChatResult> {
  const post = async (body: Record<string, unknown>) => {
    const res = await providerFetch(
      `${base(cfg)}/chat/completions`,
      { method: 'POST', headers: headers(cfg), body: JSON.stringify(body) },
      { timeoutMs: stream ? 300_000 : 180_000, signal: req.signal }
    );
    return res;
  };
  let res = await post(buildBody(cfg, req, stream));
  // Some OpenAI-compatible servers reject stream_options; retry without it once.
  if (!res.ok && stream && cfg.kind === 'custom') {
    const text = await res.text();
    if (res.status === 400 && /stream_options|include_usage/i.test(text)) {
      const body = buildBody(cfg, req, stream);
      delete body.stream_options;
      res = await post(body);
    } else {
      throw httpProviderError(cfg.kind, res.status, text);
    }
  }
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());

  if (!stream) {
    const data = tryParseJson<any>(await res.text());
    if (!data || data.error) throw new ProviderError(cfg.kind, `The provider returned an error: ${data?.error?.message ?? 'unknown error'}`);
    const choice = data.choices?.[0];
    if (!choice) throw new ProviderError(cfg.kind, 'The model returned no choices.');
    const msg = choice.message ?? {};
    const toolCalls: ToolCall[] = Array.isArray(msg.tool_calls)
      ? msg.tool_calls.map((tc: any, i: number) => ({
          id: tc.id || `call_${Date.now()}_${i}`,
          name: tc.function?.name || tc.name || '',
          arguments: typeof tc.function?.arguments === 'string' ? tc.function.arguments : JSON.stringify(tc.function?.arguments ?? tc.arguments ?? {}),
        }))
      : [];
    const text = contentToText(msg.content);
    const usageIn = data.usage?.prompt_tokens;
    const usageOut = data.usage?.completion_tokens;
    const estimated = typeof usageIn !== 'number' || typeof usageOut !== 'number';
    return {
      text,
      toolCalls: toolCalls.filter((t) => t.name),
      usage: {
        inputTokens: typeof usageIn === 'number' ? usageIn : estimateTokens(JSON.stringify(req.messages)),
        outputTokens: typeof usageOut === 'number' ? usageOut : estimateTokens(text + JSON.stringify(toolCalls)),
        estimated,
      },
      finishReason: choice.finish_reason,
    };
  }

  // Streaming
  let text = '';
  let finishReason: string | undefined;
  let usageIn: number | undefined;
  let usageOut: number | undefined;
  const acc = loadToolAccumulator();
  const notified = new Set<string>();

  await readSse(res, async (payload) => {
    const data = tryParseJson<any>(payload);
    if (!data) return;
    if (data.error) throw new ProviderError(cfg.kind, data.error.message || 'The provider returned an error.');
    if (data.usage) {
      if (typeof data.usage.prompt_tokens === 'number') usageIn = data.usage.prompt_tokens;
      if (typeof data.usage.completion_tokens === 'number') usageOut = data.usage.completion_tokens;
    }
    const choice = data.choices?.[0];
    if (!choice) return;
    const delta = choice.delta ?? {};
    const piece = contentToText(delta.content);
    if (piece) {
      text += piece;
      await onEvent?.({ type: 'text', delta: piece });
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const index = typeof tc.index === 'number' ? tc.index : 0;
        acc.add(index, {
          id: tc.id,
          name: tc.function?.name,
          argsDelta: typeof tc.function?.arguments === 'string' ? tc.function.arguments : '',
        });
        const nm = tc.function?.name;
        if (nm && !notified.has(nm)) {
          notified.add(nm);
          await onEvent?.({ type: 'tool', name: nm });
        }
      }
    }
    if (choice.finish_reason) finishReason = choice.finish_reason;
  });

  const toolCalls = acc.finish('call');
  // Notify about tools that arrived complete without deltas.
  for (const tc of toolCalls) {
    if (!notified.has(tc.name)) {
      notified.add(tc.name);
      await onEvent?.({ type: 'tool', name: tc.name });
    }
  }
  const estimated = typeof usageIn !== 'number' || typeof usageOut !== 'number';
  const usage = {
    inputTokens: usageIn ?? estimateTokens(JSON.stringify(req.messages)),
    outputTokens: usageOut ?? estimateTokens(text + JSON.stringify(toolCalls)),
    estimated,
  };
  await onEvent?.({ type: 'usage', usage });
  return { text, toolCalls, usage, finishReason };
}

async function embed(cfg: ProviderConfig, model: string, input: string[]): Promise<number[][]> {
  const res = await providerFetch(
    `${base(cfg)}/embeddings`,
    { method: 'POST', headers: headers(cfg), body: JSON.stringify({ model, input }) },
    { timeoutMs: 90_000 }
  );
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());
  const data = tryParseJson<any>(await res.text());
  if (!Array.isArray(data?.data)) {
    throw new ProviderError(cfg.kind, 'The endpoint did not return embeddings. This model or server may not support the embeddings API.');
  }
  const out: number[][] = new Array(input.length);
  for (const item of data.data) {
    const idx = typeof item.index === 'number' ? item.index : out.findIndex((v) => !v);
    if (Array.isArray(item.embedding)) out[idx >= 0 ? idx : 0] = item.embedding as number[];
  }
  if (out.some((v) => !Array.isArray(v))) throw new ProviderError(cfg.kind, 'The embeddings response was incomplete.');
  return out;
}

export const openAiCompatAdapter: ProviderAdapter = {
  kind: 'openai',
  listModels: (cfg) => listModels({ ...cfg, kind: cfg.kind ?? 'openai' }),
  chat: (cfg, req) => doChat({ ...cfg, kind: cfg.kind ?? 'openai' }, req, false),
  streamChat: (cfg, req, onEvent) => doChat({ ...cfg, kind: cfg.kind ?? 'openai' }, req, true, onEvent),
  embed: (cfg, model, input) => embed({ ...cfg, kind: cfg.kind ?? 'openai' }, model, input),
};
