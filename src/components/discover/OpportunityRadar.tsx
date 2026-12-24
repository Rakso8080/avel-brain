'use client';

import { useEffect, useMemo, useState } from 'react';
import { Radar } from 'lucide-react';
import clsx from 'clsx';

interface Signal {
  id: string;
  title: string;
  status: string;
  confidence?: string;
  market_relevance?: string;
}

const STATUS_COLOR: Record<string, string> = {
  new: '#6fd4ff',
  saved: '#5be8c2',
  dismissed: '#7587a2',
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Real-data radar scope. Every blip is a sourced opportunity from the workspace;
 * position is deterministic per record, colour is its real status, and each blip
 * can be hovered and clicked to filter the feed.
 */
export function OpportunityRadar({
  opportunities,
  counts,
  activeRuns,
  filter,
  onFilter,
}: {
  opportunities: Signal[];
  counts: Record<string, number>;
  activeRuns: boolean;
  filter: 'all' | 'new' | 'saved' | 'dismissed';
  onFilter: (status: 'all' | 'new' | 'saved' | 'dismissed') => void;
}) {
  const [hover, setHover] = useState<Signal | null>(null);

  // Clear a tooltip if the live list refreshes without that signal.
  useEffect(() => {
    setHover((current) => (current && opportunities.some((o) => o.id === current.id) ? current : null));
  }, [opportunities]);
  const signals = useMemo(() => {
    const shown = opportunities.slice(0, 26);
    return shown.map((o, i) => {
      const h = hash(o.id || o.title || String(i));
      const angle = (h % 360) * (Math.PI / 180) + i * 0.37;
      const radius = 24 + ((h >>> 9) % 100) / 100 * 68;
      return {
        ...o,
        x: 140 + Math.cos(angle) * radius,
        y: 140 + Math.sin(angle) * radius * 0.94,
      };
    });
  }, [opportunities]);

  const total = counts.all ?? opportunities.length;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="hud-label">Opportunity radar</p>
          <p className="mt-1 text-[12px] text-mist-400">Real findings · click a signal to filter</p>
        </div>
        <span className={clsx('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.12em]', activeRuns ? 'border-azure-400/30 bg-azure-500/10 text-azure-100' : 'border-white/10 bg-white/[0.03] text-mist-400')}>
          <span className={clsx('h-1.5 w-1.5 rounded-full', activeRuns ? 'animate-pulse bg-azure-300' : total > 0 ? 'bg-emerald-300' : 'bg-mist-600')} />
          {activeRuns ? 'Scanning' : total > 0 ? 'Tracked' : 'Idle'}
        </span>
      </div>

      <div className="relative mx-auto mt-2 w-full max-w-[288px] flex-1">
        <svg viewBox="0 0 280 280" className="h-auto w-full overflow-visible" role="group" aria-label={`Opportunity radar with ${total} real findings`}>
          <defs>
            <radialGradient id="radar-bg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#123a63" stopOpacity="0.5" />
              <stop offset="58%" stopColor="#0b1c33" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#040912" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="radar-sweep" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#6fd4ff" stopOpacity="0" />
              <stop offset="100%" stopColor="#6fd4ff" stopOpacity="0.24" />
            </linearGradient>
            <filter id="radar-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="2.6" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <circle cx="140" cy="140" r="124" fill="url(#radar-bg)" stroke="rgba(255,255,255,0.07)" />
          {[104, 76, 48, 22].map((r) => (
            <circle key={r} cx="140" cy="140" r={r} fill="none" stroke="rgba(140,200,255,0.12)" strokeWidth={r === 104 ? 1 : 0.8} strokeDasharray={r === 76 || r === 22 ? '2 5' : undefined} />
          ))}
          <line x1="16" y1="140" x2="264" y2="140" stroke="rgba(140,200,255,0.1)" />
          <line x1="140" y1="16" x2="140" y2="264" stroke="rgba(140,200,255,0.1)" />
          {[45, 135].map((a) => (
            <line key={a} x1="140" y1="140" x2={140 + Math.cos((a * Math.PI) / 180) * 124} y2={140 + Math.sin((a * Math.PI) / 180) * 124} stroke="rgba(140,200,255,0.07)" />
          ))}

          <g
            className={clsx('radar-arm', !activeRuns && total === 0 && 'opacity-30')}
            style={{ transformOrigin: '140px 140px', animationDuration: activeRuns ? '4.2s' : total > 0 ? '7.5s' : '11s' }}
          >
            <path d="M140 140 L264 140 A124 124 0 0 0 220 55 Z" fill="url(#radar-sweep)" />
            <line x1="140" y1="140" x2="264" y2="140" stroke="rgba(150,222,255,0.45)" strokeWidth="1" />
          </g>

          <circle cx="140" cy="140" r="3" fill="#bfe8ff" filter="url(#radar-glow)" />

          {signals.map((s) => {
            const color = STATUS_COLOR[s.status] ?? '#9ab0cc';
            const active = hover?.id === s.id;
            const status = (s.status as 'new' | 'saved' | 'dismissed') || 'new';
            const muted = filter !== 'all' && filter !== status && !active;
            const toggle = () => onFilter(filter === status ? 'all' : status);
            return (
              <g
                key={s.id}
                className="cursor-pointer focus-visible:outline-none"
                onMouseEnter={() => setHover(s)}
                onMouseLeave={() => setHover(null)}
                onClick={toggle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggle();
                  }
                }}
                onFocus={() => setHover(s)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                role="button"
                aria-label={`${s.title} (${s.status}). Activate to filter the feed.`}
                aria-pressed={filter === status}
                opacity={muted ? 0.28 : 1}
              >
                <circle cx={s.x} cy={s.y} r={active ? 13 : 9} fill="none" stroke={color} strokeWidth="1.2" opacity={active ? 0.85 : 0} />
                {/* live ping: each real signal re-pulses as the sweep passes, never on dismissed items */}
                {status !== 'dismissed' ? (
                  <circle
                    className={clsx('radar-ping', !activeRuns && 'radar-ping-idle')}
                    cx={s.x}
                    cy={s.y}
                    r={5}
                    fill="none"
                    stroke={color}
                    strokeWidth="1"
                    opacity={0.5}
                    style={{ animationDelay: `${(hash(s.id) % 36) / 10}s` }}
                  />
                ) : null}
                <circle cx={s.x} cy={s.y} r={active ? 11 : 8} fill={color} opacity={active ? 0.22 : 0.1} />
                <circle cx={s.x} cy={s.y} r={active ? 4.4 : 3.2} fill={color} filter="url(#radar-glow)" />
                <circle cx={s.x} cy={s.y} r={1.3} fill="#ffffff" opacity={0.9} />
              </g>
            );
          })}
        </svg>

        {total === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
            <Radar size={20} className="text-mist-600" />
            <p className="mt-2 text-[12px] font-medium text-mist-300">No signals yet</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-mist-500">Run a scan to place real findings on the radar.</p>
          </div>
        ) : null}

        {hover ? (
          <div className="pointer-events-none absolute inset-x-3 bottom-0 rounded-xl border border-white/10 bg-[#060c16]/92 px-3 py-2 text-center shadow-[0_18px_36px_-14px_rgba(0,0,0,0.9)] backdrop-blur-md">
            <p className="line-clamp-1 text-[11.5px] font-medium text-mist-50">{hover.title}</p>
            <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-mist-500">
              {hover.status} {hover.confidence ? `· confidence ${hover.confidence}` : ''} {hover.market_relevance ? `· relevance ${hover.market_relevance}` : ''}
            </p>
          </div>
        ) : null}
      </div>

      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {(
          [
            ['all', 'All', '#bfe2ff'],
            ['new', 'New', '#6fd4ff'],
            ['saved', 'Saved', '#5be8c2'],
            ['dismissed', 'Dismissed', '#7587a2'],
          ] as const
        ).map(([key, label, color]) => (
          <button
            key={key}
            type="button"
            onClick={() => onFilter(key)}
            aria-pressed={filter === key}
            className={clsx(
              'group rounded-xl border px-1.5 py-2 text-center transition hover:border-white/15 hover:bg-white/[0.05]',
              filter === key ? 'border-white/25 bg-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]' : 'border-white/[0.06] bg-white/[0.025]'
            )}
          >
            <span className="mx-auto block h-1 w-4 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}99` }} />
            <span className="mt-1 block font-display text-[17px] font-semibold leading-none tabular-nums text-mist-50">{counts[key] ?? 0}</span>
            <span className="mt-1 block text-[8.5px] font-medium uppercase tracking-[0.1em] text-mist-500">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
