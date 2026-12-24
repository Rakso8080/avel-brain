'use client';

import clsx from 'clsx';
import { PHASE_META, TONE_KEYS, TONES, type NeuralPhase } from '@/lib/neural';

export function NeuralLegend({ compact = false, phase }: { compact?: boolean; phase?: NeuralPhase }) {
  return (
    <div className={clsx('flex flex-wrap items-center gap-x-3 gap-y-1', compact && 'gap-x-2.5')}>
      <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-mist-500">Signals</span>
      {TONE_KEYS.map((key) => {
        const tone = TONES[key];
        return (
          <span
            key={key}
            title={tone.hint}
            className="inline-flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.14em] text-mist-400"
          >
            <span className="h-[5px] w-[5px] rounded-full" style={{ background: tone.color, boxShadow: `0 0 6px ${tone.color}` }} />
            {tone.label}
          </span>
        );
      })}
      {phase ? (
        <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em]" style={{ color: PHASE_META[phase].color }}>
          <span className="h-1 w-1 rounded-full" style={{ background: PHASE_META[phase].color, boxShadow: `0 0 8px ${PHASE_META[phase].color}` }} />
          {PHASE_META[phase].label}
        </span>
      ) : null}
    </div>
  );
}
