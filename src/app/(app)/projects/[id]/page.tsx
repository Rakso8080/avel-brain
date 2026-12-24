'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  Circle,
  FileText,
  Flag,
  FolderKanban,
  ListTodo,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Star,
  Trash2,
  User,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, formatMoney, relativeTime, todayIso, useApi } from '@/lib/client';
import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from '@/lib/types';
import { Badge, Button, Card, ErrorState, Field, InfoNote, Input, Markdown, Modal, Progress, Select, Skeleton, Spinner, Textarea, toneForStatus, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { TaskModal, type TaskLike } from '@/components/TaskModal';

type Tab = 'tasks' | 'milestones' | 'plan' | 'docs' | 'comments' | 'feedback' | 'activity';
const TABS: { key: Tab; label: string; icon: any }[] = [
  { key: 'tasks', label: 'Tasks', icon: ListTodo },
  { key: 'milestones', label: 'Milestones', icon: Flag },
  { key: 'plan', label: 'AI Plan', icon: Sparkles },
  { key: 'docs', label: 'Documents', icon: FileText },
  { key: 'comments', label: 'Comments', icon: MessageSquare },
  { key: 'feedback', label: 'Feedback', icon: Star },
  { key: 'activity', label: 'Activity', icon: BrainCircuit },
];
const PRIORITY_TONE: Record<string, 'neutral' | 'blue' | 'amber' | 'red'> = { low: 'neutral', medium: 'blue', high: 'amber', urgent: 'red' };

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const router = useRouter();
  const { me, canWrite } = useAuth();
  const { success, error: toastError, info } = useToast();
  const proj = useApi<any>(id ? `/api/projects/${id}` : null);
  const membersApi = useApi<{ members: any[] }>('/api/members');
  const projectsApi = useApi<{ projects: any[] }>('/api/projects');
  const [tab, setTab] = useState<Tab>('tasks');
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // quick add task
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskLike | null>(null);
  const [taskBusy, setTaskBusy] = useState<string | null>(null);

  // milestones
  const [msTitle, setMsTitle] = useState('');
  const [msDate, setMsDate] = useState('');
  const [msBusy, setMsBusy] = useState(false);

  // plan
  const [goal, setGoal] = useState('');
  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [plan, setPlan] = useState<any | null>(null);
  const [planModel, setPlanModel] = useState<string | null>(null);
  const [planSelected, setPlanSelected] = useState<Record<string, boolean>>({});
  const [acceptBusy, setAcceptBusy] = useState(false);

  // comments
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  // customer feedback
  const feedbackApi = useApi<{ feedback: any[] }>(id ? `/api/feedback?project_id=${id}` : null);
  const [fbCustomer, setFbCustomer] = useState('');
  const [fbChannel, setFbChannel] = useState('note');
  const [fbRating, setFbRating] = useState('');
  const [fbContent, setFbContent] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [fbDeleting, setFbDeleting] = useState<string | null>(null);

  const data = proj.data;
  const project = data?.project;
  const tasks: any[] = data?.tasks ?? [];
  const milestones: any[] = data?.milestones ?? [];
  const comments: any[] = data?.comments ?? [];
  const feedback: any[] = feedbackApi.data?.feedback ?? [];
  const documents: any[] = data?.documents ?? [];
  const activity: any[] = data?.activity ?? [];
  const members: any[] = membersApi.data?.members ?? [];
  const allProjects: any[] = projectsApi.data?.projects ?? [];

  const stats = useMemo(() => {
    const done = tasks.filter((t) => t.status === 'done').length;
    const today = todayIso();
    const overdue = tasks.filter((t) => t.status !== 'done' && t.due_date && t.due_date < today).length;
    return { total: tasks.length, done, overdue, pct: tasks.length ? Math.round((done / tasks.length) * 100) : 0 };
  }, [tasks]);

  const refresh = useCallback(() => {
    proj.refresh();
    projectsApi.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function quickAdd() {
    if (!canWrite || quickBusy) return;
    const title = quickTitle.trim();
    if (!title) return;
    setQuickBusy(true);
    try {
      await api('/api/tasks', { body: { project_id: id, title } });
      setQuickTitle('');
      refresh();
    } catch (err) {
      toastError('Could not add task', errorMessage(err));
    } finally {
      setQuickBusy(false);
    }
  }

  async function quickStatus(task: any, status: string) {
    if (!canWrite || taskBusy) return;
    setTaskBusy(task.id);
    try {
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status } });
      refresh();
    } catch (err) {
      toastError('Could not update task', errorMessage(err));
    } finally {
      setTaskBusy(null);
    }
  }

  async function addMilestone() {
    if (!canWrite || msBusy) return;
    if (msTitle.trim().length < 2) {
      toastError('Milestone needs a title');
      return;
    }
    setMsBusy(true);
    try {
      await api(`/api/projects/${id}/milestones`, { body: { title: msTitle.trim(), due_date: msDate || null } });
      setMsTitle('');
      setMsDate('');
      refresh();
    } catch (err) {
      toastError('Could not add milestone', errorMessage(err));
    } finally {
      setMsBusy(false);
    }
  }

  async function toggleMilestone(m: any) {
    if (!canWrite) return;
    try {
      await api(`/api/milestones/${m.id}`, { method: 'PATCH', body: { status: m.status === 'done' ? 'open' : 'done' } });
      refresh();
    } catch (err) {
      toastError('Could not update milestone', errorMessage(err));
    }
  }

  async function deleteMilestone(m: any) {
    if (!canWrite) return;
    try {
      await api(`/api/milestones/${m.id}`, { method: 'DELETE' });
      refresh();
    } catch (err) {
      toastError('Could not delete milestone', errorMessage(err));
    }
  }

  async function generatePlan() {
    if (planBusy) return;
    setPlanError(null);
    setPlan(null);
    setPlanBusy(true);
    try {
      const res = await api<{ plan: any; model: string }>(`/api/projects/${id}/plan`, { body: { goal: goal.trim() || undefined } });
      const p = res.plan || { summary: '', tasks: [], milestones: [] };
      setPlan(p);
      setPlanModel(res.model || null);
      const sel: Record<string, boolean> = {};
      (p.tasks || []).forEach((_: any, i: number) => (sel[`t${i}`] = true));
      (p.milestones || []).forEach((_: any, i: number) => (sel[`m${i}`] = true));
      setPlanSelected(sel);
      if (!(p.tasks?.length || p.milestones?.length)) info('The model returned an empty plan', 'Try adding a more specific goal and generate again.');
    } catch (err) {
      setPlanError(errorMessage(err));
    } finally {
      setPlanBusy(false);
    }
  }

  async function acceptPlan() {
    if (!plan || acceptBusy) return;
    const selTasks = (plan.tasks || []).filter((_: any, i: number) => planSelected[`t${i}`]);
    const selMs = (plan.milestones || []).filter((_: any, i: number) => planSelected[`m${i}`]);
    if (selTasks.length === 0 && selMs.length === 0) {
      toastError('Nothing selected', 'Tick at least one task or milestone to add to the project.');
      return;
    }
    setAcceptBusy(true);
    try {
      const res = await api<{ tasks_created: number; milestones_created: number }>(`/api/projects/${id}/plan/accept`, {
        body: { tasks: selTasks, milestones: selMs },
      });
      success('Plan added to project', `${res.tasks_created} task(s) and ${res.milestones_created} milestone(s) created. You can edit or delete them at any time.`);
      setPlan(null);
      setGoal('');
      setTab('tasks');
      refresh();
    } catch (err) {
      toastError('Could not accept plan', errorMessage(err));
    } finally {
      setAcceptBusy(false);
    }
  }

  async function addComment() {
    if (!canWrite || commentBusy) return;
    const text = commentText.trim();
    if (!text) return;
    setCommentBusy(true);
    try {
      await api('/api/comments', { body: { entity_type: 'project', entity_id: id, body: text } });
      setCommentText('');
      refresh();
    } catch (err) {
      toastError('Could not post comment', errorMessage(err));
    } finally {
      setCommentBusy(false);
    }
  }

  async function addFeedback() {
    if (!canWrite || fbBusy) return;
    const content = fbContent.trim();
    if (!content) return;
    setFbBusy(true);
    try {
      await api('/api/feedback', {
        body: {
          project_id: id,
          customer: fbCustomer.trim() || 'Customer',
          channel: fbChannel,
          content,
          rating: fbRating ? Number(fbRating) : null,
        },
      });
      setFbCustomer('');
      setFbChannel('note');
      setFbRating('');
      setFbContent('');
      feedbackApi.refresh();
      success('Feedback saved', 'It is now linked to this project.');
    } catch (err) {
      toastError('Could not save feedback', errorMessage(err));
    } finally {
      setFbBusy(false);
    }
  }

  async function deleteFeedback(fid: string) {
    if (!canWrite || fbDeleting) return;
    if (!window.confirm('Delete this customer feedback entry?')) return;
    setFbDeleting(fid);
    try {
      await api(`/api/feedback/${fid}`, { method: 'DELETE' });
      feedbackApi.refresh();
    } catch (err) {
      toastError('Could not delete feedback', errorMessage(err));
    } finally {
      setFbDeleting(null);
    }
  }

  async function toggleArchive() {
    if (!project || !canWrite) return;
    try {
      await api(`/api/projects/${id}`, { method: 'PATCH', body: { archived: !project.archived_at } });
      success(project.archived_at ? 'Project restored' : 'Project archived');
      refresh();
    } catch (err) {
      toastError('Could not update project', errorMessage(err));
    }
  }

  async function deleteProject() {
    if (!deleteConfirm) {
      setDeleteConfirm(true);
      return;
    }
    setDeleting(true);
    try {
      await api(`/api/projects/${id}`, { method: 'DELETE' });
      success('Project deleted');
      router.push('/projects');
    } catch (err) {
      toastError('Could not delete project', errorMessage(err));
      setDeleting(false);
    }
  }

  if (proj.error && !data) {
    return (
      <div>
        <Link href="/projects" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-mist-400 hover:text-mist-100">
          <ArrowLeft size={14} /> Projects
        </Link>
        <ErrorState message={proj.error} onRetry={refresh} />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  const tz = me.workspace.timezone;
  const today = todayIso();
  const openTasks = tasks.filter((t) => t.status !== 'done');
  const doneTasks = tasks.filter((t) => t.status === 'done');

  return (
    <div>
      <Link href="/projects" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-mist-400 transition hover:text-mist-100">
        <ArrowLeft size={14} /> All projects
      </Link>

      {/* Header */}
      <div className="glass rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={toneForStatus(project.status)} dot>
                {project.status}
              </Badge>
              {project.archived_at ? <Badge tone="neutral">Archived</Badge> : null}
              {project.idea_id ? (
                <Link href={`/ideas/${project.idea_id}`} className="chip transition hover:border-violet-400/40 hover:text-violet-200">
                  Idea: {project.idea_name || 'View idea'}
                </Link>
              ) : null}
            </div>
            <h1 className="mt-2.5 font-display text-[24px] font-semibold leading-tight tracking-tight text-mist-50 sm:text-[28px]">{project.name}</h1>
            {project.description ? <p className="mt-2 max-w-3xl whitespace-pre-wrap text-[13.5px] leading-relaxed text-mist-300">{project.description}</p> : null}
          </div>
          {canWrite ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditOpen(true)}>
                Edit
              </Button>
              <Button variant="secondary" size="sm" icon={project.archived_at ? ArchiveRestore : Archive} onClick={toggleArchive}>
                {project.archived_at ? 'Restore' : 'Archive'}
              </Button>
              <Button variant="ghost" size="sm" icon={Trash2} onClick={() => { setDeleteConfirm(false); setDeleteOpen(true); }} className="text-rose-300">
                Delete
              </Button>
            </div>
          ) : null}
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Owner', value: project.owner_name || 'Unassigned', icon: User },
            { label: 'Target date', value: project.target_date ? formatDate(project.target_date, { timeZone: tz }) : 'No date', icon: CalendarDays },
            { label: 'Budget', value: project.budget != null ? formatMoney(Number(project.budget), project.currency || me.workspace.currency, true) : 'Not set', icon: FolderKanban },
            { label: 'Overdue', value: stats.overdue > 0 ? `${stats.overdue} task${stats.overdue === 1 ? '' : 's'}` : 'None', icon: Flag },
          ].map((m) => (
            <div key={m.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
              <p className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.12em] text-mist-500">
                <m.icon size={11} /> {m.label}
              </p>
              <p className={clsx('mt-1 truncate text-[13px] font-medium', m.label === 'Overdue' && stats.overdue > 0 ? 'text-amber-300' : 'text-mist-100')}>{m.value}</p>
            </div>
          ))}
        </div>

        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-mist-400">
            <span>
              {stats.done} of {stats.total} tasks complete
            </span>
            <span className="tabular-nums">{stats.pct}%</span>
          </div>
          <Progress value={stats.pct} />
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-5 flex flex-wrap items-center gap-1.5">
        {TABS.map((t) => {
          const count = t.key === 'tasks' ? tasks.length : t.key === 'milestones' ? milestones.length : t.key === 'docs' ? documents.length : t.key === 'comments' ? comments.length : t.key === 'feedback' ? feedback.length : null;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition',
                tab === t.key ? 'border-azure-400/45 bg-azure-500/15 text-azure-100' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
              )}
            >
              <t.icon size={13} />
              {t.label}
              {count != null ? <span className={clsx('tabular-nums', tab === t.key ? 'text-azure-200/80' : 'text-mist-600')}>{count}</span> : null}
            </button>
          );
        })}
        {tab !== 'plan' && canWrite ? (
          <Button variant="ghost" size="sm" icon={Sparkles} className="ml-auto text-azure-200" onClick={() => setTab('plan')}>
            AI plan
          </Button>
        ) : null}
      </div>

      <div className="mt-4">
        {/* TASKS */}
        {tab === 'tasks' ? (
          <div className="space-y-3">
            {canWrite ? (
              <div className="flex gap-2">
                <Input
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void quickAdd();
                  }}
                  placeholder="Quick add a task and press Enter…"
                  maxLength={200}
                />
                <Button variant="secondary" icon={Plus} loading={quickBusy} disabled={!quickTitle.trim()} onClick={quickAdd}>
                  Add
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden sm:inline-flex"
                  onClick={() => {
                    setEditingTask(null);
                    setTaskModalOpen(true);
                  }}
                >
                  Details…
                </Button>
              </div>
            ) : null}

            {tasks.length === 0 ? (
              <Card className="rounded-2xl">
                <div className="flex flex-col items-center px-4 py-10 text-center">
                  <ListTodo size={22} className="text-mist-500" />
                  <p className="mt-3 font-display text-[15px] font-semibold text-mist-100">No tasks yet</p>
                  <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-mist-400">Add tasks above, or let the AI planner turn your project goal into a concrete task list and milestones you can accept or edit.</p>
                  {canWrite ? (
                    <Button variant="secondary" size="sm" icon={Sparkles} className="mt-4" onClick={() => setTab('plan')}>
                      Generate an AI plan
                    </Button>
                  ) : null}
                </div>
              </Card>
            ) : (
              <div className="space-y-4">
                {[
                  { list: openTasks, label: 'Open', cls: 'text-mist-400' },
                  { list: doneTasks, label: 'Completed', cls: 'text-emerald-400' },
                ].map((group) =>
                  group.list.length === 0 ? null : (
                    <div key={group.label}>
                      <p className={clsx('mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.14em]', group.cls)}>
                        {group.label} · {group.list.length}
                      </p>
                      <div className="space-y-1.5">
                        {group.list.map((t) => {
                          const overdue = t.status !== 'done' && t.due_date && t.due_date < today;
                          return (
                            <div key={t.id} className="glass flex flex-wrap items-center gap-2.5 rounded-xl px-3 py-2.5 sm:flex-nowrap sm:px-4">
                              <button
                                onClick={() => quickStatus(t, t.status === 'done' ? 'todo' : 'done')}
                                disabled={!canWrite || taskBusy === t.id}
                                className={clsx('shrink-0 rounded-full transition disabled:opacity-50', t.status === 'done' ? 'text-emerald-400 hover:text-emerald-300' : 'text-mist-500 hover:text-azure-300')}
                                aria-label={t.status === 'done' ? 'Reopen task' : 'Complete task'}
                              >
                                {t.status === 'done' ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingTask(t);
                                  setTaskModalOpen(true);
                                }}
                                className="min-w-0 flex-1 text-left"
                              >
                                <p className={clsx('truncate text-[13.5px] font-medium', t.status === 'done' ? 'text-mist-400 line-through' : 'text-mist-50')}>{t.title}</p>
                                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-mist-500">
                                  {t.assignee_name ? (
                                    <span className="inline-flex items-center gap-1">
                                      <User size={10} /> {t.assignee_name}
                                    </span>
                                  ) : null}
                                  {t.due_date ? (
                                    <span className={clsx('inline-flex items-center gap-1', overdue && 'text-amber-300')}>
                                      <CalendarDays size={10} /> {formatDate(t.due_date, { timeZone: tz })}
                                      {overdue ? ' · overdue' : ''}
                                    </span>
                                  ) : null}
                                  {t.source === 'ai' ? <span className="text-violet-300/80">AI proposed</span> : null}
                                </p>
                              </button>
                              <Badge tone={PRIORITY_TONE[t.priority] ?? 'neutral'}>{t.priority}</Badge>
                              {canWrite ? (
                                <Select value={t.status} disabled={taskBusy === t.id} onChange={(e) => quickStatus(t, e.target.value)} className="w-[128px] shrink-0 !py-1.5 text-[12px]" aria-label="Task status">
                                  {TASK_STATUSES.map((s) => (
                                    <option key={s} value={s}>
                                      {TASK_STATUS_LABELS[s]}
                                    </option>
                                  ))}
                                </Select>
                              ) : (
                                <Badge tone={toneForStatus(t.status)}>{TASK_STATUS_LABELS[t.status as TaskStatus] ?? t.status}</Badge>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        ) : null}

        {/* MILESTONES */}
        {tab === 'milestones' ? (
          <div className="space-y-4">
            {canWrite ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input value={msTitle} onChange={(e) => setMsTitle(e.target.value)} placeholder="Milestone title, e.g. Private beta with 10 customers" maxLength={180} className="flex-1" />
                <Input type="date" value={msDate} onChange={(e) => setMsDate(e.target.value)} className="sm:w-[170px]" aria-label="Milestone due date" />
                <Button variant="secondary" icon={Plus} loading={msBusy} onClick={addMilestone}>
                  Add milestone
                </Button>
              </div>
            ) : null}
            {milestones.length === 0 ? (
              <Card className="rounded-2xl">
                <div className="flex flex-col items-center px-4 py-10 text-center">
                  <Flag size={22} className="text-mist-500" />
                  <p className="mt-3 font-display text-[15px] font-semibold text-mist-100">No milestones yet</p>
                  <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-mist-400">Milestones mark meaningful checkpoints — beta launch, first paying customer, funding round. Add them above or accept them from an AI plan.</p>
                </div>
              </Card>
            ) : (
              <div className="space-y-1.5">
                {milestones.map((m) => {
                  const overdue = m.status !== 'done' && m.due_date && m.due_date < today;
                  return (
                    <div key={m.id} className="glass flex items-center gap-3 rounded-xl px-3.5 py-3">
                      <button
                        onClick={() => toggleMilestone(m)}
                        disabled={!canWrite}
                        className={clsx('shrink-0 rounded-full transition disabled:opacity-60', m.status === 'done' ? 'text-emerald-400' : 'text-mist-500 hover:text-azure-300')}
                        aria-label={m.status === 'done' ? 'Reopen milestone' : 'Complete milestone'}
                      >
                        {m.status === 'done' ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={clsx('truncate text-[13.5px] font-medium', m.status === 'done' ? 'text-mist-400 line-through' : 'text-mist-50')}>{m.title}</p>
                        <p className={clsx('mt-0.5 inline-flex items-center gap-1 text-[11px]', overdue ? 'text-amber-300' : 'text-mist-500')}>
                          <CalendarDays size={10} /> {m.due_date ? `Due ${formatDate(m.due_date, { timeZone: tz })}${overdue ? ' · overdue' : ''}` : 'No due date'}
                        </p>
                      </div>
                      {m.status === 'done' ? <Badge tone="green">Done</Badge> : <Badge tone={overdue ? 'amber' : 'neutral'}>{overdue ? 'Overdue' : 'Open'}</Badge>}
                      {canWrite ? (
                        <button onClick={() => deleteMilestone(m)} className="rounded-md p-1.5 text-mist-500 transition hover:bg-rose-500/10 hover:text-rose-300" aria-label="Delete milestone" title="Delete milestone">
                          <X size={14} />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* AI PLAN */}
        {tab === 'plan' ? (
          <div className="space-y-4">
            <Card className="rounded-2xl">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/10 text-violet-200">
                  <Sparkles size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-[15px] font-semibold text-mist-50">AI project planner</h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">
                    Uses your project details, linked idea and existing open tasks to propose concrete tasks and milestones with realistic due dates. Suggestions are never added automatically — pick what you want and accept, edit or reject.
                  </p>
                  <div className="mt-3 space-y-2">
                    <Textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={2} placeholder="Optional goal for this plan, e.g. “Validate demand and get 10 beta users in 6 weeks”" maxLength={2000} disabled={!canWrite} />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="primary" icon={Sparkles} loading={planBusy} disabled={!canWrite} onClick={generatePlan}>
                        {plan ? 'Regenerate plan' : 'Generate plan'}
                      </Button>
                      {plan ? (
                        <Button variant="ghost" size="sm" onClick={() => setPlan(null)} disabled={acceptBusy}>
                          Discard suggestion
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </Card>

            {planError ? <InfoNote tone="red">{planError}</InfoNote> : null}

            {planBusy && !plan ? (
              <Card className="rounded-2xl">
                <div className="flex items-center gap-2.5 px-2 py-4 text-[13px] text-mist-300">
                  <Spinner size={15} /> Thinking through the project and drafting tasks…
                </div>
              </Card>
            ) : null}

            {plan ? (
              <Card className="rounded-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-[14px] font-semibold text-mist-50">Proposed plan</h3>
                  {planModel ? <Badge tone="violet">{planModel}</Badge> : null}
                </div>
                {plan.summary ? (
                  <div className="mt-3 rounded-xl border border-white/[0.06] bg-black/20 px-4 py-3">
                    <Markdown>{plan.summary}</Markdown>
                  </div>
                ) : null}

                <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
                  <div>
                    <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Tasks ({(plan.tasks || []).length})</p>
                    {(plan.tasks || []).length === 0 ? (
                      <p className="text-[12.5px] text-mist-400">No tasks proposed.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {(plan.tasks || []).map((t: any, i: number) => (
                          <label key={i} className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 transition hover:border-white/15">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 accent-azure-500"
                              checked={planSelected[`t${i}`] !== false}
                              onChange={(e) => setPlanSelected((prev) => ({ ...prev, [`t${i}`]: e.target.checked }))}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="text-[13px] font-medium text-mist-50">{t.title}</span>
                                <Badge tone={PRIORITY_TONE[t.priority] ?? 'neutral'}>{t.priority}</Badge>
                                {t.due_in_days != null ? <span className="text-[10.5px] text-mist-500">in {t.due_in_days}d</span> : null}
                              </span>
                              {t.description ? <span className="mt-0.5 block text-[12px] leading-relaxed text-mist-400">{t.description}</span> : null}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Milestones ({(plan.milestones || []).length})</p>
                    {(plan.milestones || []).length === 0 ? (
                      <p className="text-[12.5px] text-mist-400">No milestones proposed.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {(plan.milestones || []).map((m: any, i: number) => (
                          <label key={i} className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 transition hover:border-white/15">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 accent-azure-500"
                              checked={planSelected[`m${i}`] !== false}
                              onChange={(e) => setPlanSelected((prev) => ({ ...prev, [`m${i}`]: e.target.checked }))}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13px] font-medium text-mist-50">{m.title}</span>
                              <span className="mt-0.5 block text-[11px] text-mist-500">{m.due_in_days != null ? `Due in ${m.due_in_days} days` : 'No due date'}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
                  <Button variant="primary" icon={CheckCircle2} loading={acceptBusy} onClick={acceptPlan}>
                    Accept selected
                  </Button>
                  <Button variant="ghost" onClick={() => setPlan(null)} disabled={acceptBusy}>
                    Reject suggestion
                  </Button>
                  <p className="text-[11.5px] text-mist-500">Accepted items are created as normal tasks and milestones — edit or delete them later.</p>
                </div>
              </Card>
            ) : null}
          </div>
        ) : null}

        {/* DOCUMENTS */}
        {tab === 'docs' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12.5px] text-mist-400">Documents linked to this project are indexed for AI answers and cited as sources.</p>
              <Link href="/knowledge" className="btn btn-secondary btn-sm">
                <FileText size={14} /> Open Knowledge Center
              </Link>
            </div>
            {documents.length === 0 ? (
              <Card className="rounded-2xl">
                <div className="flex flex-col items-center px-4 py-10 text-center">
                  <FileText size={22} className="text-mist-500" />
                  <p className="mt-3 font-display text-[15px] font-semibold text-mist-100">No documents linked</p>
                  <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-mist-400">Upload a document in the Knowledge Center and choose this project in the “Link to project” field. It will then appear here and be available to the Brain in project context.</p>
                </div>
              </Card>
            ) : (
              <div className="space-y-1.5">
                {documents.map((d) => (
                  <Link key={d.id} href={`/knowledge?doc=${d.id}`} className="glass glass-hover flex items-center gap-3 rounded-xl px-4 py-3">
                    <FileText size={16} className="shrink-0 text-azure-200" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-mist-50">{d.name}</span>
                      <span className="mt-0.5 block text-[11px] text-mist-500">
                        {d.folder || 'General'} · {relativeTime(d.created_at)}
                      </span>
                    </span>
                    <Badge tone={toneForStatus(d.status)}>{d.status}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* COMMENTS */}
        {tab === 'comments' ? (
          <div className="space-y-4">
            {canWrite ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Textarea value={commentText} onChange={(e) => setCommentText(e.target.value)} rows={2} placeholder="Write a project update or decision…" maxLength={4000} className="flex-1" />
                <Button variant="primary" icon={Send} loading={commentBusy} disabled={!commentText.trim()} onClick={addComment}>
                  Post
                </Button>
              </div>
            ) : (
              <InfoNote>Your role is viewer — you can read comments but not post them.</InfoNote>
            )}
            {comments.length === 0 ? (
              <Card className="rounded-2xl">
                <div className="flex flex-col items-center px-4 py-10 text-center">
                  <MessageSquare size={22} className="text-mist-500" />
                  <p className="mt-3 font-display text-[15px] font-semibold text-mist-100">No comments yet</p>
                  <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-mist-400">Use comments for decisions, blockers and updates so the whole team — and the Brain — has the context.</p>
                </div>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {comments.map((c) => (
                  <div key={c.id} className="glass rounded-xl px-4 py-3">
                    <div className="flex items-center justify-between gap-2 text-[11.5px] text-mist-500">
                      <span className="font-medium text-mist-200">{c.author_name || c.user_name || c.actor_name || 'Team member'}</span>
                      <span>{relativeTime(c.created_at)}</span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-mist-100">{c.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* CUSTOMER FEEDBACK */}
        {tab === 'feedback' ? (
          <div className="space-y-4">
            {canWrite ? (
              <Card className="rounded-2xl">
                <h2 className="font-display text-[14.5px] font-semibold text-mist-50">Add customer feedback</h2>
                <p className="mt-0.5 text-[12px] leading-relaxed text-mist-400">
                  Record what a real customer said — from a call, interview, email or survey. Keep it short and exact; do not invent quotes.
                </p>
                <div className="mt-3.5 grid gap-3 sm:grid-cols-3">
                  <Field label="Customer">
                    <Input value={fbCustomer} onChange={(e) => setFbCustomer(e.target.value)} placeholder="Name or group" maxLength={160} />
                  </Field>
                  <Field label="Channel">
                    <Select value={fbChannel} onChange={(e) => setFbChannel(e.target.value)}>
                      <option value="note">Note</option>
                      <option value="email">Email</option>
                      <option value="call">Call</option>
                      <option value="interview">Interview</option>
                      <option value="survey">Survey</option>
                      <option value="other">Other</option>
                    </Select>
                  </Field>
                  <Field label="Rating" hint="Optional, 1 to 5">
                    <Select value={fbRating} onChange={(e) => setFbRating(e.target.value)}>
                      <option value="">No rating</option>
                      <option value="5">5 — Very positive</option>
                      <option value="4">4 — Positive</option>
                      <option value="3">3 — Neutral</option>
                      <option value="2">2 — Negative</option>
                      <option value="1">1 — Very negative</option>
                    </Select>
                  </Field>
                </div>
                <div className="mt-3">
                  <Field label="What did the customer say?">
                    <Textarea value={fbContent} onChange={(e) => setFbContent(e.target.value)} rows={3} placeholder="Quote or summary of the feedback…" maxLength={4000} />
                  </Field>
                </div>
                <div className="mt-3">
                  <Button variant="primary" icon={Plus} loading={fbBusy} disabled={!fbContent.trim()} onClick={addFeedback}>
                    Save feedback
                  </Button>
                </div>
              </Card>
            ) : (
              <InfoNote>Your role is viewer — you can read customer feedback but not add or delete it.</InfoNote>
            )}
            {feedbackApi.loading && !feedbackApi.data ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : feedback.length === 0 ? (
              <Card className="rounded-2xl">
                <div className="flex flex-col items-center px-4 py-10 text-center">
                  <Star size={22} className="text-mist-500" />
                  <p className="mt-3 font-display text-[15px] font-semibold text-mist-100">No customer feedback yet</p>
                  <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-mist-400">
                    Add what customers tell you about this project. Real feedback shows what to build next and what to fix first.
                  </p>
                </div>
              </Card>
            ) : (
              <div className="space-y-2.5">
                {feedback.map((f) => (
                  <div key={f.id} className="glass rounded-xl px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-mist-500">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-mist-200">{f.customer || 'Customer'}</span>
                        <Badge tone="neutral">{f.channel}</Badge>
                        {f.rating != null ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-px text-[11px] font-semibold text-amber-200">
                            <Star size={11} /> {f.rating}/5
                          </span>
                        ) : null}
                      </span>
                      <span className="flex items-center gap-2">
                        <span>{relativeTime(f.created_at)}</span>
                        {canWrite ? (
                          <button
                            type="button"
                            onClick={() => deleteFeedback(f.id)}
                            disabled={fbDeleting === f.id}
                            className="rounded p-1 text-mist-500 transition hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
                            aria-label="Delete feedback"
                            title="Delete feedback"
                          >
                            <Trash2 size={13} />
                          </button>
                        ) : null}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-mist-100">{f.content}</p>
                    {f.created_by_name ? <p className="mt-1.5 text-[10.5px] text-mist-500">Added by {f.created_by_name}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* ACTIVITY */}
        {tab === 'activity' ? (
          activity.length === 0 ? (
            <Card className="rounded-2xl">
              <div className="flex flex-col items-center px-4 py-10 text-center">
                <BrainCircuit size={22} className="text-mist-500" />
                <p className="mt-3 font-display text-[15px] font-semibold text-mist-100">No activity recorded yet</p>
                <p className="mt-1 max-w-md text-[12.5px] leading-relaxed text-mist-400">Task changes, plan acceptances, comments and agent work on this project appear here automatically.</p>
              </div>
            </Card>
          ) : (
            <div className="glass overflow-hidden rounded-2xl">
              {activity.map((a, i) => (
                <div key={a.id} className={clsx('flex items-start gap-3 px-4 py-3', i > 0 && 'border-t border-white/[0.05]')}>
                  <span className={clsx('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', a.actor_type === 'agent' ? 'bg-violet-400' : a.actor_type === 'ai' ? 'bg-azure-400' : 'bg-mist-500')} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] leading-relaxed text-mist-100">{a.summary || a.action}</p>
                    <p className="mt-0.5 text-[11px] text-mist-500">
                      {a.actor_name || a.actor_type} · {relativeTime(a.created_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>

      {/* Edit modal */}
      <EditProjectModal
        open={editOpen}
        project={project}
        members={members}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false);
          refresh();
        }}
      />

      {/* Delete modal */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete project"
        description="This permanently removes the project, its tasks, milestones and comments. Linked documents stay in the Knowledge Center."
        icon={Trash2}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant={deleteConfirm ? 'danger' : 'secondary'} icon={Trash2} loading={deleting} onClick={deleteProject}>
              {deleteConfirm ? 'Yes, delete permanently' : 'Delete project'}
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">
          You are about to delete <span className="font-medium text-mist-50">{project.name}</span>. This cannot be undone. To keep the project but hide it from active work, use Archive instead.
        </p>
      </Modal>

      <TaskModal
        open={taskModalOpen}
        task={editingTask}
        projects={allProjects.map((p) => ({ id: p.id, name: p.name }))}
        members={members.map((m) => ({ user_id: m.user_id, name: m.name }))}
        defaultProjectId={id}
        canWrite={canWrite}
        onClose={() => setTaskModalOpen(false)}
        onSaved={() => {
          setTaskModalOpen(false);
          refresh();
        }}
        onDeleted={() => {
          setTaskModalOpen(false);
          refresh();
        }}
      />
    </div>
  );
}

function EditProjectModal({ open, project, members, onClose, onSaved }: { open: boolean; project: any; members: any[]; onClose: () => void; onSaved: () => void }) {
  const { me } = useAuth();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');
  const [ownerId, setOwnerId] = useState('');
  const [budget, setBudget] = useState('');
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialized = useRef(false);
  useEffect(() => {
    if (open && project) {
      setName(project.name || '');
      setDescription(project.description || '');
      setStatus(project.status || 'active');
      setOwnerId(project.owner_id || '');
      setBudget(project.budget != null ? String(project.budget) : '');
      setStartDate(project.start_date || '');
      setTargetDate(project.target_date || '');
      setError(null);
      initialized.current = true;
    }
  }, [open, project]);

  async function save() {
    if (busy) return;
    setError(null);
    if (name.trim().length < 1) return setError('Give the project a name.');
    setBusy(true);
    try {
      await api(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: {
          name: name.trim(),
          description,
          status,
          owner_id: ownerId || null,
          budget: budget.trim() === '' ? null : Number(budget),
          start_date: startDate || null,
          target_date: targetDate || null,
        },
      });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit project"
      icon={Pencil}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={CheckCircle2} loading={busy} onClick={save}>
            Save changes
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <Field label="Project name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} />
        </Field>
        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={8000} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </Select>
          </Field>
          <Field label="Owner">
            <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`Budget (${me.workspace.currency})`}>
            <Input type="number" min="0" step="0.01" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Not set" />
          </Field>
          <Field label="Start date">
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="Target date">
            <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
