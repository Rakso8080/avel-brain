'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';

export interface OrbitCounts {
  ideas: number;
  projects: number;
  knowledge: number;
  agents: number;
  running: number;
}

const SEGMENTS = [
  { key: 'ideas', label: 'Ideas', href: '/ideas', color: '#b49cff', angle: -90 },
  { key: 'projects', label: 'Active projects', href: '/projects', color: '#6fd4ff', angle: 0 },
  { key: 'knowledge', label: 'Knowledge nodes', href: '/knowledge', color: '#58e6c0', angle: 90 },
  { key: 'agents', label: 'Agents', href: '/agents', color: '#ffbd80', angle: 180 },
] as const;

/**
 * Real-data radial readout. Each arc is scaled against the largest real count,
 * and clicking a segment opens its module.
 */
export function WorkspaceOrbit({ counts }: { counts: OrbitCounts }) {
  const router = useRouter();
  const [active, setActive] = useState<string | null>(null);
  const total = counts.ideas + counts.projects + counts.knowledge + counts.agents;
  const max = Math.max(1, counts.ideas, counts.projects, counts.knowledge, counts.agents);
  const R = 92;
  const C = 2 * Math.PI * R;
  const quarter = C / 4 - 14;

  const metas = useMemo(
    () =>
      SEGMENTS.map((s, i) => {
        const value = counts[s.key];
        const frac = Math.max(value > 0 ? 0.06 : 0.012, value / max);
        const arc = Math.max(2, quarter * frac);
        return { ...s, value, arc, offset: -(C / 4) * i - 7, i };
      }),
    [counts, max, quarter]
  );

  return (
    <div className="relative mx-auto flex aspect-square w-full max-w-[330px] items-center justify-center">
      <div className="absolute inset-[12%] rounded-full bg-[radial-gradient(circle,rgba(100,170,255,0.16),transparent_68%)] blur-xl" />
      <svg viewBox="0 0 240 240" className="h-full w-full overflow-visible" role="group" aria-label={`Workspace signal: ${total} real records across ideas, projects, knowledge and agents`}>
        <defs>
          <filter id="orbit-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <circle cx="120" cy="120" r="112" fill="none" stroke="rgba(255,255,255,0.05)" />
        <circle cx="120" cy="120" r="108" fill="none" stroke="rgba(255,255,255,0.035)" strokeDasharray="1 7" />
        <circle cx="120" cy="120" r={R} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="10" />
        {metas.map((m) => (
          <circle
            key={m.key}
            cx="120"
            cy="120"
            r={R}
            fill="none"
            stroke={m.color}
            strokeWidth={active === m.key ? 12 : 9}
            strokeLinecap="round"
            strokeDasharray={`${m.arc} ${C - m.arc}`}
            strokeDashoffset={m.offset - C * 0.25}
            opacity={active && active !== m.key ? 0.28 : 0.95}
            filter="url(#orbit-glow)"
            className="cursor-pointer transition-[stroke-width,opacity] duration-300 focus-visible:outline-none"
            onMouseEnter={() => setActive(m.key)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(m.key)}
            onBlur={() => setActive(null)}
            onClick={() => router.push(m.href)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                router.push(m.href);
              }
            }}
            tabIndex={0}
            role="button"
            aria-label={`${m.label}: ${m.value}. Open ${m.label}.`}
            style={{ pointerEvents: 'stroke' }}
          />
        ))}
        <circle cx="120" cy="120" r="63" fill="rgba(4,9,17,0.78)" stroke="rgba(255,255,255,0.1)" />
        <circle cx="120" cy="120" r="58" fill="none" stroke="rgba(255,255,255,0.04)" strokeDasharray="2 6" />
        {metas.map((m) => {
          const pos: Record<string, [number, number, 'start' | 'middle' | 'end']> = {
            ideas: [10, 26, 'start'],
            projects: [230, 26, 'end'],
            agents: [10, 222, 'start'],
            knowledge: [230, 222, 'end'],
          };
          const [lx, ly, anchor] = pos[m.key] ?? ([120, 26, 'middle'] as const);
          const short = m.key === 'projects' ? 'Projects' : m.key === 'knowledge' ? 'Knowledge' : m.key === 'agents' ? 'Agents' : 'Ideas';
          return (
            <text
              key={`label-${m.key}`}
              x={lx}
              y={ly}
              textAnchor={anchor}
              fontSize="7.5"
              letterSpacing="0.6"
              className="pointer-events-none font-mono uppercase"
              fill={active === m.key ? '#eaf4ff' : 'rgba(180,196,220,0.85)'}
              stroke="#050a13"
              strokeWidth="2.4"
              paintOrder="stroke"
            >
              {short} {m.value}
            </text>
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.24em] text-mist-500">{active ? metas.find((m) => m.key === active)?.label : 'Live records'}</span>
        <span className="mt-1 font-display text-[42px] font-semibold leading-none tracking-[-0.04em] text-mist-50 tabular-nums">
          {active ? counts[active as keyof OrbitCounts] : total}
        </span>
        <span className={clsx('mt-1.5 inline-flex items-center gap-1.5 text-[10px]', counts.running > 0 ? 'text-azure-200' : 'text-mist-500')}>
          <span className={clsx('h-1.5 w-1.5 rounded-full', counts.running > 0 ? 'animate-pulse bg-emerald-300' : 'bg-mist-600')} />
          {counts.running > 0 ? `${counts.running} agent${counts.running === 1 ? '' : 's'} working` : 'agents idle'}
        </span>
      </div>
      {metas.map((m) => {
        const rad = (m.angle * Math.PI) / 180;
        return (
          <span
            key={m.key}
            className="pointer-events-none absolute h-2 w-2 rounded-full ring-4 ring-[#050a13]"
            style={{
              background: m.color,
              left: `calc(50% + ${Math.cos(rad) * 37.5}% - 4px)`,
              top: `calc(50% + ${Math.sin(rad) * 37.5}% - 4px)`,
              boxShadow: `0 0 12px ${m.color}`,
              opacity: active && active !== m.key ? 0.3 : 1,
            }}
          />
        );
      })}
    </div>
  );
}
