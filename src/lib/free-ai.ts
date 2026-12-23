/** Built-in free AI connection. No key and no signup. */
export const FREE_AI_LABEL = 'Free AI';
export const FREE_AI_DEFAULT_MODEL = 'free-auto';

export const FREE_AI_MODELS: { id: string; label: string }[] = [
  { id: FREE_AI_DEFAULT_MODEL, label: 'Free Auto · switches between free models' },
  { id: 'openai-fast', label: 'Pollinations · openai-fast' },
  { id: 'kilo-auto/free', label: 'Kilo · Auto Free' },
  { id: 'gpt-oss-120b', label: 'OVHcloud · gpt-oss-120b' },
];
