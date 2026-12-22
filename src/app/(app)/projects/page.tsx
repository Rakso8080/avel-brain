'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpRight, Calendar, FolderKanban, Lightbulb, Plus, Search, User, X } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, formatMoney, relativeTime, useApi } from '@/lib/client';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Progress, Select, Skeleton, Textarea, toneForStatus, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

const STATUSES = ['active', 'paused', 'completed'] as const;

function ProjectsInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { me, canWrite } = useAuth();
  const { success, error: toastError } = useToast();
  const list = useApi<{ projects: any[] }>('/api/projects');
  const members = useApi<{ members: any[] }>('/api/members');
  const [status, setStatus] = useState<string>('all');
  const [q, setQ] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (sp.get('new') === '1') setCreateOpen(true);
  }, [sp]);

  const projects: any[] = list.data?.projects ?? [];
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: projects.length };
    for (const p of projects) c[p.status] = (c[p.status] ?? 0) + 1;
    return c;
  }, [projects]);

  const filtered = useMemo(() => {
    let rows = projects.slice();
    if (status !== 'all') rows = rows.filter((p) => p.status === status);
    const term = q.trim().toLowerCase();
    if (term) rows = rows.filter((p) => p.name?.toLowerCase().includes(term) || p.description?.toLowerCase().includes(term));
    return rows;
  }, [projects, status, q]);

  const totals = useMemo(() => {
    let done = 0;
    let total = 0;
    let overdue = 0;
    for (const p of projects) {
      done += p.tasks_done ?? 0;
      total += p.task_count ?? 0;
      overdue += p.tasks_overdue ?? 0;
    }
    return { done, total, overdue };
  }, [projects]);

  return (
    <div>
      <PageHeader
        eyebrow="Execution"
        title="Projects"
        description="Turn validated ideas into executable projects with tasks, milestones, owners and AI-proposed plans."
        actions={
          canWrite ? (
            <Button variant="primary" size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
              New project
            </Button>
          ) : null
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Active', counts.active ?? 0],
          ['All projects', counts.all],
          ['Tasks completed', `${totals.done}/${totals.total}`],
          ['Overdue tasks', totals.overdue],
        ].map(([label, value], i) => (
          <div key={String(label)} className="glass-subtle rounded-xl px-4 py-3">
            <p className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-mist-500">{label}</p>
            <p className={clsx('mt-1 font-display text-[20px] font-semibold tabular-nums', i === 3 && totals.overdue > 0 ? 'text-amber-300' : 'text-mist-50')}>{value}</p>
          </div>
        ))}
      </div>

      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', ...STATUSES] as string[]).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium capitalize transition',
                status === s ? 'border-azure-400/45 bg-azure-500/15 text-azure-100' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
              )}
            >
              {s === 'all' ? 'All' : s}
              <span className={clsx('tabular-nums', status === s ? 'text-azure-200/80' : 'text-mist-600')}>{counts[s] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="relative sm:ml-auto sm:w-[280px]">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-500" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects…" className="pl-9" />
          {q ? (
            <button onClick={() => setQ('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-mist-500 hover:text-mist-200" aria-label="Clear search">
              <X size={13} />
            </button>
          ) : null}
        </div>
      </div>

      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.refresh} />
      ) : list.loading && !list.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-52 rounded-2xl" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={FolderKanban}
            title="No projects yet"
            description="Convert a validated idea into a project, or start from scratch. Projects hold tasks, milestones, documents, comments and budgets — and AI can propose a delivery plan."
            action={
              canWrite ? (
                <Button variant="primary" icon={Plus} onClick={() => setCreateOpen(true)}>
                  Create your first project
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState compact icon={Search} title="No projects match" description="Try another status or search term." action={<Button variant="secondary" size="sm" onClick={() => { setStatus('all'); setQ(''); }}>Clear filters</Button>} />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => {
            const pct = p.task_count ? Math.round((p.tasks_done / p.task_count) * 100) : 0;
            return (
              <Link key={p.id} href={`/projects/${p.id}`} className="group block">
                <Card hover sheen className="flex h-full flex-col rounded-2xl">
                  <div className="flex items-start justify-between gap-2">
                    <Badge tone={toneForStatus(p.status)} dot>
                      {p.status}
                    </Badge>
                    {p.archived_at ? <Badge tone="neutral">Archived</Badge> : null}
                  </div>
                  <h3 className="mt-3 font-display text-[16px] font-semibold leading-snug tracking-tight text-mist-50">{p.name}</h3>
                  {p.idea_name ? (
                    <p className="mt-1 inline-flex items-center gap-1 text-[11.5px] text-violet-300/90">
                      <Lightbulb size={11} /> From idea: {p.idea_name}
                    </p>
                  ) : null}
                  <p className="mt-1.5 line-clamp-2 flex-1 text-[12.5px] leading-relaxed text-mist-400">{p.description || 'No description yet.'}</p>
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-[11px] text-mist-400">
                      <span>
                        {p.tasks_done}/{p.task_count} tasks
                      </span>
                      <span className="tabular-nums">{pct}%</span>
                    </div>
                    <Progress value={pct} />
                  </div>
                  <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.06] pt-3 text-[11px] text-mist-500">
                    {p.owner_name ? (
                      <span className="inline-flex items-center gap-1">
                        <User size={11} /> {p.owner_name}
                      </span>
                    ) : null}
                    {p.target_date ? (
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={11} /> {formatDate(p.target_date, { timeZone: me.workspace.timezone })}
                      </span>
                    ) : null}
                    {p.budget != null ? <span>{formatMoney(Number(p.budget), p.currency || me.workspace.currency, true)}</span> : null}
                    {p.tasks_overdue > 0 ? <Badge tone="amber">{p.tasks_overdue} overdue</Badge> : null}
                    <ArrowUpRight size={13} className="ml-auto text-mist-600 transition group-hover:text-azure-300" />
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        members={members.data?.members ?? []}
        projects={projects}
        onCreated={(id) => {
          setCreateOpen(false);
          router.push(`/projects/${id}`);
        }}
      />
    </div>
  );
}

function CreateProjectModal({ open, onClose, members, projects, onCreated }: { open: boolean; onClose: () => void; members: any[]; projects: any[]; onCreated: (id: string) => void }) {
  const { me } = useAuth();
  const { error: toastError } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [budget, setBudget] = useState('');
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [ideaId, setIdeaId] = useState('');
  const ideas = useApi<{ ideas: any[] }>(open ? '/api/ideas' : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setDescription('');
      setOwnerId(me.user.id);
      setBudget('');
      setStartDate('');
      setTargetDate('');
      setIdeaId('');
      setError(null);
    }
  }, [open, me.user.id]);

  async function create() {
    if (busy) return;
    setError(null);
    if (name.trim().length < 1) return setError('Give the project a name.');
    setBusy(true);
    try {
      const res = await api<{ project: { id: string } }>('/api/projects', {
        body: {
          name: name.trim(),
          description,
          owner_id: ownerId || null,
          budget: budget.trim() === '' ? null : Number(budget),
          start_date: startDate || null,
          target_date: targetDate || null,
          idea_id: ideaId || null,
        },
      });
      onCreated(res.project.id);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New project"
      description="A project turns intent into tasks, milestones and delivery. You can add AI-proposed plans right after creating it."
      icon={FolderKanban}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon={Plus} loading={busy} onClick={create}>
            Create project
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <Field label="Project name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Launch the customer portal" maxLength={160} autoFocus />
        </Field>
        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="What is this project delivering and why?" maxLength={8000} />
        </Field>
        <Field label="From idea (optional)" hint="Links the project to an existing idea. The idea status changes to Building when converted from the idea page.">
          <Select value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
            <option value="">No linked idea</option>
            {(ideas.data?.ideas ?? [])
              .filter((i) => !i.archived_at)
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Owner">
            <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`Budget (${me.workspace.currency}, optional)`}>
            <Input type="number" min="0" step="0.01" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="0" />
          </Field>
          <Field label="Start date (optional)">
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Target date (optional)">
            <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </Field>
        </div>
        <p className="text-[11.5px] leading-relaxed text-mist-500">{projects.length} project{projects.length === 1 ? '' : 's'} already in this workspace. You can also convert an idea into a project directly from the idea page.</p>
      </div>
    </Modal>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense fallback={null}>
      <ProjectsInner />
    </Suspense>
  );
}
