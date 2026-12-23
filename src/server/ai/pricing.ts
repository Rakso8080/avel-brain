// Built-in price estimates (USD per 1M tokens). Providers change prices; these numbers
// are estimates for usage display and spending guards only. Unknown models count as $0
// and are labelled as "not estimated" in the UI.

interface Price {
  match: RegExp;
  input: number;
  output: number;
}

const PRICES: Price[] = [
  // OpenAI
  { match: /gpt-5\.1/i, input: 1.25, output: 10 },
  { match: /gpt-5-nano/i, input: 0.05, output: 0.4 },
  { match: /gpt-5-mini/i, input: 0.25, output: 2 },
  { match: /gpt-5(?!-)/i, input: 1.25, output: 10 },
  { match: /gpt-4\.1-nano/i, input: 0.1, output: 0.4 },
  { match: /gpt-4\.1-mini/i, input: 0.4, output: 1.6 },
  { match: /gpt-4\.1(?!-)/i, input: 2, output: 8 },
  { match: /gpt-4o-mini/i, input: 0.15, output: 0.6 },
  { match: /gpt-4o(?!-)/i, input: 2.5, output: 10 },
  { match: /o4-mini/i, input: 1.1, output: 4.4 },
  { match: /o3-mini/i, input: 1.1, output: 4.4 },
  { match: /text-embedding-3-small/i, input: 0.02, output: 0 },
  { match: /text-embedding-3-large/i, input: 0.13, output: 0 },
  { match: /text-embedding-ada/i, input: 0.1, output: 0 },
  // Anthropic
  { match: /claude-opus-4/i, input: 15, output: 75 },
  { match: /claude-sonnet-4/i, input: 3, output: 15 },
  { match: /claude-haiku-4/i, input: 1, output: 5 },
  { match: /claude-3[.-]7-sonnet/i, input: 3, output: 15 },
  { match: /claude-3[.-]5-sonnet/i, input: 3, output: 15 },
  { match: /claude-3[.-]5-haiku/i, input: 0.8, output: 4 },
  { match: /claude-3-haiku/i, input: 0.25, output: 1.25 },
  // Gemini
  { match: /gemini-4-neon/i, input: 3, output: 15 },
  { match: /gemini-4-carbon/i, input: 4, output: 20 },
  { match: /gemini-(?:4-hydrogen|helium)/i, input: 1.5, output: 7.5 },
  { match: /gemini-3\.8-flash|gemini-3\.6-flash/i, input: 0.75, output: 3.75 },
  { match: /gemini-3\.5-flash-lite/i, input: 0.3, output: 2.5 },
  { match: /gemini-3\.1-flash-lite/i, input: 0.25, output: 1.5 },
  { match: /gemini-3-pro/i, input: 2, output: 12 },
  { match: /gemini-2\.5-pro/i, input: 1.25, output: 10 },
  { match: /gemini-2\.5-flash-lite/i, input: 0.1, output: 0.4 },
  { match: /gemini-2\.5-flash/i, input: 0.3, output: 2.5 },
  { match: /gemini-2\.0-flash-lite/i, input: 0.075, output: 0.3 },
  { match: /gemini-2\.0-flash/i, input: 0.1, output: 0.4 },
  { match: /gemini-1\.5-pro/i, input: 1.25, output: 5 },
  { match: /gemini-1\.5-flash/i, input: 0.075, output: 0.3 },
  { match: /gemini-embedding/i, input: 0.15, output: 0 },
  { match: /text-embedding-004/i, input: 0.1, output: 0 },
];

export function priceFor(model: string): { input: number; output: number } | null {
  for (const p of PRICES) {
    if (p.match.test(model)) return { input: p.input, output: p.output };
  }
  return null;
}

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): { cost: number; known: boolean } {
  // Local model tags look like "llama3.1:8b" – assume zero cost.
  if (/:[a-z0-9._-]+$/i.test(model) && !/^gpt|^claude|^gemini/i.test(model)) {
    return { cost: 0, known: false };
  }
  const p = priceFor(model);
  if (!p) return { cost: 0, known: false };
  const cost = (inputTokens / 1_000_000) * p.input + (outputTokens / 1_000_000) * p.output;
  return { cost: Math.round(cost * 1e6) / 1e6, known: true };
}
