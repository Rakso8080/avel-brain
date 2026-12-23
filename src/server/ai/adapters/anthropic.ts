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
  readSse,
  trimBase,
  tryParseJson,
} from './util';

const DEFAULT_BASE = 'https://api.anthropic.com/v1';

function base(cfg: ProviderConfig): string {
  return trimBase(cfg.baseUrl, DEFAULT_BASE);
}

function headers(cfg: ProviderConfig): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-api-key': cfg.apiKey || '',
    'anthropic-version': '2023-06-01',
  };
}

function safeObj(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function toAnthropic(messages: ChatMessage[]): { system: string; messages: { role: 'user' | 'assistant'; content: any[] }[] } {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const out: { role: 'user' | 'assistant'; content: any[] }[] = [];
  const push = (role: 'user' | 'assistant', blocks: any[]) => {
    if (!blocks.length) return;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else out.push({ role, content: [...blocks] });
  };
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'user') {
      push('user', [{ type: 'text', text: m.content || ' ' }]);
    } else if (m.role === 'assistant') {
      const blocks: any[] = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const tc of m.toolCalls ?? []) {
        blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: safeObj(tc.arguments) });
      }
      if (!blocks.length) blocks.push({ type: 'text', text: ' ' });
      push('assistant', blocks);
    } else if (m.role === 'tool') {
      push('user', [{ type: 'tool_result', tool_use_id: m.toolCallId || '', content: m.content || '(no result)' }]);
    }
  }
  // The API expects the first message to use the user role.
  if (out.length && out[0].role === 'assistant') {
    out.unshift({ role: 'user', content: [{ type: 'text', text: '(continue)' }] });
  }
  return { system, messages: out };
}

function maxTokensFor(model: string, requested?: number): number {
  const modern = /sonnet-4|opus-4|haiku-4|3[.-]7|3[.-]5-sonnet|sonnet-4-5|4-5|4-6/i.test(model);
  const cap = modern ? 8192 : 4096;
  return Math.max(256, Math.min(requested ?? cap, cap));
}

async function listModels(cfg: ProviderConfig): Promise<ModelInfo[]> {
  const res = await providerFetch(`${base(cfg)}/models?limit=1000`, { headers: headers(cfg) }, { timeoutMs: 30_000 });
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());
  const data = tryParseJson<any>(await res.text());
  const arr: any[] = Array.isArray(data?.data) ? data.data : [];
  return sortModelInfos(
    arr.map((m) => ({ id: String(m.id), label: typeof m.display_name === 'string' ? m.display_name : undefined })),
    'anthropic'
  );
}

function buildBody(req: ChatRequest, stream: boolean): Record<string, unknown> {
  const { system, messages } = toAnthropic(req.messages);
  const body: Record<string, unknown> = {
    model: req.model,
    max_tokens: maxTokensFor(req.model, req.maxTokens),
    messages,
  };
  if (system) body.system = req.json ? `${system}\n\nRespond with a single valid JSON object and nothing else.` : system;
  if (req.tools?.length) {
    body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  }
  if (typeof req.temperature === 'number') body.temperature = Math.min(1, Math.max(0, req.temperature));
  if (stream) body.stream = true;
  return body;
}

async function doChat(cfg: ProviderConfig, req: ChatRequest, stream: boolean, onEvent?: StreamSink): Promise<ChatResult> {
  const res = await providerFetch(
    `${base(cfg)}/messages`,
    { method: 'POST', headers: headers(cfg), body: JSON.stringify(buildBody(req, stream)) },
    { timeoutMs: stream ? 300_000 : 180_000, signal: req.signal }
  );
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());

  if (!stream) {
    const data = tryParseJson<any>(await res.text());
    if (!data || data.type === 'error') {
      throw new ProviderError(cfg.kind, `The provider returned an error: ${data?.error?.message ?? 'unknown error'}`);
    }
    let text = '';
    const toolCalls: ToolCall[] = [];
    for (const block of data.content ?? []) {
      if (block.type === 'text') text += block.text ?? '';
      else if (block.type === 'tool_use') {
        toolCalls.push({ id: block.id || newCallId('toolu'), name: block.name, arguments: JSON.stringify(block.input ?? {}) });
      }
    }
    return {
      text,
      toolCalls,
      usage: {
        inputTokens: data.usage?.input_tokens ?? estimateTokens(JSON.stringify(req.messages)),
        outputTokens: data.usage?.output_tokens ?? estimateTokens(text),
      },
      finishReason: data.stop_reason,
    };
  }

  let text = '';
  let inputTokens: number | undefined;
  let outputTokens: number | undefined;
  let stopReason: string | undefined;
  const toolBlocks = new Map<number, { id: string; name: string; args: string; initial: unknown }>();
  const notified = new Set<number>();

  await readSse(res, async (payload) => {
    const data = tryParseJson<any>(payload);
    if (!data) return;
    if (data.type === 'error') {
      throw new ProviderError(cfg.kind, data.error?.message || 'The provider returned an error.', {
        retryable: data.error?.type === 'overloaded_error' || data.error?.type === 'api_error',
      });
    }
    if (data.type === 'message_start') {
      inputTokens = data.message?.usage?.input_tokens ?? inputTokens;
      outputTokens = data.message?.usage?.output_tokens ?? outputTokens;
    } else if (data.type === 'content_block_start') {
      const cb = data.content_block;
      if (cb?.type === 'tool_use') {
        toolBlocks.set(data.index, { id: cb.id || newCallId('toolu'), name: cb.name, args: '', initial: cb.input });
        if (!notified.has(data.index)) {
          notified.add(data.index);
          await onEvent?.({ type: 'tool', name: cb.name });
        }
      } else if (cb?.type === 'text' && cb.text) {
        text += cb.text;
        await onEvent?.({ type: 'text', delta: cb.text });
      }
    } else if (data.type === 'content_block_delta') {
      const d = data.delta;
      if (d?.type === 'text_delta' && d.text) {
        text += d.text;
        await onEvent?.({ type: 'text', delta: d.text });
      } else if (d?.type === 'input_json_delta') {
        const cur = toolBlocks.get(data.index);
        if (cur) cur.args += d.partial_json ?? '';
      }
    } else if (data.type === 'message_delta') {
      if (data.usage?.output_tokens != null) outputTokens = data.usage.output_tokens;
      if (data.delta?.stop_reason) stopReason = data.delta.stop_reason;
    }
  });

  const toolCalls: ToolCall[] = [];
  for (const [, tb] of [...toolBlocks.entries()].sort((a, b) => a[0] - b[0])) {
    let args = tb.args;
    if (!args) {
      const init = tb.initial;
      args = init && typeof init === 'object' && Object.keys(init as object).length ? JSON.stringify(init) : '{}';
    }
    toolCalls.push({ id: tb.id, name: tb.name, arguments: args });
  }
  const usage = {
    inputTokens: inputTokens ?? estimateTokens(JSON.stringify(req.messages)),
    outputTokens: outputTokens ?? estimateTokens(text + JSON.stringify(toolCalls)),
    estimated: inputTokens == null || outputTokens == null,
  };
  await onEvent?.({ type: 'usage', usage });
  return { text, toolCalls, usage, finishReason: stopReason };
}

export const anthropicAdapter: ProviderAdapter = {
  kind: 'anthropic',
  listModels,
  chat: (cfg, req) => doChat(cfg, req, false),
  streamChat: (cfg, req, onEvent) => doChat(cfg, req, true, onEvent),
  async embed() {
    throw new ProviderError('anthropic', 'Anthropic does not provide an embeddings API. Select another provider for the Embeddings route (for example OpenAI, Gemini or Ollama).');
  },
};
