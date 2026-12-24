'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, BarChart3, BookOpen, Bot, Brain, CircleDollarSign, Clock, FolderKanban, Lightbulb, ListTodo, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import clsx from 'clsx';
import { formatMoney, formatNumber, relativeTime, useApi } from '@/lib/client';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Progress, Skeleton, toneForStatus } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { HBarChart, LineChart, VBarChart } from '@/components/charts';

function label(s: string | null | undefined): string {
  if (!s) return 'Unknown';
  return s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function shortDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export default function AnalyticsPage() {
  const { me } = useAuth();
  const { data, loading, error, refresh } = useApi<any>('/api/analytics');
  const [usageMetric, setUsageMetric] = useState<'cost' | 'tokens'>('cost');
  const currency = me.workspace.currency;

  const totals = data?.totals ?? {};

  if (error && !data) {
    return (
      <div>
        <PageHeader eyebrow="Analytics" title="Business Analytics" />
        <ErrorState message={error} onRetry={refresh} />
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div>
        <PageHeader eyebrow="Analytics" title="Business Analytics" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  const ideasByStatus = (data?.ideas_by_status ?? []).map((r: any) => ({ label: label(r.status), value: Number(r.n) }));
  const ideasByCategory = (data?.ideas_by_category ?? []).map((r: any) => ({
    label: r.category || 'Uncategorised',
    value: Number(r.n),
    sub: r.analyzed > 0 && r.avg_score != null ? `avg ${Number(r.avg_score).toFixed(1)}/10` : undefined,
  }));
  const tasksByStatus = (data?.tasks_by_status ?? []).map((r: any) => ({
    label: label(r.status),
    value: Number(r.n),
    tone: r.status === 'done' ? ('emerald' as const) : r.status === 'blocked' ? ('amber' as const) : ('azure' as const),
  }));
  const tasksWeekly = (data?.tasks_weekly ?? []).map((r: any) => ({ label: shortDay(r.week), value: Number(r.n), hint: `Week of ${shortDay(r.week)}: ${r.n} completed` }));
  const runsDaily = (data?.runs_daily ?? []).map((r: any) => ({
    label: shortDay(r.day),
    value: Number(r.total ?? 0),
    hint: `${shortDay(r.day)}: ${r.total ?? 0} runs · ${r.completed ?? 0} completed · ${r.unsuccessful ?? 0} unsuccessful`,
    parts: [
      { value: Number(r.completed ?? 0), className: 'bg-emerald-400/80' },
      { value: Number(r.unsuccessful ?? 0), className: 'bg-rose-400/80' },
      { value: Math.max(0, Number(r.total ?? 0) - Number(r.completed ?? 0) - Number(r.unsuccessful ?? 0)), className: 'bg-azure-400/70' },
    ],
  }));
  const runsByStatus = (data?.runs_by_status ?? []).map((r: any) => {
    const s = r.status as string;
    return { label: label(s), value: Number(r.n), tone: s === 'completed' ? ('emerald' as const) : s === 'failed' || s === 'cancelled' ? ('rose' as const) : s === 'waiting_approval' ? ('amber' as const) : ('azure' as const) };
  });
  const usageDaily = data?.usage_daily ?? [];
  const usageByRole = (data?.usage_by_role ?? []).map((r: any) => ({
    label: label(r.role),
    value: usageMetric === 'cost' ? Number(r.cost_usd ?? 0) : Number(r.tokens ?? 0),
    sub: usageMetric === 'cost' ? `${formatNumber(Number(r.tokens ?? 0))} tok · ${r.requests} req` : `${formatMoney(Number(r.cost_usd ?? 0), 'USD')} · ${r.requests} req`,
  }));
  const memoryByCategory = (data?.memory_by_category ?? []).map((r: any) => ({ label: label(r.category), value: Number(r.n), tone: 'violet' as const }));
  const opposite = (data?.opportunities ?? []).map((r: any) => ({
    label: label(r.status),
    value: Number(r.n),
    tone: r.status === 'saved' ? ('emerald' as const) : r.status === 'dismissed' ? ('rose' as const) : ('azure' as const),
  }));
  const projects: any[] = data?.projects ?? [];
  const docs = data?.documents ?? { total: 0, ready: 0, chunks: 0, embedded_chunks: 0 };

  const usageCost = usageDaily.map((r: any) => ({ label: shortDay(r.day), value: Number(r.cost_usd ?? 0), hint: `${shortDay(r.day)}: ${formatMoney(Number(r.cost_usd ?? 0), 'USD')} · ${formatNumber(Number(r.tokens ?? 0))} tokens · ${r.requests} requests` }));
  const usageTokens = usageDaily.map((r: any) => ({ label: shortDay(r.day), value: Number(r.tokens ?? 0), hint: `${shortDay(r.day)}: ${formatNumber(Number(r.tokens ?? 0))} tokens · ${formatMoney(Number(r.cost_usd ?? 0), 'USD')}` }));

  const everythingEmpty =
    Number(totals.ideas ?? 0) === 0 &&
    Number(totals.active_projects ?? 0) === 0 &&
    Number(totals.total_runs ?? 0) === 0 &&
    Number(totals.total_tokens ?? 0) === 0 &&
    Number(docs.total ?? 0) === 0;

  const kpis = [
    { label: 'Ideas', value: formatNumber(Number(totals.ideas ?? 0)), sub: `${totals.ideas_analyzed ?? 0} analysed`, icon: Lightbulb, tone: 'text-violet-300' },
    {
      label: 'Average idea score',
      value: totals.avg_idea_score != null ? `${Number(totals.avg_idea_score).toFixed(1)}/10` : '—',
      sub: totals.avg_idea_score != null ? 'across analysed ideas' : 'no analysed ideas yet',
      icon: Sparkles,
      tone: 'text-azure-300',
    },
    { label: 'Active projects', value: formatNumber(Number(totals.active_projects ?? 0)), sub: 'in progress now', icon: FolderKanban, tone: 'text-emerald-300' },
    { label: 'Agent runs', value: formatNumber(Number(totals.total_runs ?? 0)), sub: 'all time', icon: Bot, tone: 'text-violet-300' },
    { label: 'AI spend', value: formatMoney(Number(totals.total_ai_cost ?? 0), 'USD'), sub: `${formatNumber(Number(totals.total_tokens ?? 0))} tokens used`, icon: CircleDollarSign, tone: 'text-amber-300' },
    { label: 'Savings', value: formatNumber(Number(totals.simulations ?? 0)), sub: 'simulations saved', icon: TrendingUp, tone: 'text-azure-300' },
    { label: 'Knowledge chunks', value: formatNumber(Number(docs.chunks ?? 0)), sub: `${docs.ready ?? 0}/${docs.total ?? 0} documents ready`, icon: BookOpen, tone: 'text-azure-300' },
    { label: 'Workspace currency', value: currency, sub: me.workspace.timezone, icon: BarChart3, tone: 'text-mist-300' },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Analytics"
        title="Business Analytics"
        description="Live metrics computed from your workspace data — ideas, execution, agents, AI usage and knowledge. Nothing here is simulated or pre-filled."
        actions={
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => refresh()}>
            Refresh
          </Button>
        }
      />

      {everythingEmpty ? (
        <div className="mb-5">
          <Card className="terminal-card">
            <EmptyState
              compact
              icon={BarChart3}
              title="Your analytics will appear as you work"
              description="Analytics is computed from real workspace data. Add ideas, create projects and tasks, upload documents or run agents — the charts below fill in automatically."
              action={
                <Link href="/ideas?new=1" className="btn btn-primary btn-sm">
                  <Lightbulb size={14} /> Add your first idea
                </Link>
              }
            />
          </Card>
        </div>
      ) : null}

      {/* Terminal tape — real snapshot header over one continuous instrument strip */}
      <div className="mb-2 flex items-center justify-between gap-3 px-0.5">
        <p className="hud-label flex items-center gap-2">
          <span className="h-1 w-1 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.9)]" />
          Workspace tape · live snapshot
        </p>
        <p className="hud-label">{me.workspace.currency} · {me.workspace.timezone}</p>
      </div>
      <div className="instrument-panel terminal-strip mb-5 grid grid-cols-2 lg:grid-cols-4">
        {kpis.map((k, i) => (
          <div key={k.label} className="instrument-cell relative px-4 py-3.5">
            <span aria-hidden className="absolute left-0 top-0 h-px w-10 bg-gradient-to-r from-[rgba(var(--env-a),0.85)] to-transparent" style={{ opacity: i < 4 ? 1 : 0.35 }} />
            <div className="flex items-start justify-between gap-2">
              <p className="hud-label min-w-0 break-words leading-snug">
                <span className="mr-1.5 text-mist-600">0{i + 1}</span>
                {k.label}
              </p>
              <k.icon size={13} className={clsx('mt-0.5 shrink-0', k.tone)} />
            </div>
            <p className="mt-1.5 font-display text-[21px] font-semibold leading-none tracking-tight tabular-nums text-mist-50">{k.value}</p>
            <p className="mt-1.5 break-words text-[10.5px] text-mist-500">{k.sub}</p>
          </div>
        ))}
      </div>

      <div className="space-y-5">
        {/* Ideas — asymmetric terminal split: status rail beside category depth */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]">
          <Card className="terminal-card">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="terminal-heading inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                <Lightbulb size={14} className="text-violet-300" /> Ideas by status
              </h2>
              <Link href="/ideas" className="text-[11.5px] text-azure-300 hover:text-azure-200">
                Open ideas →
              </Link>
            </div>
            <HBarChart data={ideasByStatus} emptyLabel="No ideas yet" />
          </Card>
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <Brain size={14} className="text-violet-300" /> Ideas by category
            </h2>
            <HBarChart data={ideasByCategory} emptyLabel="No ideas yet" />
          </Card>
        </div>

        {/* Projects + execution */}
        <Card className="terminal-card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="terminal-heading inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <FolderKanban size={14} className="text-emerald-300" /> Project execution
            </h2>
            <Link href="/projects" className="text-[11.5px] text-azure-300 hover:text-azure-200">
              All projects →
            </Link>
          </div>
          {projects.length === 0 ? (
            <p className="py-6 text-center text-[12.5px] text-mist-500">No active projects yet. Convert an idea or create a project to start tracking execution.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[10.5px] font-medium uppercase tracking-[0.14em] text-mist-500">
                    <th className="pb-2 pr-3 font-medium">Project</th>
                    <th className="pb-2 pr-3 font-medium">Status</th>
                    <th className="pb-2 pr-3 font-medium">Progress</th>
                    <th className="pb-2 pr-3 font-medium">Done</th>
                    <th className="pb-2 font-medium">Overdue</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => {
                    const pct = p.total_tasks ? Math.round((p.done_tasks / p.total_tasks) * 100) : 0;
                    return (
                      <tr key={p.id} className="border-b border-white/[0.04] last:border-0">
                        <td className="py-2.5 pr-3">
                          <Link href={`/projects/${p.id}`} className="text-[13px] font-medium text-mist-100 hover:text-azure-200">
                            {p.name}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge tone={toneForStatus(p.status)}>{p.status}</Badge>
                        </td>
                        <td className="w-[160px] py-2.5 pr-3">
                          <div className="flex items-center gap-2">
                            <Progress value={pct} className="flex-1" />
                            <span className="w-9 text-right text-[11px] tabular-nums text-mist-400">{pct}%</span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-[12.5px] tabular-nums text-mist-300">
                          {p.done_tasks}/{p.total_tasks}
                        </td>
                        <td className="py-2.5 text-[12.5px] tabular-nums">
                          {p.overdue_tasks > 0 ? <span className="font-medium text-amber-300">{p.overdue_tasks}</span> : <span className="text-mist-500">0</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="terminal-card lg:col-span-2">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="terminal-heading inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                <ListTodo size={14} className="text-azure-300" /> Tasks completed per week
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] text-mist-500">
                <Clock size={11} /> last 10 weeks
              </span>
            </div>
            <VBarChart data={tasksWeekly} height={130} emptyLabel="No tasks completed in the last 10 weeks yet" />
          </Card>
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <ListTodo size={14} className="text-azure-300" /> Tasks by status
            </h2>
            <HBarChart data={tasksByStatus} emptyLabel="No tasks yet" />
          </Card>
        </div>

        {/* Agents */}
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="terminal-card lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="terminal-heading inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                <Activity size={14} className="text-violet-300" /> Agent runs — last 14 days
              </h2>
              <div className="flex items-center gap-3 text-[10.5px] text-mist-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-emerald-400/80" /> Completed
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-azure-400/70" /> Active / waiting
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-rose-400/80" /> Failed / stopped
                </span>
              </div>
            </div>
            <VBarChart data={runsDaily} height={130} emptyLabel="No agent runs in the last 14 days" />
          </Card>
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <Bot size={14} className="text-violet-300" /> Runs by status
            </h2>
            <HBarChart data={runsByStatus} emptyLabel="No agent runs yet" />
          </Card>
        </div>

        {/* AI usage */}
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="terminal-card lg:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="terminal-heading inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                <CircleDollarSign size={14} className="text-amber-300" /> AI usage — last 14 days
              </h2>
              <div className="flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.025] p-0.5">
                {(['cost', 'tokens'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setUsageMetric(m)}
                    className={clsx('rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition', usageMetric === m ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-200')}
                  >
                    {m === 'cost' ? 'Cost (USD)' : 'Tokens'}
                  </button>
                ))}
              </div>
            </div>
            <VBarChart data={usageMetric === 'cost' ? usageCost : usageTokens} height={130} format={(n) => (usageMetric === 'cost' ? formatMoney(n, 'USD') : formatNumber(n))} emptyLabel="No AI usage recorded in the last 14 days" />
            <p className="mt-2 text-[11px] text-mist-500">Costs are estimates from the built-in price table, based on token usage reported by your AI providers. Check your provider dashboard for billing.</p>
          </Card>
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <Sparkles size={14} className="text-amber-300" /> Usage by role
            </h2>
            <HBarChart
              data={usageByRole}
              format={(n) => (usageMetric === 'cost' ? formatMoney(n, 'USD') : formatNumber(n))}
              emptyLabel="No AI usage yet"
            />
          </Card>
        </div>

        {/* Knowledge + opportunities */}
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <BookOpen size={14} className="text-azure-300" /> Knowledge base
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['Documents', docs.total ?? 0],
                ['Ready', docs.ready ?? 0],
                ['Chunks', docs.chunks ?? 0],
                ['Embedded', docs.embedded_chunks ?? 0],
              ].map(([l, v]) => (
                <div key={String(l)} className="rounded-[3px] border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                  <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-mist-500">{l}</p>
                  <p className="mt-0.5 text-[17px] font-semibold tabular-nums text-mist-50">{formatNumber(Number(v))}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-mist-500">
              {Number(docs.chunks ?? 0) === 0
                ? 'Upload documents to the Knowledge Center so the Brain can cite them.'
                : Number(docs.embedded_chunks ?? 0) > 0
                  ? 'Chunks with embeddings are retrieved semantically; the rest use keyword search.'
                  : 'Chunks are retrieved with PostgreSQL full-text search. Connect an embeddings route for semantic retrieval.'}
            </p>
            <Link href="/knowledge" className="mt-3 inline-block text-[12px] font-medium text-azure-300 hover:text-azure-200">
              Open Knowledge Center →
            </Link>
          </Card>
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <Brain size={14} className="text-violet-300" /> Memories by category
            </h2>
            <HBarChart data={memoryByCategory} emptyLabel="No memories stored yet" />
          </Card>
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <TrendingUp size={14} className="text-emerald-300" /> Opportunities found
            </h2>
            <HBarChart data={opposite} emptyLabel="No opportunities discovered yet" />
            <Link href="/discover" className="mt-3 inline-block text-[12px] font-medium text-azure-300 hover:text-azure-200">
              Open Discover →
            </Link>
          </Card>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <Brain size={14} className="text-azure-300" /> Workspace totals
            </h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
              {[
                ['Total ideas', formatNumber(Number(totals.ideas ?? 0))],
                ['Ideas analysed', formatNumber(Number(totals.ideas_analyzed ?? 0))],
                ['Simulations saved', formatNumber(Number(totals.simulations ?? 0))],
                ['Agent runs', formatNumber(Number(totals.total_runs ?? 0))],
                ['Total tokens', formatNumber(Number(totals.total_tokens ?? 0))],
                ['Total AI cost', formatMoney(Number(totals.total_ai_cost ?? 0), 'USD')],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 border-b border-white/[0.05] pb-1.5">
                  <dt className="text-mist-400">{k}</dt>
                  <dd className="tabular-nums font-medium text-mist-100">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="terminal-card">
            <h2 className="terminal-heading mb-3 inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
              <TrendingUp size={14} className="text-azure-300" /> Task flow
            </h2>
            <LineChart
              series={[{ name: 'Completed tasks per week', color: '#7dd3fc', values: (data?.tasks_weekly ?? []).map((r: any) => Number(r.n)) }]}
              labels={(data?.tasks_weekly ?? []).map((r: any) => shortDay(r.week))}
              height={190}
              formatY={(n) => formatNumber(Math.round(n))}
              emptyLabel="No completed tasks in the last 10 weeks"
            />
          </Card>
        </div>
      </div>

      {data && data.usage_daily && data.usage_daily.length > 0 ? (
        <p className="mt-5 flex items-center gap-1.5 text-[11px] text-mist-500">
          <Clock size={11} /> Data as of {relativeTime(new Date().toISOString())}. Use Refresh to update.
        </p>
      ) : null}
    </div>
  );
}
