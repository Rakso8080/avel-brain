import type { ProviderKind } from '@/lib/types';

export interface ProviderConfig {
  id: string;
  kind: ProviderKind;
  label: string;
  baseUrl?: string | null;
  apiKey?: string | null;
}

export interface ModelInfo {
  id: string;
  label?: string;
  methods?: string[];
}

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, any>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Raw JSON string with the tool arguments. */
  arguments: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  name?: string;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  tools?: ToolDef[];
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
  signal?: AbortSignal;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  estimated?: boolean;
}

export interface ChatResult {
  text: string;
  toolCalls: ToolCall[];
  usage: Usage;
  finishReason?: string;
}

export type StreamEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool'; name: string }
  | { type: 'usage'; usage: Usage };

export type StreamSink = (ev: StreamEvent) => void | Promise<void>;

export interface ProviderAdapter {
  kind: ProviderKind;
  listModels(cfg: ProviderConfig): Promise<ModelInfo[]>;
  chat(cfg: ProviderConfig, req: ChatRequest): Promise<ChatResult>;
  streamChat(cfg: ProviderConfig, req: ChatRequest, onEvent: StreamSink): Promise<ChatResult>;
  embed(cfg: ProviderConfig, model: string, input: string[]): Promise<number[][]>;
}

export class ProviderError extends Error {
  provider: ProviderKind;
  status?: number;
  retryable: boolean;
  constructor(provider: ProviderKind, message: string, opts: { status?: number; retryable?: boolean } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.status = opts.status;
    this.retryable = opts.retryable ?? false;
  }
}
