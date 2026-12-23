'use client';

import { useMemo, useState } from 'react';
import { FileText } from 'lucide-react';

export interface ConstellationDoc {
  id: string;
  name: string;
  folder?: string | null;
  status?: string;
  project_name?: string | null;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const STATUS_COLOR: Record<string, string> = {
  ready: '#5be8c2',
  processing: '#6fb8ff',
  failed: '#ff6f80',
};

/**
 * Knowledge constellation: real documents orbit the knowledge core grouped by folder.
 * Hover to inspect, click to open the real document detail.
 */
export function KnowledgeConstellation({
  docs,
  onOpen,
  className,
}: {
  docs: ConstellationDoc[];
  onOpen: (id: string) => void;
  className?: string;
}) {
  const [hover, setHover] = useState<ConstellationDoc | null>(null);

  const { nodes, folders } = useMemo(() => {
    const shown = docs.slice(0, 48);
    const folderList = Array.from(new Set(shown.map((d) => d.folder || 'General'))).sort();
    const nodes = shown.map((d, i) => {
      const fIdx = folderList.indexOf(d.folder || 'General');
      const inFolder = shown.filter((x) => (x.folder || 'General') === (d.folder || 'General'));
      const localIdx = inFolder.findIndex((x) => x.id === d.id);
      const baseAngle = (fIdx / Math.max(1, folderList.length)) * Math.PI * 2 - Math.PI / 2;
      const spread = 0.55;
      const angle = baseAngle + (inFolder.length > 1 ? (localIdx / (inFolder.length - 1) - 0.5) * spread : 0) + ((hash(d.id) % 100) / 100 - 0.5) * 0.08;
      const ring = 1 - Math.min(1, fIdx / Math.max(1, folderList.length)) * 0.28;
      const jitter = 0.86 + ((hash(d.name + d.id) >>> 5) % 100) / 100 * 0.22;
      const radius = (62 + ring * 32) * jitter + (inFolder.length > 12 ? 8 : 0);
      return {
        doc: d,
        x: 170 + Math.cos(angle) * radius * 1.28,
        y: 112 + Math.sin(angle) * radius * 0.78,
        color: STATUS_COLOR[d.status || 'ready'] ?? '#7f9cc2',
        folderIdx: fIdx,
      };
    });
    return { nodes, folders: folderList };
  }, [docs]);

  const active = hover ? nodes.find((n) => n.doc.id === hover.id) : null;

  return (
    <div className={className}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="hud-label">Knowledge constellation</p>
          <p className="mt-1 text-[12px] text-mist-400">
            {docs.length === 0
              ? 'Upload documents to build your semantic map.'
              : `${docs.length} document${docs.length === 1 ? '' : 's'} · ${folders.length} folder${folders.length === 1 ? '' : 's'} · live from your library`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-mist-400">
          {Object.entries(STATUS_COLOR).map(([k, c]) => (
            <span key={k} className="inline-flex items-center gap-1.5 capitalize">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: c, boxShadow: `0 0 7px ${c}` }} /> {k}
            </span>
          ))}
        </div>
      </div>

      <div className="relative mt-2 h-[236px] w-full overflow-hidden rounded-2xl border border-white/[0.055] bg-[radial-gradient(ellipse_at_50%_50%,rgba(70,170,255,0.11),transparent_66%)]">
        {/* corner instrumentation */}
        <span className="pointer-events-none absolute left-3 top-3 h-3 w-3 border-l border-t border-white/20" />
        <span className="pointer-events-none absolute right-3 top-3 h-3 w-3 border-r border-t border-white/20" />
        <span className="pointer-events-none absolute bottom-3 left-3 h-3 w-3 border-b border-l border-white/20" />
        <span className="pointer-events-none absolute bottom-3 right-3 h-3 w-3 border-b border-r border-white/20" />

        <svg viewBox="0 0 340 224" className="h-full w-full" role="group" aria-label={`Knowledge map with ${docs.length} real documents`}>
          <defs>
            <radialGradient id="know-core" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#bff4ff" stopOpacity="0.95" />
              <stop offset="35%" stopColor="#53b8ff" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#2a7bff" stopOpacity="0" />
            </radialGradient>
            <filter id="know-glow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="2.4" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {[0.48, 0.78, 1.04].map((k, i) => (
            <ellipse key={k} cx="170" cy="112" rx={132 * k} ry={82 * k} fill="none" stroke="rgba(140,205,255,0.1)" strokeWidth="0.8" strokeDasharray={i === 1 ? '2 5' : undefined} />
          ))}
          <line x1="12" y1="112" x2="328" y2="112" stroke="rgba(140,205,255,0.06)" />
          <line x1="170" y1="8" x2="170" y2="216" stroke="rgba(140,205,255,0.06)" />

          {nodes.map((n) => {
            const isActive = hover?.id === n.doc.id;
            return (
              <line
                key={`l-${n.doc.id}`}
                x1="170"
                y1="112"
                x2={n.x}
                y2={n.y}
                stroke={isActive ? n.color : 'rgba(140,195,255,0.12)'}
                strokeWidth={isActive ? 1.1 : 0.7}
                opacity={hover && !isActive ? 0.25 : 1}
              />
            );
          })}

          <circle cx="170" cy="112" r="44" fill="url(#know-core)" opacity="0.85" />
          <circle cx="170" cy="112" r="17" fill="#071423" stroke="rgba(170,230,255,0.55)" strokeWidth="1" />
          <circle cx="170" cy="112" r="5.5" fill="#cfeeff" filter="url(#know-glow)" />
          <text x="170" y="151" textAnchor="middle" fontSize="7.5" fill="rgba(188,220,250,0.7)" className="font-mono uppercase" letterSpacing="1.8">
            {docs.length === 0 ? 'Awaiting documents' : `${docs.length} INDEXED`}
          </text>

          {nodes.map((n) => {
            const isActive = hover?.id === n.doc.id;
            return (
              <g
                key={n.doc.id}
                className="cursor-pointer focus-visible:outline-none"
                onMouseEnter={() => setHover(n.doc)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(n.doc)}
                onBlur={() => setHover(null)}
                onClick={() => onOpen(n.doc.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpen(n.doc.id);
                  }
                }}
                tabIndex={0}
                role="button"
                aria-label={`Open ${n.doc.name}`}
                opacity={hover && !isActive ? 0.5 : 1}
              >
                <circle cx={n.x} cy={n.y} r={isActive ? 13 : 9} fill="none" stroke={n.color} strokeWidth="1.2" opacity={isActive ? 0.85 : 0} />
                <circle cx={n.x} cy={n.y} r={isActive ? 12 : 8} fill={n.color} opacity={isActive ? 0.25 : hover ? 0.06 : 0.12} />
                <circle cx={n.x} cy={n.y} r={isActive ? 4.2 : 3.1} fill={n.color} opacity={hover && !isActive ? 0.5 : 1} filter="url(#know-glow)" />
                <circle cx={n.x} cy={n.y} r="1.2" fill="#fff" opacity={0.9} />
              </g>
            );
          })}
        </svg>

        {docs.length === 0 ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-10 text-center">
            <FileText size={18} className="text-mist-600" />
            <p className="mt-2 text-[12px] font-medium text-mist-300">Your knowledge network starts with one document</p>
          </div>
        ) : null}

        {hover && active ? (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 mx-auto max-w-md rounded-xl border border-white/10 bg-[#050b15]/92 px-3 py-2 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: active.color }} />
              <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-mist-50">{hover.name}</span>
              <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.14em] text-mist-500">{hover.folder || 'General'}</span>
            </div>
            <p className="mt-0.5 pl-3.5 text-[10px] text-mist-500">
              {hover.project_name ? `Linked project: ${hover.project_name} · ` : ''}Click to open
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
