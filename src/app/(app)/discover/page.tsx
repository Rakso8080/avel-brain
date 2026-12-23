'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  Clock,
  Globe,
  Lightbulb,
  Plus,
  Radar,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, relativeTime, useApi } from '@/lib/client';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Select, Skeleton, Textarea, toneForStatus, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { OpportunityRadar } from '@/components/discover/OpportunityRadar';

const REL_TONE: Record<string, 'green' | 'blue' | 'amber' | 'red' | 'neutral'> = { high: 'green', medium: 'amber', low: 'neutral' };
const CONF_TONE: Record<string, 'green' | 'blue' | 'amber' | 'neutral'> = { high: 'green', medium: 'blue', low: 'amber' };

export default function DiscoverPage() {
  const router = useRouter();
  const { me, canWrite } = useAuth();
  const { success, error: toastError, info } = useToast();
  const data = useApi<any>('/api/research');
  const [query, setQuery] = useState('');
  const [runBusy, setRunBusy] = useState(false);
  const [topicRun, setTopicRun] = useState<string | null>(null);
  const [topicOpen, setTopicOpen] = useState(false);
  const [topicForm, setTopicForm] = useState({ name: '', prompt: '', schedule: 'manual' });
  const [topicBusy, setTopicBusy] = useState(false);
  const [topicError, setTopicError] = useState<string | null>(null);
  const [oppFilter, setOppFilter] = useState<'all' | 'new' | 'saved' | 'dismissed'>('all');
  const [busyOpp, setBusyOpp] = useState<string | null>(null);
  const [convertOpp, setConvertOpp] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const ready = data.data?.ready;
  const runs: any[] = data.data?.runs ?? [];
  const topics: any[] = data.data?.topics ?? [];
  const opportunities: any[] = data.data?.opportunities ?? [];
  const activeRuns = runs.some((r) => r.status === 'queued' || r.status === 'running');

  useEffect(() => {
    if (activeRuns) {
      pollRef.current = window.setInterval(() => data.refresh(), 4000);
      return () => {
        if (pollRef.current) window.clearInterval(pollRef.current);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRuns]);

  const filteredOpps = useMemo(() => opportunities.filter((o) => oppFilter === 'all' || o.status === oppFilter), [opportunities, oppFilter]);
  const oppCounts = useMemo(() => {
    const c: Record<string, number> = { all: opportunities.length, new: 0, saved: 0, dismissed: 0 };
    for (const o of opportunities) c[o.status] = (c[o.status] ?? 0) + 1;
    return c;
  }, [opportunities]);

  async function startQuery() {
    if (runBusy) return;
    const q = query.trim();
    if (q.length < 4) {
      toastError('Describe what to research', 'Write at least a few words, e.g. “AI tools for independent dentists”.');
      return;
    }
    setRunBusy(true);
    try {
      await api('/api/research/run', { body: { query: q } });
      setQuery('');
      success('Research started', 'The radar is searching the web and extracting sourced opportunities. Results appear here in a moment.');
      data.refresh();
    } catch (err) {
      toastError('Could not start research', errorMessage(err));
    } finally {
      setRunBusy(false);
    }
  }

  async function runTopic(topicId: string) {
    if (topicRun) return;
    setTopicRun(topicId);
    try {
      await api('/api/research/run', { body: { topic_id: topicId } });
      success('Topic research started', 'New findings will appear in the opportunity feed.');
      data.refresh();
    } catch (err) {
      toastError('Could not run topic', errorMessage(err));
    } finally {
      setTopicRun(null);
    }
  }

  async function createTopic() {
    if (topicBusy) return;
    setTopicError(null);
    if (topicForm.name.trim().length < 2) return setTopicError('Give the topic a name.');
    setTopicBusy(true);
    try {
      await api('/api/research/topics', { body: { name: topicForm.name.trim(), prompt: topicForm.prompt.trim(), schedule: topicForm.schedule } });
      setTopicForm({ name: '', prompt: '', schedule: 'manual' });
      setTopicOpen(false);
      success('Research topic created', 'You can run it now or let the schedule run it automatically.');
      data.refresh();
    } catch (err) {
      setTopicError(errorMessage(err));
    } finally {
      setTopicBusy(false);
    }
  }

  async function patchTopic(id: string, patch: Record<string, unknown>) {
    try {
      await api(`/api/research/topics/${id}`, { method: 'PATCH', body: patch });
      data.refresh();
    } catch (err) {
      toastError('Could not update topic', errorMessage(err));
    }
  }

  async function deleteTopic(id: string) {
    try {
      await api(`/api/research/topics/${id}`, { method: 'DELETE' });
      success('Topic deleted');
      data.refresh();
    } catch (err) {
      toastError('Could not delete topic', errorMessage(err));
    }
  }

  async function setOppStatus(id: string, status: 'new' | 'saved' | 'dismissed') {
    setBusyOpp(id);
    try {
      await api(`/api/research/opportunities/${id}`, { method: 'PATCH', body: { status } });
      data.refresh();
    } catch (err) {
      toastError('Could not update opportunity', errorMessage(err));
    } finally {
      setBusyOpp(null);
    }
  }

  async function convertToIdea(id: string) {
    if (convertOpp) return;
    setConvertOpp(id);
    try {
      const res = await api<{ idea: { id: string } }>(`/api/research/opportunities/${id}/convert`, { method: 'POST' });
      success('Idea created', 'The opportunity and its sources were turned into an idea.');
      router.push(`/ideas/${res.idea.id}`);
    } catch (err) {
      toastError('Could not convert opportunity', errorMessage(err));
      setConvertOpp(null);
    }
  }

  if (data.error && !data.data) {
    return (
      <div>
        <PageHeader title="Discover" />
        <ErrorState message={data.error} onRetry={data.refresh} />
      </div>
    );
  }

  const tz = me.workspace.timezone;

  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Discover"
        description="Opportunity Radar investigates markets, problems, inefficiencies and trends with real web search, then extracts sourced opportunities. No search integration means no fake results."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => data.refresh()}>
              Refresh
            </Button>
            <Link href="/settings/integrations" className="btn btn-secondary btn-sm">
              <Globe size={14} /> Integrations
            </Link>
          </>
        }
      />

      {/* Readiness */}
      {ready && (!ready.ai_configured || !ready.search_configured) ? (
        <div className="mb-5 space-y-2">
          {!ready.search_configured ? (
            <InfoNote tone="amber" icon={Globe}>
              <span className="font-medium">Web search is not connected.</span> The Opportunity Radar needs a search provider (Tavily, Brave or Serper) to find real sources. Without it, research runs cannot start.{' '}
              <Link href="/settings/integrations" className="font-medium underline">
                Connect web search
              </Link>
              .
            </InfoNote>
          ) : null}
          {!ready.ai_configured ? (
            <InfoNote tone="amber" icon={Sparkles}>
              <span className="font-medium">No AI provider is connected.</span> The radar uses your research model to analyse fetched pages and extract opportunities.{' '}
              <Link href="/settings/ai" className="font-medium underline">
                Connect AI
              </Link>
              .
            </InfoNote>
          ) : null}
        </div>
      ) : ready ? (
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.04] px-4 py-2.5 text-[12.5px] text-emerald-100">
          <Zap size={14} className="text-emerald-300" />
          Radar ready · Search: <span className="font-medium">{ready.search_provider}</span> · AI: <span className="font-medium">{ready.ai_provider}</span>
        </div>
      ) : null}

      {/* Opportunity radar + market scan */}
      <div className="mb-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="rounded-3xl" padded={false}>
          <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6">
            <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-[rgba(var(--env-a),0.14)] blur-3xl" />
            <div className="relative flex items-start gap-3.5">
              <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[rgba(var(--env-a),0.3)] bg-[rgba(var(--env-a),0.12)] text-[rgb(var(--env-a))] shadow-[0_0_30px_-10px_rgba(var(--env-a),0.8)]">
                <Radar size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="hud-label">Market scan</p>
                <h2 className="mt-1 font-display text-[21px] font-semibold tracking-[-0.025em] text-mist-50 sm:text-[25px]">Send the radar into a market.</h2>
                <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-mist-400">Describe a market, customer problem or technology. The radar searches the web, reads the top sources and extracts opportunities with citations.</p>
                <div className="prompt-shell mt-4 flex flex-col gap-2 p-1.5 sm:flex-row sm:items-center sm:pl-4">
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void startQuery();
                    }}
                    placeholder="e.g. Tools for independent dental clinics in Europe…"
                    disabled={!canWrite}
                    maxLength={600}
                    className="border-0 bg-transparent shadow-none focus:shadow-none"
                  />
                  <Button variant="primary" icon={Radar} loading={runBusy} disabled={!canWrite || !ready?.search_configured || !ready?.ai_configured} onClick={startQuery}>
                    Research
                  </Button>
                </div>
                {canWrite && (!ready?.search_configured || !ready?.ai_configured) ? (
                  <p className="mt-2 text-[11.5px] text-mist-500">Research is disabled until both web search and an AI provider are connected.</p>
                ) : null}
                <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/[0.055] pt-4">
                  {[
                    ['Findings', oppCounts.all ?? 0, 'Sourced opportunities'],
                    ['Saved', oppCounts.saved ?? 0, 'Kept for action'],
                    ['Scans', runs.length, 'Research runs recorded'],
                  ].map(([l, v, sub]) => (
                    <div key={String(l)}>
                      <p className="font-display text-[24px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-mist-50">{v}</p>
                      <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-mist-400">{l}</p>
                      <p className="mt-0.5 text-[10px] text-mist-500">{sub}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </Card>
        <Card className="rounded-3xl">
          <OpportunityRadar
            opportunities={opportunities}
            counts={oppCounts}
            activeRuns={activeRuns}
            filter={oppFilter}
            onFilter={(status) => setOppFilter(status)}
          />
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Opportunity feed */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All findings'],
                ['new', 'New'],
                ['saved', 'Saved'],
                ['dismissed', 'Dismissed'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setOppFilter(k)}
                className={clsx(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition',
                  oppFilter === k ? 'border-azure-400/45 bg-azure-500/15 text-azure-100' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
                )}
              >
                {label}
                <span className={clsx('tabular-nums', oppFilter === k ? 'text-azure-200/80' : 'text-mist-600')}>{oppCounts[k] ?? 0}</span>
              </button>
            ))}
          </div>

          {data.loading && !data.data ? (
            <div className="space-y-3">
              <Skeleton className="h-44 rounded-2xl" />
              <Skeleton className="h-44 rounded-2xl" />
            </div>
          ) : filteredOpps.length === 0 ? (
            <Card className="rounded-3xl">
              <EmptyState
                icon={Radar}
                title={opportunities.length === 0 ? 'No opportunities discovered yet' : 'No findings with this status'}
                description={
                  opportunities.length === 0
                    ? 'Run a market scan above or create a research topic. Every opportunity the radar finds includes its description, why it matters, sources, date, relevance, applications, risks and a confidence level.'
                    : 'Try another filter to see your other findings.'
                }
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredOpps.map((o) => (
                <Card key={o.id} className={clsx('rounded-2xl', o.status === 'dismissed' && 'opacity-60')}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={CONF_TONE[o.confidence] ?? 'neutral'}>Confidence: {o.confidence} ({o.confidence_score}%)</Badge>
                        <Badge tone={REL_TONE[o.market_relevance] ?? 'neutral'}>Market relevance: {o.market_relevance}</Badge>
                        {o.status === 'saved' ? <Badge tone="green">Saved</Badge> : null}
                        {o.status === 'dismissed' ? <Badge tone="neutral">Dismissed</Badge> : null}
                      </div>
                      <h3 className="mt-2.5 font-display text-[17px] font-semibold leading-snug tracking-tight text-mist-50">{o.title}</h3>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-mist-200">{o.description}</p>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {o.why_it_matters ? (
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-azure-300/80">Why it matters</p>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-mist-300">{o.why_it_matters}</p>
                      </div>
                    ) : null}
                    {o.applications ? (
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-violet-300/80">Potential applications</p>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-mist-300">{o.applications}</p>
                      </div>
                    ) : null}
                    {o.risks ? (
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-amber-300/80">Risks</p>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-mist-300">{o.risks}</p>
                      </div>
                    ) : null}
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                      <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">Metadata</p>
                      <p className="mt-1 text-[12px] leading-relaxed text-mist-400">
                        Researched {formatDate(o.created_at, { timeZone: tz })}
                        {o.topic_name ? ` · Topic: ${o.topic_name}` : ''}
                      </p>
                      {Array.isArray(o.sources) && o.sources.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {o.sources.map((s: any, i: number) => (
                            <a key={i} href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="chip max-w-full transition hover:border-azure-400/40 hover:bg-azure-500/10 hover:text-azure-100">
                              <BookOpen size={11} className="shrink-0" />
                              <span className="max-w-[220px] truncate">{s.title || s.url}</span>
                              <ArrowUpRight size={11} className="shrink-0" />
                            </a>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-[11px] text-amber-300/80">No sources were attached to this finding.</p>
                      )}
                    </div>
                  </div>

                  {canWrite ? (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
                      <Button variant="primary" size="sm" icon={Lightbulb} loading={convertOpp === o.id} onClick={() => convertToIdea(o.id)}>
                        Turn into idea
                      </Button>
                      {o.status !== 'saved' ? (
                        <Button variant="secondary" size="sm" icon={Check} loading={busyOpp === o.id} onClick={() => setOppStatus(o.id, 'saved')}>
                          Save
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => setOppStatus(o.id, 'new')}>
                          Unsave
                        </Button>
                      )}
                      {o.status !== 'dismissed' ? (
                        <Button variant="ghost" size="sm" icon={X} loading={busyOpp === o.id} onClick={() => setOppStatus(o.id, 'dismissed')}>
                          Dismiss
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => setOppStatus(o.id, 'new')}>
                          Restore
                        </Button>
                      )}
                    </div>
                  ) : null}
                </Card>
              ))}
            </div>
          )}
        </div>

        {/* Sidebar: topics + runs */}
        <div className="space-y-5">
          <Card className="rounded-3xl" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5">
              <h2 className="font-display text-[14px] font-semibold text-mist-50">Research topics</h2>
              {canWrite ? (
                <Button variant="secondary" size="sm" icon={Plus} onClick={() => setTopicOpen(true)}>
                  New topic
                </Button>
              ) : null}
            </div>
            <div className="space-y-2 p-3">
              {topics.length === 0 ? (
                <p className="px-2 py-3 text-[12.5px] leading-relaxed text-mist-400">No topics yet. Create a topic to research the same market regularly — manually, daily or weekly.</p>
              ) : (
                topics.map((t) => (
                  <div key={t.id} className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-mist-100">{t.name}</p>
                        <p className="mt-0.5 text-[10.5px] text-mist-500">
                          {t.schedule === 'manual' ? 'Manual' : t.schedule === 'daily' ? 'Runs daily' : 'Runs weekly'}
                          {t.enabled ? '' : ' · paused'}
                          {t.last_run_at ? ` · last run ${relativeTime(t.last_run_at)}` : ''}
                        </p>
                      </div>
                      {canWrite ? (
                        <button onClick={() => deleteTopic(t.id)} className="rounded-md p-1.5 text-mist-500 transition hover:bg-rose-500/10 hover:text-rose-300" aria-label={`Delete topic ${t.name}`} title="Delete topic">
                          <Trash2 size={13} />
                        </button>
                      ) : null}
                    </div>
                    {t.prompt ? <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-mist-400">{t.prompt}</p> : null}
                    {canWrite ? (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <Button variant="secondary" size="sm" icon={Radar} loading={topicRun === t.id} disabled={!ready?.search_configured || !ready?.ai_configured} onClick={() => runTopic(t.id)}>
                          Run now
                        </Button>
                        {t.schedule !== 'manual' ? (
                          <button onClick={() => patchTopic(t.id, { enabled: !t.enabled })} className="text-[11.5px] text-mist-400 underline-offset-2 hover:text-mist-100 hover:underline">
                            {t.enabled ? 'Pause schedule' : 'Resume schedule'}
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="rounded-3xl" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5">
              <h2 className="font-display text-[14px] font-semibold text-mist-50">Research runs</h2>
              {activeRuns ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-azure-200">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-azure-300" /> Live
                </span>
              ) : null}
            </div>
            <div className="space-y-2 p-3">
              {runs.length === 0 ? (
                <p className="px-2 py-3 text-[12.5px] leading-relaxed text-mist-400">Runs appear here with their status, sources count and summary.</p>
              ) : (
                runs.map((r) => (
                  <div key={r.id} className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 flex-1 text-[12.5px] font-medium leading-snug text-mist-100">{r.query}</p>
                      <Badge tone={toneForStatus(r.status)} dot>
                        {r.status}
                      </Badge>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-[10.5px] text-mist-500">
                      <Clock size={10} /> {relativeTime(r.created_at)}
                      {r.topic_name ? ` · ${r.topic_name}` : ''}
                      {r.status === 'completed' ? ` · ${r.sources_count} sources · ${r.opportunities_count} findings` : ''}
                    </p>
                    {r.summary ? <p className="mt-1.5 line-clamp-3 text-[11.5px] leading-relaxed text-mist-400">{r.summary}</p> : null}
                    {r.error ? (
                      <p className="mt-1.5 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-rose-300">
                        <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {r.error}
                      </p>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      <Modal
        open={topicOpen}
        onClose={() => setTopicOpen(false)}
        title="New research topic"
        description="Topics let the radar investigate the same market on a schedule or on demand."
        icon={Radar}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTopicOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={topicBusy} icon={Plus} onClick={createTopic}>
              Create topic
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {topicError ? <InfoNote tone="red">{topicError}</InfoNote> : null}
          <Field label="Topic name">
            <Input value={topicForm.name} onChange={(e) => setTopicForm({ ...topicForm, name: e.target.value })} placeholder="e.g. AI in dental care" maxLength={160} autoFocus />
          </Field>
          <Field label="Research focus (optional)" hint="Extra guidance, e.g. which regions, customer segments or business models to look for.">
            <Textarea value={topicForm.prompt} onChange={(e) => setTopicForm({ ...topicForm, prompt: e.target.value })} rows={3} placeholder="Look for emerging software needs, complaints and willingness to pay…" maxLength={1000} />
          </Field>
          <Field label="Schedule">
            <Select value={topicForm.schedule} onChange={(e) => setTopicForm({ ...topicForm, schedule: e.target.value })}>
              <option value="manual">Manual — only when I run it</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </Select>
          </Field>
          <p className="text-[11.5px] leading-relaxed text-mist-500">Scheduled runs happen automatically while the AVEL BRAIN server is running. Each run uses real web search and your AI provider, so it counts toward your provider usage.</p>
        </div>
      </Modal>
    </div>
  );
}
