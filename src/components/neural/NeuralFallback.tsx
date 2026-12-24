'use client';

import clsx from 'clsx';
import { Activity, Clock } from 'lucide-react';
import { PHASE_META, REGIONS, REGION_BY_KEY, relativeAge, type NeuralEvent, type RegionKey } from '@/lib/neural';
import type { NeuralFeed } from './useNeuralFeed';
import { opsForRegion, regionSummary } from './feedHelpers';

function EventLine({ event }: { event: NeuralEvent }) {
  return (
    <div className="flex items-start gap-2">
      <span
        className="mt-[5px] h-[5px] w-[5px] shrink-0 rounded-full"
        style={{ background: (event.tone === 'error' ? '#ff6b7a' : event.tone === 'approval' ? '#ffc266' : REGION_BY_KEY[event.region].color) }}
      />
      <div className="min-w-0">
        <p className="truncate text-[11px] text-mist-200">{event.label}</p>
        {event.detail ? <p className="truncate text-[10px] text-mist-500">{event.detail}</p> : null}
      </div>
      <span className="ml-auto shrink-0 font-mono text-[8px] text-mist-600">{relativeAge(event.created_at)}</span>
    </div>
  );
}

/**
 * Accessible 2D view of the same real neural state. Used when WebGL is missing,
 * on reduced-motion settings, and on small screens. No animation, no invented data.
 */
export function NeuralFallback({
  feed,
  selected,
  onSelect,
  mode = 'deck',
}: {
  feed: NeuralFeed;
  selected?: RegionKey | null;
  onSelect?: (key: RegionKey | null) => void;
  mode?: 'deck' | 'full';
}) {
  const meta = PHASE_META[feed.phase];
  const waiting = feed.ops.filter((o) => o.status === 'waiting');
  return (
    <div className={clsx('flex h-full min-h-0 w-full flex-col', mode === 'deck' ? 'px-3 pb-2 pt-14 sm:px-4' : 'gap-3 p-3')}>
      {mode === 'full' ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/10 bg-white/[0.03] px-2 py-1 font-mono text-[9px] uppercase tracking-[0.16em]" style={{ color: meta.color }}>
            <span className="h-1 w-1 rounded-full" style={{ background: meta.color }} />
            {meta.label}
          </span>
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-mist-500">
            {feed.ops.length} active · {feed.recent.length ? relativeAge(feed.recent[0].created_at) : 'no events yet'}
          </span>
        </div>
      ) : null}

      <div className={clsx('grid flex-1 min-h-0 content-start gap-1.5 overflow-auto', mode === 'deck' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4')}>
        {REGIONS.map((r) => {
          const sum = regionSummary(r.key, feed.ops);
          const ops = opsForRegion(feed.ops, r.key);
          const isSelected = selected === r.key;
          const clickable = !!onSelect;
          return (
            <button
              key={r.key}
              type="button"
              disabled={!clickable}
              onClick={() => onSelect?.(isSelected ? null : r.key)}
              className={clsx(
                'relative min-w-0 rounded-[4px] border px-2.5 py-2 text-left transition',
                isSelected ? 'border-white/30 bg-white/[0.06]' : 'border-white/[0.06] bg-white/[0.02]',
                clickable && 'hover:border-white/20 hover:bg-white/[0.05]',
                !clickable && 'cursor-default'
              )}
              style={sum.state !== 'standby' ? { borderColor: `${r.color}55`, boxShadow: `inset 2px 0 0 ${r.color}` } : undefined}
            >
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[8px] tracking-[0.14em] text-mist-500">{r.number}</span>
                <span className="truncate font-mono text-[9px] font-medium uppercase tracking-[0.13em]" style={{ color: sum.state === 'standby' ? '#8ea3bd' : r.color }}>
                  {r.short}
                </span>
                {sum.state === 'waiting' ? (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-amber-300" title="Waiting for approval" />
                ) : sum.state === 'active' ? (
                  <Activity size={10} className="ml-auto text-azure-200" />
                ) : null}
              </div>
              <p className="mt-1 truncate text-[10px] text-mist-500">{sum.state === 'standby' ? r.purpose.split('.')[0] : ops[0]?.label ?? sum.label}</p>
            </button>
          );
        })}
      </div>

      {mode === 'full' ? (
        <div className="grid gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">In flight now</p>
            {feed.ops.length === 0 ? (
              <p className="text-[11px] text-mist-500">{waiting.length ? 'Waiting for your approval.' : meta.detail}</p>
            ) : (
              <ul className="space-y-1.5">
                {feed.ops.slice(0, 4).map((op) => (
                  <li key={op.key} className="flex items-start gap-2 text-[11px] text-mist-200">
                    {op.status === 'waiting' ? <Clock size={11} className="mt-0.5 text-amber-300" /> : <Activity size={11} className="mt-0.5 text-azure-300" />}
                    <span className="min-w-0">
                      <span className="block truncate">{op.label}</span>
                      {op.detail ? <span className="block truncate text-[10px] text-mist-500">{op.detail}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-1.5 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">Recent operations</p>
            {feed.recent.length === 0 ? (
              <p className="text-[11px] text-mist-500">No operations yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {feed.recent.slice(0, 4).map((e) => (
                  <li key={e.id}>
                    <EventLine event={e} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

