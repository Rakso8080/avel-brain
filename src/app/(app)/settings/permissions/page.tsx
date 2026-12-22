'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, Clock, Copy, Crown, Link2, Lock, Mail, RefreshCw, Send, Shield, Trash2, UserMinus, UserPlus, Users } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, initials, relativeTime, useApi } from '@/lib/client';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Select, Skeleton, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

const ROLES = [
  { key: 'owner', name: 'Owner', description: 'Full control. The only role that can delete the workspace or change administrators.', icon: Crown, cls: 'border-violet-400/25 bg-violet-500/[0.07] text-violet-200' },
  { key: 'admin', name: 'Administrator', description: 'Manages members, AI connections, integrations, approvals and agent controls. Can edit all workspace content.', icon: Shield, cls: 'border-azure-400/25 bg-azure-500/[0.07] text-azure-200' },
  { key: 'editor', name: 'Editor', description: 'Creates and edits ideas, projects, tasks, documents, simulations and runs agents. Cannot manage the workspace or invite people.', icon: Check, cls: 'border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200' },
  { key: 'viewer', name: 'Viewer', description: 'Read-only access to shared workspace content. Cannot change anything or run agents.', icon: Lock, cls: 'border-white/10 bg-white/[0.03] text-mist-300' },
];

const ROLE_TONE: Record<string, 'violet' | 'blue' | 'green' | 'neutral'> = { owner: 'violet', admin: 'blue', editor: 'green', viewer: 'neutral' };

export default function PermissionsPage() {
  const { me, canManage, refresh: refreshAuth } = useAuth();
  const { success, error: toastError, info } = useToast();
  const membersApi = useApi<{ members: any[]; workspace_kind: string }>('/api/members');
  const invitesApi = useApi<{ invites: any[] }>(canManage ? '/api/invites' : null);
  const [roleBusy, setRoleBusy] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<any | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer' | 'admin'>('editor');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ url: string; email: string; emailed: boolean; email_error: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<any | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const members: any[] = membersApi.data?.members ?? [];
  const invites: any[] = invitesApi.data?.invites ?? [];
  const kind = membersApi.data?.workspace_kind ?? me.workspace.kind;
  const isOwner = me.role === 'owner';

  const sorted = useMemo(() => {
    const rank: Record<string, number> = { owner: 0, admin: 1, editor: 2, viewer: 3 };
    return [...members].sort((a, b) => (rank[a.role] ?? 9) - (rank[b.role] ?? 9) || String(a.name || '').localeCompare(String(b.name || '')));
  }, [members]);

  useEffect(() => {
    if (created) {
      setCopied(false);
      const t = window.setTimeout(() => setCopied(false), 2500);
      return () => window.clearTimeout(t);
    }
  }, [created]);

  async function changeRole(member: any, role: string) {
    if (roleBusy || !canManage) return;
    setRoleBusy(member.user_id);
    try {
      await api(`/api/members/${member.user_id}`, { method: 'PATCH', body: { role } });
      success('Role updated', `${member.name} is now ${role}.`);
      membersApi.refresh();
      await refreshAuth();
    } catch (err) {
      toastError('Could not change role', errorMessage(err));
      membersApi.refresh();
    } finally {
      setRoleBusy(null);
    }
  }

  async function removeMember() {
    if (!removeTarget || removeBusy) return;
    setRemoveBusy(true);
    try {
      const res = await api<{ left: boolean }>(`/api/members/${removeTarget.user_id}`, { method: 'DELETE' });
      const wasSelf = removeTarget.user_id === me.user.id;
      setRemoveTarget(null);
      if (res.left || wasSelf) {
        window.location.assign('/');
        return;
      }
      success('Member removed', `${removeTarget.name} no longer has access to this workspace.`);
      membersApi.refresh();
    } catch (err) {
      toastError('Could not remove member', errorMessage(err));
    } finally {
      setRemoveBusy(false);
    }
  }

  async function createInvite() {
    if (inviteBusy || !canManage) return;
    setInviteError(null);
    const em = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(em)) {
      setInviteError('Enter a valid email address.');
      return;
    }
    setInviteBusy(true);
    try {
      const res = await api<{ invite: any; invite_url: string; emailed: boolean; email_error: string | null }>('/api/invites', { body: { email: em, role: inviteRole } });
      setCreated({ url: res.invite_url, email: em, emailed: res.emailed, email_error: res.email_error });
      setEmail('');
      invitesApi.refresh();
      if (res.emailed) success('Invitation sent', `An email with the invite link was sent to ${em}.`);
      else info('Invitation created', 'Copy the invite link below and send it to the person yourself. The link is valid for 7 days.');
    } catch (err) {
      setInviteError(errorMessage(err));
    } finally {
      setInviteBusy(false);
    }
  }

  async function copyInvite() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
      success('Invite link copied');
    } catch {
      toastError('Could not copy automatically', 'Select the link and copy it manually.');
    }
  }

  async function revokeInvite() {
    if (!revokeTarget || revokeBusy) return;
    setRevokeBusy(true);
    try {
      await api(`/api/invites/${revokeTarget.id}`, { method: 'DELETE' });
      success('Invitation revoked', `The invite link for ${revokeTarget.email} no longer works.`);
      setRevokeTarget(null);
      invitesApi.refresh();
    } catch (err) {
      toastError('Could not revoke invitation', errorMessage(err));
    } finally {
      setRevokeBusy(false);
    }
  }

  if (membersApi.error && !membersApi.data) {
    return (
      <div>
        <PageHeader eyebrow="Settings" title="Permissions" />
        <ErrorState message={membersApi.error} onRetry={() => membersApi.refresh()} />
      </div>
    );
  }

  const tz = me.workspace.timezone;

  return (
    <div>
      <PageHeader
        eyebrow="Settings"
        title="Permissions"
        description="Control who can access this workspace and what they can do. Private items stay visible only to their owner — for people and for the AI alike."
        actions={
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => { membersApi.refresh(); if (canManage) invitesApi.refresh(); }}>
            Refresh
          </Button>
        }
      />

      {/* Role reference */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ROLES.map((r) => (
          <div key={r.key} className="glass-subtle rounded-2xl p-4">
            <div className="flex items-center gap-2">
              <span className={clsx('flex h-8 w-8 items-center justify-center rounded-lg border', r.cls)}>
                <r.icon size={15} />
              </span>
              <h3 className="font-display text-[13.5px] font-semibold text-mist-50">{r.name}</h3>
              {me.role === r.key ? <Badge tone="neutral" className="ml-auto">You</Badge> : null}
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-mist-400">{r.description}</p>
          </div>
        ))}
      </div>

      {/* Members */}
      <section className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">Members</h2>
          <span className="text-[11.5px] text-mist-500">{members.length} member{members.length === 1 ? '' : 's'} · {kind} workspace</span>
        </div>

        {!canManage ? (
          <div className="mb-3">
            <InfoNote icon={Lock}>You can see who is in the workspace. Only owners and administrators can change roles or invite people.</InfoNote>
          </div>
        ) : null}

        {membersApi.loading && !membersApi.data ? (
          <div className="space-y-2">
            <Skeleton className="h-16 rounded-2xl" />
            <Skeleton className="h-16 rounded-2xl" />
          </div>
        ) : (
          <div className="space-y-2">
            {sorted.map((m) => {
              const self = m.user_id === me.user.id;
              const locked = m.role === 'owner' || !canManage || roleBusy === m.user_id;
              const canTouchAdmin = isOwner;
              return (
                <div key={m.user_id} className="glass flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-[12.5px] font-semibold', self ? 'border-azure-400/40 bg-azure-500/15 text-azure-100' : 'border-white/10 bg-white/[0.05] text-mist-200')}>
                      {initials(m.name || m.email)}
                    </span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-mist-50">
                        <span className="truncate">{m.name || m.email}</span>
                        {self ? <span className="rounded-full border border-azure-400/30 bg-azure-500/10 px-1.5 py-px text-[10px] font-medium text-azure-200">You</span> : null}
                        {m.role === 'owner' ? <Badge tone="violet">Owner</Badge> : null}
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] text-mist-500">{m.email} · joined {formatDate(m.joined_at, { timeZone: tz, short: true })}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {canManage && m.role !== 'owner' ? (
                      <>
                        <Select
                          value={m.role}
                          disabled={locked || (m.role === 'admin' && !canTouchAdmin)}
                          onChange={(e) => changeRole(m, e.target.value)}
                          className="w-[140px] !py-1.5 text-[12.5px]"
                          aria-label={`Role for ${m.name}`}
                          title={m.role === 'admin' && !canTouchAdmin ? 'Only the workspace owner can change administrators.' : undefined}
                        >
                          <option value="viewer">Viewer</option>
                          <option value="editor">Editor</option>
                          <option value="admin">Administrator</option>
                        </Select>
                        <Button variant="ghost" size="sm" icon={self ? UserMinus : Trash2} onClick={() => setRemoveTarget(m)} className={clsx('text-rose-300', self && 'text-mist-300 hover:text-mist-50')}>
                          {self ? 'Leave' : 'Remove'}
                        </Button>
                      </>
                    ) : (
                      <Badge tone={ROLE_TONE[m.role] ?? 'neutral'}>{m.role}</Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-2.5 text-[11.5px] leading-relaxed text-mist-500">
          Removing a member immediately ends their access. Their shared ideas, projects and documents stay in the workspace; their private items become inaccessible to others.
        </p>
      </section>

      {/* Invites */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">Invitations</h2>
          {canManage && kind === 'team' ? <span className="text-[11.5px] text-mist-500">{invites.length} invite{invites.length === 1 ? '' : 's'}</span> : null}
        </div>

        {!canManage ? null : kind !== 'team' ? (
          <Card className="rounded-2xl">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-azure-400/25 bg-azure-500/10 text-azure-200">
                  <Users size={18} />
                </span>
                <div>
                  <p className="text-[13.5px] font-medium text-mist-100">This is a personal workspace</p>
                  <p className="mt-0.5 max-w-xl text-[12.5px] leading-relaxed text-mist-400">
                    Personal workspaces are private to one person. To invite team members and collaborate, change the workspace type to “Team” in Workspace Settings. Your existing content is kept.
                  </p>
                </div>
              </div>
              <Link href="/settings/workspace" className="btn btn-primary btn-sm shrink-0">
                Open Workspace Settings
              </Link>
            </div>
          </Card>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
            <Card className="rounded-2xl">
              <h3 className="font-display text-[14px] font-semibold text-mist-50">Invite a team member</h3>
              <p className="mt-0.5 text-[12px] leading-relaxed text-mist-400">We create a secure invite link valid for 7 days. If SMTP email is connected, the invitation is also emailed automatically.</p>
              <div className="mt-3.5 space-y-3">
                {inviteError ? <InfoNote tone="red">{inviteError}</InfoNote> : null}
                <Field label="Email address">
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="person@company.com" onKeyDown={(e) => { if (e.key === 'Enter') void createInvite(); }} disabled={inviteBusy} />
                </Field>
                <Field label="Role">
                  <Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as any)} disabled={inviteBusy}>
                    <option value="editor">Editor — can create and edit content</option>
                    <option value="viewer">Viewer — read-only access</option>
                    {isOwner ? <option value="admin">Administrator — can manage the workspace</option> : null}
                  </Select>
                </Field>
                <Button variant="primary" icon={Send} loading={inviteBusy} onClick={createInvite} className="w-full">
                  Create invitation
                </Button>
                {!isOwner ? <p className="text-[11px] text-mist-500">Only the workspace owner can invite administrators.</p> : null}
              </div>

              {created ? (
                <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.05] p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[12.5px] font-medium text-emerald-100">
                      Invitation for {created.email}
                    </p>
                    <button onClick={() => setCreated(null)} className="text-[11px] text-mist-400 hover:text-mist-100">
                      Dismiss
                    </button>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-mist-300">
                    {created.emailed ? 'The invitation email was sent. You can also share this link directly:' : 'Automatic email is not available, so share this link with them yourself:'}
                  </p>
                  {created.email_error ? <p className="mt-1 text-[11.5px] leading-relaxed text-amber-200">Email could not be sent: {created.email_error}</p> : null}
                  <div className="mt-2.5 flex items-center gap-2">
                    <input readOnly value={created.url} className="input-base min-w-0 flex-1 font-mono !text-[11px] text-mist-200" onFocus={(e) => e.target.select()} aria-label="Invite link" />
                    <Button variant="secondary" size="sm" icon={copied ? Check : Copy} onClick={copyInvite}>
                      {copied ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                  <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-amber-200/80">
                    <AlertTriangle size={11} className="mt-0.5 shrink-0" /> This link is shown only once. If you lose it, revoke the invite and create a new one.
                  </p>
                </div>
              ) : null}
            </Card>

            <Card className="rounded-2xl" padded={false}>
              <div className="border-b border-white/[0.06] px-4 py-3.5">
                <h3 className="font-display text-[14px] font-semibold text-mist-50">Sent invitations</h3>
              </div>
              {invitesApi.loading && !invitesApi.data ? (
                <div className="space-y-2 p-4">
                  <Skeleton className="h-12 rounded-xl" />
                  <Skeleton className="h-12 rounded-xl" />
                </div>
              ) : invitesApi.error && !invitesApi.data ? (
                <div className="p-4">
                  <InfoNote tone="red">{invitesApi.error}</InfoNote>
                </div>
              ) : invites.length === 0 ? (
                <EmptyState compact icon={Mail} title="No invitations yet" description="Create an invitation to add someone to this team workspace." />
              ) : (
                <div>
                  {invites.map((inv, i) => {
                    const expired = !inv.accepted_at && new Date(inv.expires_at).getTime() < Date.now();
                    const status = inv.accepted_at ? 'accepted' : expired ? 'expired' : 'pending';
                    return (
                      <div key={inv.id} className={clsx('flex flex-wrap items-center gap-3 px-4 py-3', i > 0 && 'border-t border-white/[0.05]')}>
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-mist-400">
                          {status === 'pending' ? <Clock size={14} className="text-amber-300" /> : <Mail size={14} />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium text-mist-100">{inv.email}</p>
                          <p className="mt-0.5 text-[11px] text-mist-500">
                            {inv.role} · invited {inv.invited_by_name ? `by ${inv.invited_by_name} ` : ''}{relativeTime(inv.created_at)} ·{' '}
                            {inv.accepted_at ? `accepted ${relativeTime(inv.accepted_at)}` : expired ? `expired ${relativeTime(inv.expires_at)}` : `expires ${formatDate(inv.expires_at, { timeZone: tz, short: true })}`}
                          </p>
                        </div>
                        <Badge tone={status === 'accepted' ? 'green' : status === 'expired' ? 'neutral' : 'amber'} dot>
                          {status}
                        </Badge>
                        {status === 'pending' ? (
                          <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setRevokeTarget(inv)} className="text-rose-300">
                            Revoke
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        )}
      </section>

      {/* Remove member modal */}
      <Modal
        open={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        title={removeTarget?.user_id === me.user.id ? 'Leave this workspace?' : 'Remove member'}
        description={removeTarget?.user_id === me.user.id ? 'You will lose access to this workspace immediately.' : 'This person will lose access to this workspace immediately.'}
        icon={UserMinus}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoveTarget(null)} disabled={removeBusy}>
              Cancel
            </Button>
            <Button variant="danger" icon={UserMinus} loading={removeBusy} onClick={removeMember}>
              {removeTarget?.user_id === me.user.id ? 'Leave workspace' : 'Remove member'}
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">
          {removeTarget?.user_id === me.user.id ? (
            <>Leave <span className="font-medium text-mist-50">{me.workspace.name}</span>? Shared content stays in the workspace. Your private items stay stored but you will no longer see them.</>
          ) : (
            <>
              Remove <span className="font-medium text-mist-50">{removeTarget?.name || removeTarget?.email}</span> from <span className="font-medium text-mist-50">{me.workspace.name}</span>? Their shared work stays in the workspace; their private items are no longer accessible to anyone else.
            </>
          )}
        </p>
      </Modal>

      {/* Revoke invite modal */}
      <Modal
        open={!!revokeTarget}
        onClose={() => setRevokeTarget(null)}
        title="Revoke invitation"
        icon={Link2}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRevokeTarget(null)} disabled={revokeBusy}>
              Cancel
            </Button>
            <Button variant="danger" icon={Trash2} loading={revokeBusy} onClick={revokeInvite}>
              Revoke invite
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">
          Revoke the invitation for <span className="font-medium text-mist-50">{revokeTarget?.email}</span>? The invite link stops working immediately. You can send a new invitation afterwards.
        </p>
      </Modal>
    </div>
  );
}
