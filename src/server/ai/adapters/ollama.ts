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
  newCallId,
  providerFetch,
  readNdjson,
  trimBase,
  tryParseJson,
} from './util';

const DEFAULT_BASE = 'http://localhost:11434';

function base(cfg: ProviderConfig): string {
  return trimBase(cfg.baseUrl, DEFAULT_BASE);
}

function headers(cfg: ProviderConfig): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (cfg.apiKey) h.authorization = `Bearer ${cfg.apiKey}`;
  return h;
}

function safeObj(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function toOllamaMessages(messages: ChatMessage[]): any[] {
  return messages.map((m) => {
    if (m.role === 'assistant') {
      const msg: any = { role: 'assistant', content: m.content || '' };
      if (m.toolCalls?.length) {
        msg.tool_calls = m.toolCalls.map((tc) => ({ function: { name: tc.name, arguments: safeObj(tc.arguments) } }));
      }
      return msg;
    }
    if (m.role === 'tool') {
      return { role: 'tool', content: m.content || '', tool_name: m.name };
    }
    return { role: m.role, content: m.content };
  });
}

function buildBody(req: ChatRequest, stream: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: req.model,
    messages: toOllamaMessages(req.messages),
    stream,
  };
  if (req.tools?.length) {
    body.tools = req.tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
  }
  const options: Record<string, unknown> = {};
  if (typeof req.temperature === 'number') options.temperature = req.temperature;
  if (req.json) body.format = 'json';
  if (Object.keys(options).length) body.options = options;
  return body;
}

function parseToolCalls(raw: any): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((tc, i) => {
      const name = tc?.function?.name || tc?.name || '';
      let args = tc?.function?.arguments ?? tc?.arguments ?? {};
      if (typeof args === 'string') {
        try {
          args = JSON.parse(args);
        } catch {
          args = {};
        }
      }
      return { id: newCallId(`ol${i}`), name, arguments: JSON.stringify(args ?? {}) };
    })
    .filter((t) => t.name);
}

async function listModels(cfg: ProviderConfig): Promise<ModelInfo[]> {
  const res = await providerFetch(`${base(cfg)}/api/tags`, { headers: headers(cfg) }, { timeoutMs: 20_000 });
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());
  const data = tryParseJson<any>(await res.text());
  const arr: any[] = Array.isArray(data?.models) ? data.models : [];
  return sortModelInfos(
    arr
      .map((m) => ({ id: String(m.name || m.model || ''), label: m.details?.parameter_size ? `${m.name} (${m.details.parameter_size})` : undefined }))
      .filter((m) => m.id),
    'ollama'
  );
}

async function doChat(cfg: ProviderConfig, req: ChatRequest, stream: boolean, onEvent?: StreamSink): Promise<ChatResult> {
  const res = await providerFetch(
    `${base(cfg)}/api/chat`,
    { method: 'POST', headers: headers(cfg), body: JSON.stringify(buildBody(req, stream)) },
    { timeoutMs: stream ? 300_000 : 180_000, signal: req.signal }
  );
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());

  if (!stream) {
    const data = tryParseJson<any>(await res.text());
    if (!data || data.error) throw new ProviderError(cfg.kind, `Ollama returned an error: ${typeof data?.error === 'string' ? data.error : 'unknown error'}`);
    const text = data.message?.content ?? '';
    const toolCalls = parseToolCalls(data.message?.tool_calls);
    return {
      text,
      toolCalls,
      usage: {
        inputTokens: data.prompt_eval_count ?? estimateTokens(JSON.stringify(req.messages)),
        outputTokens: data.eval_count ?? estimateTokens(text + JSON.stringify(toolCalls)),
        estimated: data.prompt_eval_count == null,
      },
      finishReason: data.done_reason,
    };
  }

  let text = '';
  let toolCalls: ToolCall[] = [];
  let inputTokens: number | undefined;
  let outputTokens: number | undefined;
  let finishReason: string | undefined;
  await readNdjson(res, (obj) => {
    if (obj.error) throw new ProviderError(cfg.kind, `Ollama returned an error: ${obj.error}`);
    const piece = obj.message?.content;
    if (typeof piece === 'string' && piece) {
      text += piece;
      void onEvent?.({ type: 'text', delta: piece });
    }
    if (Array.isArray(obj.message?.tool_calls) && obj.message.tool_calls.length) {
      toolCalls = parseToolCalls(obj.message.tool_calls);
      // Do not await inside the NDJSON reader; notify after the stream completes.
    }
    if (typeof obj.prompt_eval_count === 'number') inputTokens = obj.prompt_eval_count;
    if (typeof obj.eval_count === 'number') outputTokens = obj.eval_count;
    if (obj.done) finishReason = obj.done_reason;
  });
  for (const tc of toolCalls) await onEvent?.({ type: 'tool', name: tc.name });
  const usage = {
    inputTokens: inputTokens ?? estimateTokens(JSON.stringify(req.messages)),
    outputTokens: outputTokens ?? estimateTokens(text + JSON.stringify(toolCalls)),
    estimated: inputTokens == null || outputTokens == null,
  };
  await onEvent?.({ type: 'usage', usage });
  return { text, toolCalls, usage, finishReason };
}

async function embed(cfg: ProviderConfig, model: string, input: string[]): Promise<number[][]> {
  const res = await providerFetch(
    `${base(cfg)}/api/embed`,
    { method: 'POST', headers: headers(cfg), body: JSON.stringify({ model, input }) },
    { timeoutMs: 120_000 }
  );
  if (res.status === 404) {
    // Older Ollama versions only expose /api/embeddings (single prompt).
    const out: number[][] = [];
    for (const prompt of input) {
      const r = await providerFetch(
        `${base(cfg)}/api/embeddings`,
        { method: 'POST', headers: headers(cfg), body: JSON.stringify({ model, prompt }) },
        { timeoutMs: 120_000 }
      );
      if (!r.ok) throw httpProviderError(cfg.kind, r.status, await r.text());
      const d = tryParseJson<any>(await r.text());
      if (!Array.isArray(d?.embedding)) throw new ProviderError(cfg.kind, 'Ollama did not return an embedding.');
      out.push(d.embedding as number[]);
    }
    return out;
  }
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());
  const data = tryParseJson<any>(await res.text());
  if (!Array.isArray(data?.embeddings)) throw new ProviderError(cfg.kind, 'Ollama did not return embeddings.');
  return data.embeddings as number[][];
}

export const ollamaAdapter: ProviderAdapter = {
  kind: 'ollama',
  listModels,
  chat: (cfg, req) => doChat(cfg, req, false),
  streamChat: (cfg, req, onEvent) => doChat(cfg, req, true, onEvent),
  embed,
};
