'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import clsx from 'clsx';
import { Maximize2 } from 'lucide-react';
import { PHASE_META, type RegionKey } from '@/lib/neural';
import { hasWebGL, SceneBoundary } from '@/components/three/sceneGuards';
import type { Quality } from './brainModel';
import { useNeuralFeed } from './useNeuralFeed';
import { NeuralFallback } from './NeuralFallback';
import { NeuralLegend } from './NeuralLegend';
import { NeuralInspection } from './NeuralInspection';

const NeuralBrainScene = dynamic(() => import('./NeuralBrainScene'), { ssr: false });

/**
 * The living brain panel. Shows the real-time neural activity on the Command Center
 * and Brain pages, and opens the full-screen inspection mode.
 */
export function NeuralBrainPanel({
  variant = 'deck',
  className,
}: {
  variant?: 'deck' | 'page';
  className?: string;
}) {
  const feed = useNeuralFeed();
  const rootRef = useRef<HTMLDivElement>(null);
  const [can3d, setCan3d] = useState(false);
  const [quality, setQuality] = useState<Quality>('high');
  const [sceneFailed, setSceneFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [selected, setSelected] = useState<RegionKey | null>(null);
  const [phone, setPhone] = useState(false);
  const [want3d, setWant3d] = useState(false);
  const handleReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const low = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4 || window.innerWidth < 900;
    setQuality(low ? 'low' : 'high');
    setCan3d(hasWebGL() && !reduced);
    setPhone(window.innerWidth < 768);
    setTabVisible(!document.hidden);
    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => setInView(entries[0]?.isIntersecting ?? true), { threshold: 0.04 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const meta = PHASE_META[feed.phase];
  // Phones start on the light list view. The 3D brain loads only after a tap.
  const show3d = can3d && !sceneFailed && (!phone || want3d);
  const canShow3d = can3d && (!phone || want3d);
  const paused = !inView || !tabVisible || inspectOpen;
  const current = feed.ops[0] ?? null;
  const latest = feed.recent[0] ?? null;

  const openInspect = useCallback((key: RegionKey | null) => {
    setSelected(key);
    setInspectOpen(true);
  }, []);

  const closeInspect = useCallback(() => setInspectOpen(false), []);

  const footerNote = useMemo(() => {
    if (current) return current.label;
    if (feed.phase === 'waiting') return 'Waiting for your approval';
    if (feed.phase === 'error') return 'A recent step failed';
    if (feed.phase === 'completed' && latest) return latest.label;
    if (feed.phase === 'halted') return 'Emergency stop is active';
    return 'No work in flight';
  }, [current, feed.phase, feed.halted, latest]);

  const deck = variant === 'deck';

  return (
    <div
      ref={rootRef}
      className={clsx(
        'scene-frame relative w-full select-none overflow-hidden rounded-[6px] border border-white/[0.07] bg-[#03070c]',
        deck ? 'h-[340px] sm:h-[430px] lg:h-[478px]' : 'h-[420px] sm:h-[600px]',
        className
      )}
    >
      <div className="relative flex h-full flex-col">
        {/* Canvas area */}
        <div className="relative min-h-0 flex-1">
          <div
            className="pointer-events-none absolute inset-0"
            style={{ background: `radial-gradient(ellipse at 50% 48%, ${meta.color}1c, transparent 60%)` }}
          />
          <span aria-hidden className="pointer-events-none absolute left-3 top-3 z-20 h-4 w-4 border-l border-t border-white/25" />
          <span aria-hidden className="pointer-events-none absolute right-3 top-3 z-20 h-4 w-4 border-r border-t border-white/25" />
          <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 z-20 hidden h-4 w-4 border-b border-l border-white/15 sm:block" />
          <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 z-20 hidden h-4 w-4 border-b border-r border-white/15 sm:block" />

          {show3d ? (
            <div className="absolute inset-0 z-[5] transition-opacity duration-700" style={{ opacity: ready ? 1 : 0 }}>
              <SceneBoundary onError={() => setSceneFailed(true)}>
                <NeuralBrainScene
                  ops={feed.ops}
                  recent={feed.recent}
                  phase={feed.phase}
                  selected={null}
                  onSelect={(key) => {
                    if (key) openInspect(key);
                  }}
                  focus={null}
                  quality={quality}
                  inspect={false}
                  autoRotate
                  paused={paused}
                  onReady={handleReady}
                  onFail={() => setSceneFailed(true)}
                />
              </SceneBoundary>
            </div>
          ) : (
            <div className="absolute inset-0 z-[4]">
              <NeuralFallback
                feed={feed}
                selected={null}
                onSelect={(key) => {
                  if (key) openInspect(key);
                }}
                mode="deck"
              />
            </div>
          )}

          {/* Header overlay */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.24em]" style={{ color: meta.color }}>
                <span className="h-1 w-1 rounded-full" style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}` }} />
                Neural core · {meta.label}
              </p>
              <p className="mt-1 max-w-[260px] truncate font-mono text-[8px] uppercase tracking-[0.16em] text-mist-500" title={footerNote}>
                {footerNote}
              </p>
              {current?.agentName ? (
                <p className="mt-0.5 max-w-[260px] truncate font-mono text-[8px] uppercase tracking-[0.14em] text-mist-500">
                  Agent · {current.agentName}
                </p>
              ) : null}
            </div>
            <div className="pointer-events-auto flex items-center gap-1.5">
              <span
                className="hidden items-center gap-1.5 rounded-[4px] border border-white/[0.07] bg-[#040910]/70 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.14em] text-mist-400 backdrop-blur sm:inline-flex"
                title={feed.error ?? (feed.connected ? 'Live stream connected' : 'Reconnecting')}
              >
                <span className={clsx('h-1 w-1 rounded-full', feed.connected ? 'bg-emerald-300' : 'bg-amber-300')} />
                {feed.connected ? 'Live' : feed.loading ? 'Connecting' : 'Reconnecting'}
              </span>
              {phone && can3d && !want3d ? (
                <button
                  type="button"
                  onClick={() => setWant3d(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-[rgba(var(--env-a),0.4)] bg-[#040910]/80 px-2.5 py-1.5 text-[11px] font-medium text-azure-100 backdrop-blur transition hover:border-[rgba(var(--env-a),0.7)]"
                >
                  Show 3D
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => openInspect(null)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-white/[0.09] bg-[#040910]/75 px-2.5 py-1.5 text-[11px] font-medium text-mist-200 backdrop-blur transition hover:border-white/25 hover:text-white"
                title="Open full-screen brain inspection"
              >
                <Maximize2 size={11} /> Inspect
              </button>
            </div>
          </div>

          {show3d && !ready ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <span className="font-mono text-[9px] uppercase tracking-[0.24em] text-mist-500">Calibrating neural core…</span>
            </div>
          ) : null}

          {show3d && ready ? (
            <div className="pointer-events-none absolute bottom-3 right-5 z-10 hidden font-mono text-[8px] uppercase tracking-[0.16em] text-mist-500 sm:right-6 sm:block">
              Drag to orbit · Click a region
            </div>
          ) : null}

          {!show3d ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-2 z-10 text-center font-mono text-[8px] uppercase tracking-[0.18em] text-mist-500">
              {sceneFailed
                ? 'Live region state · 3D view could not load, showing live data'
                : phone && can3d && !want3d
                  ? 'Live region state · tap Show 3D to load the brain'
                  : 'Live region state · 3D is off on this device or with reduced motion'}
            </div>
          ) : null}
        </div>

        {/* Legend strip */}
        <div className="relative z-10 shrink-0 border-t border-white/[0.06] bg-[#03070e]/85 px-3 py-2 backdrop-blur sm:px-4">
          <NeuralLegend compact />
        </div>
      </div>

      {inspectOpen ? (
        <NeuralInspection
          feed={feed}
          can3d={canShow3d && !sceneFailed}
          quality={quality}
          selected={selected}
          onSelect={setSelected}
          paused={!tabVisible}
          onClose={closeInspect}
        />
      ) : null}
    </div>
  );
}

