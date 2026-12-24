'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import clsx from 'clsx';
import { Activity, ArrowUpRight, Clock, X } from 'lucide-react';
import {
  PHASE_META,
  REGIONS,
  REGION_BY_KEY,
  relativeAge,
  toneColor,
  type NeuralEvent,
  type RegionKey,
} from '@/lib/neural';
import { SceneBoundary } from '@/components/three/sceneGuards';
import type { Quality } from './brainModel';
import type { BrainMood, BrainView } from './NeuralBrainScene';
import type { NeuralFeed } from './useNeuralFeed';
import { agentNamesForRegion, eventsForRegion, regionSummary } from './feedHelpers';
import { NeuralFallback } from './NeuralFallback';
import { NeuralLegend } from './NeuralLegend';

const NeuralBrainScene = dynamic(() => import('./NeuralBrainScene'), { ssr: false });

function EventRow({ event, onPick }: { event: NeuralEvent; onPick?: (key: RegionKey) => void }) {
  const region = REGION_BY_KEY[event.region];
  return (
    <button
      type="button"
      onClick={() => onPick?.(event.region)}
      disabled={!onPick}
      className={clsx(
        'flex w-full items-start gap-2 rounded-[4px] border border-white/[0.05] bg-white/[0.02] px-2 py-1.5 text-left',
        onPick && 'transition hover:border-white/15 hover:bg-white/[0.05]'
      )}
    >
      <span className="mt-[5px] h-[5px] w-[5px] shrink-0 rounded-full" style={{ background: toneColor(event.tone) }} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] text-mist-200">{event.label}</span>
        <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-mist-500">
          <span style={{ color: region.color }}>{region.number} {region.short}</span>
          {event.detail ? <span className="truncate normal-case tracking-normal text-mist-500">· {event.detail}</span> : null}
        </span>
      </span>
      <span className="shrink-0 font-mono text-[8px] text-mist-600">{relativeAge(event.created_at)}</span>
    </button>
  );
}

function ActiveTasks({ feed, region }: { feed: NeuralFeed; region: RegionKey | null }) {
  const list = region ? feed.ops.filter((o) => o.region === region) : feed.ops;
  if (!list.length) {
    return <p className="text-[11px] text-mist-500">No real task is running in {region ? 'this region' : 'the brain'} right now.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {list.map((op) => (
        <li key={op.key} className="flex items-start gap-2 rounded-[4px] border border-white/[0.05] bg-white/[0.02] px-2 py-1.5">
          {op.status === 'waiting' ? (
            <Clock size={11} className="mt-0.5 shrink-0 text-amber-300" />
          ) : (
            <Activity size={11} className="mt-0.5 shrink-0" style={{ color: toneColor(op.tone) }} />
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] leading-snug text-mist-100">{op.label}</span>
            {op.detail ? <span className="mt-0.5 block truncate text-[10px] text-mist-500">{op.detail}</span> : null}
            <span className="mt-0.5 block font-mono text-[8px] uppercase tracking-[0.12em] text-mist-500">
              {REGION_BY_KEY[op.region].number} {REGION_BY_KEY[op.region].short} · started {relativeAge(new Date(op.startedAt).toISOString())}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function NeuralInspection({
  feed,
  can3d,
  quality,
  selected,
  onSelect,
  paused,
  onClose,
  mood = 'calm',
  view = 'surface',
  moment = 0,
}: {
  feed: NeuralFeed;
  can3d: boolean;
  quality: Quality;
  selected: RegionKey | null;
  onSelect: (key: RegionKey | null) => void;
  paused: boolean;
  onClose: () => void;
  mood?: BrainMood;
  view?: BrainView;
  moment?: number;
}) {
  const [mounted, setMounted] = useState(false);
  const [sceneFailed, setSceneFailed] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  if (!mounted) return null;

  const meta = PHASE_META[feed.phase];
  const region = selected ? REGION_BY_KEY[selected] : null;
  const summary = selected ? regionSummary(selected, feed.ops) : null;
  const regionAgents = selected ? [...new Set([...agentNamesForRegion(selected, feed.ops, feed.recent), ...REGION_BY_KEY[selected].agents])] : [];
  const regionEvents = selected ? eventsForRegion(feed.recent, selected, 8) : [];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Neural brain inspection"
      className="fixed inset-0 z-[120] flex flex-col bg-[#02060c] text-mist-100"
    >
      {/* Top bar */}
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-white/[0.07] px-4">
        <p className="font-mono text-[9px] font-medium uppercase tracking-[0.24em] text-mist-400">Neural inspection</p>
        <span className="h-3 w-px bg-white/10" />
        <span
          aria-live="polite"
          className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em]"
          style={{ color: meta.color }}
        >
          <span className="h-1 w-1 rounded-full" style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}` }} />
          {meta.label}
        </span>
        <span className="hidden font-mono text-[9px] uppercase tracking-[0.14em] text-mist-500 sm:inline">
          {feed.ops.length ? `${feed.ops.length} active` : 'no work in flight'}
        </span>
        <span className="ml-auto hidden font-mono text-[8px] uppercase tracking-[0.16em] text-mist-600 md:inline">Drag to orbit · scroll to zoom · click a region</span>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-mist-200 transition hover:border-white/25 hover:bg-white/[0.08]"
        >
          <X size={12} /> Close <span className="hidden font-mono text-[8px] text-mist-500 sm:inline">ESC</span>
        </button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[218px_minmax(0,1fr)_340px]">
        {/* Region list */}
        <nav aria-label="Brain regions" className="order-2 flex gap-1 overflow-x-auto border-t border-white/[0.07] p-2 lg:order-1 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-t-0">
          <button
            type="button"
            onClick={() => onSelect(null)}
            className={clsx(
              'shrink-0 rounded-[4px] border px-2.5 py-2 text-left transition lg:shrink',
              selected === null ? 'border-white/25 bg-white/[0.07]' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15'
            )}
          >
            <span className="block font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-mist-200">Whole brain</span>
            <span className="mt-0.5 block text-[10px] text-mist-500">All regions and live work</span>
          </button>
          {REGIONS.map((r) => {
            const sum = regionSummary(r.key, feed.ops);
            const isSelected = selected === r.key;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => onSelect(r.key)}
                className={clsx(
                  'shrink-0 rounded-[4px] border px-2.5 py-2 text-left transition lg:shrink',
                  isSelected ? 'border-white/25 bg-white/[0.07]' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15'
                )}
                style={sum.state !== 'standby' ? { boxShadow: `inset 2px 0 0 ${sum.state === 'waiting' ? '#ffc266' : r.color}` } : undefined}
              >
                <span className="flex items-center gap-1.5">
                  <span className="font-mono text-[8px] tracking-[0.12em] text-mist-500">{r.number}</span>
                  <span className="truncate font-mono text-[9px] font-medium uppercase tracking-[0.13em]" style={{ color: sum.state === 'standby' ? '#9db1c9' : r.color }}>
                    {r.short}
                  </span>
                  {sum.state !== 'standby' ? (
                    <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: sum.state === 'waiting' ? '#ffc266' : r.color, boxShadow: `0 0 6px ${sum.state === 'waiting' ? '#ffc266' : r.color}` }} />
                  ) : null}
                </span>
                <span className="mt-0.5 block truncate text-[10px] text-mist-500">{sum.state === 'standby' ? 'Standby' : sum.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Scene */}
        <div className="order-1 flex min-h-0 flex-col lg:order-2">
          <div className="relative min-h-[44vh] flex-1 lg:min-h-0">
            <div
              className="pointer-events-none absolute inset-0"
              style={{ background: `radial-gradient(ellipse at 50% 46%, ${meta.color}1f, transparent 62%)` }}
            />
            {can3d && !sceneFailed ? (
              <SceneBoundary onError={() => setSceneFailed(true)}>
                <NeuralBrainScene
                  ops={feed.ops}
                  recent={feed.recent}
                  phase={feed.phase}
                  selected={selected}
                  onSelect={onSelect}
                  focus={selected}
                  quality={quality}
                  inspect
                  autoRotate={!selected}
                  paused={paused}
                  mood={mood}
                  view={view}
                  moment={moment}
                  onFail={() => setSceneFailed(true)}
                />
              </SceneBoundary>
            ) : (
              <div className="h-full overflow-y-auto pt-2">
                <NeuralFallback feed={feed} selected={selected} onSelect={onSelect} mode="full" />
              </div>
            )}
            {!feed.connected ? (
              <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-[4px] border border-amber-300/25 bg-[#0a0f18]/90 px-3 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-amber-200">
                Reconnecting to live feed…
              </div>
            ) : null}
          </div>
          <div className="shrink-0 border-t border-white/[0.07] bg-[#03070e]/70 px-3 py-2">
            <NeuralLegend compact phase={feed.phase} />
          </div>
        </div>

        {/* Inspector */}
        <aside className="order-3 min-h-0 overflow-y-auto border-t border-white/[0.07] bg-[#03070e]/60 p-4 lg:border-l lg:border-t-0">
          {region && summary ? (
            <div className="space-y-4">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">Region {region.number}</p>
                <h3 className="mt-1 font-display text-[18px] font-semibold leading-tight" style={{ color: region.color }}>
                  {region.name}
                </h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-mist-300">{region.purpose}</p>
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-[4px] border border-white/10 bg-white/[0.03] px-2 py-1 font-mono text-[8px] uppercase tracking-[0.14em]" style={{ color: summary.state === 'waiting' ? '#ffc266' : summary.state === 'active' ? region.color : '#9db1c9' }}>
                  <span className="h-1 w-1 rounded-full" style={{ background: summary.state === 'waiting' ? '#ffc266' : summary.state === 'active' ? region.color : '#607389' }} />
                  {summary.label}
                </p>
              </div>

              <section>
                <h4 className="mb-1.5 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">Active tasks</h4>
                <ActiveTasks feed={feed} region={region.key} />
              </section>

              <section>
                <h4 className="mb-1.5 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">Connected agents</h4>
                <div className="flex flex-wrap gap-1.5">
                  {regionAgents.map((name) => (
                    <span key={name} className="rounded-[4px] border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10.5px] text-mist-200">
                      {name}
                    </span>
                  ))}
                </div>
              </section>

              <section>
                <h4 className="mb-1.5 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">Information sources</h4>
                <ul className="space-y-1">
                  {region.sources.map((s) => (
                    <li key={s} className="flex items-center gap-1.5 text-[11px] text-mist-400">
                      <span className="h-[3px] w-[3px] rotate-45 bg-mist-500" /> {s}
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h4 className="mb-1.5 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">Recent activity in this region</h4>
                {regionEvents.length === 0 ? (
                  <p className="text-[11px] text-mist-500">No recent events in this region.</p>
                ) : (
                  <div className="space-y-1.5">
                    {regionEvents.map((e) => (
                      <EventRow key={e.id} event={e} />
                    ))}
                  </div>
                )}
              </section>

              <Link
                href={region.href}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-mist-100 transition hover:border-white/30 hover:bg-white/[0.08]"
              >
                {region.hrefLabel} <ArrowUpRight size={12} />
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">Whole brain</p>
                <h3 className="mt-1 font-display text-[18px] font-semibold leading-tight text-mist-50">{meta.label}</h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-mist-300">{meta.detail}</p>
                <p className="mt-2 text-[11px] leading-relaxed text-mist-500">
                  The brain only moves for real work. Every pulse and signal comes from a backend step: your messages, model calls,
                  tools, agents, documents and research. Select a region to inspect it.
                </p>
              </div>
              <section>
                <h4 className="mb-1.5 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">In flight now</h4>
                <ActiveTasks feed={feed} region={null} />
              </section>
              <section>
                <h4 className="mb-1.5 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">Recent operations</h4>
                {feed.recent.length === 0 ? (
                  <p className="text-[11px] text-mist-500">No operations yet. Ask the Brain or start an agent.</p>
                ) : (
                  <div className="space-y-1.5">
                    {feed.recent.slice(0, 10).map((e) => (
                      <EventRow key={e.id} event={e} onPick={onSelect} />
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </aside>
      </div>
    </div>,
    document.body
  );
}
