'use client';

import Link from 'next/link';
import { AlertTriangle, CalendarDays, CheckCircle2, FolderKanban, Lightbulb, ListTodo, Settings2, UserPlus, Users, UsersRound } from 'lucide-react';
import clsx from 'clsx';
import { formatDate, initials, useApi } from '@/lib/client';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { HBarChart } from '@/components/charts';

const ROLE_TONE: Record<string, 'violet' | 'blue' | 'green' | 'neutral'> = { owner: 'violet', admin: 'blue', editor: 'green', viewer: 'neutral' };

export default function TeamsPage() {
  const { me } = useAuth();
  const membersApi = useApi<{ members: any[]; workspace_kind: string }>('/api/members');
  const members: any[] = membersApi.data?.members ?? [];
  const kind = membersApi.data?.workspace_kind ?? me.workspace.kind;
  const isTeam = kind === 'team';

  const totals = members.reduce(
    (acc, m) => {
      acc.open += m.open_tasks ?? 0;
      acc.overdue += m.overdue_tasks ?? 0;
      acc.projects += m.projects_owned ?? 0;
      acc.ideas += m.ideas_owned ?? 0;
      return acc;
    },
    { open: 0, overdue: 0, projects: 0, ideas: 0 }
  );

  const workload = [...members]
    .map((m) => ({ label: m.name || m.email, value: (m.open_tasks ?? 0) + (m.overdue_tasks ?? 0), sub: `${m.overdue_tasks ?? 0} overdue`, tone: (m.overdue_tasks ?? 0) > 0 ? ('amber' as const) : ('azure' as const) }))
    .sort((a, b) => b.value - a.value);

  return (
    <div>
      <PageHeader
        eyebrow="Execution"
        title="Teams"
        description="Who is in this workspace, what they own, and how work is distributed. Roles and invitations are managed in Permissions."
        actions={
          <Link href={isTeam ? '/settings/permissions' : '/settings/workspace'} className="btn btn-secondary btn-sm">
            {isTeam ? <UserPlus size={14} /> : <Settings2 size={14} />}
            {isTeam ? 'Invite & roles' : 'Workspace settings'}
          </Link>
        }
      />

      {!isTeam ? (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-azure-400/20 bg-azure-500/[0.05] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <UsersRound size={16} className="mt-0.5 shrink-0 text-azure-300" />
            <div>
              <p className="text-[13px] font-medium text-mist-100">This is a personal workspace</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-mist-400">
                Personal workspaces are private to you. To collaborate, invite team members and share projects, ideas and documents, switch this workspace to a team workspace in Workspace Settings.
              </p>
            </div>
          </div>
          <Link href="/settings/workspace" className="btn btn-primary btn-sm shrink-0">
            Open Workspace Settings
          </Link>
        </div>
      ) : null}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Members', value: members.length, icon: Users },
          { label: 'Open tasks', value: totals.open, icon: ListTodo },
          { label: 'Overdue tasks', value: totals.overdue, icon: AlertTriangle, alert: totals.overdue > 0 },
          { label: 'Projects owned', value: totals.projects, icon: FolderKanban },
        ].map((s) => (
          <div key={s.label} className="glass-subtle rounded-xl px-4 py-3">
            <p className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.12em] text-mist-500">
              <s.icon size={11} /> {s.label}
            </p>
            <p className={clsx('mt-1 font-display text-[20px] font-semibold tabular-nums', s.alert ? 'text-amber-300' : 'text-mist-50')}>{s.value}</p>
          </div>
        ))}
      </div>

      {membersApi.error && !membersApi.data ? (
        <ErrorState message={membersApi.error} onRetry={membersApi.refresh} />
      ) : membersApi.loading && !membersApi.data ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-2.5">
            {members.length === 0 ? (
              <Card className="rounded-3xl">
                <EmptyState icon={Users} title="No members found" description="Something went wrong loading workspace members. Try refreshing." />
              </Card>
            ) : (
              members.map((m) => {
                const isMe = m.user_id === me.user.id;
                const overdue = (m.overdue_tasks ?? 0) > 0;
                return (
                  <div key={m.user_id} className="glass flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span
                        className={clsx(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-[12.5px] font-semibold tracking-wide',
                          isMe ? 'border-azure-400/40 bg-azure-500/15 text-azure-100' : 'border-white/10 bg-white/[0.05] text-mist-200'
                        )}
                      >
                        {initials(m.name || m.email)}
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-mist-50">
                          <span className="truncate">{m.name || m.email}</span>
                          {isMe ? <span className="rounded-full border border-azure-400/30 bg-azure-500/10 px-1.5 py-px text-[10px] font-medium text-azure-200">You</span> : null}
                          <Badge tone={ROLE_TONE[m.role] ?? 'neutral'}>{m.role}</Badge>
                        </p>
                        <p className="mt-0.5 truncate text-[11.5px] text-mist-500">{m.email}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-mist-400 sm:justify-end">
                      <span className="inline-flex items-center gap-1.5" title="Open tasks (including overdue)">
                        <ListTodo size={12} className="text-mist-500" /> {m.open_tasks ?? 0} open
                      </span>
                      <span className={clsx('inline-flex items-center gap-1.5', overdue && 'text-amber-300')} title="Overdue tasks">
                        <AlertTriangle size={12} className={overdue ? '' : 'text-mist-500'} /> {m.overdue_tasks ?? 0} overdue
                      </span>
                      <span className="inline-flex items-center gap-1.5" title="Projects owned">
                        <FolderKanban size={12} className="text-mist-500" /> {m.projects_owned ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1.5" title="Ideas owned">
                        <Lightbulb size={12} className="text-mist-500" /> {m.ideas_owned ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-mist-500" title="Joined">
                        <CalendarDays size={12} /> {formatDate(m.joined_at, { timeZone: me.workspace.timezone, short: true })}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
            <p className="px-1 pt-1 text-[11.5px] leading-relaxed text-mist-500">
              Assign tasks to members from <Link href="/tasks" className="text-azure-300 hover:text-azure-200">Tasks</Link> or a project page. Role changes and invitations are in{' '}
              <Link href="/settings/permissions" className="text-azure-300 hover:text-azure-200">Settings → Permissions</Link>.
            </p>
          </div>

          <div className="space-y-5">
            <Card className="rounded-2xl">
              <h2 className="font-display text-[14px] font-semibold text-mist-50">Workload by open tasks</h2>
              <p className="mt-0.5 text-[11.5px] text-mist-500">Open tasks per member, including overdue.</p>
              <HBarChart className="mt-3.5" data={workload} emptyLabel="No open tasks assigned yet" />
            </Card>
            <Card className="rounded-2xl">
              <h2 className="font-display text-[14px] font-semibold text-mist-50">How access works</h2>
              <ul className="mt-3 space-y-2.5 text-[12px] leading-relaxed text-mist-400">
                <li className="flex gap-2">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-400" />
                  <span>
                    <span className="font-medium text-mist-200">Private items stay private.</span> Private ideas, memories and documents are visible only to their owner — never to teammates or the AI on their behalf.
                  </span>
                </li>
                <li className="flex gap-2">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-400" />
                  <span>
                    <span className="font-medium text-mist-200">Viewers can read, editors can build.</span> Editors create and change workspace content; viewers have read-only access.
                  </span>
                </li>
                <li className="flex gap-2">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-400" />
                  <span>
                    <span className="font-medium text-mist-200">Admins manage the system.</span> Admins handle members, AI connections, integrations, approvals and agent controls.
                  </span>
                </li>
              </ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
