'use client';

import clsx from 'clsx';

export interface HBarDatum {
  label: string;
  value: number;
  sub?: string;
  tone?: 'azure' | 'emerald' | 'amber' | 'rose' | 'violet';
}

const TONE_BAR: Record<string, string> = {
  azure: 'from-azure-600 to-azure-300',
  emerald: 'from-emerald-600 to-emerald-300',
  amber: 'from-amber-600 to-amber-300',
  rose: 'from-rose-600 to-rose-300',
  violet: 'from-violet-600 to-violet-300',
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
  if (rows.length === 0) return <p className={clsx('py-6 text-center text-[12.5px] text-mist-500', className)}>{emptyLabel}</p>;
  const max = Math.max(1, ...rows.map((d) => Math.abs(d.value)));
  return (
    <div className={clsx('space-y-2.5', className)}>
      {rows.map((d, i) => (
        <div key={`${d.label}-${i}`}>
          <div className="flex items-baseline justify-between gap-3 text-[12px]">
            <span className="min-w-0 truncate capitalize text-mist-300">{d.label}</span>
            <span className="shrink-0 tabular-nums font-medium text-mist-100">
              {format ? format(d.value) : d.value}
              {d.sub ? <span className="ml-1.5 font-normal text-mist-500">{d.sub}</span> : null}
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={clsx('h-full rounded-full bg-gradient-to-r transition-[width] duration-500', TONE_BAR[d.tone ?? 'azure'])}
              style={{ width: `${Math.max(2, (Math.abs(d.value) / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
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
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <p className={clsx('py-6 text-center text-[12.5px] text-mist-500', className)}>{emptyLabel}</p>;
  const step = Math.max(1, Math.ceil(data.length / 7));
  return (
    <div className={className}>
      <div className="flex items-end gap-[3px]" style={{ height }} role="img" aria-label={`Bar chart with ${data.length} entries`}>
        {data.map((d, i) => {
          const h = d.value > 0 ? Math.max(3, Math.round((d.value / max) * 100)) : 0;
          return (
            <div key={i} className="group relative flex h-full min-w-0 flex-1 items-end" title={d.hint ?? `${d.label}: ${format ? format(d.value) : d.value}`}>
              <div className="w-full overflow-hidden rounded-t-[3px] bg-white/[0.04] transition group-hover:brightness-125" style={{ height: '100%' }}>
                <div className="flex h-full w-full flex-col justify-end">
                  <div className="flex flex-col-reverse overflow-hidden rounded-t-[3px]" style={{ height: `${h}%` }}>
                    {d.parts && d.parts.length > 0 ? (
                      d.parts.map((p, j) => (
                        <div key={j} className={p.className} style={{ height: `${d.value > 0 ? (p.value / d.value) * 100 : 0}%` }} />
                      ))
                    ) : (
                      <div className="h-full w-full bg-gradient-to-t from-azure-600/80 to-azure-300/90" />
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {data.map((d, i) => (
          <div key={i} className="min-w-0 flex-1 truncate text-center text-[9.5px] tabular-nums text-mist-500">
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
  const W = 640;
  const H = height;
  const padL = 54;
  const padR = 14;
  const padT = 12;
  const padB = 24;
  const all = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  if (all.length === 0 || labels.length === 0) return <p className="py-6 text-center text-[12.5px] text-mist-500">{emptyLabel}</p>;
  let min = Math.min(0, ...all);
  let max = Math.max(0, ...all);
  if (min === max) max = min + 1;
  const span = max - min;
  // pad domain slightly
  max += span * 0.06;
  if (min < 0) min -= span * 0.06;
  const n = Math.max(1, labels.length - 1);
  const x = (i: number) => padL + (i / n) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const ticks = 4;
  const gridVals = Array.from({ length: ticks + 1 }, (_, i) => min + ((max - min) * i) / ticks);
  const fmt = formatY ?? niceNumber;
  const xStep = Math.max(1, Math.ceil(labels.length / 6));

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[11.5px] text-mist-300">
            <span className="h-[3px] w-4 rounded-full" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Line chart">
        {gridVals.map((gv, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(gv)} y2={y(gv)} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
            <text x={padL - 8} y={y(gv) + 3.5} textAnchor="end" fontSize="10" fill="rgba(196,206,226,0.55)" className="tabular-nums">
              {fmt(gv)}
            </text>
          </g>
        ))}
        {min < 0 && max > 0 ? <line x1={padL} x2={W - padR} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.22)" strokeWidth="1" strokeDasharray="3 3" /> : null}
        {labels.map((lb, i) =>
          i % xStep === 0 || i === labels.length - 1 ? (
            <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'} fontSize="10" fill="rgba(196,206,226,0.55)">
              {lb}
            </text>
          ) : null
        )}
        {series.map((s) => {
          const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
          const last = s.values.length - 1;
          return (
            <g key={s.name}>
              <polyline points={pts} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {last >= 0 ? <circle cx={x(last)} cy={y(s.values[last])} r="3" fill={s.color} /> : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
