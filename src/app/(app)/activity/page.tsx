'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, ArrowLeft, ArrowRight, Bot, BrainCircuit, Filter, RefreshCw, Settings2, User } from 'lucide-react';
import clsx from 'clsx';
import { formatDate, relativeTime, useApi } from '@/lib/client';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

const PAGE_SIZE = 40;

const ACTOR_META: Record<string, { label: string; icon: any; cls: string; dot: string }> = {
  user: { label: 'People', icon: User, cls: 'border-azure-400/25 bg-azure-500/10 text-azure-200', dot: 'bg-azure-400' },
  agent: { label: 'Agents', icon: Bot, cls: 'border-violet-400/25 bg-violet-500/10 text-violet-200', dot: 'bg-violet-400' },
  system: { label: 'System', icon: Settings2, cls: 'border-white/10 bg-white/[0.04] text-mist-300', dot: 'bg-mist-500' },
};

function entityLink(entityType?: string | null, entityId?: string | null, meta?: any): string | null {
  if (!entityId) return null;
  switch (entityType) {
    case 'idea':
      return `/ideas/${entityId}`;
    case 'project':
      return `/projects/${entityId}`;
    case 'document':
      return `/knowledge?doc=${entityId}`;
    case 'memory':
      return `/brain?tab=memories&id=${entityId}`;
    case 'agent':
      return `/agents?agent=${entityId}`;
    case 'agent_run':
      return `/agents?run=${entityId}`;
    case 'approval':
      return '/approvals';
    case 'simulation':
      return '/simulations';
    case 'opportunity':
      return '/discover';
    case 'research_topic':
      return '/discover';
    case 'task':
      return meta?.project_id ? `/projects/${meta.project_id}` : '/tasks';
    default:
      return null;
  }
}

function actionLabel(action?: string | null): string {
  return (action || 'event').replace(/\./g, ' · ').replace(/_/g, ' ');
}

/** Real chronologial pulse: every loaded event is a selectable signal on a time rail. */
function TimeMachineRail({ items, tz }: { items: any[]; tz: string }) {
  const ordered = useMemo(() => [...items].reverse(), [items]);
  if (ordered.length === 0) return null;
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  return (
    <div className="glass relative mb-5 overflow-hidden rounded-2xl px-4 pb-3 pt-4 sm:px-5">
      <span aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[rgba(var(--env-a),0.55)] to-transparent" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="page-eyebrow">Business Time Machine</p>
          <p className="mt-1.5 text-[12.5px] text-mist-300">
            Chronological pulse of the {ordered.length} events in view. Select a signal to open its record.
          </p>
        </div>
        <div className="flex items-center gap-3 font-mono text-[9px] uppercase tracking-[0.14em] text-mist-500">
          {(['user', 'agent', 'system'] as const).map((k) => {
            const meta = ACTOR_META[k];
            return (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className={clsx('h-1.5 w-1.5 rounded-full', meta.dot)} />
                {meta.label}
              </span>
            );
          })}
        </div>
      </div>
      <div className="relative mt-5">
        <span aria-hidden className="absolute inset-x-2 top-1/2 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
        <div className="relative flex items-center">
          {ordered.map((item, idx) => {
            const meta = ACTOR_META[item.actor_type] ?? ACTOR_META.system;
            const href = entityLink(item.entity_type, item.entity_id, item.meta);
            const label = item.summary || actionLabel(item.action);
            const dot = (
              <span
                className={clsx(
                  'relative block rounded-full ring-2 ring-[#050a13] transition-transform duration-200 group-hover:scale-150',
                  meta.dot
                )}
                style={{ width: idx % 3 === 0 ? 9 : 6, height: idx % 3 === 0 ? 9 : 6, boxShadow: '0 0 12px currentColor' }}
              >
                <span className="sr-only">{label}</span>
              </span>
            );
            const cell = (
              <span
                className="group relative flex h-7 flex-1 items-center justify-center outline-none"
                title={`${label} · ${formatDate(item.created_at, { timeZone: tz, withTime: true })}`}
              >
                {dot}
              </span>
            );
            return href ? (
              <Link key={item.id} href={href} aria-label={label} className="flex min-w-0 flex-1 cursor-pointer items-center justify-center rounded-md transition hover:bg-white/[0.04]">
                {cell}
              </Link>
            ) : (
              <span key={item.id} className="flex min-w-0 flex-1 items-center justify-center">
                {cell}
              </span>
            );
          })}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between gap-3 font-mono text-[9px] uppercase tracking-[0.12em] text-mist-600">
        <span>Oldest · {formatDate(first.created_at, { timeZone: tz, withTime: true })}</span>
        <span>Latest · {formatDate(last.created_at, { timeZone: tz, withTime: true })}</span>
      </div>
    </div>
  );
}

export default function ActivityPage() {
  const { me } = useAuth();
  const [actor, setActor] = useState<string>('all');
  const [page, setPage] = useState(0);
  const [allItems, setAllItems] = useState<any[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const query = `/api/activity?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}${actor !== 'all' ? `&actor_type=${actor}` : ''}`;
  const api = useApi<{ items: any[] }>(query);

  useEffect(() => {
    setPage(0);
    setAllItems([]);
  }, [actor]);

  useEffect(() => {
    if (!api.data) return;
    const items: any[] = api.data.items ?? [];
    if (page === 0) {
      setAllItems(items);
    } else {
      setAllItems((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...items.filter((i) => !seen.has(i.id))];
      });
    }
    setHasMore(items.length === PAGE_SIZE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.data]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { user: 0, agent: 0, system: 0 };
    for (const i of allItems) c[i.actor_type] = (c[i.actor_type] ?? 0) + 1;
    return c;
  }, [allItems]);

  // Group loaded items by day for readability.
  const grouped = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const item of allItems) {
      const day = new Date(item.created_at).toISOString().slice(0, 10);
      if (!map.has(day)) map.set(day, []);
      map.get(day)!.push(item);
    }
    return Array.from(map.entries());
  }, [allItems]);

  const loading = api.loading && allItems.length === 0;
  const tz = me.workspace.timezone;

  return (
    <div>
      <PageHeader
        eyebrow="AI System"
        title="Activity"
        description="A complete audit trail of what happens in this workspace: actions by people, agents and the system, in chronological order."
        actions={
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => api.refresh()}>
            Refresh
          </Button>
        }
      />

      {allItems.length > 0 ? <TimeMachineRail items={allItems} tz={tz} /> : null}

      <div className="mb-5 flex flex-wrap items-center gap-1.5">
        {(
          [
            ['all', 'Everything'],
            ['user', 'People'],
            ['agent', 'Agents'],
            ['system', 'System'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setActor(k)}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition',
              actor === k ? 'border-azure-400/45 bg-azure-500/15 text-azure-100' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
            )}
          >
            {k !== 'all' ? (() => { const I = ACTOR_META[k].icon; return <I size={12} />; })() : <Filter size={12} />}
            {l}
            {actor === 'all' && allItems.length > 0 ? <span className="tabular-nums text-mist-500">{allItems.length}{hasMore ? '+' : ''}</span> : null}
          </button>
        ))}
      </div>

      {api.error && !api.data ? (
        <ErrorState message={api.error} onRetry={() => api.refresh()} />
      ) : loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : allItems.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={Activity}
            title={actor === 'all' ? 'No activity recorded yet' : 'No activity from this actor type'}
            description={
              page > 0
                ? 'There is nothing on this page. Go back to the first page.'
                : actor === 'all'
                  ? 'As you and your agents work — creating ideas, running tasks, uploading documents, accepting plans — every action is logged here automatically.'
                  : 'Try “Everything” to see all recorded activity, or perform an action as this actor type.'
            }
            action={page > 0 ? <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={() => setPage(0)}>Back to first page</Button> : undefined}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {grouped.map(([day, items]) => (
            <div key={day}>
              <div className="mb-2 flex items-center gap-2 px-1">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist-400">{formatDate(`${day}T12:00:00.000Z`, { timeZone: tz })}</h2>
                <span className="text-[10.5px] text-mist-600">{items.length} event{items.length === 1 ? '' : 's'}</span>
                <div className="h-px flex-1 bg-white/[0.06]" />
              </div>
              <div className="glass overflow-hidden rounded-2xl">
                {items.map((item, i) => {
                  const meta = ACTOR_META[item.actor_type] ?? ACTOR_META.system;
                  const Icon = meta.icon;
                  const href = entityLink(item.entity_type, item.entity_id, item.meta);
                  const body = (
                    <>
                      <span className={clsx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', meta.cls)}>
                        <Icon size={14} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-snug text-mist-100">{item.summary || actionLabel(item.action)}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-mist-500">
                          <span className="font-medium text-mist-400">{item.actor_name || meta.label}</span>
                          <span className="rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-px text-[10px] text-mist-400">{item.action}</span>
                          <span title={formatDate(item.created_at, { timeZone: tz, withTime: true })}>{relativeTime(item.created_at)}</span>
                        </span>
                      </span>
                      {href ? <ArrowRight size={13} className="mt-1 shrink-0 text-mist-600 transition group-hover:text-azure-300" /> : null}
                    </>
                  );
                  return href ? (
                    <Link key={item.id} href={href} className={clsx('group flex items-start gap-3 px-4 py-3 transition hover:bg-white/[0.03]', i > 0 && 'border-t border-white/[0.05]')}>
                      {body}
                    </Link>
                  ) : (
                    <div key={item.id} className={clsx('flex items-start gap-3 px-4 py-3', i > 0 && 'border-t border-white/[0.05]')}>
                      {body}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
            <p className="text-[11.5px] text-mist-500">
              Showing {allItems.length} event{allItems.length === 1 ? '' : 's'} · page {page + 1}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" icon={ArrowLeft} disabled={page === 0} onClick={() => { setPage((p) => Math.max(0, p - 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                Newer
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!hasMore || api.loading}
                loading={api.loading && page > 0}
                onClick={() => { setPage((p) => p + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              >
                Older <ArrowRight size={13} />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
