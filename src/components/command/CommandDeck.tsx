'use client';

import { Component, useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { WorkspaceOrbit, type OrbitCounts } from './WorkspaceOrbit';
import { CORE_MODES, type CoreMode } from '@/components/three/coreState';

const CommandDeckScene = dynamic(() => import('./CommandDeckScene'), { ssr: false });

class DeckBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

let webglProbe: boolean | null = null;
function hasWebGL(): boolean {
  if (webglProbe !== null) return webglProbe;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | WebGL2RenderingContext | null;
    webglProbe = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return webglProbe;
  } catch {
    webglProbe = false;
    return false;
  }
}

function Legend({ counts }: { counts: OrbitCounts }) {
  const items = [
    { label: 'Ideas', value: counts.ideas, color: '#b49cff' },
    { label: 'Projects', value: counts.projects, color: '#6fd4ff' },
    { label: 'Knowledge', value: counts.knowledge, color: '#58e6c0' },
    { label: 'Agents', value: counts.agents, color: '#ffbd80' },
  ];
  return (
    <div className="pointer-events-none absolute inset-x-4 bottom-3 z-10 sm:inset-x-6">
      <div className="deck-readout grid grid-cols-4">
        {items.map((it, i) => (
          <div key={it.label} className={`relative px-2 py-1.5 sm:px-3 ${i > 0 ? 'border-l border-white/[0.08]' : ''}`}>
            <span className="mb-1.5 flex items-center gap-1.5">
              <span className="h-[3px] w-[3px] rotate-45" style={{ background: it.color, boxShadow: `0 0 9px ${it.color}` }} />
              <span className="font-mono text-[8px] font-medium uppercase tracking-[0.16em] text-mist-500">{it.label}</span>
            </span>
            <span className="block font-display text-[17px] font-semibold leading-none tabular-nums text-mist-50">{it.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Live workspace core. Uses a real WebGL scene when the device supports it;
 * otherwise, and while loading, shows an interactive SVG readout of the same real counts.
 */
export function CommandDeck({ counts, halted, mode }: { counts: OrbitCounts; halted: boolean; mode: CoreMode }) {
  const meta = CORE_MODES[mode];
  const [can3d, setCan3d] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = window.innerWidth < 900;
    const ok = hasWebGL() && !reduced && !small;
    setCan3d(ok);
    if (!ok) setReady(false);
  }, []);

  const show3d = can3d && !failed;

  return (
    <div className="relative h-[350px] w-full select-none sm:h-[410px] lg:h-[478px]">
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: `radial-gradient(ellipse at 50% 46%, ${meta.color}30, transparent 58%)` }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px" style={{ background: `linear-gradient(90deg, transparent, ${meta.color}99, transparent)` }} />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#03070e] to-transparent" />
      <span aria-hidden className="pointer-events-none absolute left-3 top-3 z-10 h-4 w-4 border-l border-t border-white/25" />
      <span aria-hidden className="pointer-events-none absolute right-3 top-3 z-10 h-4 w-4 border-r border-t border-white/25" />
      <span aria-hidden className="pointer-events-none absolute bottom-[74px] left-3 z-10 h-4 w-4 border-b border-l border-white/15" />
      <span aria-hidden className="pointer-events-none absolute bottom-[74px] right-3 z-10 h-4 w-4 border-b border-r border-white/15" />

      {/* Real core state stays visible in 3D, loading and fallback modes. */}
      <div className="pointer-events-none absolute left-6 top-6 z-10">
        <p className="inline-flex items-center gap-1.5 font-mono text-[8.5px] font-medium uppercase tracking-[0.26em]" style={{ color: meta.color }}>
          <span className="h-1 w-1 rounded-full" style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}` }} />
          Core · 01 · {meta.label}
        </p>
        <p className="mt-1 font-mono text-[8px] uppercase tracking-[0.18em] text-mist-500">
          {halted
            ? 'Agent system halted'
            : mode === 'waiting_approval'
              ? 'Approval required to continue'
              : mode === 'error'
                ? 'An agent reported an error'
                : mode === 'completed'
                  ? 'Recent agent work completed'
                  : counts.running > 0
                    ? `${counts.running} active run${counts.running === 1 ? '' : 's'}`
                    : 'No agent work in flight'}
        </p>
      </div>
      <div className="pointer-events-none absolute right-6 top-6 z-10 text-right">
        <p className="font-mono text-[8.5px] uppercase tracking-[0.22em] text-mist-500">Real workspace state</p>
        <p
          aria-live="polite"
          title={meta.detail}
          className="mt-1 flex items-center justify-end gap-1.5 font-mono text-[8px] uppercase tracking-[0.16em]"
          style={{ color: meta.color }}
        >
          <span className="h-1 w-1 rounded-full" style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}` }} />
          {meta.label}
        </p>
      </div>

      {show3d ? (
        <div className="absolute inset-0 z-[5] transition-opacity duration-1000" style={{ opacity: ready ? 1 : 0 }}>
          <DeckBoundary onError={() => setFailed(true)}>
            <CommandDeckScene counts={counts} mode={mode} onReady={() => setReady(true)} />
          </DeckBoundary>
        </div>
      ) : null}

      {!show3d || !ready ? (
        <div className="absolute inset-0 z-[4] flex flex-col items-center justify-center px-4 pb-16">
          <WorkspaceOrbit counts={counts} />
        </div>
      ) : (
        <div className="pointer-events-none absolute bottom-[84px] right-8 z-10 hidden font-mono text-[8px] uppercase tracking-[0.16em] text-mist-500 sm:block">
          Drag to orbit
        </div>
      )}

      {show3d && ready ? (
        <Legend counts={counts} />
      ) : show3d ? (
        <span className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 font-mono text-[9px] uppercase tracking-[0.24em] text-mist-500">
          Calibrating core…
        </span>
      ) : null}

      {!show3d && ready === false ? (
        <p className="pointer-events-none absolute inset-x-0 bottom-3 z-10 text-center font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">
          Workspace signal · {meta.label} · interactive fallback
        </p>
      ) : null}
    </div>
  );
}
