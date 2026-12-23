'use client';

import { useMemo, useState } from 'react';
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
import { Badge, Button, Card, EmptyState, ErrorState, InfoNote, Markdown, PageHeader, Progress, Skeleton, StatCard, useToast } from '@/components/ui';
import { CommandDeck } from '@/components/command/CommandDeck';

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

  const o = overview.data;
  const counts = o?.counts;
  const tz = me.workspace.timezone;
  const firstName = (o?.user?.name ?? me.user.name).split(' ')[0];
  const orbitCounts = {
    ideas: Number(counts?.ideas ?? 0),
    projects: Number(counts?.projects_active ?? 0),
    knowledge: Number(counts?.memories ?? 0) + Number(counts?.documents ?? 0),
    agents: Number(counts?.agents ?? 0),
    running: Number(counts?.active_runs ?? 0),
  };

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
          <span className="inline-flex flex-wrap items-center gap-2">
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

      {/* Command stage: live workspace core + grounded conversational entry */}
      <section className="command-stage mb-6">
        <div className="relative z-10 grid items-center gap-2 lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,0.92fr)]">
          <div className="relative p-5 pt-6 sm:p-7 lg:p-8">
            <div className="flex items-center gap-3">
              <AvelMark size={34} />
              <div>
                <p className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.24em] text-[rgba(var(--env-a),0.85)]">Business Brain · live workspace</p>
                <p className="mt-1 text-[12px] text-mist-400">Grounded in ideas, projects, documents and decisions.</p>
              </div>
            </div>
            <h2 className="mt-5 max-w-lg font-display text-[27px] font-semibold leading-[1.04] tracking-[-0.035em] text-mist-50 sm:text-[34px]">
              What should we move <span className="text-spectral">forward</span> today?
            </h2>
            <div className="prompt-shell mt-5 flex items-center gap-2 p-1.5 pl-4">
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
            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => ask(p)}
                  className="rounded-full border border-white/[0.075] bg-white/[0.03] px-2.5 py-1 text-[11px] text-mist-300 transition hover:border-[rgba(var(--env-a),0.4)] hover:bg-[rgba(var(--env-a),0.1)] hover:text-mist-50"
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
          </div>
          <div className="relative min-w-0 px-3 pb-3 pt-1 lg:px-4 lg:pb-2">
            {o ? (
              <CommandDeck counts={orbitCounts} halted={!!o.halted} />
            ) : (
              <div className="flex h-[330px] items-center justify-center sm:h-[380px] lg:h-[430px]">
                <Skeleton className="h-64 w-64 rounded-full" />
              </div>
            )}
            <p className="pointer-events-none absolute right-4 top-3 z-10 hidden font-mono text-[9px] uppercase tracking-[0.2em] text-mist-500 lg:block">
              {o?.halted ? 'Agent system halted' : counts?.active_runs > 0 ? `${counts.active_runs} active run${counts.active_runs === 1 ? '' : 's'}` : 'Core idle · real data'}
            </p>
          </div>
        </div>
      </section>

      {/* Stats */}
      {!o ? (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/ideas" className="block">
            <StatCard
              label="Ideas"
              value={counts.ideas}
              icon={Lightbulb}
              accent="violet"
              sub={
                <span className="flex flex-wrap gap-x-2 gap-y-0.5">
                  <span>{counts.ideas_validated} validated</span>
                  <span>·</span>
                  <span>{counts.ideas_building} building</span>
                  <span>·</span>
                  <span>{counts.ideas_exploring} exploring</span>
                </span>
              }
            />
          </Link>
          <Link href="/projects" className="block">
            <StatCard
              label="Active projects"
              value={counts.projects_active}
              icon={FolderKanban}
              accent="blue"
              sub={
                <span>
                  {counts.tasks_open} open task{counts.tasks_open === 1 ? '' : 's'}
                  {counts.tasks_overdue > 0 ? <span className="text-amber-300"> · {counts.tasks_overdue} overdue</span> : null}
                </span>
              }
            />
          </Link>
          <Link href="/knowledge" className="block">
            <StatCard
              label="Knowledge"
              value={formatNumber(counts.memories + counts.documents)}
              icon={BrainCircuit}
              accent="cyan"
              sub={
                <span>
                  {counts.memories} memories · {counts.documents} document{counts.documents === 1 ? '' : 's'}
                </span>
              }
            />
          </Link>
          <Link href="/agents" className="block">
            <StatCard
              label="AI system"
              value={o.halted ? 'Halted' : counts.active_runs > 0 ? `${counts.active_runs} running` : `${counts.agents} agents`}
              icon={Bot}
              accent={o.halted ? 'amber' : 'green'}
              sub={
                <span>
                  {counts.pending_approvals > 0 ? <span className="text-amber-300">{counts.pending_approvals} awaiting approval</span> : 'Approvals clear'}
                  {' · '}
                  {counts.opportunities} opportunities
                </span>
              }
            />
          </Link>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Left column */}
        <div className="space-y-5">
          {/* Daily briefing */}
          <Card className="rounded-3xl" padded={false}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-azure-400/25 bg-azure-500/10 text-azure-200">
                  <Sparkles size={15} />
                </span>
                <div>
                  <h2 className="font-display text-[14.5px] font-semibold tracking-tight text-mist-50">AI daily briefing</h2>
                  <p className="text-[11px] text-mist-500">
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

          {/* Active projects */}
          <Card className="rounded-3xl" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-display text-[14.5px] font-semibold tracking-tight text-mist-50">
                <FolderKanban size={15} className="text-azure-300" /> Active projects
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
                    <Link key={p.id} href={`/projects/${p.id}`} className="group flex items-center gap-4 rounded-xl px-3 py-3 transition hover:bg-white/[0.04]">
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
          <Card className="rounded-3xl" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-display text-[14.5px] font-semibold tracking-tight text-mist-50">
                <Lightbulb size={15} className="text-violet-300" /> Idea pipeline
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
                    <Link key={idea.id} href={`/ideas/${idea.id}`} className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-white/[0.04]">
                      <span className="h-8 w-1 shrink-0 rounded-full bg-gradient-to-b from-azure-400 to-violet-400/50" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium text-mist-50">{idea.name}</p>
                        <p className="mt-0.5 truncate text-[11px] text-mist-500">
                          {idea.category} · {IDEA_STATUS_LABELS[idea.status as IdeaStatus] ?? idea.status} · updated {relativeTime(idea.updated_at)}
                        </p>
                      </div>
                      {typeof score === 'number' ? (
                        <span className="shrink-0 rounded-lg border border-cyan-400/20 bg-cyan-400/10 px-2 py-1 text-[11px] font-semibold tabular-nums text-cyan-200">{score.toFixed(1)}/10</span>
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
        <div className="space-y-5">
          {/* Recommended next steps */}
          <Card className="rounded-3xl" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-display text-[14.5px] font-semibold tracking-tight text-mist-50">
                <Zap size={15} className="text-amber-300" /> Recommended next steps
              </h2>
            </div>
            <div className="space-y-2 p-3">
              {!o ? (
                <Skeleton className="h-24 w-full" />
              ) : o.suggestions.length === 0 ? (
                <div className="flex items-start gap-2.5 rounded-xl bg-emerald-400/[0.05] px-3.5 py-3 text-[12.5px] text-emerald-100">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-300" />
                  You are on top of everything. Explore Discover to find new opportunities, or ask the Brain for the highest-leverage next move.
                </div>
              ) : (
                o.suggestions.map((s: any) => (
                  <Link
                    key={s.title}
                    href={s.href}
                    className={clsx(
                      'group flex items-start gap-3 rounded-xl border px-3.5 py-3 transition',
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

          {/* Pending approvals */}
          <Card className="rounded-3xl" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-display text-[14.5px] font-semibold tracking-tight text-mist-50">
                <ShieldCheck size={15} className="text-amber-300" /> Pending approvals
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
                    <Link key={a.id} href="/approvals" className="flex items-start gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-3 py-2.5 transition hover:border-amber-400/35">
                      <Clock size={14} className="mt-0.5 shrink-0 text-amber-300" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-mist-50">{a.agent_name || 'Agent'} · {a.action.replace(/_/g, ' ')}</span>
                        <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-mist-300">{a.summary}</span>
                      </span>
                      <span className="shrink-0 pt-0.5 text-[10.5px] text-mist-500">{relativeTime(a.created_at)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {/* Agent status */}
          <Card className="rounded-3xl" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-display text-[14.5px] font-semibold tracking-tight text-mist-50">
                <Bot size={15} className="text-azure-300" /> Agent team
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
                    <Link key={a.id} href="/agents" className="flex items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-white/[0.04]">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10" style={{ background: `${a.avatar}22`, color: a.avatar }}>
                        <span className="h-2.5 w-2.5 rotate-45 rounded-[2px]" style={{ background: a.avatar }} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-mist-100">{a.name}</span>
                        <span className="block truncate text-[10.5px] text-mist-500">{a.last_run ? `${a.last_run.status.replace(/_/g, ' ')} · ${relativeTime(a.last_run.created_at)}` : 'Has not run yet'}</span>
                      </span>
                      <span className={clsx('h-2 w-2 shrink-0 rounded-full', !a.enabled ? 'bg-mist-600' : running ? 'animate-pulse bg-azure-400' : st === 'waiting_approval' ? 'bg-amber-400' : st === 'failed' || st === 'error' ? 'bg-rose-400' : 'bg-mist-600')} />
                    </Link>
                  );
                })
              )}
            </div>
          </Card>

          {/* Recent activity */}
          <Card className="rounded-3xl" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
              <h2 className="flex items-center gap-2 font-display text-[14.5px] font-semibold tracking-tight text-mist-50">
                <Activity size={15} className="text-mist-300" /> Recent activity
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
                        <p className="mt-0.5 text-[10.5px] text-mist-500">{relativeTime(a.created_at)}</p>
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
