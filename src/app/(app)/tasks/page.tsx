'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarDays, CheckCircle2, Circle, ListTodo, Plus, Search, User, X } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, todayIso, useApi } from '@/lib/client';
import { PRIORITIES, TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from '@/lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, InfoNote, Input, PageHeader, Select, Skeleton, Switch, toneForStatus, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { TaskModal, type TaskLike } from '@/components/TaskModal';

const PRIORITY_TONE: Record<string, 'neutral' | 'blue' | 'amber' | 'red'> = { low: 'neutral', medium: 'blue', high: 'amber', urgent: 'red' };

export default function TasksPage() {
  const router = useRouter();
  const { me, canWrite } = useAuth();
  const { success, error: toastError } = useToast();
  const [status, setStatus] = useState<string>('all');
  const [project, setProject] = useState('all');
  const [assignee, setAssignee] = useState('all');
  const [q, setQ] = useState('');
  const [includeDone, setIncludeDone] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskLike | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const query = `?include_done=${includeDone ? '1' : '0'}${project !== 'all' ? `&project_id=${project}` : ''}${assignee !== 'all' ? `&assignee_id=${assignee}` : ''}${status !== 'all' ? `&status=${status}` : ''}`;
  const tasksApi = useApi<{ tasks: any[] }>(`/api/tasks${query}`);
  const projectsApi = useApi<{ projects: any[] }>('/api/projects');
  const membersApi = useApi<{ members: any[] }>('/api/members');
  const tasks: any[] = tasksApi.data?.tasks ?? [];
  const projects: any[] = projectsApi.data?.projects ?? [];
  const members: any[] = membersApi.data?.members ?? [];

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return term ? tasks.filter((t) => t.title?.toLowerCase().includes(term) || t.description?.toLowerCase().includes(term)) : tasks;
  }, [tasks, q]);

  const grouped = useMemo(() => {
    const map: Record<string, any[]> = { todo: [], in_progress: [], blocked: [], done: [] };
    for (const t of filtered) (map[t.status] ?? (map[t.status] = [])).push(t);
    return map;
  }, [filtered]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: filtered.length, todo: 0, in_progress: 0, blocked: 0, done: 0 };
    for (const t of filtered) c[t.status] = (c[t.status] ?? 0) + 1;
    return c;
  }, [filtered]);

  const today = todayIso();

  async function toggleDone(task: any) {
    if (!canWrite || busyId) return;
    setBusyId(task.id);
    const next = task.status === 'done' ? 'todo' : 'done';
    try {
      await api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { status: next } });
      if (next === 'done') success('Task completed', task.title);
      tasksApi.refresh();
    } catch (err) {
      toastError('Could not update task', errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  function openEdit(task: any) {
    setEditing({ ...task, description: task.description || '' });
    setModalOpen(true);
  }

  const hasProjects = projects.length > 0;

  return (
    <div>
      <PageHeader
        eyebrow="Execution"
        title="Tasks"
        description="Every open task across your projects in one place, ordered by priority and due date."
        actions={
          canWrite ? (
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              disabled={!hasProjects}
              title={hasProjects ? undefined : 'Create a project first'}
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              New task
            </Button>
          ) : null
        }
      />

      {!projectsApi.loading && !hasProjects ? (
        <div className="mb-5">
          <InfoNote tone="amber">
            Tasks belong to projects. <Link href="/projects?new=1" className="font-medium underline">Create a project</Link> first, then add tasks here or on the project page.
          </InfoNote>
        </div>
      ) : null}

      {/* Filters */}
      <div className="mb-5 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', ...TASK_STATUSES] as string[]).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition',
                status === s ? 'border-azure-400/45 bg-azure-500/15 text-azure-100' : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
              )}
            >
              {s === 'all' ? 'All tasks' : TASK_STATUS_LABELS[s as TaskStatus]}
              <span className={clsx('tabular-nums', status === s ? 'text-azure-200/80' : 'text-mist-600')}>{counts[s] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-500" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks…" className="pl-9" />
          </div>
          <Select value={project} onChange={(e) => setProject(e.target.value)} className="sm:w-[190px]">
            <option value="all">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="sm:w-[180px]">
            <option value="all">Anyone</option>
            {members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.name}
              </option>
            ))}
          </Select>
          <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-[9px] text-[12px] text-mist-300">
            <Switch checked={includeDone} onChange={setIncludeDone} size="sm" label="Include completed tasks" />
            Completed
          </label>
        </div>
      </div>

      {tasksApi.error && !tasksApi.data ? (
        <ErrorState message={tasksApi.error} onRetry={tasksApi.refresh} />
      ) : tasksApi.loading && !tasksApi.data ? (
        <div className="space-y-2">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      ) : tasks.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={ListTodo}
            title="No tasks here"
            description={
              projects.length === 0
                ? 'Create a project first. Then add tasks manually, or let the Project Agent or the AI planner propose a plan you can accept.'
                : 'Add a task, or clear the filters to see tasks in other projects and statuses.'
            }
            action={
              hasProjects && canWrite ? (
                <Button
                  variant="primary"
                  size="sm"
                  icon={Plus}
                  onClick={() => {
                    setEditing(null);
                    setModalOpen(true);
                  }}
                >
                  Add a task
                </Button>
              ) : !hasProjects ? (
                <Link href="/projects?new=1" className="btn btn-primary btn-sm">
                  Create a project
                </Link>
              ) : undefined
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState compact icon={Search} title="No tasks match your search" description="Try a different search term." action={<Button variant="secondary" size="sm" onClick={() => setQ('')}>Clear search</Button>} />
        </Card>
      ) : (
        <div className="space-y-6">
          {TASK_STATUSES.map((s) => {
            const rows = grouped[s] ?? [];
            if (status !== 'all' && status !== s) return null;
            if (rows.length === 0) return null;
            return (
              <div key={s}>
                <div className="mb-2 flex items-center gap-2">
                  <span className={clsx('h-2 w-2 rounded-full', s === 'todo' ? 'bg-mist-400' : s === 'in_progress' ? 'bg-azure-400' : s === 'blocked' ? 'bg-amber-400' : 'bg-emerald-400')} />
                  <h2 className="font-display text-[13.5px] font-semibold text-mist-100">{TASK_STATUS_LABELS[s]}</h2>
                  <span className="text-[11px] text-mist-500">{rows.length}</span>
                </div>
                <div className="space-y-1.5">
                  {rows.map((t) => {
                    const overdue = t.status !== 'done' && t.due_date && t.due_date < today;
                    return (
                      <div key={t.id} className="glass glass-hover flex items-center gap-3 rounded-xl px-3 py-2.5 sm:px-4">
                        <button
                          onClick={() => toggleDone(t)}
                          disabled={!canWrite || busyId === t.id}
                          className={clsx('shrink-0 rounded-full transition disabled:opacity-50', t.status === 'done' ? 'text-emerald-400 hover:text-emerald-300' : 'text-mist-500 hover:text-azure-300')}
                          aria-label={t.status === 'done' ? 'Mark as not done' : 'Mark as done'}
                          title={t.status === 'done' ? 'Mark as not done' : 'Mark as done'}
                        >
                          {t.status === 'done' ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                        </button>
                        <button onClick={() => openEdit(t)} className="min-w-0 flex-1 text-left">
                          <p className={clsx('truncate text-[13.5px] font-medium', t.status === 'done' ? 'text-mist-400 line-through' : 'text-mist-50')}>{t.title}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-mist-500">
                            <Link href={`/projects/${t.project_id}`} onClick={(e) => e.stopPropagation()} className="truncate text-mist-400 hover:text-azure-200">
                              {t.project_name}
                            </Link>
                            {t.assignee_name ? (
                              <span className="inline-flex items-center gap-1">
                                <User size={10} /> {t.assignee_name}
                              </span>
                            ) : null}
                            {t.due_date ? (
                              <span className={clsx('inline-flex items-center gap-1', overdue && 'text-amber-300')}>
                                <CalendarDays size={10} /> {formatDate(t.due_date, { timeZone: me.workspace.timezone })}
                                {overdue ? ' · overdue' : ''}
                              </span>
                            ) : null}
                          </p>
                        </button>
                        <Badge tone={PRIORITY_TONE[t.priority] ?? 'neutral'}>{t.priority}</Badge>
                        <Badge tone={toneForStatus(t.status)} className="hidden sm:inline-flex">
                          {TASK_STATUS_LABELS[t.status as TaskStatus] ?? t.status}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TaskModal
        open={modalOpen}
        task={editing}
        projects={projects.map((p) => ({ id: p.id, name: p.name }))}
        members={members.map((m) => ({ user_id: m.user_id, name: m.name }))}
        defaultProjectId={project !== 'all' ? project : undefined}
        canWrite={canWrite}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          setModalOpen(false);
          tasksApi.refresh();
        }}
        onDeleted={() => {
          setModalOpen(false);
          tasksApi.refresh();
        }}
      />
    </div>
  );
}
