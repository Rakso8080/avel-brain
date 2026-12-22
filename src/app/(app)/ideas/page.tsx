'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowUpRight,
  Copy,
  Filter,
  Lightbulb,
  Lock,
  Network,
  Plus,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, relativeTime, useApi } from '@/lib/client';
import { IDEA_CATEGORIES, IDEA_STATUS_LABELS, IDEA_STATUSES, type IdeaStatus } from '@/lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, InfoNote, Input, Modal, PageHeader, Select, Skeleton, Switch, toneForStatus, useToast } from '@/components/ui';
import { CombineModal, IdeaCreateModal } from './IdeaModals';

function IdeasInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { success, error: toastError } = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const list = useApi<{ ideas: any[] }>(`/api/ideas${showArchived ? '?archived=1' : ''}`);
  const [status, setStatus] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'updated' | 'score' | 'name'>('updated');
  const [createOpen, setCreateOpen] = useState(false);
  const [combineOpen, setCombineOpen] = useState(false);
  const [combinePreset, setCombinePreset] = useState<string[] | undefined>(undefined);
  const [dupOpen, setDupOpen] = useState(false);

  useEffect(() => {
    if (sp.get('new') === '1') setCreateOpen(true);
    const c = sp.get('combine');
    if (c) {
      setCombinePreset([c]);
      setCombineOpen(true);
    }
  }, [sp]);

  const ideas: any[] = list.data?.ideas ?? [];

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: ideas.length };
    for (const i of ideas) c[i.status] = (c[i.status] ?? 0) + 1;
    return c;
  }, [ideas]);

  const filtered = useMemo(() => {
    let rows = ideas.slice();
    if (status !== 'all') rows = rows.filter((i) => i.status === status);
    if (category !== 'all') rows = rows.filter((i) => (category === 'Uncategorized' ? !i.category || i.category === 'Uncategorized' : i.category === category));
    const term = q.trim().toLowerCase();
    if (term) rows = rows.filter((i) => i.name?.toLowerCase().includes(term) || i.description?.toLowerCase().includes(term) || i.problem?.toLowerCase().includes(term));
    if (sort === 'score') rows.sort((a, b) => (b.analysis?.overall_score ?? -1) - (a.analysis?.overall_score ?? -1));
    else if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
    else rows.sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at));
    return rows;
  }, [ideas, status, category, q, sort]);

  const categories = useMemo(() => Array.from(new Set([...IDEA_CATEGORIES, ...ideas.map((i) => i.category).filter(Boolean)])), [ideas]);

  async function linkPair(aId: string, bId: string): Promise<boolean> {
    try {
      await api(`/api/ideas/${aId}/links`, { body: { to_idea_id: bId, relation: 'similar' } });
      success('Ideas linked', 'The connection now appears in both ideas and on the Idea Tree.');
      return true;
    } catch (err) {
      toastError('Could not link ideas', errorMessage(err));
      return false;
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Ideas"
        description="Capture, analyze and evolve business ideas. Every idea is indexed by the Brain, connected to related concepts and tracked through versions."
        actions={
          <>
            <Link href="/ideas/atlas" className="btn btn-secondary btn-sm">
              <Network size={14} /> Idea Tree
            </Link>
            <Button variant="secondary" size="sm" icon={Copy} onClick={() => setDupOpen(true)}>
              Duplicates
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={Wand2}
              onClick={() => {
                setCombinePreset(undefined);
                setCombineOpen(true);
              }}
            >
              Combine
            </Button>
            <Button variant="primary" size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
              New idea
            </Button>
          </>
        }
      />

      {/* Filters */}
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', ...IDEA_STATUSES.filter((s) => s !== 'archived')] as string[]).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition',
                status === s ? 'border-azure-400/45 bg-azure-500/15 text-azure-100' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
              )}
            >
              {s === 'all' ? 'All ideas' : IDEA_STATUS_LABELS[s as IdeaStatus]}
              <span className={clsx('tabular-nums', status === s ? 'text-azure-200/80' : 'text-mist-600')}>{counts[s] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-500" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search ideas by name, description or problem…" className="pl-9" />
            {q ? (
              <button onClick={() => setQ('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-mist-500 hover:bg-white/8 hover:text-mist-200" aria-label="Clear search">
                <X size={13} />
              </button>
            ) : null}
          </div>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="sm:w-[190px]">
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as any)} className="sm:w-[170px]">
            <option value="updated">Recently updated</option>
            <option value="score">Highest score</option>
            <option value="name">Name A–Z</option>
          </Select>
          <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-[9px] text-[12px] text-mist-300">
            <Switch checked={showArchived} onChange={setShowArchived} size="sm" label="Show archived ideas" />
            Archived
          </label>
        </div>
      </div>

      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.refresh} />
      ) : list.loading && !list.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-48 rounded-2xl" />
          ))}
        </div>
      ) : ideas.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={Lightbulb}
            title={showArchived ? 'No archived ideas' : 'Your idea library is empty'}
            description={
              showArchived
                ? 'Archived ideas appear here and can be restored at any time.'
                : 'Start with a rough note, a link or a document. The Brain structures it, indexes it for retrieval and connects it to related ideas as your library grows.'
            }
            action={
              <>
                <Button variant="primary" icon={Plus} onClick={() => setCreateOpen(true)}>
                  Capture your first idea
                </Button>
                <Link href="/brain" className="btn btn-secondary">
                  <Sparkles size={14} /> Ask the Brain
                </Link>
              </>
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            compact
            icon={Filter}
            title="No ideas match these filters"
            description="Try another status, category or search term."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setStatus('all');
                  setCategory('all');
                  setQ('');
                }}
              >
                Clear filters
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((idea) => {
            const score = idea.analysis?.overall_score;
            const verdict = idea.analysis?.verdict;
            return (
              <Link key={idea.id} href={`/ideas/${idea.id}`} className="group block">
                <Card hover sheen className="flex h-full flex-col rounded-2xl">
                  <div className="flex items-start justify-between gap-2">
                    <span className="chip">{idea.category || 'Uncategorized'}</span>
                    <div className="flex items-center gap-1.5">
                      {idea.visibility === 'private' ? (
                        <span className="chip border-amber-400/20 bg-amber-400/10 text-amber-200" title="Private idea">
                          <Lock size={10} /> Private
                        </span>
                      ) : null}
                      {idea.archived_at ? <Badge tone="neutral">Archived</Badge> : null}
                    </div>
                  </div>
                  <h3 className="mt-3 font-display text-[16px] font-semibold leading-snug tracking-tight text-mist-50 group-hover:text-white">{idea.name}</h3>
                  <p className="mt-1.5 line-clamp-2 flex-1 text-[12.5px] leading-relaxed text-mist-400">{idea.description || 'No description yet. Open the idea to add details or run an analysis.'}</p>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <div className="flex items-center gap-1.5">
                      <Badge tone={toneForStatus(idea.status)} dot>
                        {IDEA_STATUS_LABELS[idea.status as IdeaStatus] ?? idea.status}
                      </Badge>
                      {typeof score === 'number' ? (
                        <Badge tone={verdict === 'weak' ? 'red' : verdict === 'insufficient_info' ? 'amber' : 'cyan'}>{score.toFixed(1)}/10</Badge>
                      ) : (
                        <span className="text-[11px] text-mist-500">Not analyzed</span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-mist-500">
                      {relativeTime(idea.updated_at)}
                      <ArrowUpRight size={13} className="text-mist-600 transition group-hover:text-azure-300" />
                    </span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <IdeaCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setCreateOpen(false);
          router.push(`/ideas/${id}`);
        }}
      />

      <CombineModal
        open={combineOpen}
        onClose={() => setCombineOpen(false)}
        ideas={ideas.filter((i) => !i.archived_at).map((i) => ({ id: i.id, name: i.name, category: i.category || 'Uncategorized', status: i.status }))}
        initialSelected={combinePreset}
        onSaved={(id) => {
          setCombineOpen(false);
          router.push(`/ideas/${id}`);
        }}
      />

      <DuplicatesModal open={dupOpen} onClose={() => setDupOpen(false)} onLink={linkPair} />
    </div>
  );
}

function DuplicatesModal({ open, onClose, onLink }: { open: boolean; onClose: () => void; onLink: (a: string, b: string) => Promise<boolean> }) {
  const [data, setData] = useState<{ pairs: any[]; compared: number; semantic: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linked, setLinked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    setData(null);
    setLinked(new Set());
    api<{ pairs: any[]; compared: number; semantic: boolean }>('/api/ideas/duplicates')
      .then(setData)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Duplicate & similarity scan"
      description="Compares your visible ideas pairwise to find duplicates and near-duplicates. Uses semantic similarity when embeddings are configured, keyword similarity otherwise."
      icon={Copy}
    >
      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-mist-300">
          <Skeleton className="h-4 w-4 rounded-full" /> Comparing ideas…
        </div>
      ) : error ? (
        <InfoNote tone="red">{error}</InfoNote>
      ) : !data ? null : data.pairs.length === 0 ? (
        <EmptyState
          compact
          icon={Copy}
          title="No close duplicates found"
          description={
            data.compared < 2
              ? 'Add at least two ideas to compare them.'
              : `We compared ${data.compared} ideas using ${data.semantic ? 'semantic' : 'keyword'} similarity. Nothing looks like a duplicate — your library is distinct.`
          }
        />
      ) : (
        <div className="space-y-3">
          <p className="text-[12px] text-mist-400">
            {data.pairs.length} similar pair{data.pairs.length === 1 ? '' : 's'} found across {data.compared} ideas · method: {data.semantic ? 'semantic embeddings' : 'keyword similarity'}
          </p>
          <div className="max-h-[48vh] space-y-2 overflow-y-auto pr-1">
            {data.pairs.map((p) => {
              const key = `${p.a.id}|${p.b.id}`;
              return (
                <div key={key} className={clsx('rounded-2xl border p-3.5', p.duplicate ? 'border-amber-400/25 bg-amber-400/[0.05]' : 'border-white/[0.07] bg-white/[0.025]')}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={p.duplicate ? 'amber' : 'blue'}>{p.duplicate ? 'Likely duplicate' : 'Similar'}</Badge>
                    <Badge tone="neutral">{Math.round(Number(p.score) * 100)}% match</Badge>
                    <Badge tone="neutral">{p.method === 'semantic' ? 'Semantic' : 'Keyword'}</Badge>
                  </div>
                  <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                    <Link href={`/ideas/${p.a.id}`} onClick={onClose} className="truncate rounded-lg px-2 py-1.5 text-[13px] font-medium text-mist-100 transition hover:bg-white/[0.06] hover:text-azure-100">
                      {p.a.name}
                    </Link>
                    <Link href={`/ideas/${p.b.id}`} onClick={onClose} className="truncate rounded-lg px-2 py-1.5 text-[13px] font-medium text-mist-100 transition hover:bg-white/[0.06] hover:text-azure-100">
                      {p.b.name}
                    </Link>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={linked.has(key)}
                      onClick={async () => {
                        const ok = await onLink(p.a.id, p.b.id);
                        if (ok) setLinked((prev) => new Set(prev).add(key));
                      }}
                    >
                      {linked.has(key) ? 'Linked' : 'Link as similar'}
                    </Button>
                    <Link href={`/ideas?combine=${p.a.id}`} className="btn btn-ghost btn-sm" onClick={onClose}>
                      Combine instead
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function IdeasPage() {
  return (
    <Suspense fallback={null}>
      <IdeasInner />
    </Suspense>
  );
}
