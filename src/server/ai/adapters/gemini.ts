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
import { sortModelInfos } from '@/lib/model-choice';
import {
  estimateTokens,
  httpProviderError,
  newCallId,
  providerFetch,
  readSse,
  trimBase,
  tryParseJson,
} from './util';

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function base(cfg: ProviderConfig): string {
  return trimBase(cfg.baseUrl, DEFAULT_BASE);
}

function headers(cfg: ProviderConfig): Record<string, string> {
  return { 'content-type': 'application/json', 'x-goog-api-key': cfg.apiKey || '' };
}

function modelPath(model: string): string {
  return model.replace(/^models\//, '');
}

function safeObj(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** Gemini's function declaration schema supports a subset of JSON Schema. */
function sanitizeSchema(schema: any): any {
  if (Array.isArray(schema)) return schema.map(sanitizeSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(schema)) {
    if (['additionalProperties', '$schema', 'title', 'default', 'examples'].includes(k)) continue;
    out[k] = sanitizeSchema(v);
  }
  return out;
}

function toGemini(messages: ChatMessage[]): { system: string; contents: { role: 'user' | 'model'; parts: any[] }[] } {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');
  const contents: { role: 'user' | 'model'; parts: any[] }[] = [];
  const push = (role: 'user' | 'model', parts: any[]) => {
    if (!parts.length) return;
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts: [...parts] });
  };
  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'user') {
      push('user', [{ text: m.content || ' ' }]);
    } else if (m.role === 'assistant') {
      const parts: any[] = [];
      if (m.content) parts.push({ text: m.content });
      for (const tc of m.toolCalls ?? []) {
        parts.push({ functionCall: { name: tc.name, args: safeObj(tc.arguments) } });
      }
      if (!parts.length) parts.push({ text: ' ' });
      push('model', parts);
    } else if (m.role === 'tool') {
      push('user', [{ functionResponse: { name: m.name || 'tool', response: { result: m.content || '' } } }]);
    }
  }
  if (!contents.length) contents.push({ role: 'user', parts: [{ text: 'Hello' }] });
  if (contents[0].role === 'model') contents.unshift({ role: 'user', parts: [{ text: '(continue)' }] });
  return { system, contents };
}

function buildBody(req: ChatRequest): Record<string, unknown> {
  const { system, contents } = toGemini(req.messages);
  const body: Record<string, unknown> = { contents };
  if (system) body.systemInstruction = { parts: [{ text: req.json ? `${system}\n\nRespond with a single valid JSON object and nothing else.` : system }] };
  if (req.tools?.length) {
    body.tools = [
      {
        functionDeclarations: req.tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: sanitizeSchema(t.parameters),
        })),
      },
    ];
  }
  const gen: Record<string, unknown> = {};
  if (typeof req.temperature === 'number') gen.temperature = req.temperature;
  if (typeof req.maxTokens === 'number') gen.maxOutputTokens = req.maxTokens;
  if (req.json) gen.responseMimeType = 'application/json';
  if (Object.keys(gen).length) body.generationConfig = gen;
  return body;
}

async function listModels(cfg: ProviderConfig): Promise<ModelInfo[]> {
  const res = await providerFetch(`${base(cfg)}/models?pageSize=1000`, { headers: headers(cfg) }, { timeoutMs: 30_000 });
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());
  const data = tryParseJson<any>(await res.text());
  const arr: any[] = Array.isArray(data?.models) ? data.models : [];
  const out: ModelInfo[] = [];
  for (const m of arr) {
    const name = String(m.name || '').replace(/^models\//, '');
    if (!name) continue;
    const methods: string[] = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
    if (methods.length && !methods.some((x) => x === 'generateContent' || x === 'streamGenerateContent' || x.includes('embed'))) continue;
    out.push({ id: name, label: m.displayName || undefined, methods });
  }
  return sortModelInfos(out, 'gemini');
}

function parseUsage(um: any, req: ChatRequest, outputText: string): { inputTokens: number; outputTokens: number; estimated: boolean } {
  const input = um?.promptTokenCount;
  const output = um?.candidatesTokenCount ?? (typeof um?.totalTokenCount === 'number' && typeof input === 'number' ? um.totalTokenCount - input : undefined);
  return {
    inputTokens: typeof input === 'number' ? input : estimateTokens(JSON.stringify(req.messages)),
    outputTokens: typeof output === 'number' ? output : estimateTokens(outputText),
    estimated: typeof input !== 'number' || typeof output !== 'number',
  };
}

async function doChat(cfg: ProviderConfig, req: ChatRequest, stream: boolean, onEvent?: StreamSink): Promise<ChatResult> {
  const verb = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
  const url = `${base(cfg)}/models/${encodeURIComponent(modelPath(req.model))}:${verb}`;
  const res = await providerFetch(
    url,
    { method: 'POST', headers: headers(cfg), body: JSON.stringify(buildBody(req)) },
    { timeoutMs: stream ? 300_000 : 180_000, signal: req.signal }
  );
  if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());

  if (!stream) {
    const data = tryParseJson<any>(await res.text());
    if (!data || data.error) throw new ProviderError(cfg.kind, `The provider returned an error: ${data?.error?.message ?? 'unknown error'}`);
    const cand = data.candidates?.[0];
    if (!cand) {
      const blocked = data.promptFeedback?.blockReason;
      throw new ProviderError(cfg.kind, blocked ? `The model blocked the request (${blocked}).` : 'The model returned no output.');
    }
    let text = '';
    const toolCalls: ToolCall[] = [];
    (cand.content?.parts ?? []).forEach((part: any, i: number) => {
      if (typeof part.text === 'string') text += part.text;
      else if (part.functionCall) {
        toolCalls.push({
          id: newCallId(`gem${i}`),
          name: part.functionCall.name,
          arguments: JSON.stringify(part.functionCall.args ?? {}),
        });
      }
    });
    return {
      text,
      toolCalls: toolCalls.filter((t) => t.name),
      usage: (() => {
        const u = parseUsage(data.usageMetadata, req, text + JSON.stringify(toolCalls));
        return { inputTokens: u.inputTokens, outputTokens: u.outputTokens, estimated: u.estimated };
      })(),
      finishReason: cand.finishReason,
    };
  }

  let text = '';
  let finishReason: string | undefined;
  let usageMeta: any = null;
  const toolCalls: ToolCall[] = [];
  let blockedReason: string | undefined;

  await readSse(res, async (payload) => {
    const data = tryParseJson<any>(payload);
    if (!data) return;
    if (data.error) throw new ProviderError(cfg.kind, data.error.message || 'The provider returned an error.');
    if (data.usageMetadata) usageMeta = data.usageMetadata;
    if (data.promptFeedback?.blockReason) blockedReason = data.promptFeedback.blockReason;
    const cand = data.candidates?.[0];
    if (!cand) return;
    if (cand.finishReason) finishReason = cand.finishReason;
    for (const part of cand.content?.parts ?? []) {
      if (typeof part.text === 'string' && part.text) {
        text += part.text;
        await onEvent?.({ type: 'text', delta: part.text });
      } else if (part.functionCall) {
        toolCalls.push({
          id: newCallId('gem'),
          name: part.functionCall.name,
          arguments: JSON.stringify(part.functionCall.args ?? {}),
        });
        await onEvent?.({ type: 'tool', name: part.functionCall.name });
      }
    }
  });

  if (!text && !toolCalls.length && blockedReason) {
    throw new ProviderError(cfg.kind, `The model blocked the request (${blockedReason}).`);
  }
  const u = parseUsage(usageMeta, req, text + JSON.stringify(toolCalls));
  const usage = { inputTokens: u.inputTokens, outputTokens: u.outputTokens, estimated: u.estimated };
  await onEvent?.({ type: 'usage', usage });
  return { text, toolCalls, usage, finishReason: finishReason ?? (blockedReason ? `BLOCKED:${blockedReason}` : undefined) };
}

async function embed(cfg: ProviderConfig, model: string, input: string[]): Promise<number[][]> {
  const out: number[][] = [];
  const mp = modelPath(model);
  for (let i = 0; i < input.length; i += 50) {
    const batch = input.slice(i, i + 50);
    const res = await providerFetch(
      `${base(cfg)}/models/${encodeURIComponent(mp)}:batchEmbedContents`,
      {
        method: 'POST',
        headers: headers(cfg),
        body: JSON.stringify({
          requests: batch.map((text) => ({ model: `models/${mp}`, content: { parts: [{ text: text || ' ' }] } })),
        }),
      },
      { timeoutMs: 90_000 }
    );
    if (!res.ok) throw httpProviderError(cfg.kind, res.status, await res.text());
    const data = tryParseJson<any>(await res.text());
    const embs = data?.embeddings;
    if (!Array.isArray(embs) || embs.length !== batch.length) {
      throw new ProviderError(cfg.kind, 'The Gemini embeddings response was incomplete.');
    }
    for (const e of embs) out.push(e.values as number[]);
  }
  return out;
}

export const geminiAdapter: ProviderAdapter = {
  kind: 'gemini',
  listModels,
  chat: (cfg, req) => doChat(cfg, req, false),
  streamChat: (cfg, req, onEvent) => doChat(cfg, req, true, onEvent),
  embed,
};

