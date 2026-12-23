import type { ProviderKind } from '@/lib/types';
import type { ProviderAdapter } from '../types';
import { openAiCompatAdapter } from './openai';
import { anthropicAdapter } from './anthropic';
import { geminiAdapter } from './gemini';
import { ollamaAdapter } from './ollama';
import { freeAdapter } from './free';

const ADAPTERS: Record<ProviderKind, ProviderAdapter> = {
  free: freeAdapter,
  openai: { ...openAiCompatAdapter, kind: 'openai' },
  custom: { ...openAiCompatAdapter, kind: 'custom' },
  anthropic: anthropicAdapter,
  gemini: geminiAdapter,
  ollama: ollamaAdapter,
};

export function getAdapter(kind: ProviderKind): ProviderAdapter {
  const a = ADAPTERS[kind];
  if (!a) throw new Error(`Unsupported provider type: ${kind}`);
  return a;
}
