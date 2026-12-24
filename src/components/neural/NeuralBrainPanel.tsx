'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import clsx from 'clsx';
import { History, Maximize2, RotateCcw, X } from 'lucide-react';
import { PHASE_META, REGION_BY_KEY, relativeAge, type NeuralEvent, type RegionKey } from '@/lib/neural';
import { hasWebGL, SceneBoundary } from '@/components/three/sceneGuards';
import { playBrainTone, useSoundEnabled } from '@/components/cosmos/soundPref';
import type { Quality } from './brainModel';
import type { BrainMood, BrainView, ReplayCue } from './NeuralBrainScene';
import { useNeuralFeed } from './useNeuralFeed';
import { NeuralFallback } from './NeuralFallback';
import { NeuralLegend } from './NeuralLegend';
import { NeuralInspection } from './NeuralInspection';

const VIEWS: { key: BrainView; label: string }[] = [
  { key: 'surface', label: 'Surface' },
  { key: 'heat', label: 'Heat' },
  { key: 'flow', label: 'Flow' },
];

function moodForPhase(phase: NeuralFeedPhase): BrainMood {
  if (phase === 'waiting') return 'waiting';
  if (phase === 'error' || phase === 'halted') return 'error';
  if (phase === 'completed') return 'done';
  if (phase === 'working') return 'focused';
  return 'calm';
}

type NeuralFeedPhase = ReturnType<typeof useNeuralFeed>['phase'];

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
  const [view, setView] = useState<BrainView>('surface');
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayIdx, setReplayIdx] = useState(0);
  const [replayCue, setReplayCue] = useState<ReplayCue | null>(null);
  const [moment, setMoment] = useState(0);
  const soundOn = useSoundEnabled();
  const handleReady = useCallback(() => setReady(true), []);
  const history = useMemo(() => [...feed.recent].sort((a, b) => a.id - b.id).slice(-40), [feed.recent]);
  const replayEvent: NeuralEvent | null = history[replayIdx] ?? null;

  const triggerReplay = useCallback(
    (idx: number) => {
      const ev = history[idx];
      if (!ev) return;
      setReplayIdx(idx);
      setReplayCue((c) => ({ nonce: (c?.nonce ?? 0) + 1, region: ev.region, tone: ev.tone }));
    },
    [history]
  );

  // Big task completions trigger a short camera moment (with a cooldown).
  const lastMomentId = useRef<number | null>(null);
  const lastMomentAt = useRef(0);
  useEffect(() => {
    const newest = feed.recent[0];
    if (!newest) return;
    if (lastMomentId.current === null) {
      lastMomentId.current = newest.id;
      return;
    }
    if (newest.id === lastMomentId.current) return;
    lastMomentId.current = newest.id;
    if (newest.status === 'complete' && newest.tone !== 'neutral') {
      const now = Date.now();
      if (now - lastMomentAt.current > 20000) {
        lastMomentAt.current = now;
        setMoment((n) => n + 1);
      }
    }
  }, [feed.recent]);

  // Optional sound: off by default. Soft tones follow real feed events.
  const lastSoundId = useRef<number | null>(null);
  const lastToneAt = useRef(0);
  useEffect(() => {
    const newest = feed.recent[0];
    if (!newest) return;
    if (lastSoundId.current === null) {
      lastSoundId.current = newest.id;
      return;
    }
    if (lastSoundId.current === newest.id) return;
    lastSoundId.current = newest.id;
    if (!soundOn) return;
    const now = Date.now();
    if (now - lastToneAt.current < 420) return;
    lastToneAt.current = now;
    playBrainTone(
      newest.status === 'failed' || newest.tone === 'error'
        ? 'error'
        : newest.tone === 'approval' || newest.status === 'waiting'
          ? 'waiting'
          : newest.status === 'complete'
            ? 'done'
            : 'signal'
    );
  }, [feed.recent, soundOn]);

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
  const mood = moodForPhase(feed.phase);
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
                  mood={mood}
                  view={view}
                  moment={moment}
                  replay={replayCue}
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

          {show3d ? (
            <div className="absolute inset-x-2 bottom-3 z-20 flex flex-col items-center gap-1.5">
              {replayOpen && replayEvent ? (
                <div className="pointer-events-auto w-full max-w-[420px] rounded-lg border border-white/10 bg-[#040a14]/92 px-3 py-2 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] backdrop-blur-md">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: REGION_BY_KEY[replayEvent.region].color, boxShadow: `0 0 7px ${REGION_BY_KEY[replayEvent.region].color}` }} />
                    <p className="min-w-0 flex-1 truncate text-[11px] text-mist-100">{replayEvent.label}</p>
                    <span className="shrink-0 font-mono text-[8px] uppercase tracking-[0.12em] text-mist-500">{relativeAge(replayEvent.created_at)}</span>
                    <button
                      type="button"
                      onClick={() => setReplayOpen(false)}
                      aria-label="Close replay timeline"
                      className="rounded p-0.5 text-mist-500 transition hover:text-mist-100"
                    >
                      <X size={11} />
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, history.length - 1)}
                    value={replayIdx}
                    onChange={(e) => triggerReplay(Number(e.target.value))}
                    aria-label="Replay workspace progress timeline"
                    className="mt-2 w-full accent-sky-400"
                  />
                  <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[8px] uppercase tracking-[0.12em] text-mist-500">
                    <span>
                      {replayIdx + 1} / {history.length}
                    </span>
                    <span className="truncate">
                      {REGION_BY_KEY[replayEvent.region].short} · {replayEvent.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => triggerReplay(history.length - 1)}
                      className="inline-flex items-center gap-1 transition hover:text-mist-100"
                    >
                      <RotateCcw size={9} /> Latest
                    </button>
                  </div>
                </div>
              ) : null}
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-0.5 rounded-md border border-white/[0.08] bg-[#040910]/75 p-0.5 backdrop-blur">
                {VIEWS.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => setView(v.key)}
                    aria-pressed={view === v.key}
                    title={v.key === 'surface' ? 'Normal brain surface' : v.key === 'heat' ? 'X-ray heat map of live activity' : 'X-ray flow map: signals and paths'}
                    className={clsx(
                      'rounded-[4px] px-2 py-1 text-[10px] font-medium transition',
                      view === v.key ? 'bg-sky-500/25 text-sky-50' : 'text-mist-400 hover:text-mist-100'
                    )}
                  >
                    {v.label}
                  </button>
                ))}
                {history.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!replayOpen) triggerReplay(history.length - 1);
                      setReplayOpen((o) => !o);
                    }}
                    aria-expanded={replayOpen}
                    title="Replay real workspace progress on the brain"
                    className={clsx(
                      'inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[10px] font-medium transition',
                      replayOpen ? 'bg-amber-400/20 text-amber-100' : 'text-mist-400 hover:text-mist-100'
                    )}
                  >
                    <History size={10} /> Replay
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {show3d && !ready ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
              <span className="font-mono text-[9px] uppercase tracking-[0.24em] text-mist-500">Calibrating neural core…</span>
            </div>
          ) : null}

          {show3d && ready ? (
            <div className="pointer-events-none absolute bottom-10 right-4 z-10 hidden font-mono text-[8px] uppercase tracking-[0.16em] text-mist-500 sm:block">
              Drag to orbit · Tap to ripple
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
          mood={mood}
          view={view}
          moment={moment}
          onClose={closeInspect}
        />
      ) : null}
    </div>
  );
}

