'use client';

import { useEffect, useId, useRef, useState } from 'react';
import clsx from 'clsx';

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export interface HBarDatum {
  label: string;
  value: number;
  sub?: string;
  tone?: 'azure' | 'emerald' | 'amber' | 'rose' | 'violet';
}

const TONE_BAR: Record<string, string> = {
  azure: 'from-azure-600 via-azure-400 to-azure-200',
  emerald: 'from-emerald-600 via-emerald-400 to-emerald-200',
  amber: 'from-amber-600 via-amber-400 to-amber-200',
  rose: 'from-rose-600 via-rose-400 to-rose-200',
  violet: 'from-violet-600 via-violet-400 to-violet-200',
};

const TONE_TEXT: Record<string, string> = {
  azure: '#96cbff',
  emerald: '#6ee7b7',
  amber: '#fcd34d',
  rose: '#fda4af',
  violet: '#c4b5fd',
};

export function HBarChart({
  data,
  format,
  emptyLabel = 'No data yet',
  className,
}: {
  data: HBarDatum[];
  format?: (n: number) => string;
  emptyLabel?: string;
  className?: string;
}) {
  const rows = data.filter((d) => d.value > 0 || d.value < 0);
  const [hover, setHover] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setMounted(true), 40);
    return () => window.clearTimeout(t);
  }, []);
  if (rows.length === 0) return <p className={clsx('py-6 text-center text-[12.5px] text-mist-500', className)}>{emptyLabel}</p>;
  const max = Math.max(1, ...rows.map((d) => Math.abs(d.value)));
  const total = rows.reduce((s, d) => s + Math.abs(d.value), 0) || 1;
  return (
    <div className={clsx('space-y-3', className)}>
      {rows.map((d, i) => {
        const pct = Math.max(2, (Math.abs(d.value) / max) * 100);
        const tone = d.tone ?? 'azure';
        return (
          <div
            key={`${d.label}-${i}`}
            className="group relative rounded-lg px-1 py-0.5 transition-colors hover:bg-white/[0.035]"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            title={`${d.label}: ${format ? format(d.value) : d.value}${d.sub ? ` (${d.sub})` : ''}`}
          >
            <div className="flex items-baseline justify-between gap-3 text-[12px]">
              <span className="min-w-0 truncate capitalize text-mist-300 transition-colors group-hover:text-mist-100">{d.label}</span>
              <span className="shrink-0 font-mono text-[11.5px] font-medium tabular-nums text-mist-100">
                {format ? format(d.value) : d.value}
                {d.sub ? <span className="ml-1.5 font-sans font-normal text-mist-500">{d.sub}</span> : null}
              </span>
            </div>
            <div className="relative mt-1.5 h-[5px] w-full overflow-hidden rounded-full bg-white/[0.055]">
              <div
                className={clsx('relative h-full rounded-full bg-gradient-to-r transition-[width,filter] duration-700 ease-out', TONE_BAR[tone], hover === i && 'brightness-125')}
                style={{ width: mounted ? `${pct}%` : '0%', boxShadow: hover === i ? `0 0 16px ${TONE_TEXT[tone]}66` : undefined }}
              >
                <span className="absolute inset-0 rounded-full bg-gradient-to-b from-white/35 to-transparent opacity-60" />
                <span className="absolute -right-0.5 top-1/2 h-[7px] w-[7px] -translate-y-1/2 rounded-full bg-white/90" style={{ boxShadow: `0 0 10px ${TONE_TEXT[tone]}` }} />
              </div>
            </div>
            <span className="pointer-events-none absolute -bottom-0.5 left-1 h-px bg-white/10 transition-all duration-300 group-hover:w-[calc(100%-8px)]" style={{ width: 0 }} />
            <span className="sr-only">{Math.round((Math.abs(d.value) / total) * 100)}% of charted total</span>
          </div>
        );
      })}
    </div>
  );
}

export interface VBarDatum {
  label: string;
  value: number;
  hint?: string;
  /** optional inner segments summing to value, drawn as stacked parts */
  parts?: { value: number; className: string }[];
}

export function VBarChart({
  data,
  height = 150,
  format,
  emptyLabel = 'No data yet',
  className,
}: {
  data: VBarDatum[];
  height?: number;
  format?: (n: number) => string;
  emptyLabel?: string;
  className?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <p className={clsx('py-6 text-center text-[12.5px] text-mist-500', className)}>{emptyLabel}</p>;
  const step = Math.max(1, Math.ceil(data.length / 7));
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  const fmt = format ?? ((n: number) => String(n));
  const active = hover !== null ? data[hover] : null;

  return (
    <div className={clsx('relative', className)}>
      {active && hover !== null ? (
        <div
          className="pointer-events-none absolute -top-2 z-20 w-max max-w-[260px] -translate-y-full rounded-xl border border-white/10 bg-[#070d17]/95 px-3 py-2 text-[11px] leading-relaxed text-mist-200 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl"
          style={{ left: `${clamp(((hover + 0.5) / data.length) * 100, 10, 90)}%`, transform: 'translate(-50%, -100%)' }}
        >
          {active.hint ?? (
            <>
              <span className="block font-medium text-mist-50">{active.label}</span>
              <span className="text-azure-200">{fmt(active.value)}</span>
            </>
          )}
        </div>
      ) : null}
      <div className="relative flex items-end gap-[3px]" style={{ height }} role="img" aria-label={`Bar chart with ${data.length} entries`}>
        {/* subtle measurement guides */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 inset-y-0 flex flex-col justify-between">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="block h-px w-full bg-white/[0.045]" />
          ))}
        </div>
        {data.map((d, i) => {
          const h = d.value > 0 ? Math.max(4, Math.round((d.value / max) * 100)) : 0;
          const isHover = hover === i;
          const isPeak = i === peak && d.value > 0;
          return (
            <div
              key={i}
              tabIndex={0}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className="group relative flex h-full min-w-0 flex-1 cursor-crosshair items-end outline-none"
              aria-label={d.hint ?? `${d.label}: ${fmt(d.value)}`}
            >
              <div className="relative h-full w-full">
                <div className="absolute inset-x-0 bottom-0 top-0 flex flex-col justify-end">
                  <div
                    className="chart-bar relative w-full overflow-hidden rounded-t-[4px] transition-[filter,box-shadow] duration-300"
                    style={{
                      height: `${h}%`,
                      animationDelay: `${Math.min(i * 26, 420)}ms`,
                      filter: isHover || isPeak ? 'brightness(1.22)' : hover !== null ? 'brightness(0.72)' : undefined,
                      boxShadow: isPeak || isHover ? '0 0 22px -4px rgba(111,212,255,0.65)' : undefined,
                    }}
                  >
                    {d.parts && d.parts.length > 0 ? (
                      <div className="flex h-full w-full flex-col-reverse overflow-hidden">
                        {d.parts.map((p, j) => (
                          <div key={j} className={p.className} style={{ height: `${d.value > 0 ? (Math.max(0, p.value) / d.value) * 100 : 0}%` }} />
                        ))}
                      </div>
                    ) : (
                      <div className="relative h-full w-full bg-gradient-to-t from-azure-700/55 via-azure-400/80 to-cyan-200">
                        <span className="absolute inset-0 bg-gradient-to-b from-white/35 to-transparent opacity-50" />
                        <span className="absolute inset-x-0 top-0 h-px bg-white/80" />
                      </div>
                    )}
                  </div>
                </div>
                {/* hover marker */}
                <span
                  aria-hidden
                  className={clsx('pointer-events-none absolute inset-x-0 bottom-0 top-0 rounded-md transition-opacity', isHover ? 'opacity-100' : 'opacity-0')}
                  style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.12)', background: 'linear-gradient(180deg, rgba(255,255,255,0.05), transparent)' }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-[3px]">
        {data.map((d, i) => (
          <div key={i} className={clsx('min-w-0 flex-1 truncate text-center font-mono text-[9px] tabular-nums transition-colors', hover === i ? 'text-mist-100' : 'text-mist-500')}>
            {i % step === 0 || i === data.length - 1 ? d.label : ''}
          </div>
        ))}
      </div>
    </div>
  );
}

export interface LineSeries {
  name: string;
  color: string;
  values: number[];
}

function niceNumber(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 0 : 1)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}${Math.round(abs * 100) / 100}`;
}

function smoothPath(points: [number, number][]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0][0]} ${points[0][1]}`;
  let d = `M ${points[0][0].toFixed(2)} ${points[0][1].toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6.2;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6.2;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6.2;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6.2;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}

export function LineChart({
  series,
  labels,
  height = 230,
  formatY,
  emptyLabel = 'No data yet',
}: {
  series: LineSeries[];
  labels: string[];
  height?: number;
  formatY?: (n: number) => string;
  emptyLabel?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  const padL = 54;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const all = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const fmt = formatY ?? niceNumber;

  if (all.length === 0 || labels.length === 0) return <p className="py-6 text-center text-[12.5px] text-mist-500">{emptyLabel}</p>;

  let min = Math.min(0, ...all);
  let max = Math.max(0, ...all);
  if (min === max) max = min + 1;
  const span = max - min;
  max += span * 0.08;
  if (min < 0) min -= span * 0.08;
  const n = Math.max(1, labels.length - 1);
  const x = (i: number) => padL + (i / n) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const ticks = 4;
  const gridVals = Array.from({ length: ticks + 1 }, (_, i) => min + ((max - min) * i) / ticks);
  const xStep = Math.max(1, Math.ceil(labels.length / 6));
  const baseline = clamp(y(0), padT, H - padB);

  const paths = series.map((s) => {
    const points: [number, number][] = s.values.map((v, i) => [x(i), y(v)]);
    const line = smoothPath(points);
    const area = points.length > 1 ? `${line} L ${points[points.length - 1][0].toFixed(2)} ${baseline.toFixed(2)} L ${points[0][0].toFixed(2)} ${baseline.toFixed(2)} Z` : '';
    return { ...s, points, line, area };
  });

  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    if (sx < padL - 14 || sx > W - padR + 14) {
      setHover(null);
      return;
    }
    const idx = clamp(Math.round(((sx - padL) / (W - padL - padR)) * n), 0, labels.length - 1);
    setHover(idx);
  }

  const activeIndex = hover !== null ? clamp(hover, 0, labels.length - 1) : null;

  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[11.5px] text-mist-300">
            <span className="h-[3px] w-4 rounded-full" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}88` }} />
            {s.name}
          </span>
        ))}
        {activeIndex !== null ? (
          <span className="ml-auto rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] tabular-nums text-mist-200">
            {labels[activeIndex]}
          </span>
        ) : (
          <span className="ml-auto font-mono text-[9.5px] uppercase tracking-[0.16em] text-mist-500">Hover to inspect</span>
        )}
      </div>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y select-none overflow-visible"
          role="img"
          aria-label={`Line chart: ${series.map((s) => s.name).join(', ')}`}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            {paths.map((p, idx) => (
              <linearGradient key={idx} id={`area-${uid}-${idx}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={p.color} stopOpacity="0.28" />
                <stop offset="55%" stopColor={p.color} stopOpacity="0.08" />
                <stop offset="100%" stopColor={p.color} stopOpacity="0" />
              </linearGradient>
            ))}
            <filter id={`glow-${uid}`} x="-20%" y="-30%" width="140%" height="160%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {gridVals.map((gv, i) => (
            <g key={i}>
              <line x1={padL} x2={W - padR} y1={y(gv)} y2={y(gv)} stroke="rgba(255,255,255,0.055)" strokeWidth="1" strokeDasharray={i === 0 ? undefined : '2 5'} />
              <text x={padL - 9} y={y(gv) + 3.5} textAnchor="end" fontSize="9.5" fill="rgba(163,179,204,0.62)" className="font-mono tabular-nums">
                {fmt(gv)}
              </text>
            </g>
          ))}
          {min < 0 && max > 0 ? <line x1={padL} x2={W - padR} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.22)" strokeWidth="1" strokeDasharray="3 3" /> : null}
          {labels.map((lb, i) =>
            i % xStep === 0 || i === labels.length - 1 ? (
              <text key={i} x={x(i)} y={H - 7} textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'} fontSize="9.5" fill="rgba(163,179,204,0.58)" className="font-mono">
                {lb}
              </text>
            ) : null
          )}

          {paths.map((p, idx) =>
            p.area ? <path key={`area-${idx}`} d={p.area} fill={`url(#area-${uid}-${idx})`} className="pointer-events-none" /> : null
          )}

          {activeIndex !== null ? (
            <line x1={x(activeIndex)} x2={x(activeIndex)} y1={padT} y2={H - padB} stroke="rgba(255,255,255,0.22)" strokeWidth="1" strokeDasharray="3 3" className="pointer-events-none" />
          ) : null}

          {paths.map((p, idx) => {
            const last = p.values.length - 1;
            const hoverY = activeIndex !== null ? p.values[activeIndex] : null;
            return (
              <g key={p.name}>
                <path
                  d={p.line}
                  fill="none"
                  stroke={p.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  pathLength={1}
                  className="chart-line pointer-events-none"
                  style={{ animationDelay: `${idx * 140}ms`, filter: `drop-shadow(0 0 7px ${p.color}88)` }}
                />
                {last >= 0 ? (
                  <g className="pointer-events-none">
                    <circle cx={x(last)} cy={y(p.values[last])} r="4.5" fill={p.color} opacity="0.25" />
                    <circle cx={x(last)} cy={y(p.values[last])} r="2.6" fill="#fff" stroke={p.color} strokeWidth="1.5" />
                  </g>
                ) : null}
                {activeIndex !== null && hoverY != null ? (
                  <g className="pointer-events-none" filter={`url(#glow-${uid})`}>
                    <circle cx={x(activeIndex)} cy={y(hoverY)} r="7" fill={p.color} opacity="0.22" />
                    <circle cx={x(activeIndex)} cy={y(hoverY)} r="3.4" fill="#06101c" stroke={p.color} strokeWidth="2" />
                  </g>
                ) : null}
              </g>
            );
          })}
        </svg>

        {activeIndex !== null ? (
          <div
            className="pointer-events-none absolute top-1 z-10 w-max max-w-[230px] rounded-xl border border-white/10 bg-[#060c16]/95 px-3 py-2 text-[11px] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.95)] backdrop-blur-xl"
            style={{ left: `${clamp((x(activeIndex) / W) * 100, 13, 84)}%`, transform: 'translateX(-50%)' }}
          >
            <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-mist-500">{labels[activeIndex]}</p>
            {series.map((s) => (
              <p key={s.name} className="mt-1 flex items-center justify-between gap-4 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5 text-mist-300">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
                  {s.name}
                </span>
                <span className="font-mono font-medium tabular-nums text-mist-50">{fmt(s.values[activeIndex] ?? 0)}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
