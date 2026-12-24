'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Boxes, FileText, List, RefreshCw } from 'lucide-react';
import clsx from 'clsx';
import { hasWebGL, SceneBoundary } from '@/components/three/sceneGuards';
import { useMotionReduced } from '@/components/cosmos/motionPref';
import { CosmosViewTools } from '@/components/cosmos/CosmosTools';
import { CosmosActionPanel, type CosmosPanelNotice } from '@/components/cosmos/CosmosActionPanel';
import { api } from '@/lib/client';

const KnowledgeScene = dynamic(() => import('./KnowledgeScene'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center">
      <div className="flex flex-col items-center gap-3 font-mono text-[9px] uppercase tracking-[0.22em] text-mist-500">
        <div className="relative h-14 w-14">
          <div className="absolute inset-0 animate-pulse rounded-full bg-emerald-400/15 blur-xl" />
          <div className="absolute inset-2.5 rounded-full border border-emerald-200/30" />
          <div className="absolute inset-5 rounded-full border border-azure-200/40" />
        </div>
        Entering the knowledge universe…
      </div>
    </div>
  ),
});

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
 * Knowledge universe: real documents grouped by folder in a live 3D spatial map
 * with an optical archive core. A measurable 2D orbit view remains available for
 * reduced-motion, mobile and devices without WebGL.
 */
export function KnowledgeConstellation({
  docs,
  onOpen,
  onChanged,
  className,
}: {
  docs: ConstellationDoc[];
  onOpen: (id: string) => void;
  onChanged?: () => void;
  className?: string;
}) {
  const [hover, setHover] = useState<ConstellationDoc | null>(null);
  const [pinned, setPinned] = useState<ConstellationDoc | null>(null);
  const [notice, setNotice] = useState<CosmosPanelNotice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<'3d' | '2d'>('3d');
  const [can3d, setCan3d] = useState(false);
  const [sceneFailed, setSceneFailed] = useState(false);
  const reducedMotion = useMotionReduced();

  useEffect(() => {
    const ok = hasWebGL() && !reducedMotion;
    setCan3d(ok);
    // Phones and narrow tablets start on the light 2D orbit; the 3D toggle stays available.
    setView(ok && window.innerWidth >= 900 ? '3d' : '2d');
  }, [reducedMotion]);

  // A shared view link can open with one document already selected.
  const selApplied = useRef(false);
  useEffect(() => {
    if (selApplied.current || docs.length === 0) return;
    const sel = new URLSearchParams(window.location.search).get('sel');
    if (!sel) return;
    const doc = docs.find((d) => d.id === sel);
    if (doc) {
      selApplied.current = true;
      setHover(doc);
      setPinned(doc);
    }
  }, [docs]);

  useEffect(() => {
    setNotice(null);
  }, [pinned?.id]);

  // Drop the pinned panel if the document leaves the list after a refresh.
  useEffect(() => {
    if (pinned && !docs.some((d) => d.id === pinned.id)) setPinned(null);
  }, [docs, pinned]);

  function selectDoc(id: string) {
    const doc = docs.find((d) => d.id === id) ?? null;
    if (doc) {
      setPinned(doc);
      setHover(doc);
    }
    onOpen(id);
  }

  async function reprocess() {
    if (!pinned || busy) return;
    setBusy('reprocess');
    setNotice(null);
    try {
      await api(`/api/documents/${pinned.id}/reprocess`, { method: 'POST' });
      setNotice({ tone: 'ok', text: 'Re-processing started. The star will glow while it extracts text.' });
      onChanged?.();
    } catch (e) {
      setNotice({ tone: 'error', text: (e as Error)?.message || 'Could not re-process this document.' });
    }
    setBusy(null);
  }

  const { nodes, folders } = useMemo(() => {
    const shown = docs.slice(0, 48);
    const folderList = Array.from(new Set(shown.map((d) => d.folder || 'General'))).sort();
    const mapped = shown.map((d) => {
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
    return { nodes: mapped, folders: folderList };
  }, [docs]);

  const active = hover ? nodes.find((n) => n.doc.id === hover.id) : null;
  const use3d = view === '3d' && can3d && !sceneFailed && docs.length > 0;

  return (
    <div className={className}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="hud-label">Knowledge universe</p>
          <p className="mt-1 text-[12px] text-mist-400">
            {docs.length === 0
              ? 'Upload documents to build your semantic map.'
              : `${docs.length} document${docs.length === 1 ? '' : 's'} · ${folders.length} folder${folders.length === 1 ? '' : 's'} · mapped from your library`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-3 text-[10px] text-mist-400">
            {Object.entries(STATUS_COLOR).map(([k, c]) => (
              <span key={k} className="inline-flex items-center gap-1.5 capitalize">
                <span className="h-1.5 w-1.5 rotate-45" style={{ background: c, boxShadow: `0 0 7px ${c}` }} /> {k}
              </span>
            ))}
          </div>
          {can3d ? (
            <div className="flex items-center gap-0.5 rounded-md border border-white/[0.08] bg-white/[0.03] p-0.5">
              <button
                type="button"
                onClick={() => setView('3d')}
                disabled={sceneFailed || !can3d}
                className={clsx(
                  'inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[10.5px] font-medium transition',
                  use3d ? 'bg-emerald-400/15 text-emerald-100' : 'text-mist-400 hover:text-mist-100 disabled:opacity-40'
                )}
                title={sceneFailed ? '3D scene could not start on this device' : '3D knowledge universe'}
              >
                <Boxes size={11} /> 3D universe
              </button>
              <button
                type="button"
                onClick={() => setView('2d')}
                className={clsx(
                  'inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[10.5px] font-medium transition',
                  !use3d ? 'bg-white/[0.08] text-mist-50' : 'text-mist-400 hover:text-mist-100'
                )}
              >
                <List size={11} /> 2D orbit
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="scene-frame relative mt-3 h-[310px] w-full overflow-hidden rounded-lg sm:h-[360px]">
        {/* viewport optical backing */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_46%,rgba(66,210,190,0.11),transparent_58%),radial-gradient(ellipse_at_78%_18%,rgba(100,140,255,0.08),transparent_55%)]" />
        <span className="pointer-events-none absolute left-3 top-3 z-20 h-3 w-3 border-l border-t border-white/25" />
        <span className="pointer-events-none absolute right-3 top-3 z-20 h-3 w-3 border-r border-t border-white/25" />
        <span className="pointer-events-none absolute bottom-3 left-3 z-20 h-3 w-3 border-b border-l border-white/25" />
        <span className="pointer-events-none absolute bottom-3 right-3 z-20 h-3 w-3 border-b border-r border-white/25" />

        {use3d ? (
          <div className="absolute inset-0 z-10">
            <SceneBoundary onError={() => setSceneFailed(true)}>
              <KnowledgeScene
                docs={docs}
                hoveredId={hover?.id ?? null}
                onHover={(d) => setHover(d)}
                onOpen={selectDoc}
                reducedMotion={reducedMotion}
              />
            </SceneBoundary>
            <div className="pointer-events-none absolute left-12 top-4 z-20 font-mono text-[8px] uppercase tracking-[0.2em] text-mist-500">
              Archive core · {folders.length} cluster{folders.length === 1 ? '' : 's'}
            </div>
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 hidden -translate-x-1/2 whitespace-nowrap rounded-sm border border-white/[0.07] bg-[#040910]/70 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.16em] text-mist-400 backdrop-blur-md sm:block">
              Drag to orbit · Scroll to zoom · Click a document to open
            </div>
          </div>
        ) : docs.length === 0 ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center">
            <div className="relative mb-3 flex h-16 w-16 items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-emerald-400/10 blur-xl" />
              <div className="absolute inset-1 rounded-full border border-white/10" />
              <div className="absolute inset-3.5 rounded-full border border-emerald-200/25" />
              <FileText size={18} className="relative text-mist-400" />
            </div>
            <p className="font-display text-[14px] font-medium text-mist-200">Your knowledge universe starts with one document</p>
            <p className="mt-1 max-w-sm text-[11.5px] leading-relaxed text-mist-500">Upload a file and it will appear as a node linked to the archive core, grouped by folder.</p>
            <span className="pointer-events-none absolute inset-0 opacity-40 [background-image:linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_72%)]" />
          </div>
        ) : (
          <div className="absolute inset-0 z-10 flex items-center justify-center">
            <svg viewBox="0 0 340 224" className="h-full w-full max-h-[320px]" role="group" aria-label={`Knowledge map with ${docs.length} real documents`}>
              <defs>
                <radialGradient id="know-core" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#c6fff5" stopOpacity="0.95" />
                  <stop offset="35%" stopColor="#4fd8c4" stopOpacity="0.5" />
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
                <ellipse key={k} cx="170" cy="112" rx={132 * k} ry={82 * k} fill="none" stroke="rgba(140,225,215,0.1)" strokeWidth="0.8" strokeDasharray={i === 1 ? '2 5' : undefined} />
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
                    stroke={isActive ? n.color : 'rgba(140,205,255,0.12)'}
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
          </div>
        )}

        {use3d ? (
          <CosmosViewTools
            items={docs.map((d) => ({ key: d.id, label: d.name, sub: d.folder || 'General' }))}
            onPick={(key) => {
              const doc = docs.find((d) => d.id === key) ?? null;
              if (doc) {
                setHover(doc);
                setPinned(doc);
              }
            }}
            selection={hover?.id ?? pinned?.id ?? null}
          />
        ) : null}

        {use3d && pinned ? (
          <CosmosActionPanel
            eyebrow="Document actions"
            title={pinned.name}
            subtitle={`${pinned.folder || 'General'} · ${pinned.status || 'ready'}`}
            accent={STATUS_COLOR[pinned.status || 'ready'] ?? '#7f9cc2'}
            onClose={() => {
              setPinned(null);
              setHover(null);
            }}
            notice={notice}
            actions={[
              { key: 'open', label: 'Open document', icon: FileText, variant: 'primary', onClick: () => onOpen(pinned.id) },
              {
                key: 'reprocess',
                label: 'Re-process',
                icon: RefreshCw,
                onClick: reprocess,
                busy: busy === 'reprocess',
                disabled: pinned.status === 'processing',
                title: pinned.status === 'processing' ? 'Already processing' : 'Extract the text and index this document again',
              },
            ]}
          >
            <p className="text-[11.5px] leading-relaxed text-mist-400">Open the full document to read, cite or edit it. Re-process rebuilds its place in the archive planet.</p>
            {pinned.project_name ? <p className="mt-2 text-[11px] text-mist-500">Linked project: {pinned.project_name}</p> : null}
          </CosmosActionPanel>
        ) : null}

        {hover && active ? (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-30 mx-auto max-w-md rounded-md border border-white/10 bg-[#040a13]/92 px-3 py-2 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 shrink-0 rotate-45" style={{ background: active.color, boxShadow: `0 0 8px ${active.color}` }} />
              <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-mist-50">{hover.name}</span>
              <span className="shrink-0 font-mono text-[8.5px] uppercase tracking-[0.14em] text-mist-500">{hover.folder || 'General'}</span>
            </div>
            <p className="mt-0.5 pl-3.5 text-[10px] text-mist-500">
              {hover.project_name ? `Linked project: ${hover.project_name} · ` : ''}Click to open document
            </p>
          </div>
        ) : null}
      </div>

      {!use3d && sceneFailed ? (
        <p className="mt-2 text-[11px] text-amber-200/80">The 3D knowledge universe could not start on this device. Showing the 2D orbit view.</p>
      ) : null}
    </div>
  );
}
