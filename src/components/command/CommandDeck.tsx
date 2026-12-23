'use client';

import { Component, useEffect, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Boxes, Lightbulb, Network, Bot } from 'lucide-react';
import { WorkspaceOrbit, type OrbitCounts } from './WorkspaceOrbit';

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

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function Legend({ counts }: { counts: OrbitCounts }) {
  const items = [
    { label: 'Ideas', value: counts.ideas, icon: Lightbulb, color: '#b49cff' },
    { label: 'Projects', value: counts.projects, icon: Boxes, color: '#6fd4ff' },
    { label: 'Knowledge', value: counts.knowledge, icon: Network, color: '#58e6c0' },
    { label: 'Agents', value: counts.agents, icon: Bot, color: '#ffbd80' },
  ];
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 grid grid-cols-4 gap-1.5">
      {items.map((it) => (
        <div key={it.label} className="rounded-xl border border-white/[0.07] bg-[#040912]/60 px-2 py-1.5 text-center backdrop-blur-md">
          <span className="mx-auto mb-1 block h-1 w-5 rounded-full" style={{ background: it.color, boxShadow: `0 0 10px ${it.color}` }} />
          <span className="block font-display text-[15px] font-semibold leading-none tabular-nums text-mist-50">{it.value}</span>
          <span className="mt-0.5 block text-[8.5px] font-medium uppercase tracking-[0.12em] text-mist-500">{it.label}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Live workspace core. Uses a real WebGL scene when the device supports it;
 * otherwise, and while loading, shows an interactive SVG readout of the same real counts.
 */
export function CommandDeck({ counts, halted }: { counts: OrbitCounts; halted: boolean }) {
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
    <div className="relative h-[330px] w-full select-none sm:h-[380px] lg:h-[430px]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,rgba(70,150,255,0.18),transparent_62%)]" />
      {show3d ? (
        <div className="absolute inset-0 z-[5] opacity-0 transition-opacity duration-700" style={{ opacity: ready ? 1 : 0 }}>
          <DeckBoundary onError={() => setFailed(true)}>
            <CommandDeckScene counts={counts} onReady={() => setReady(true)} />
          </DeckBoundary>
        </div>
      ) : null}

      {!show3d || !ready ? (
        <div className="absolute inset-0 z-[4] flex flex-col items-center justify-center px-4 pb-14">
          <WorkspaceOrbit counts={counts} />
        </div>
      ) : (
        <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-white/[0.07] bg-[#040912]/55 px-3 py-1 text-[9.5px] font-medium uppercase tracking-[0.18em] text-mist-400 backdrop-blur-md">
          {halted ? 'Agent system halted' : counts.running > 0 ? 'System active' : 'Workspace signal'}
        </div>
      )}

      {show3d ? <Legend counts={counts} /> : null}
      {show3d && !ready ? (
        <span className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 text-[10px] uppercase tracking-[0.2em] text-mist-500">
          Calibrating core…
        </span>
      ) : null}
    </div>
  );
}
