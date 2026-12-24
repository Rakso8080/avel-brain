'use client';

/**
 * A small real event bus: when a chat answer is ready, the neural brain sends a
 * bright spark from a related region toward the answer. The spark carries only
 * real facts from the finished answer (number of sources and tools).
 */

export const ANSWER_SPARK_EVENT = 'avel:neural-answer';

export interface AnswerSpark {
  /** Number of real sources cited in the answer. */
  sources: number;
  /** Number of real tools used by the answer. */
  tools: number;
  /** True when the answer finished without an error. */
  ok: boolean;
  /** Monotonic id so two answers in a row each get their own spark. */
  id: number;
}

let seq = 0;

export function emitAnswerSpark(payload: { sources: number; tools: number; ok: boolean }): void {
  if (typeof window === 'undefined') return;
  seq += 1;
  const detail: AnswerSpark = { ...payload, id: Date.now() + seq };
  window.dispatchEvent(new CustomEvent<AnswerSpark>(ANSWER_SPARK_EVENT, { detail }));
}

export function onAnswerSpark(handler: (spark: AnswerSpark) => void): () => void {
  const fn = (e: Event) => handler((e as CustomEvent<AnswerSpark>).detail);
  window.addEventListener(ANSWER_SPARK_EVENT, fn);
  return () => window.removeEventListener(ANSWER_SPARK_EVENT, fn);
}
