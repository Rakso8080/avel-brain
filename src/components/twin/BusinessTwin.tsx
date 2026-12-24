'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  ArrowUpRight,
  Boxes,
  List,
  Network,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { relativeTime, useApi } from '@/lib/client';
import type { TwinLink, TwinNode, TwinNodeType } from '@/server/twin';
import { Button, Card, EmptyState, InfoNote, Input, Select, Skeleton } from '@/components/ui';
import { TWIN_TYPE_COLORS } from './twinColors';
import { hasWebGL, SceneBoundary } from '@/components/three/sceneGuards';
import { useMotionReduced } from '@/components/cosmos/motionPref';
import { CosmosViewTools } from '@/components/cosmos/CosmosTools';
import { CosmosActionPanel } from '@/components/cosmos/CosmosActionPanel';

const TwinScene = dynamic(() => import('./TwinScene'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-xs text-mist-400">
        <div className="relative h-16 w-16">
          <div className="absolute inset-0 animate-pulse rounded-full bg-azure-500/25 blur-xl" />
          <div className="absolute inset-3 rounded-full border border-azure-300/30" />
        </div>
        Connecting your business twin…
      </div>
    </div>
  ),
});

const TYPE_LABELS: Record<TwinNodeType, string> = {
  launch: 'Launch',
  idea: 'Ideas',
  project: 'Projects',
  task: 'Tasks & approvals',
  document: 'Documents',
  memory: 'Memories',
  agent: 'Agents',
  opportunity: 'Opportunities',
  simulation: 'Simulations',
  decision: 'Decisions',
  compliance: 'Compliance',
};

const TYPE_ORDER: TwinNodeType[] = ['launch', 'idea', 'project', 'task', 'decision', 'compliance', 'document', 'memory', 'agent', 'simulation', 'opportunity'];


function metaValue(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return Number.isFinite(value) ? value.toLocaleString('en') : '—';
  if (Array.isArray(value)) return value.length ? value.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(', ') : 'None';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

function metaLabel(key: string): string {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function BusinessTwin() {
  const router = useRouter();
  const apiData = useApi<any>('/api/twin');
  const [view, setView] = useState<'3d' | 'list'>('3d');
  const [can3d, setCan3d] = useState(false);
  const [failed, setFailed] = useState(false);
  const reducedMotion = useMotionReduced();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | TwinNodeType>('all');
  const [query, setQuery] = useState('');
  // What-if preview: a hypothetical scale for one real cluster. Never saved.
  const [whatIfType, setWhatIfType] = useState<TwinNodeType | null>(null);
  const [whatIfPct, setWhatIfPct] = useState(100);

  useEffect(() => {
    const webgl = hasWebGL();
    setCan3d(webgl);
    setView(webgl && !reducedMotion && window.innerWidth >= 900 ? '3d' : 'list');
  }, [reducedMotion]);

  const nodes: TwinNode[] = apiData.data?.nodes ?? [];
  const links: TwinLink[] = apiData.data?.links ?? [];
  const nodesById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const countsByType = useMemo(() => {
    const c: Record<string, number> = {};
    for (const n of nodes) c[n.type] = (c[n.type] ?? 0) + 1;
    return c;
  }, [nodes]);

  const visibleNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return nodes.filter((n) => {
      if (typeFilter !== 'all' && n.type !== typeFilter) return false;
      if (q && !`${n.label} ${n.sublabel} ${n.type}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [nodes, typeFilter, query]);

  const visibleIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const visibleLinks = useMemo(() => links.filter((l) => visibleIds.has(l.source) && visibleIds.has(l.target)), [links, visibleIds]);
  const selected = selectedId ? nodesById.get(selectedId) ?? null : null;

  useEffect(() => {
    if (selectedId && !nodesById.has(selectedId)) setSelectedId(null);
  }, [nodesById, selectedId]);

  // A shared view link can open with one node already selected.
  useEffect(() => {
    const sel = new URLSearchParams(window.location.search).get('sel');
    if (sel) setSelectedId(sel);
  }, []);

  const neighbours = useMemo(() => {
    if (!selectedId) return [];
    const out: { node: TwinNode; relation: string; direction: 'out' | 'in' }[] = [];
    for (const l of links) {
      if (l.source === selectedId) {
        const n = nodesById.get(l.target);
        if (n) out.push({ node: n, relation: l.relation, direction: 'out' });
      } else if (l.target === selectedId) {
        const n = nodesById.get(l.source);
        if (n) out.push({ node: n, relation: l.relation, direction: 'in' });
      }
    }
    return out;
  }, [links, nodesById, selectedId]);

  const selectNode = useCallback((id: string | null) => {
    setSelectedId(id);
  }, []);

  const use3d = view === '3d' && can3d && !failed;
  const truncated = apiData.data?.truncated;

  if (apiData.loading && !apiData.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 rounded-2xl" />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Skeleton className="h-[640px] rounded-3xl" />
          <Skeleton className="h-[420px] rounded-3xl" />
        </div>
      </div>
    );
  }
  if (apiData.error && !apiData.data) {
    return <InfoNote tone="red">Could not load the Business Digital Twin: {apiData.error}</InfoNote>;
  }
  if (nodes.length === 0) {
    return (
      <Card className="rounded-3xl">
        <EmptyState
          icon={Boxes}
          title="Your Digital Twin is waiting for real data"
          description="The twin only shows real records from this workspace: ideas, projects, tasks, documents, decisions, launch projects, compliance items, agents and research. Create or connect some work first."
          action={
            <Link href="/launch" className="btn btn-primary">
              Open AVEL Launch
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <Card className="rounded-2xl">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-500" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search nodes by name or type…" className="pl-9" aria-label="Search twin nodes" />
          </div>
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as any)} className="w-auto min-w-[160px]" aria-label="Filter by node type">
            <option value="all">All types ({nodes.length})</option>
            {TYPE_ORDER.filter((t) => countsByType[t]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]} ({countsByType[t]})
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.025] p-1">
            <button
              type="button"
              onClick={() => (can3d && !failed ? setView('3d') : setView('list'))}
              disabled={!can3d || failed}
              className={clsx('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition', use3d ? 'bg-white/[0.08] text-mist-50' : 'text-mist-400 hover:text-mist-200', (!can3d || failed) && 'cursor-not-allowed opacity-40')}
              title={failed ? '3D scene could not start on this device' : can3d ? '3D view' : 'WebGL is not available in this browser'}
            >
              <Boxes size={13} /> 3D Twin
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              className={clsx('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition', view === 'list' ? 'bg-white/[0.08] text-mist-50' : 'text-mist-400 hover:text-mist-200')}
            >
              <List size={13} /> 2D list
            </button>
          </div>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => apiData.refresh()}>
            Refresh
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {TYPE_ORDER.filter((t) => countsByType[t]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(typeFilter === t ? 'all' : t)}
              className={clsx('chip transition', typeFilter === t ? 'border-white/25 bg-white/[0.09] text-mist-50' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:text-mist-200')}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TWIN_TYPE_COLORS[t] }} />
              {TYPE_LABELS[t]} {countsByType[t]}
            </button>
          ))}
        </div>
        <p className="mt-2.5 text-[11.5px] leading-relaxed text-mist-500">
          Showing {visibleNodes.length} nodes and {visibleLinks.length} real relationships.{' '}
          {truncated && Object.values(truncated).some(Boolean)
            ? 'The graph is capped for performance; counts in the workspace may be higher. Use the 2D list or underlying modules for the complete sets.'
            : 'Every node is a real workspace record and every line is a saved link or foreign key.'}
        </p>
        {use3d ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
            <span className="font-mono text-[8.5px] font-medium uppercase tracking-[0.18em] text-mist-500">What-if preview</span>
            <Select
              value={whatIfType ?? ''}
              onChange={(e) => {
                const v = e.target.value as TwinNodeType | '';
                setWhatIfType(v || null);
                if (!v) setWhatIfPct(100);
              }}
              className="w-auto min-w-[140px]"
              aria-label="What-if cluster to scale"
            >
              <option value="">Off</option>
              {TYPE_ORDER.filter((t) => countsByType[t]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]} ({countsByType[t]})
                </option>
              ))}
            </Select>
            <input
              type="range"
              min={50}
              max={180}
              step={5}
              value={whatIfPct}
              disabled={!whatIfType}
              onChange={(e) => setWhatIfPct(Number(e.target.value))}
              aria-label="What-if scale percent"
              className="h-1.5 w-[130px] accent-sky-400 disabled:opacity-40"
            />
            <span className="font-mono text-[10px] tabular-nums text-mist-300">{whatIfPct}%</span>
            {whatIfType && whatIfPct !== 100 ? (
              <button
                type="button"
                onClick={() => setWhatIfPct(100)}
                className="rounded-[4px] border border-white/10 px-2 py-0.5 text-[10px] text-mist-300 transition hover:text-mist-50"
              >
                Reset
              </button>
            ) : null}
            <span className="w-full text-[10.5px] leading-relaxed text-mist-500">
              {whatIfType ? (
                <>
                  Preview only: [{TYPE_LABELS[whatIfType]}] at {whatIfPct}% of today&apos;s spread. No data is saved. Ghost stars mark today&apos;s positions.
                </>
              ) : (
                'Pick a cluster and drag the slider to see a hypothetical size change. Ghost stars mark today\u2019s positions. No data is saved.'
              )}
            </span>
          </div>
        ) : null}
      </Card>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="scene-frame relative overflow-hidden rounded-2xl">
          <span aria-hidden className="pointer-events-none absolute left-3 top-3 z-20 h-4 w-4 border-l border-t border-white/25" />
          <span aria-hidden className="pointer-events-none absolute right-3 top-3 z-20 h-4 w-4 border-r border-t border-white/25" />
          <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 z-20 h-4 w-4 border-b border-l border-white/15" />
          <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 z-20 h-4 w-4 border-b border-r border-white/15" />
          <div className="relative h-[600px] w-full sm:h-[690px]">
            <div className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(var(--env-a),0.11),transparent_62%)]" />
            {visibleNodes.length === 0 ? (
              <div className="relative z-10 flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                <Search size={22} className="text-mist-500" />
                <p className="text-[13px] font-medium text-mist-200">No nodes match these filters</p>
                <p className="text-[12px] text-mist-400">Clear the search or choose another type.</p>
              </div>
            ) : use3d ? (
              <div className="absolute inset-0 z-10">
                <SceneBoundary onError={() => setFailed(true)}>
                  <TwinScene
                    nodes={visibleNodes}
                    links={visibleLinks}
                    selectedId={selectedId && visibleIds.has(selectedId) ? selectedId : null}
                    onSelect={selectNode}
                    reducedMotion={reducedMotion}
                    whatIf={whatIfType && countsByType[whatIfType] ? { type: whatIfType, factor: whatIfPct / 100 } : null}
                  />
                </SceneBoundary>
              </div>
            ) : (
              <div className="relative z-10 h-full overflow-y-auto p-3">
                {failed ? <div className="mb-2"><InfoNote tone="amber">The 3D scene could not start on this device. The accessible 2D view is shown instead.</InfoNote></div> : null}
                <div className="space-y-1.5">
                  {visibleNodes.map((n) => {
                    const relCount = visibleLinks.filter((l) => l.source === n.id || l.target === n.id).length;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setSelectedId(n.id)}
                        className={clsx(
                          'flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition',
                          selectedId === n.id ? 'border-azure-400/40 bg-azure-500/10' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.045]'
                        )}
                      >
                        <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: TWIN_TYPE_COLORS[n.type] }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-mist-100">{n.label}</span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-mist-400">{n.sublabel}</span>
                        </span>
                        <span className="shrink-0 text-[11px] tabular-nums text-mist-500">{relCount} links</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {use3d ? (
              <>
                <div className="pointer-events-none absolute left-12 top-4 z-20 flex max-w-[calc(100%-11rem)] items-center gap-2 pr-1 sm:max-w-none sm:flex-wrap">
                  <p className="truncate font-mono text-[8px] font-medium uppercase tracking-[0.24em] text-[rgba(var(--env-a),0.86)]">Business twin · live graph</p>
                  <span className="hidden h-3 w-px bg-white/15 sm:block" />
                  <span className="hidden items-center gap-1 font-mono text-[8px] uppercase tracking-[0.16em] text-mist-500 sm:inline-flex">
                    <Network size={10} className="text-azure-300" /> {visibleNodes.length} nodes · {visibleLinks.length} links
                  </span>
                  {selected ? (
                    <span className="chip hidden border-azure-400/30 bg-[#040910]/75 text-azure-100 backdrop-blur sm:inline-flex">
                      {selected.label.slice(0, 34)}
                    </span>
                  ) : null}
                </div>
                <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 hidden -translate-x-1/2 rounded-[4px] border border-white/[0.07] bg-[#040910]/70 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.16em] text-mist-400 backdrop-blur sm:block">
                  Drag to orbit · Scroll to zoom · Click a node to focus real relationships
                </div>
                {selected ? (
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="absolute right-12 top-3.5 z-20 inline-flex items-center gap-1 rounded-[4px] border border-white/10 bg-[#040910]/75 px-2 py-1 text-[10.5px] text-mist-300 backdrop-blur transition hover:text-mist-50"
                  >
                    <X size={11} /> Clear selection
                  </button>
                ) : null}
                <CosmosViewTools
                  items={visibleNodes.map((n) => ({ key: n.id, label: n.label, sub: TYPE_LABELS[n.type] }))}
                  onPick={(key) => setSelectedId(key)}
                  selection={selectedId}
                />
                {selected ? (
                  <CosmosActionPanel
                    eyebrow={`${TYPE_LABELS[selected.type]} actions`}
                    title={selected.label}
                    subtitle={selected.sublabel}
                    accent={TWIN_TYPE_COLORS[selected.type] ?? '#93c2ff'}
                    onClose={() => setSelectedId(null)}
                    actions={[
                      {
                        key: 'open',
                        label: 'Open record',
                        icon: ArrowUpRight,
                        variant: 'primary',
                        onClick: () => {
                          if (selected.href) router.push(selected.href);
                        },
                        disabled: !selected.href,
                        title: selected.href ? `Open in its module` : 'This record has no module page',
                      },
                    ]}
                  >
                    <p className="text-[11.5px] leading-relaxed text-mist-400">
                      {neighbours.length} real {neighbours.length === 1 ? 'relationship' : 'relationships'} connect this record to the rest of your business.
                    </p>
                    {neighbours.length > 0 ? (
                      <div className="mt-2 space-y-1">
                        <p className="font-mono text-[8.5px] font-medium uppercase tracking-[0.18em] text-mist-500">Related records</p>
                        {neighbours.slice(0, 4).map(({ node, relation }) => (
                          <button
                            key={`${node.id}-${relation}`}
                            type="button"
                            onClick={() => setSelectedId(node.id)}
                            className="flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11.5px] text-mist-300 transition hover:bg-white/[0.06] hover:text-mist-50"
                          >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: TWIN_TYPE_COLORS[node.type] }} />
                            <span className="truncate">{node.label}</span>
                            <span className="ml-auto shrink-0 text-[10px] text-mist-500">{relation.replace(/_/g, ' ')}</span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </CosmosActionPanel>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        {/* Inspector */}
        <div className="space-y-3">
          {selected ? (
            <Card className="rounded-3xl">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em]" style={{ color: TWIN_TYPE_COLORS[selected.type] }}>
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TWIN_TYPE_COLORS[selected.type] }} />
                    {TYPE_LABELS[selected.type]}
                  </span>
                  <h3 className="mt-1.5 break-words font-display text-[17px] font-semibold leading-snug text-mist-50">{selected.label}</h3>
                  <p className="mt-1 text-[12px] text-mist-400">{selected.sublabel}</p>
                </div>
                {selected.href ? (
                  <Link href={selected.href} className="btn btn-secondary btn-sm shrink-0" aria-label={`Open ${selected.label} in its module`}>
                    Open <ArrowUpRight size={13} />
                  </Link>
                ) : null}
              </div>

              <div className="mt-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Details from the record</p>
                <dl className="mt-2 space-y-1.5">
                  {Object.entries(selected.meta || {})
                    .filter(([, v]) => v !== null && v !== undefined && v !== '')
                    .map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[120px_minmax(0,1fr)] gap-2 text-[12px] leading-relaxed">
                        <dt className="text-mist-500">{metaLabel(k)}</dt>
                        <dd className="min-w-0 whitespace-pre-wrap break-words text-mist-200">{metaValue(v)}</dd>
                      </div>
                    ))}
                </dl>
                {selected.created_at ? <p className="mt-3 text-[11px] text-mist-500">Created {relativeTime(selected.created_at)}</p> : null}
              </div>

              <div className="mt-4 border-t border-white/[0.06] pt-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Relationships ({neighbours.length})</p>
                {neighbours.length === 0 ? (
                  <p className="mt-1.5 text-[12px] leading-relaxed text-mist-400">No saved links connect this record yet. Links come from real fields such as a task&apos;s project, a decision&apos;s linked launch, or an idea link.</p>
                ) : (
                  <div className="mt-2 max-h-[260px] space-y-1.5 overflow-y-auto pr-1">
                    {neighbours.map(({ node, relation, direction }) => (
                      <button
                        key={`${node.id}-${relation}-${direction}`}
                        type="button"
                        onClick={() => setSelectedId(node.id)}
                        className="flex w-full items-start gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-left transition hover:border-azure-400/25 hover:bg-white/[0.045]"
                      >
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: TWIN_TYPE_COLORS[node.type] }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-medium text-mist-100">{node.label}</span>
                          <span className="mt-0.5 block text-[11px] text-mist-500">
                            {direction === 'out' ? `${relation} →` : `← ${relation}`} · {TYPE_LABELS[node.type]}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          ) : (
            <Card className="rounded-3xl">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-azure-400/25 bg-azure-500/10 text-azure-300">
                <Network size={18} />
              </span>
              <h3 className="mt-3 font-display text-[15px] font-semibold text-mist-50">Select a node to explore the business</h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-400">
                Pick a project, launch, idea, decision, agent or compliance item. You will see its real stored details and the connected records, and you can open the underlying module directly.
              </p>
              <ul className="mt-3 space-y-2 text-[12px] leading-relaxed text-mist-400">
                <li>• Project nodes link to their tasks, documents, simulations and source idea.</li>
                <li>• Decisions link to the ideas, projects or launches they concern.</li>
                <li>• Compliance items link to their AVEL Launch project and carry country and source metadata.</li>
                <li>• Private items owned by other members are excluded from your twin.</li>
              </ul>
            </Card>
          )}

          <Card className="rounded-3xl">
            <h3 className="font-display text-[13.5px] font-semibold text-mist-50">What this view is</h3>
            <p className="mt-1.5 text-[12px] leading-relaxed text-mist-400">
              A live map of real workspace records. The central core is the business itself. It does not invent customers, employees or finances that are not stored in this installation; those appear only when real modules contain them.
            </p>
            {(truncated && Object.values(truncated).some(Boolean)) ? (
              <p className="mt-2 text-[11.5px] text-amber-300/90">Some large collections are truncated for clarity.</p>
            ) : null}
            <div className="mt-3 flex items-center gap-2 text-[11.5px] text-mist-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Live from database · click Refresh after changes
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
