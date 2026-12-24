'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  ChevronRight,
  Clock,
  FolderKanban,
  Lightbulb,
  ListTodo,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, formatNumber, relativeTime, useApi } from '@/lib/client';
import { IDEA_STATUS_LABELS, type IdeaStatus } from '@/lib/types';
import { AvelMark } from '@/components/Brand';
import { useAuth } from '@/components/AuthProvider';
import { Badge, Button, Card, EmptyState, ErrorState, InfoNote, Markdown, PageHeader, Progress, Skeleton, useToast } from '@/components/ui';
import { NeuralBrainPanel } from '@/components/neural/NeuralBrainPanel';
import { JourneyCard } from '@/components/command/JourneyCard';

const QUICK_PROMPTS = [
  'What should I work on today?',
  'Which of my ideas has the strongest potential?',
  'Find weaknesses in my current strategy.',
  'Compare my active projects.',
];

function greeting(tz: string): string {
  try {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: tz || 'UTC' }).format(new Date()));
    if (hour < 5) return 'Working late';
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  } catch {
    return 'Welcome back';
  }
}

export default function CommandCenterPage() {
  const { me } = useAuth();
  const router = useRouter();
  const { error: toastError } = useToast();
  const overview = useApi<any>('/api/overview');
  const projects = useApi<{ projects: any[] }>('/api/projects');
  const ideas = useApi<{ ideas: any[] }>('/api/ideas');
  const [prompt, setPrompt] = useState('');
  const [briefingBusy, setBriefingBusy] = useState(false);
  const [report, setReport] = useState<{ title: string; text: string; loading: boolean } | null>(null);

  // Keep the core state fresh while the page stays open; refresh on focus and tab return.
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') overview.refresh();
    };
    const id = window.setInterval(refreshIfVisible, 15_000);
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [overview.refresh]);

  const o = overview.data;
  const counts = o?.counts;
  const tz = me.workspace.timezone;
  const firstName = (o?.user?.name ?? me.user.name).split(' ')[0];
  const activeProjects = useMemo(
    () => (projects.data?.projects ?? []).filter((p) => p.status === 'active' && !p.archived_at).slice(0, 5),
    [projects.data]
  );
  const topIdeas = useMemo(
    () =>
      (ideas.data?.ideas ?? [])
        .slice()
        .sort((a, b) => (b.analysis?.overall_score ?? -1) - (a.analysis?.overall_score ?? -1))
        .slice(0, 5),
    [ideas.data]
  );

  async function openReport(kind: 'weekly' | 'monthly') {
    const title = kind === 'weekly' ? 'Weekly idea review' : 'Monthly business summary';
    setReport({ title, text: '', loading: true });
    try {
      const res = await api<any>('/api/briefing', { body: { kind } });
      setReport({ title, text: res.briefing?.text || '', loading: false });
    } catch (err) {
      setReport(null);
      toastError('Report not generated', errorMessage(err));
    }
  }

  async function generateBriefing(force = false) {
    setBriefingBusy(true);
    try {
      await api('/api/briefing', { body: { force } });
      overview.refresh();
    } catch (err) {
      toastError('Briefing not generated', errorMessage(err));
    } finally {
      setBriefingBusy(false);
    }
  }

  function ask(text?: string) {
    const q = (text ?? prompt).trim();
    if (!q) return;
    router.push(`/brain?q=${encodeURIComponent(q)}`);
  }

  if (overview.error && !o) {
    return (
      <div>
        <PageHeader title="Command Center" />
        <ErrorState message={overview.error} onRetry={overview.refresh} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={formatDate(new Date().toISOString(), { timeZone: tz } as any)}
        title={
          <span className="inline-flex flex-wrap items-center gap-2" suppressHydrationWarning>
            {greeting(tz)}, {firstName}
            <span className="text-spectral">.</span>
          </span>
        }
        description={`This is what is happening across ${me.workspace.name} right now.`}
        actions={
          <>
            <Link href="/ideas?new=1" className="btn btn-secondary btn-sm">
              <Lightbulb size={14} /> New idea
            </Link>
            <Link href="/brain" className="btn btn-primary btn-sm">
              <BrainCircuit size={14} /> Open AI Brain
            </Link>
          </>
        }
      />

      <JourneyCard counts={o?.counts ?? null} aiConfigured={o?.ai_configured !== false} />

      {/* Phone-first: next actions come before the stage and the 3D brain */}
      <div className="mb-4 space-y-3 xl:hidden">
        <Card className="ops-panel" padded={false}>
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
            <h2 className="flex items-center gap-2 font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">
              <Zap size={14} className="text-amber-300" /> Recommended next steps
            </h2>
          </div>
          <div className="space-y-2 p-3">
            {!o ? (
              <Skeleton className="h-20 w-full" />
            ) : o.suggestions.length === 0 ? (
              <div className="flex items-start gap-2.5 rounded-[4px] bg-emerald-400/[0.05] px-3.5 py-3 text-[12.5px] text-emerald-100">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-300" />
                You are on top of everything. Ask the Brain for the next move.
              </div>
            ) : (
              o.suggestions.slice(0, 3).map((s: any) => (
                <Link
                  key={s.title}
                  href={s.href}
                  className={clsx(
                    'group flex min-h-[48px] items-start gap-3 rounded-[4px] border px-3.5 py-3 transition',
                    s.tone === 'warn'
                      ? 'border-amber-400/20 bg-amber-400/[0.05]'
                      : s.tone === 'good'
                        ? 'border-emerald-400/20 bg-emerald-400/[0.05]'
                        : 'border-white/[0.06] bg-white/[0.025]'
                  )}
                >
                  <span className={clsx('mt-1.5 h-2 w-2 shrink-0 rounded-full', s.tone === 'warn' ? 'bg-amber-400' : s.tone === 'good' ? 'bg-emerald-400' : 'bg-azure-400')} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-snug text-mist-50">{s.title}</span>
                    <span className="mt-0.5 block text-[11.5px] leading-relaxed text-mist-400">{s.detail}</span>
                  </span>
                  <ArrowUpRight size={14} className="mt-0.5 shrink-0 text-mist-500" />
                </Link>
              ))
            )}
          </div>
        </Card>
        {o?.pending_approvals?.length ? (
          <Card className="ops-panel" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <h2 className="flex items-center gap-2 font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">
                <ShieldCheck size={14} className="text-amber-300" /> Pending approvals <Badge tone="amber">{o.pending_approvals.length}</Badge>
              </h2>
              <Link href="/approvals" className="inline-flex min-h-[36px] items-center gap-1 text-[12px] font-medium text-azure-300">
                Review <ArrowRight size={12} />
              </Link>
            </div>
            <div className="space-y-2 p-3">
              {o.pending_approvals.slice(0, 3).map((a: any) => (
                <Link key={a.id} href="/approvals" className="flex min-h-[48px] items-start gap-2.5 rounded-[4px] border border-amber-400/20 bg-amber-400/[0.05] px-3 py-2.5">
                  <Clock size={14} className="mt-0.5 shrink-0 text-amber-300" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-mist-50">{a.agent_name || 'Agent'} · {a.action.replace(/_/g, ' ')}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-mist-300">{a.summary}</span>
                  </span>
                </Link>
              ))}
            </div>
          </Card>
        ) : null}
      </div>

      {/* Command stage: live workspace core + grounded conversational entry */}
      <section
        className="command-stage mb-5"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty('--stage-x', `${e.clientX - rect.left}px`);
          e.currentTarget.style.setProperty('--stage-y', `${e.clientY - rect.top}px`);
        }}
      >
        <span aria-hidden className="cmd-stage-glint" />
        <span aria-hidden className="pointer-events-none absolute left-3 top-3 z-20 h-4 w-4 border-l border-t border-white/25" />
        <span aria-hidden className="pointer-events-none absolute right-3 top-3 z-20 h-4 w-4 border-r border-t border-white/25" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 z-20 hidden h-4 w-4 border-b border-l border-white/15 sm:block" />
        <span aria-hidden className="pointer-events-none absolute bottom-3 right-3 z-20 hidden h-4 w-4 border-b border-r border-white/15 sm:block" />
        <div className="relative z-10 grid items-center gap-0 lg:grid-cols-[minmax(0,0.93fr)_minmax(420px,1.07fr)]">
          <div className="relative p-5 pt-6 sm:p-6 lg:border-r lg:border-white/[0.055] lg:p-7 lg:pr-6">
            <div className="flex items-center gap-2.5">
              <AvelMark size={32} />
              <div>
                <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.26em] text-[rgba(var(--env-a),0.88)]">Business Brain · live workspace</p>
                <p className="mt-1 text-[11.5px] text-mist-400">Grounded in ideas, projects, documents and decisions.</p>
              </div>
            </div>
            <h2 className="mt-5 max-w-lg font-display text-[26px] font-semibold leading-[1.04] tracking-[-0.038em] text-mist-50 sm:text-[32px]">
              What should we move <span className="text-spectral">forward</span> today?
            </h2>
            <div className="prompt-shell mt-4 flex items-center gap-2 p-1 pl-3.5">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') ask();
                }}
                placeholder="Ask your Business Brain…"
                className="min-w-0 flex-1 bg-transparent py-2.5 text-[14px] text-mist-50 placeholder:text-mist-500 focus:outline-none"
                maxLength={2000}
                aria-label="Ask your Business Brain"
              />
              <Button variant="primary" icon={Sparkles} onClick={() => ask()} disabled={!prompt.trim()}>
                Ask
              </Button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => ask(p)}
                  className="rounded-[4px] border border-white/[0.07] bg-white/[0.025] px-2 py-1 text-[10.5px] text-mist-400 transition hover:border-[rgba(var(--env-a),0.36)] hover:bg-[rgba(var(--env-a),0.08)] hover:text-mist-100"
                >
                  {p}
                </button>
              ))}
            </div>
            {o?.ai_configured === false ? (
              <div className="mt-4">
                <InfoNote tone="amber">
                  No AI provider is connected yet. The Brain, agents and analysis stay off until you connect one.{' '}
                  <Link href="/settings/ai" className="font-medium underline">
                    Connect an AI provider
                  </Link>
                  .
                </InfoNote>
              </div>
            ) : null}
            {o ? (
              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.055] pt-3 font-mono text-[8px] uppercase tracking-[0.17em] text-mist-500">
                <span>{counts?.memories ?? 0} memories</span>
                <span>{counts?.documents ?? 0} documents</span>
                <span>{counts?.tasks_open ?? 0} open tasks</span>
                <span>{counts?.agents ?? 0} agents</span>
                <span className="ml-auto inline-flex items-center gap-1.5 text-mist-400">
                  <span className={`h-1 w-1 rounded-full ${o.halted ? 'bg-rose-400' : 'bg-emerald-300'}`} />
                  {o.halted ? 'System halted' : 'Local runtime secure'}
                </span>
              </div>
            ) : null}
          </div>
          <div className="relative min-w-0">
            <NeuralBrainPanel variant="deck" />
          </div>
        </div>
      </section>

      {/* Workspace signal strip — one instrument surface, four live totals */}
      {!o ? (
        <Skeleton className="mb-5 h-[96px] rounded-[5px]" />
      ) : (
        <div className="instrument-panel mb-5 grid grid-cols-2 lg:grid-cols-4">
          {[
            {
              href: '/ideas',
              label: 'Ideas',
              value: formatNumber(counts.ideas),
              sub: `${counts.ideas_validated} validated · ${counts.ideas_building} building · ${counts.ideas_exploring} exploring`,
              icon: Lightbulb,
              tone: 'text-violet-300',
              warn: false,
            },
            {
              href: '/projects',
              label: 'Active projects',
              value: formatNumber(counts.projects_active),
              sub: `${counts.tasks_open} open task${counts.tasks_open === 1 ? '' : 's'}${counts.tasks_overdue > 0 ? ` · ${counts.tasks_overdue} overdue` : ''}`,
              icon: FolderKanban,
              tone: 'text-azure-300',
              warn: counts.tasks_overdue > 0,
            },
            {
              href: '/knowledge',
              label: 'Knowledge',
              value: formatNumber(counts.memories + counts.documents),
              sub: `${counts.memories} memories · ${counts.documents} document${counts.documents === 1 ? '' : 's'}`,
              icon: BrainCircuit,
              tone: 'text-emerald-300',
              warn: false,
            },
            {
              href: '/agents',
              label: 'AI system',
              value: o.halted ? 'Halted' : counts.active_runs > 0 ? `${counts.active_runs} running` : `${counts.agents} agents`,
              sub:
                counts.pending_approvals > 0
                  ? `${counts.pending_approvals} awaiting approval · ${counts.opportunities} opportunities`
                  : `Approvals clear · ${counts.opportunities} opportunities`,
              icon: Bot,
              tone: o.halted ? 'text-rose-300' : counts.pending_approvals > 0 ? 'text-amber-300' : 'text-emerald-300',
              warn: counts.pending_approvals > 0,
            },
          ].map((k, i) => (
            <Link key={k.label} href={k.href} className="instrument-cell group relative block px-4 py-3.5">
              <span aria-hidden className="absolute left-0 top-0 h-px w-10 bg-gradient-to-r from-[rgba(var(--env-a),0.85)] to-transparent" />
              <div className="flex items-center justify-between gap-2">
                <p className="hud-label truncate">
                  <span className="mr-1.5 text-mist-600">0{i + 1}</span>
                  {k.label}
                </p>
                <k.icon size={13} className={k.tone} />
              </div>
              <div className="mt-1.5 flex items-end justify-between gap-2">
                <p className="font-display text-[22px] font-semibold leading-none tracking-tight tabular-nums text-mist-50">{k.value}</p>
                <ArrowUpRight size={13} className="mb-0.5 text-mist-600 transition group-hover:text-[rgba(var(--env-a),0.95)]" />
              </div>
              <p className={clsx('mt-1.5 truncate text-[10.5px]', k.warn ? 'text-amber-300/90' : 'text-mist-500')}>{k.sub}</p>
            </Link>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {/* Left column */}
        <div className="min-w-0 space-y-4">
          {/* Daily briefing */}
          <Card className="ops-panel" padded={false}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-azure-400/25 bg-azure-500/10 text-azure-200">
                  <Sparkles size={15} />
                </span>
                <div>
                  <h2 className="font-display text-[14.5px] font-semibold tracking-[-0.004em] text-mist-50">AI daily briefing</h2>
                  <p className="text-[11px] text-mist-500" suppressHydrationWarning>
                    {o?.briefing ? `Generated ${relativeTime(o.briefing.generated_at)} from real workspace data` : 'A short, grounded summary of your workspace'}
                  </p>
                </div>
              </div>
              {o?.ai_configured ? (
                <Button variant="ghost" size="sm" icon={RefreshCw} loading={briefingBusy} onClick={() => generateBriefing(!!o?.briefing)}>
                  {o?.briefing ? 'Refresh' : 'Generate'}
                </Button>
              ) : null}
            </div>
            <div className="px-5 py-4">
              {!o ? (
                <div className="space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                </div>
              ) : !o.ai_configured ? (
                <InfoNote tone="amber">
                  The daily briefing needs an AI provider. <Link href="/settings/ai" className="underline">Connect one</Link> and the Brain will summarise your workspace every morning — using only real data from this installation.
                </InfoNote>
              ) : o.briefing?.text ? (
                <Markdown>{o.briefing.text}</Markdown>
              ) : (
                <div className="flex flex-col items-start gap-3 py-1 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[13px] leading-relaxed text-mist-300">No briefing for today yet. Generate one from your ideas, projects, tasks and approvals.</p>
                  <Button variant="primary" size="sm" icon={Sparkles} loading={briefingBusy} onClick={() => generateBriefing(false)}>
                    Generate briefing
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* Scheduled reviews */}
          <Card className="ops-panel" padded={false}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <h2 className="font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">Scheduled reviews</h2>
                <p className="text-[11px] text-mist-500">The Brain writes a weekly idea review and a monthly summary on its own. Open one or generate it now.</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => openReport('weekly')}>
                  Weekly idea review
                </Button>
                <Button variant="secondary" size="sm" onClick={() => openReport('monthly')}>
                  Monthly summary
                </Button>
              </div>
            </div>
            {report ? (
              <div className="border-t border-white/[0.06] px-4 py-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">{report.title}</p>
                  <button type="button" onClick={() => setReport(null)} className="text-[11.5px] text-mist-400 hover:text-mist-100">
                    Close
                  </button>
                </div>
                {report.loading ? <p className="text-[12.5px] text-mist-400">Writing the report…</p> : <Markdown>{report.text}</Markdown>}
              </div>
            ) : null}
          </Card>

          {/* Active projects */}
          <Card className="ops-panel" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <h2 className="flex items-center gap-2 font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">
                <FolderKanban size={14} className="text-azure-300" /> Active projects
              </h2>
              <Link href="/projects" className="inline-flex items-center gap-1 text-[12px] font-medium text-azure-300 hover:text-azure-200">
                All projects <ArrowRight size={12} />
              </Link>
            </div>
            <div className="p-2">
              {projects.loading && !projects.data ? (
                <div className="space-y-2 p-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : activeProjects.length === 0 ? (
                <EmptyState
                  compact
                  icon={FolderKanban}
                  title="No active projects yet"
                  description="Convert a validated idea into a project, or create one from scratch to start executing."
                  action={
                    <Link href="/projects?new=1" className="btn btn-secondary btn-sm">
                      New project
                    </Link>
                  }
                />
              ) : (
                activeProjects.map((p) => {
                  const pct = p.task_count ? Math.round((p.tasks_done / p.task_count) * 100) : 0;
                  return (
                    <Link key={p.id} href={`/projects/${p.id}`} className="group flex items-center gap-4 rounded-[4px] px-3 py-3 transition hover:bg-white/[0.04]">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-[13.5px] font-medium text-mist-50">{p.name}</p>
                          {p.status !== 'active' ? <Badge tone="amber">{p.status}</Badge> : null}
                        </div>
                        <div className="mt-2 flex items-center gap-3">
                          <Progress value={pct} className="max-w-[220px]" />
                          <span className="shrink-0 text-[11px] tabular-nums text-mist-400">
                            {p.tasks_done}/{p.task_count} tasks
                          </span>
                        </div>
                      </div>
                      <div className="hidden shrink-0 text-right text-[11px] text-mist-400 sm:block">
                        {p.target_date ? (
                          <>
                            <span className="block">Target</span>
                            <span className="block text-mist-200">{formatDate(p.target_date, { timeZone: tz })}</span>
                          </>
                        ) : (
                          <span>No target date</span>
                        )}
                      </div>
                      {p.tasks_overdue > 0 ? <Badge tone="amber">{p.tasks_overdue} overdue</Badge> : null}
                      <ChevronRight size={15} className="shrink-0 text-mist-600 transition group-hover:text-azure-300" />
                    </Link>
                  );
                })
              )}
            </div>
          </Card>

          {/* Ideas */}
          <Card className="ops-panel" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <h2 className="flex items-center gap-2 font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">
                <Lightbulb size={14} className="text-violet-300" /> Idea pipeline
              </h2>
              <Link href="/ideas" className="inline-flex items-center gap-1 text-[12px] font-medium text-azure-300 hover:text-azure-200">
                All ideas <ArrowRight size={12} />
              </Link>
            </div>
            <div className="p-2">
              {ideas.loading && !ideas.data ? (
                <div className="space-y-2 p-3">
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                </div>
              ) : topIdeas.length === 0 ? (
                <EmptyState
                  compact
                  icon={Lightbulb}
                  title="Capture your first idea"
                  description="Write it down or paste a link, document or note. The Brain structures it, indexes it and connects it to what you already know."
                  action={
                    <Link href="/ideas?new=1" className="btn btn-primary btn-sm">
                      <Sparkles size={13} /> Add an idea
                    </Link>
                  }
                />
              ) : (
                topIdeas.map((idea) => {
                  const score = idea.analysis?.overall_score;
                  return (
                    <Link key={idea.id} href={`/ideas/${idea.id}`} className="group flex items-center gap-3 rounded-[4px] px-3 py-2.5 transition hover:bg-white/[0.04]">
                      <span className="h-8 w-1 shrink-0 rounded-full bg-gradient-to-b from-azure-400 to-violet-400/50" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium text-mist-50">{idea.name}</p>
                        <p className="mt-0.5 truncate text-[11px] text-mist-500" suppressHydrationWarning>
                          {idea.category} · {IDEA_STATUS_LABELS[idea.status as IdeaStatus] ?? idea.status} · updated {relativeTime(idea.updated_at)}
                        </p>
                      </div>
                      {typeof score === 'number' ? (
                        <span className="shrink-0 rounded-[4px] border border-cyan-400/20 bg-cyan-400/10 px-2 py-1 text-[11px] font-semibold tabular-nums text-cyan-200">{score.toFixed(1)}/10</span>
                      ) : (
                        <span className="shrink-0 text-[11px] text-mist-500">Not analyzed</span>
                      )}
                      <ChevronRight size={15} className="shrink-0 text-mist-600 transition group-hover:text-azure-300" />
                    </Link>
                  );
                })
              )}
            </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="min-w-0 space-y-4">
          {/* Recommended next steps (also shown above the stage on phones) */}
          <Card className="ops-panel hidden xl:block" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <h2 className="flex items-center gap-2 font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">
                <Zap size={14} className="text-amber-300" /> Recommended next steps
              </h2>
            </div>
            <div className="space-y-2 p-3">
              {!o ? (
                <Skeleton className="h-24 w-full" />
              ) : o.suggestions.length === 0 ? (
                <div className="flex items-start gap-2.5 rounded-[4px] bg-emerald-400/[0.05] px-3.5 py-3 text-[12.5px] text-emerald-100">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-300" />
                  You are on top of everything. Explore Discover to find new opportunities, or ask the Brain for the highest-leverage next move.
                </div>
              ) : (
                o.suggestions.map((s: any) => (
                  <Link
                    key={s.title}
                    href={s.href}
                    className={clsx(
                      'group flex items-start gap-3 rounded-[4px] border px-3.5 py-3 transition',
                      s.tone === 'warn'
                        ? 'border-amber-400/20 bg-amber-400/[0.05] hover:border-amber-400/35'
                        : s.tone === 'good'
                          ? 'border-emerald-400/20 bg-emerald-400/[0.05] hover:border-emerald-400/35'
                          : 'border-white/[0.06] bg-white/[0.025] hover:border-azure-400/25 hover:bg-azure-500/[0.05]'
                    )}
                  >
                    <span className={clsx('mt-0.5 h-2 w-2 shrink-0 rounded-full', s.tone === 'warn' ? 'bg-amber-400' : s.tone === 'good' ? 'bg-emerald-400' : 'bg-azure-400')} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium leading-snug text-mist-50">{s.title}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-relaxed text-mist-400">{s.detail}</span>
                    </span>
                    <ArrowUpRight size={14} className="mt-0.5 shrink-0 text-mist-500 transition group-hover:text-azure-300" />
                  </Link>
                ))
              )}
            </div>
          </Card>

          {/* Pending approvals (also shown above the stage on phones) */}
          <Card className="ops-panel hidden xl:block" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <h2 className="flex items-center gap-2 font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">
                <ShieldCheck size={14} className="text-amber-300" /> Pending approvals
                {counts?.pending_approvals ? <Badge tone="amber">{counts.pending_approvals}</Badge> : null}
              </h2>
              <Link href="/approvals" className="inline-flex items-center gap-1 text-[12px] font-medium text-azure-300 hover:text-azure-200">
                Review <ArrowRight size={12} />
              </Link>
            </div>
            <div className="p-3">
              {!o ? (
                <Skeleton className="h-16 w-full" />
              ) : o.pending_approvals.length === 0 ? (
                <p className="px-2 py-3 text-[12.5px] leading-relaxed text-mist-400">Nothing is waiting for approval. Sensitive agent actions (like sending email) always pause here first.</p>
              ) : (
                <div className="space-y-2">
                  {o.pending_approvals.map((a: any) => (
                    <Link key={a.id} href="/approvals" className="flex items-start gap-2.5 rounded-[4px] border border-amber-400/20 bg-amber-400/[0.05] px-3 py-2.5 transition hover:border-amber-400/35">
                      <Clock size={14} className="mt-0.5 shrink-0 text-amber-300" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-mist-50">{a.agent_name || 'Agent'} · {a.action.replace(/_/g, ' ')}</span>
                        <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-mist-300">{a.summary}</span>
                      </span>
                      <span className="shrink-0 pt-0.5 text-[10.5px] text-mist-500" suppressHydrationWarning>{relativeTime(a.created_at)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {/* Agent status */}
          <Card className="ops-panel" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <h2 className="flex items-center gap-2 font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">
                <Bot size={14} className="text-azure-300" /> Agent team
              </h2>
              <Link href="/agents" className="inline-flex items-center gap-1 text-[12px] font-medium text-azure-300 hover:text-azure-200">
                Open space <ArrowRight size={12} />
              </Link>
            </div>
            <div className="p-2">
              {!o ? (
                <Skeleton className="h-40 w-full" />
              ) : (
                o.agents.map((a: any) => {
                  const st = a.last_run?.status;
                  const running = st === 'running' || st === 'queued';
                  return (
                    <Link key={a.id} href="/agents" className="flex items-center gap-3 rounded-[4px] px-3 py-2 transition hover:bg-white/[0.04]">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-white/10" style={{ background: `${a.avatar}22`, color: a.avatar }}>
                        <span className="h-2.5 w-2.5 rotate-45 rounded-[2px]" style={{ background: a.avatar }} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-mist-100">{a.name}</span>
                        <span className="block truncate text-[10.5px] text-mist-500" suppressHydrationWarning>{a.last_run ? `${a.last_run.status.replace(/_/g, ' ')} · ${relativeTime(a.last_run.created_at)}` : 'Has not run yet'}</span>
                      </span>
                      <span className={clsx('h-2 w-2 shrink-0 rounded-full', !a.enabled ? 'bg-mist-600' : running ? 'animate-pulse bg-azure-400' : st === 'waiting_approval' ? 'bg-amber-400' : st === 'failed' || st === 'error' ? 'bg-rose-400' : 'bg-mist-600')} />
                    </Link>
                  );
                })
              )}
            </div>
          </Card>

          {/* Recent activity */}
          <Card className="ops-panel" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <h2 className="flex items-center gap-2 font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">
                <Activity size={14} className="text-mist-300" /> Recent activity
              </h2>
              <Link href="/activity" className="inline-flex items-center gap-1 text-[12px] font-medium text-azure-300 hover:text-azure-200">
                All <ArrowRight size={12} />
              </Link>
            </div>
            <div className="p-3">
              {!o ? (
                <Skeleton className="h-32 w-full" />
              ) : o.recent_activity.length === 0 ? (
                <p className="px-2 py-3 text-[12.5px] text-mist-400">Activity from you, your team and your agents appears here.</p>
              ) : (
                <div className="space-y-3">
                  {o.recent_activity.slice(0, 7).map((a: any) => (
                    <motion.div key={a.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-start gap-2.5 px-1">
                      <span className={clsx('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', a.actor_type === 'agent' ? 'bg-azure-400' : a.actor_type === 'system' ? 'bg-mist-500' : 'bg-emerald-400/80')} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] leading-snug text-mist-200">{a.summary}</p>
                        <p className="mt-0.5 text-[10.5px] text-mist-500" suppressHydrationWarning>{relativeTime(a.created_at)}</p>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
