'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, Boxes, GitBranch, List, Network, RefreshCw, X } from 'lucide-react';
import clsx from 'clsx';
import { relativeTime, useApi } from '@/lib/client';
import { Badge, Card, EmptyState, InfoNote, Skeleton } from '@/components/ui';
import { hasWebGL, SceneBoundary } from '@/components/three/sceneGuards';
import { useMotionReduced } from '@/components/cosmos/motionPref';
import { CosmosViewTools } from '@/components/cosmos/CosmosTools';

const IdeaTreeScene = dynamic(() => import('./IdeaTreeScene'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-xs text-mist-400">
        <div className="relative h-16 w-16">
          <div className="absolute inset-0 animate-pulse rounded-full bg-emerald-500/20 blur-xl" />
          <div className="absolute inset-3 rounded-full border border-azure-300/30" />
        </div>
        Growing your idea tree…
      </div>
    </div>
  ),
});

interface GraphIdea {
  id: string;
  name: string;
  category: string;
  status: string;
  description: string | null;
  score: number | null;
  updated_at: string;
}
interface GraphLink {
  id: string;
  source: string;
  target: string;
  relation: string;
}

const STATUS_COLORS: Record<string, string> = {
  seed: '#fbbf24',
  exploring: '#38bdf8',
  validated: '#34d399',
  building: '#63a6ff',
  parked: '#94a3b8',
  archived: '#64748b',
};


export function IdeaTree({ initialSelect, className }: { initialSelect?: string | null; className?: string }) {
  const graph = useApi<{ ideas: GraphIdea[]; links: GraphLink[] }>('/api/ideas/graph');
  const [view, setView] = useState<'3d' | 'list'>('3d');
  const [can3d, setCan3d] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelect ?? null);
  const [category, setCategory] = useState<string | null>(null);
  const [colorMode, setColorMode] = useState<'status' | 'score'>('status');
  const [busyStatus, setBusyStatus] = useState(false);

  const reducedMotion = useMotionReduced();
  useEffect(() => {
    const small = window.innerWidth < 768;
    const ok = hasWebGL() && !reducedMotion;
    setCan3d(ok);
    setView(ok && !small ? '3d' : 'list');
  }, [reducedMotion]);

  // A shared view link can open with one idea already selected.
  useEffect(() => {
    const sel = new URLSearchParams(window.location.search).get('sel');
    if (sel) setSelectedId(sel);
  }, []);

  async function changeStatus(id: string, status: string) {
    if (busyStatus) return;
    setBusyStatus(true);
    try {
      const res = await fetch(`/api/ideas/${id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) graph.refresh();
    } catch {
      /* offline: keep the old state */
    }
    setBusyStatus(false);
  }

  // Refresh the tree periodically so it reflects new, edited or archived ideas
  useEffect(() => {
    const id = setInterval(() => graph.refresh(), 20000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ideas = graph.data?.ideas ?? [];
  const links = graph.data?.links ?? [];
  const categories = useMemo(() => Array.from(new Set(ideas.map((i) => i.category || 'Uncategorized'))).sort(), [ideas]);
  const selected = ideas.find((i) => i.id === selectedId) ?? null;
  const selectedLinks = useMemo(() => (selected ? links.filter((l) => l.source === selected.id || l.target === selected.id) : []), [links, selected]);
  const use3d = view === '3d' && can3d && !failed;

  const onSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id) {
      const idea = ideas.find((i) => i.id === id);
      if (idea && category && idea.category !== category) setCategory(null);
    }
  }, [ideas, category]);

  if (graph.loading && !graph.data) {
    return (
      <div className={className}>
        <Skeleton className="h-[520px] rounded-3xl" />
      </div>
    );
  }
  if (graph.error && !graph.data) {
    return <InfoNote tone="red">Could not load the idea graph: {graph.error}</InfoNote>;
  }

  if (ideas.length === 0) {
    return (
      <Card className={clsx('rounded-3xl', className)}>
        <EmptyState
          icon={Network}
          title="Your Idea Tree is a seed"
          description="Every idea you capture becomes a leaf on the tree, grouped by category and linked to related ideas. Add two or more ideas to see branches grow."
          action={
            <Link href="/ideas?new=1" className="btn btn-primary">
              Capture your first idea
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <div className={clsx('space-y-3', className)}>
      <div className="scene-frame relative overflow-hidden rounded-2xl">
        <span aria-hidden className="pointer-events-none absolute left-3 top-3 z-20 h-4 w-4 border-l border-t border-white/25" />
        <span aria-hidden className="pointer-events-none absolute right-3 top-3 z-20 h-4 w-4 border-r border-t border-white/25" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 z-20 h-4 w-4 border-b border-l border-white/15" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 z-20 h-4 w-4 border-b border-r border-white/15" />
        <div className={clsx('relative w-full', use3d ? 'h-[540px] sm:h-[640px]' : 'min-h-[280px]')}>
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_76%,rgba(var(--env-a),0.11),transparent_62%)]" />
          {use3d ? (
            <SceneBoundary onError={() => setFailed(true)}>
              <IdeaTreeScene ideas={ideas} links={links} categoryFilter={category} selectedId={selectedId} onSelect={onSelect} colorMode={colorMode} />
            </SceneBoundary>
          ) : (
            <GraphList ideas={ideas} links={links} category={category} selectedId={selectedId} onSelect={onSelect} />
          )}

          {/* Top-left stats */}
          <div className="pointer-events-none absolute left-12 top-4 z-20 flex max-w-[calc(100%-11rem)] items-center gap-2 pr-1 sm:max-w-none">
            <p className="truncate font-mono text-[8px] font-medium uppercase tracking-[0.24em] text-[rgba(var(--env-a),0.86)]">Idea universe · live canopy</p>
            <span className="hidden h-3 w-px bg-white/15 sm:block" />
            <span className="hidden items-center gap-1 font-mono text-[8px] uppercase tracking-[0.16em] text-mist-500 sm:inline-flex">
              <Network size={10} className="text-azure-300" /> {ideas.length} ideas · {categories.length} categories · {links.length} links
            </span>
          </div>

          {/* View toggle + refresh */}
          <div className="absolute right-12 top-3.5 z-20 flex items-center gap-0.5 rounded-md border border-white/[0.07] bg-[#040910]/70 p-0.5 backdrop-blur">
            <button
              onClick={() => (can3d && !failed ? setView('3d') : undefined)}
              disabled={!can3d || failed}
              title={failed ? '3D scene could not start on this device' : can3d ? '3D idea tree' : '3D is disabled by reduced-motion settings or missing WebGL'}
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
            <button
              onClick={() => setColorMode((m) => (m === 'status' ? 'score' : 'status'))}
              className="rounded-[4px] px-2 py-1 text-[10.5px] font-medium text-mist-400 transition hover:bg-white/8 hover:text-mist-100"
              title="Colour leaves by idea status or by score"
            >
              <span className="hidden sm:inline">Colour: </span>
              {colorMode === 'status' ? 'Status' : 'Score'}
            </button>
            <button onClick={() => graph.refresh()} className="rounded-[4px] p-1 text-mist-400 transition hover:bg-white/8 hover:text-mist-100" aria-label="Refresh graph" title="Refresh">
              <RefreshCw size={12} />
            </button>
          </div>

          {/* Category filter chips */}
          <div className="absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center gap-1 sm:left-12 sm:right-12">
            <button
              onClick={() => setCategory(null)}
              className={clsx('rounded-[4px] border px-2 py-0.5 text-[10px] font-medium backdrop-blur transition', !category ? 'border-[rgba(var(--env-a),0.4)] bg-[rgba(var(--env-a),0.16)] text-mist-50' : 'border-white/[0.08] bg-[#040910]/70 text-mist-400 hover:text-mist-100')}
            >
              All categories
            </button>
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => setCategory(category === c ? null : c)}
                className={clsx(
                  'rounded-[4px] border px-2 py-0.5 text-[10px] font-medium backdrop-blur transition',
                  category === c ? 'border-[rgba(var(--env-a),0.4)] bg-[rgba(var(--env-a),0.16)] text-mist-50' : 'border-white/[0.08] bg-[#040910]/70 text-mist-400 hover:text-mist-100'
                )}
              >
                {c}
              </button>
            ))}
          </div>

          {use3d ? (
            <CosmosViewTools
              className="absolute right-12 top-14 z-30 items-end"
              items={ideas.map((i) => ({ key: i.id, label: i.name, sub: i.category || 'Idea' }))}
              onPick={(key) => onSelect(key)}
              selection={selectedId}
            />
          ) : null}

          {/* Selected idea inspector */}
          <AnimatePresence>
            {selected ? (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className="glass-strong absolute left-4 top-16 z-30 w-[300px] max-w-[calc(100%-2rem)] rounded-lg p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-500">{selected.category || 'Uncategorized'}</span>
                  <button onClick={() => setSelectedId(null)} className="rounded-md p-1 text-mist-400 hover:bg-white/8 hover:text-mist-100" aria-label="Close idea details">
                    <X size={13} />
                  </button>
                </div>
                <p className="mt-1 font-display text-[15px] font-semibold leading-snug text-mist-50">{selected.name}</p>
                {selected.description ? <p className="mt-1.5 line-clamp-3 text-[12px] leading-relaxed text-mist-400">{selected.description}</p> : null}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <Badge tone="neutral" dot>
                    <span style={{ color: STATUS_COLORS[selected.status] }}>{selected.status}</span>
                  </Badge>
                  {selected.score != null ? <Badge tone="cyan">Score {selected.score.toFixed(1)}/10</Badge> : null}
                  <span className="text-[10.5px] text-mist-500">Updated {relativeTime(selected.updated_at)}</span>
                </div>
                <div className="mt-2.5">
                  <p className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">Move to stage</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {['seed', 'exploring', 'validated', 'building', 'parked', 'archived'].map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={busyStatus || selected.status === s}
                        onClick={() => changeStatus(selected.id, s)}
                        className={clsx(
                          'rounded-[4px] border px-2 py-0.5 text-[10px] font-medium capitalize transition',
                          selected.status === s
                            ? 'border-azure-400/45 bg-azure-500/20 text-mist-50'
                            : 'border-white/[0.08] bg-white/[0.03] text-mist-400 hover:border-white/20 hover:text-mist-100 disabled:opacity-50'
                        )}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                {selectedLinks.length > 0 ? (
                  <div className="mt-3 space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-mist-500">Connections ({selectedLinks.length})</p>
                    {selectedLinks.slice(0, 4).map((l) => {
                      const otherId = l.source === selected.id ? l.target : l.source;
                      const other = ideas.find((i) => i.id === otherId);
                      if (!other) return null;
                      return (
                        <button key={l.id} onClick={() => setSelectedId(other.id)} className="flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11.5px] text-mist-300 transition hover:bg-white/[0.06] hover:text-mist-50">
                          <GitBranch size={11} className="shrink-0 text-azure-300" />
                          <span className="truncate">{other.name}</span>
                          <span className="ml-auto shrink-0 text-[10px] text-mist-500">{l.relation.replace(/_/g, ' ')}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                <div className="mt-3 flex items-center gap-2">
                  <Link href={`/ideas/${selected.id}`} className="btn btn-primary btn-sm">
                    Open idea <ArrowUpRight size={13} />
                  </Link>
                  <Link href={`/ideas?combine=${selected.id}`} className="btn btn-secondary btn-sm">
                    Combine
                  </Link>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-mist-400">
          {Object.entries(STATUS_COLORS)
            .filter(([k]) => k !== 'archived')
            .map(([k, c]) => (
              <span key={k} className="inline-flex items-center gap-1.5 capitalize">
                <span className="h-2 w-2 rounded-sm" style={{ background: c }} /> {k}
              </span>
            ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-px w-4 bg-aurora/70" /> connection
          </span>
        </div>
        <p className="text-[10.5px] text-mist-500">
          {use3d ? 'Drag to rotate · Scroll to zoom · Click a leaf to inspect. ' : ''}
          The trunk is your knowledge base; branches are categories; leaves are your ideas.
        </p>
      </div>
    </div>
  );
}

/** Accessible 2D alternative: grouped idea list with link counts. */
function GraphList({
  ideas,
  links,
  category,
  selectedId,
  onSelect,
}: {
  ideas: GraphIdea[];
  links: GraphLink[];
  category: string | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const linkCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of links) {
      m.set(l.source, (m.get(l.source) ?? 0) + 1);
      m.set(l.target, (m.get(l.target) ?? 0) + 1);
    }
    return m;
  }, [links]);

  const grouped = useMemo(() => {
    const map = new Map<string, GraphIdea[]>();
    for (const idea of ideas) {
      if (category && (idea.category || 'Uncategorized') !== category) continue;
      const key = idea.category || 'Uncategorized';
      map.set(key, [...(map.get(key) ?? []), idea]);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [ideas, category]);

  return (
    <div className="px-4 pb-16 pt-14 sm:px-6 sm:pb-14">
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {grouped.map(([cat, list]) => (
          <div key={cat}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-display text-[13px] font-semibold text-mist-100">{cat}</h3>
              <span className="text-[11px] text-mist-500">{list.length}</span>
            </div>
            <div className="space-y-1.5">
              {list.map((idea) => (
                <button
                  key={idea.id}
                  onClick={() => onSelect(idea.id === selectedId ? null : idea.id)}
                  className={clsx(
                    'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition',
                    selectedId === idea.id ? 'border-azure-400/40 bg-azure-500/10' : 'border-white/[0.06] bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.05]'
                  )}
                >
                  <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: STATUS_COLORS[idea.status] || '#63a6ff' }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-mist-100">{idea.name}</span>
                    <span className="mt-0.5 block text-[10.5px] text-mist-500">
                      {idea.status}
                      {idea.score != null ? ` · score ${idea.score.toFixed(1)}` : ''} · {linkCount.get(idea.id) ?? 0} link{(linkCount.get(idea.id) ?? 0) === 1 ? '' : 's'}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
