'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  Boxes,
  BrainCircuit,
  GitBranch,
  Layers,
  Lightbulb,
  List,
  Radio,
  Sparkles,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { relativeTime, useApi } from '@/lib/client';
import { MEMORY_CATEGORY_COLORS, MEMORY_CATEGORY_LABELS, type MemoryCategory } from '@/lib/types';
import { Badge, Button, Card, EmptyState, InfoNote, Skeleton } from '@/components/ui';
import type { BrainMapLink, BrainMapNode, BrainPulse } from './DreamingBrainScene';
import { hasWebGL, SceneBoundary } from '@/components/three/sceneGuards';
import { useMotionReduced } from '@/components/cosmos/motionPref';
import { CosmosViewTools } from '@/components/cosmos/CosmosTools';

const DreamingBrainScene = dynamic(() => import('./DreamingBrainScene'), {
  ssr: false,
  loading: () => <SceneLoading />,
});

interface BrainEvent {
  id: string;
  type: string;
  title: string;
  detail: string | null;
  node_key: string | null;
  entity_type: string | null;
  entity_id: string | null;
  weight: number;
  created_at: string;
}

interface BrainMapData {
  nodes: BrainMapNode[];
  links: BrainMapLink[];
  events: BrainEvent[];
  stats: {
    memories: number;
    ideas: number;
    links: number;
    by_category: Record<string, number>;
    last_indexed_at: string | null;
    semantic: boolean;
    embedding_model: string | null;
  };
}

function SceneLoading() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-xs text-mist-400">
        <div className="relative h-16 w-16">
          <div className="absolute inset-0 animate-pulse rounded-full bg-azure-500/30 blur-xl" />
          <div className="absolute inset-2 rounded-full border border-azure-300/30" />
          <div className="absolute inset-5 rounded-full border border-azure-200/50" />
        </div>
        Loading 3D brain…
      </div>
    </div>
  );
}

function eventTone(type: string): string {
  if (type.includes('creat') || type.includes('added')) return 'text-azure-200 border-azure-400/25 bg-azure-500/10';
  if (type.includes('connect') || type.includes('link')) return 'text-cyan-200 border-cyan-400/25 bg-cyan-400/10';
  if (type.includes('research')) return 'text-orange-200 border-orange-400/25 bg-orange-400/10';
  if (type.includes('document')) return 'text-emerald-200 border-emerald-400/25 bg-emerald-400/10';
  if (type.includes('updat') || type.includes('analy')) return 'text-violet-200 border-violet-400/25 bg-violet-400/10';
  return 'text-mist-200 border-white/10 bg-white/5';
}

export function BrainMap({ className, onOpenMemory }: { className?: string; onOpenMemory?: (id: string) => void }) {
  const map = useApi<BrainMapData>('/api/brain/map');
  const [events, setEvents] = useState<BrainEvent[]>([]);
  const [pulse, setPulse] = useState<BrainPulse | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [view, setView] = useState<'3d' | 'list'>('3d');
  const [sceneFailed, setSceneFailed] = useState(false);
  const [canRender3D, setCanRender3D] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const sinceRef = useRef<string>(new Date(Date.now() - 60 * 60 * 1000).toISOString());
  const seenRef = useRef<Set<string>>(new Set());

  // Initial events from the map payload
  useEffect(() => {
    if (!map.data) return;
    const initial = map.data.events || [];
    for (const e of initial) seenRef.current.add(e.id);
    setEvents((prev) => {
      const known = new Set(prev.map((e) => e.id));
      return [...prev, ...initial.filter((e) => !known.has(e.id))].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 60);
    });
    if (initial[0]) sinceRef.current = initial[0].created_at;
    // If the newest event is recent (within 2 minutes), pulse once on first load
    if (!pulse && initial[0] && Date.now() - new Date(initial[0].created_at).getTime() < 120000) {
      setPulse({ id: initial[0].id, targetKey: initial[0].node_key });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.data]);

  const reducedMotion = useMotionReduced();
  // A shared view link can open with one node already selected.
  useEffect(() => {
    const sel = new URLSearchParams(window.location.search).get('sel');
    if (sel) setSelectedKey(sel);
  }, []);
  // Decide default view mode on the client; reacts to the motion setting.
  useEffect(() => {
    const small = window.innerWidth < 768;
    const webgl = hasWebGL();
    setIsMobile(small);
    setCanRender3D(webgl && !reducedMotion);
    setView(webgl && !reducedMotion && !small ? '3d' : 'list');
  }, [reducedMotion]);

  // Poll real brain events
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/brain/events?since=${encodeURIComponent(sinceRef.current)}`, { credentials: 'same-origin' });
        if (!res.ok) return;
        const data = await res.json();
        const fresh: BrainEvent[] = (data.events || []).filter((e: BrainEvent) => !seenRef.current.has(e.id));
        if (!alive) return;
        if (data.server_time) sinceRef.current = data.server_time;
        if (fresh.length) {
          for (const e of fresh) seenRef.current.add(e.id);
          setEvents((prev) => [...fresh.slice().reverse(), ...prev].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 60));
          const latest = fresh[fresh.length - 1];
          setPulse({ id: latest.id, targetKey: latest.node_key });
          // New items may have changed the map (new nodes/links)
          map.refresh();
        }
      } catch {
        /* offline: try again on next tick */
      }
    };
    const id = setInterval(poll, 4500);
    return () => {
      alive = false;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nodes = map.data?.nodes ?? [];
  const links = map.data?.links ?? [];
  const stats = map.data?.stats;
  const selected = useMemo(() => nodes.find((n) => n.key === selectedKey) ?? null, [nodes, selectedKey]);

  const onSelect = useCallback((key: string | null) => setSelectedKey(key), []);

  function focusEvent(e: BrainEvent) {
    if (e.node_key) setSelectedKey(e.node_key);
    setPulse({ id: `${e.id}-${Date.now()}`, targetKey: e.node_key });
  }

  const use3d = view === '3d' && canRender3D && !sceneFailed;

  if (map.loading && !map.data) {
    return (
      <div className={clsx('grid gap-4 lg:grid-cols-[1fr_320px]', className)}>
        <Skeleton className="h-[460px] rounded-2xl" />
        <Skeleton className="h-[460px] rounded-2xl" />
      </div>
    );
  }

  if (map.error && !map.data) {
    return <InfoNote tone="red">Could not load the brain map: {map.error}</InfoNote>;
  }

  return (
    <div className={clsx('grid gap-3 lg:grid-cols-[minmax(0,1fr)_310px]', className)}>
      <div className="min-w-0">
        <div className="scene-frame relative overflow-hidden rounded-2xl">
          <span aria-hidden className="pointer-events-none absolute left-3 top-3 z-20 h-4 w-4 border-l border-t border-white/25" />
          <span aria-hidden className="pointer-events-none absolute right-3 top-3 z-20 h-4 w-4 border-r border-t border-white/25" />
          <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 z-20 h-4 w-4 border-b border-l border-white/15" />
          <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 z-20 h-4 w-4 border-b border-r border-white/15" />
          {/* Visualisation canvas */}
          <div className="relative h-[490px] w-full sm:h-[590px]">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(var(--env-a),0.12),transparent_62%)]" />
            {use3d ? (
              <SceneBoundary onError={() => setSceneFailed(true)}>
                <DreamingBrainScene nodes={nodes} links={links} pulse={pulse} selectedKey={selectedKey} onSelect={onSelect} />
              </SceneBoundary>
            ) : (
              <BrainListFallback nodes={nodes} links={links} selectedKey={selectedKey} onSelect={onSelect} />
            )}

            {/* Header overlay */}
            <div className="pointer-events-none absolute left-12 top-4 z-20 flex flex-wrap items-center gap-2">
              <p className="font-mono text-[8px] font-medium uppercase tracking-[0.24em] text-[rgba(var(--env-a),0.86)]">Neural field · live</p>
              <span className="hidden h-3 w-px bg-white/15 sm:block" />
              <span className="hidden font-mono text-[8px] uppercase tracking-[0.18em] text-mist-500 sm:block">
                {stats?.memories ?? 0} memories · {stats?.ideas ?? 0} ideas · {stats?.links ?? 0} connections
              </span>
              {pulse ? <span className="hidden" /> : null}
            </div>

            <div className="absolute right-12 top-3.5 z-20 flex items-center gap-0.5 rounded-md border border-white/[0.07] bg-[#040910]/70 p-0.5 backdrop-blur">
              <button
                onClick={() => (canRender3D && !sceneFailed ? setView('3d') : setView('list'))}
                disabled={!canRender3D || sceneFailed}
                title={sceneFailed ? '3D scene could not start on this device' : canRender3D ? '3D brain view' : '3D is disabled by reduced-motion settings or missing WebGL'}
                className={clsx('inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[10.5px] font-medium transition', use3d ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-100 disabled:opacity-40')}
              >
                <Boxes size={12} /> 3D
              </button>
              <button
                onClick={() => setView('list')}
                className={clsx('inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[10.5px] font-medium transition', !use3d ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-100')}
              >
                <List size={12} /> List
              </button>
            </div>

            {use3d ? (
              <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 hidden -translate-x-1/2 whitespace-nowrap rounded-[4px] border border-white/[0.07] bg-[#040910]/70 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.16em] text-mist-400 backdrop-blur sm:block">
                Drag to orbit · Scroll to zoom · Click a node · Pulses are real brain events
              </div>
            ) : null}

            {!canRender3D && view === 'list' ? (
              <div className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-full border border-white/[0.06] bg-ink-900/60 px-3 py-1 text-[10.5px] text-mist-400 backdrop-blur sm:block">
                Showing the accessible list view (3D disabled by your motion or graphics settings).
              </div>
            ) : null}

            {use3d ? (
              <CosmosViewTools
                items={nodes.map((n) => ({ key: n.key, label: n.label, sub: n.type === 'idea' ? 'Idea' : n.category || 'Memory' }))}
                onPick={(key) => setSelectedKey(key)}
                selection={selectedKey}
              />
            ) : null}

            {/* Selected node inspector */}
            <AnimatePresence>
              {selected ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className="glass-strong absolute bottom-12 left-3 right-3 z-30 mx-auto max-w-md rounded-lg p-3.5 sm:bottom-14 sm:left-4 sm:right-auto sm:w-[320px]"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05]" style={{ color: selected.color }}>
                      {selected.type === 'idea' ? <Lightbulb size={15} /> : <BrainCircuit size={15} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-500">{selected.type === 'idea' ? 'Idea' : MEMORY_CATEGORY_LABELS[selected.category as MemoryCategory] ?? selected.category}</p>
                      <p className="mt-0.5 line-clamp-2 font-display text-[14px] font-semibold text-mist-50">{selected.label}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone={selected.visibility === 'private' ? 'amber' : 'neutral'}>{selected.visibility === 'private' ? 'Private' : 'Shared'}</Badge>
                        {selected.type === 'idea' && selected.score != null ? <Badge tone="cyan">Score {selected.score.toFixed(1)}/10</Badge> : null}
                        <span className="text-[10.5px] text-mist-500">Updated {relativeTime(selected.updated_at)}</span>
                      </div>
                      <div className="mt-3 flex items-center gap-2">
                        {selected.type === 'idea' ? (
                          <>
                            <Link href={`/ideas/${selected.id}`} className="btn btn-primary btn-sm">
                              Open idea <ArrowUpRight size={13} />
                            </Link>
                            <Link href={`/ideas/atlas?sel=${selected.id}`} className="btn btn-secondary btn-sm">
                              Show in Idea Tree
                            </Link>
                          </>
                        ) : onOpenMemory ? (
                          <button onClick={() => onOpenMemory(selected.id)} className="btn btn-primary btn-sm">
                            Open memory <ArrowUpRight size={13} />
                          </button>
                        ) : (
                          <Link href={`/brain?tab=memories&id=${selected.id}`} className="btn btn-primary btn-sm">
                            Open memory <ArrowUpRight size={13} />
                          </Link>
                        )}
                        <button onClick={() => setSelectedKey(null)} className="btn btn-ghost btn-sm" aria-label="Close inspector">
                          <X size={13} /> Close
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        {/* Stats strip */}
        <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <SmallStat icon={BrainCircuit} label="Memories" value={stats?.memories ?? 0} />
          <SmallStat icon={Lightbulb} label="Ideas indexed" value={stats?.ideas ?? 0} />
          <SmallStat icon={GitBranch} label="Connections" value={stats?.links ?? 0} />
          <SmallStat icon={Sparkles} label="Retrieval" value={stats?.semantic ? 'Semantic + keyword' : 'Keyword'} small />
        </div>
        {stats && !stats.semantic ? (
          <p className="mt-2 text-[11.5px] leading-relaxed text-mist-500">
            Embeddings are not configured, so the Brain retrieves knowledge with keyword search. Add an embeddings model in Settings → AI Connections to turn on semantic retrieval.
          </p>
        ) : null}
      </div>

      {/* Timeline */}
      <Card padded={false} className="flex max-h-[590px] min-h-[420px] flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-3">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-azure-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-azure-400" />
            </span>
            <h3 className="font-display text-[13.5px] font-semibold text-mist-50">Learning activity</h3>
          </div>
          <span className="text-[10.5px] text-mist-500">Live</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {events.length === 0 ? (
            <EmptyState
              compact
              icon={Sparkles}
              title="No activity yet"
              description="Add an idea, save a memory or upload a document. The Brain will index it and show the real event here."
            />
          ) : (
            <div className="space-y-0.5">
              {events.map((e) => (
                <button
                  key={e.id}
                  onClick={() => focusEvent(e)}
                  className="group flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/[0.05]"
                >
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-azure-300/80" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="line-clamp-2 text-[12.5px] font-medium leading-snug text-mist-100">{e.title}</span>
                      <span className="shrink-0 whitespace-nowrap pt-0.5 text-[10px] text-mist-500">{relativeTime(e.created_at)}</span>
                    </span>
                    {e.detail ? <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-mist-400">{e.detail}</span> : null}
                    <span className={clsx('mt-1.5 inline-flex items-center rounded-full border px-1.5 py-px text-[9.5px] font-medium uppercase tracking-wider', eventTone(e.type))}>
                      {e.type.replace(/[._]/g, ' ')}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="border-t border-white/[0.06] px-4 py-2.5 text-[10.5px] leading-relaxed text-mist-500">
          This shows real app-level memory, indexing and connection events. It does not train or modify the AI model.
        </div>
      </Card>
    </div>
  );
}

function SmallStat({ icon: Icon, label, value, small = false }: { icon: any; label: string; value: string | number; small?: boolean }) {
  return (
    <div className="glass-subtle flex items-center gap-2 rounded-md px-2.5 py-2">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] border border-azure-400/20 bg-azure-500/10 text-azure-300">
        <Icon size={12} />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-mist-500">{label}</p>
        <p className={clsx('truncate font-display font-semibold text-mist-50', small ? 'text-[12.5px]' : 'text-[16px] tabular-nums')}>{value}</p>
      </div>
    </div>
  );
}

/** Accessible 2D alternative: grouped node list with connections. */
function BrainListFallback({
  nodes,
  links,
  selectedKey,
  onSelect,
}: {
  nodes: BrainMapNode[];
  links: BrainMapLink[];
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'memory' | 'idea'>('all');
  const shown = nodes.filter((n) => filter === 'all' || n.type === filter).slice(0, 80);
  const linkCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of links) {
      m.set(l.source, (m.get(l.source) ?? 0) + 1);
      m.set(l.target, (m.get(l.target) ?? 0) + 1);
    }
    return m;
  }, [links]);

  if (nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <EmptyState
          icon={BrainCircuit}
          title="Your Brain is waiting for knowledge"
          description="Ideas, memories and documents appear here as nodes. Add your first idea or save a memory to start building the network."
        />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col px-4 pb-4 pt-14">
      <div className="mb-2 flex items-center gap-1.5">
        {(['all', 'memory', 'idea'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={clsx('rounded-lg border px-2.5 py-1 text-[11px] font-medium capitalize transition', filter === f ? 'border-azure-400/40 bg-azure-500/15 text-azure-100' : 'border-white/[0.07] bg-white/[0.03] text-mist-400 hover:text-mist-100')}
          >
            {f === 'all' ? 'All nodes' : f === 'memory' ? 'Memories' : 'Ideas'}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="grid gap-1.5 sm:grid-cols-2">
          {shown.map((n) => (
            <button
              key={n.key}
              onClick={() => onSelect(n.key === selectedKey ? null : n.key)}
              className={clsx(
                'flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition',
                selectedKey === n.key ? 'border-azure-400/40 bg-azure-500/10' : 'border-white/[0.06] bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.05]'
              )}
            >
              <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: n.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium text-mist-100">{n.label}</span>
                <span className="mt-0.5 block text-[10.5px] capitalize text-mist-500">
                  {n.type === 'idea' ? `Idea · ${n.status ?? ''}` : MEMORY_CATEGORY_LABELS[n.category as MemoryCategory] ?? n.category} · {linkCount.get(n.key) ?? 0} link{(linkCount.get(n.key) ?? 0) === 1 ? '' : 's'}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
