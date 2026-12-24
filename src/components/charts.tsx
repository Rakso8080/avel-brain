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

/** Precision horizontal measurement rows: hairline track, exact end tick, monospace index. */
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
    <div className={clsx('divide-y divide-white/[0.045]', className)}>
      {rows.map((d, i) => {
        const pct = Math.max(1.5, (Math.abs(d.value) / max) * 100);
        const tone = d.tone ?? 'azure';
        return (
          <div
            key={`${d.label}-${i}`}
            className="group relative py-[7px] first:pt-1 last:pb-1"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            title={`${d.label}: ${format ? format(d.value) : d.value}${d.sub ? ` (${d.sub})` : ''}`}
          >
            <div className="flex items-baseline gap-2.5 text-[12px]">
              <span className="w-4 shrink-0 font-mono text-[9px] tabular-nums text-mist-600">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1 truncate capitalize text-mist-300 transition-colors group-hover:text-mist-100">{d.label}</span>
              {d.sub ? <span className="hidden shrink-0 max-w-[46%] truncate text-[10.5px] text-mist-500 sm:inline">{d.sub}</span> : null}
              <span className="shrink-0 font-mono text-[11.5px] font-medium tabular-nums text-mist-50">{format ? format(d.value) : d.value}</span>
            </div>
            <div className="relative mt-[6px] h-[2px] w-full overflow-visible bg-white/[0.055]" style={{ marginLeft: '26px', width: 'calc(100% - 26px)' }}>
              <div
                className={clsx('relative h-full bg-gradient-to-r transition-[width,filter,opacity] duration-700 ease-out', TONE_BAR[tone], hover === null || hover === i ? 'opacity-100' : 'opacity-45')}
                style={{
                  width: mounted ? `${pct}%` : '0%',
                  transitionDelay: `${Math.min(i * 45, 360)}ms`,
                  boxShadow: hover === i ? `0 0 14px ${TONE_TEXT[tone]}55` : undefined,
                }}
              >
                <span className="absolute inset-0 bg-gradient-to-b from-white/40 to-transparent opacity-50" />
                <span
                  aria-hidden
                  className="absolute -top-[3px] right-0 h-[8px] w-px transition-all duration-300"
                  style={{ background: TONE_TEXT[tone], opacity: hover === i ? 1 : 0.72, boxShadow: hover === i ? `0 0 8px ${TONE_TEXT[tone]}` : undefined }}
                />
              </div>
              {hover === i ? <span aria-hidden className="absolute inset-x-0 -top-1 h-px bg-white/[0.06]" style={{ width: `${pct}%` }} /> : null}
            </div>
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

/** Precision vertical columns: square caps, hairline rails, a fine peak tick and instrument tooltip. */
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
  const sparse = data.length < 8;

  return (
    <div className={clsx('relative', className)}>
      {/* fine measurement guides across the full plot width */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 flex flex-col justify-between" style={{ height }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={clsx('block w-full', i === 4 ? 'h-px bg-white/[0.1]' : 'h-px bg-white/[0.04]')} />
        ))}
      </div>
      <span aria-hidden className="pointer-events-none absolute left-0 top-0 w-px bg-white/[0.08]" style={{ height }} />
      <div className="relative mx-auto" style={sparse ? { maxWidth: `${data.length * 46}px` } : undefined}>
      {active && hover !== null ? (
        <div
          className="pointer-events-none absolute -top-3 z-20 w-max max-w-[260px] -translate-y-full rounded-[3px] border border-white/[0.12] bg-[#050b14]/96 px-3 py-2 text-[11px] leading-relaxed text-mist-200 shadow-[0_20px_44px_-14px_rgba(0,0,0,0.95)] backdrop-blur-xl"
          style={{ left: `${clamp(((hover + 0.5) / data.length) * 100, 12, 88)}%`, transform: 'translate(-50%, -100%)' }}
        >
          <span aria-hidden className="pointer-events-none absolute left-0 top-0 h-2 w-2 border-l border-t border-azure-200/70" />
          <span aria-hidden className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b border-r border-azure-200/45" />
          {active.hint ?? (
            <>
              <span className="block font-medium text-mist-50">{active.label}</span>
              <span className="font-mono text-azure-200">{fmt(active.value)}</span>
            </>
          )}
        </div>
      ) : null}
      <div className="relative flex items-end gap-[2px]" style={{ height }} role="group" aria-label={`Bar chart with ${data.length} entries`}>
        {data.map((d, i) => {
          const h = d.value > 0 ? Math.max(2, (d.value / max) * 100) : 0;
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
              className="group relative flex h-full min-w-0 flex-1 cursor-crosshair items-end focus-visible:bg-white/[0.035]"
              aria-label={d.hint ?? `${d.label}: ${fmt(d.value)}`}
            >
              <div className="relative h-full w-full">
                {isHover ? (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-[-1px] inset-y-0 border-x border-white/[0.07] bg-gradient-to-b from-white/[0.055] to-transparent"
                  />
                ) : null}
                {d.value > 0 ? (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 h-px -translate-x-1/2 bg-white"
                    style={{
                      ...(h >= 99 ? { top: '4px' } : { bottom: `calc(${h}% + 3px)` }),
                      width: isPeak || isHover ? '70%' : '38%',
                      opacity: isPeak || isHover ? 0.85 : 0.35,
                    }}
                  />
                ) : null}
                <div className="absolute inset-x-0 bottom-0 top-0 flex flex-col justify-end">
                  <div
                    className="chart-bar relative w-full overflow-hidden rounded-t-[1px] transition-[filter,opacity] duration-300"
                    style={{
                      height: `${h}%`,
                      animationDelay: `${Math.min(i * 28, 420)}ms`,
                      paddingLeft: '10%',
                      paddingRight: '10%',
                      filter: isHover || isPeak ? 'brightness(1.24)' : hover !== null ? 'brightness(0.62) saturate(0.8)' : undefined,
                    }}
                  >
                    <div
                      className="relative h-full w-full overflow-hidden"
                      style={isPeak || isHover ? { boxShadow: '0 0 22px -4px rgba(111,212,255,0.55)' } : undefined}
                    >
                      {d.parts && d.parts.length > 0 ? (
                        <div className="flex h-full w-full flex-col-reverse">
                          {d.parts.map((p, j) => (
                            <div key={j} className={p.className} style={{ height: `${d.value > 0 ? (Math.max(0, p.value) / d.value) * 100 : 0}%` }} />
                          ))}
                        </div>
                      ) : (
                        <div className="relative h-full w-full bg-gradient-to-t from-azure-700/45 via-azure-400/75 to-cyan-200/95">
                          <span className="absolute inset-0 bg-gradient-to-r from-white/[0.06] via-transparent to-black/[0.16]" />
                          <span className="absolute inset-x-0 top-0 h-px bg-white/85" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-[2px] border-t border-white/[0.045] pt-1.5">
        {data.map((d, i) => (
          <div
            key={i}
            className={clsx(
              'min-w-0 flex-1 truncate text-center font-mono text-[9px] tabular-nums transition-colors',
              hover === i ? 'text-mist-100' : 'text-mist-500'
            )}
          >
            {i % step === 0 || i === data.length - 1 ? d.label : ''}
          </div>
        ))}
      </div>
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

/** Scientific line chart: hairline grid, gradient strokes, gradient area fill, exact crosshair and edge value tag. */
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
  const padL = 50;
  const padT = 18;
  const padB = 28;
  const all = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const fmt = formatY ?? niceNumber;
  const singleLastValue = series.length === 1 && series[0].values.length > 0 ? series[0].values[series[0].values.length - 1] : null;
  const singleTagText = singleLastValue != null ? fmt(singleLastValue) : '';
  const singleTagWidth = singleTagText.length * 5.8 + 14;
  const padR = singleLastValue != null ? Math.min(160, Math.max(56, singleTagWidth + 18)) : 20;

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
  const single = paths.length === 1 ? paths[0] : null;
  const singleLast = single && single.values.length > 0 ? single.values.length - 1 : -1;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-white/[0.045] pb-2">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[11px] text-mist-300">
            <span className="h-[2px] w-5" style={{ background: s.color, boxShadow: `0 0 8px ${s.color}77` }} />
            {s.name}
          </span>
        ))}
        {activeIndex !== null ? (
          <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.16em] tabular-nums text-mist-100">
            <span className="text-mist-500">T </span>
            {labels[activeIndex]}
          </span>
        ) : (
          <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.18em] text-mist-500">Hover to inspect</span>
        )}
      </div>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y select-none overflow-visible"
          role="img"
          tabIndex={0}
          aria-label={
            activeIndex !== null
              ? `Line chart at ${labels[activeIndex]}: ${series.map((s) => `${s.name} ${fmt(s.values[activeIndex] ?? 0)}`).join(', ')}`
              : `Line chart: ${series.map((s) => s.name).join(', ')}. Use the left and right arrow keys to inspect values.`
          }
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover((h) => h ?? labels.length - 1)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              setHover((h) => clamp((h ?? labels.length - 1) + (e.key === 'ArrowRight' ? 1 : -1), 0, labels.length - 1));
            } else if (e.key === 'Escape') {
              setHover(null);
            }
          }}
        >
          <defs>
            {paths.map((p, idx) => (
              <linearGradient key={`area-${idx}`} id={`area-${uid}-${idx}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={p.color} stopOpacity="0.26" />
                <stop offset="48%" stopColor={p.color} stopOpacity="0.07" />
                <stop offset="100%" stopColor={p.color} stopOpacity="0" />
              </linearGradient>
            ))}
            {paths.map((p, idx) => (
              <linearGradient key={`stroke-${idx}`} id={`stroke-${uid}-${idx}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={p.color} stopOpacity="0.55" />
                <stop offset="30%" stopColor={p.color} stopOpacity="1" />
                <stop offset="100%" stopColor={p.color} stopOpacity="0.9" />
              </linearGradient>
            ))}
            <filter id={`glow-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* plot frame corners */}
          <g aria-hidden stroke="rgba(255,255,255,0.22)" strokeWidth="1" fill="none">
            <path d={`M ${padL} ${padT + 7} V ${padT} H ${padL + 7}`} />
            <path d={`M ${W - padR - 7} ${H - padB} H ${W - padR} V ${H - padB - 7}`} />
            <path d={`M ${padL} ${H - padB - 7} V ${H - padB} H ${padL + 6}`} />
          </g>

          {gridVals.map((gv, i) => (
            <g key={i}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y(gv)}
                y2={y(gv)}
                stroke={i === 0 ? 'rgba(255,255,255,0.11)' : 'rgba(255,255,255,0.052)'}
                strokeWidth="1"
                strokeDasharray={i === 0 ? undefined : '1 5'}
              />
              <line x1={padL - 3} x2={padL} y1={y(gv)} y2={y(gv)} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
              <text x={padL - 9} y={y(gv) + 3.2} textAnchor="end" fontSize="9" fill="rgba(160,177,202,0.66)" className="font-mono tabular-nums">
                {fmt(gv)}
              </text>
            </g>
          ))}
          {min < 0 && max > 0 ? <line x1={padL} x2={W - padR} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.24)" strokeWidth="1" strokeDasharray="3 3" /> : null}

          {labels.map((lb, i) =>
            i % xStep === 0 || i === labels.length - 1 ? (
              <g key={i}>
                <line x1={x(i)} x2={x(i)} y1={H - padB} y2={H - padB + 3} stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
                <text
                  x={x(i)}
                  y={H - 8}
                  textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}
                  fontSize="9"
                  fill="rgba(160,177,202,0.6)"
                  className="font-mono"
                >
                  {lb}
                </text>
              </g>
            ) : null
          )}

          {paths.map((p, idx) =>
            p.area ? <path key={`area-${idx}`} d={p.area} fill={`url(#area-${uid}-${idx})`} className="pointer-events-none" /> : null
          )}

          {activeIndex !== null ? (
            <g className="pointer-events-none">
              <rect x={x(activeIndex) - 1.5} y={padT} width="3" height={H - padT - padB} fill="rgba(255,255,255,0.025)" />
              <line x1={x(activeIndex)} x2={x(activeIndex)} y1={padT} y2={H - padB} stroke="rgba(255,255,255,0.24)" strokeWidth="1" strokeDasharray="2 3" />
            </g>
          ) : null}

          {paths.map((p, idx) => {
            const last = p.values.length - 1;
            const hoverY = activeIndex !== null ? p.values[activeIndex] : null;
            return (
              <g key={p.name}>
                <path
                  d={p.line}
                  fill="none"
                  stroke={`url(#stroke-${uid}-${idx})`}
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  pathLength={1}
                  className="chart-line pointer-events-none"
                  style={{ animationDelay: `${idx * 140}ms`, filter: `drop-shadow(0 0 6px ${p.color}66)` }}
                />
                {last >= 0 ? (
                  <g className="pointer-events-none">
                    <circle cx={x(last)} cy={y(p.values[last])} r="6.5" fill={p.color} opacity="0.16" />
                    <rect x={x(last) - 2.5} y={y(p.values[last]) - 2.5} width="5" height="5" fill="#06101c" stroke={p.color} strokeWidth="1.5" />
                  </g>
                ) : null}
                {activeIndex !== null && hoverY != null ? (
                  <g className="pointer-events-none" filter={`url(#glow-${uid})`}>
                    <circle cx={x(activeIndex)} cy={y(hoverY)} r="8" fill={p.color} opacity="0.18" />
                    <circle cx={x(activeIndex)} cy={y(hoverY)} r="3.4" fill="#06101c" stroke={p.color} strokeWidth="1.8" />
                  </g>
                ) : null}
              </g>
            );
          })}

          {/* single-series edge value tag */}
          {single && singleLast >= 0 && activeIndex === null ? (
            <g className="pointer-events-none">
              <line
                x1={x(singleLast) + 6}
                x2={x(singleLast) + 12}
                y1={y(single.values[singleLast])}
                y2={y(single.values[singleLast])}
                stroke={single.color}
                strokeOpacity="0.45"
                strokeWidth="1"
              />
              <rect
                x={x(singleLast) + 12}
                y={y(single.values[singleLast]) - 9}
                width={singleTagWidth}
                height="18"
                rx="2"
                fill="#07111d"
                stroke={single.color}
                strokeOpacity="0.38"
                strokeWidth="1"
              />
              <text
                x={x(singleLast) + 18}
                y={y(single.values[singleLast]) + 3.2}
                fontSize="9"
                fill={single.color}
                className="font-mono tabular-nums"
              >
                {fmt(single.values[singleLast])}
              </text>
            </g>
          ) : null}
        </svg>

        {activeIndex !== null ? (
          <div
            className="pointer-events-none absolute top-2 z-10 w-max max-w-[240px] rounded-[3px] border border-white/[0.12] bg-[#050b14]/96 px-3 py-2 text-[11px] shadow-[0_20px_46px_-14px_rgba(0,0,0,0.95)] backdrop-blur-xl"
            style={{ left: `${clamp((x(activeIndex) / W) * 100, 15, 80)}%`, transform: 'translateX(-50%)' }}
            aria-live="polite"
          >
            <span aria-hidden className="pointer-events-none absolute left-0 top-0 h-2 w-2 border-l border-t border-azure-200/70" />
            <span aria-hidden className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b border-r border-azure-200/45" />
            <p className="border-b border-white/[0.07] pb-1 font-mono text-[9px] uppercase tracking-[0.16em] text-mist-500">{labels[activeIndex]}</p>
            {series.map((s) => (
              <p key={s.name} className="mt-1.5 flex items-center justify-between gap-5 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5 text-mist-300">
                  <span className="h-1.5 w-1.5" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}aa` }} />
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
