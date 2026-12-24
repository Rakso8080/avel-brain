'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Building2, Check, Clock, Download, Globe, Info, Lock, Save, Trash2, User, Users } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage } from '@/lib/client';
import { CURRENCIES, LANGUAGES } from '@/lib/types';
import { Button, Card, Field, InfoNote, Input, Modal, PageHeader, Select, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { DataTools } from '@/components/workspace/DataTools';

function timezoneList(current: string): string[] {
  let list: string[] = [];
  try {
    const sv = (Intl as any).supportedValuesOf?.('timeZone');
    if (Array.isArray(sv)) list = sv;
  } catch {
    list = [];
  }
  if (list.length === 0) {
    list = ['UTC', 'Europe/Oslo', 'Europe/Stockholm', 'Europe/Copenhagen', 'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'Europe/Madrid', 'Europe/Amsterdam', 'Europe/Warsaw', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Toronto', 'America/Sao_Paulo', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Asia/Shanghai', 'Australia/Sydney', 'Pacific/Auckland'];
  }
  if (current && !list.includes(current)) list = [current, ...list];
  return list;
}

export default function WorkspaceSettingsPage() {
  const router = useRouter();
  const { me, canManage, canWrite, refresh } = useAuth();
  const { success, error: toastError } = useToast();
  const [name, setName] = useState(me.workspace.name);
  const [kind, setKind] = useState(me.workspace.kind);
  const [language, setLanguage] = useState(me.workspace.language);
  const [timezone, setTimezone] = useState(me.workspace.timezone);
  const [currency, setCurrency] = useState(me.workspace.currency);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Re-sync form when the active workspace changes (e.g. switched in the sidebar).
  useEffect(() => {
    setName(me.workspace.name);
    setKind(me.workspace.kind);
    setLanguage(me.workspace.language);
    setTimezone(me.workspace.timezone);
    setCurrency(me.workspace.currency);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.workspace.id]);

  const zones = useMemo(() => timezoneList(timezone), [timezone]);

  const dirty = name !== me.workspace.name || kind !== me.workspace.kind || language !== me.workspace.language || timezone !== me.workspace.timezone || currency !== me.workspace.currency;

  async function save() {
    if (busy || !canManage) return;
    setError(null);
    if (name.trim().length < 1) {
      setError('The workspace needs a name.');
      return;
    }
    if (!zones.includes(timezone)) {
      setError('Pick a valid timezone from the list.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/workspace', {
        method: 'PATCH',
        body: { name: name.trim(), kind, language, timezone, currency },
      });
      await refresh();
      success('Workspace settings saved', 'Names, dates and AI reply language now follow these settings.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function deleteWorkspace() {
    if (deleteBusy) return;
    if (deleteConfirm.trim() !== me.workspace.name) {
      setDeleteError('Type the workspace name exactly to confirm.');
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const res = await api<{ deleted: boolean; account_deleted: boolean }>('/api/workspace', { method: 'DELETE', body: { confirm: deleteConfirm.trim() } });
      if (res.account_deleted) {
        window.location.assign('/login');
      } else {
        window.location.assign('/command');
      }
    } catch (err) {
      setDeleteError(errorMessage(err));
      setDeleteBusy(false);
    }
  }

  const isOwner = me.role === 'owner';

  return (
    <div>
      <PageHeader
        eyebrow="Settings"
        title="Workspace Settings"
        description="General settings for this workspace: name, type, language, timezone and currency. These drive date, number and money formatting and the language the AI answers in."
      />

      {!canManage ? (
        <div className="mb-5">
          <InfoNote tone="amber" icon={Lock}>Only workspace owners and administrators can change workspace settings. You can view the current configuration here.</InfoNote>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Card className="rounded-2xl">
            <h2 className="font-display text-[15px] font-semibold text-mist-50">General</h2>
            <p className="mt-0.5 text-[12px] text-mist-400">Basic identity of this workspace.</p>
            <div className="mt-4 space-y-4">
              {error ? <InfoNote tone="red">{error}</InfoNote> : null}
              <Field label="Workspace name" hint="Shown in the sidebar, invitations and exports.">
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} disabled={!canManage || busy} />
              </Field>

              <div>
                <p className="mb-1.5 text-[12.5px] font-medium text-mist-200">Workspace type</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    { key: 'personal', title: 'Personal', desc: 'Private to you. One member. You can switch to Team at any time.', icon: User },
                    { key: 'team', title: 'Team', desc: 'Invite members, assign roles and collaborate on shared projects.', icon: Users },
                  ].map((opt) => {
                    const active = kind === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={!canManage || busy}
                        onClick={() => setKind(opt.key)}
                        className={clsx('flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition disabled:cursor-not-allowed', active ? 'border-azure-400/45 bg-azure-500/[0.09]' : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15')}
                      >
                        <span className={clsx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border', active ? 'border-azure-400/30 bg-azure-500/15 text-azure-200' : 'border-white/10 bg-white/[0.03] text-mist-400')}>
                          <opt.icon size={15} />
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 text-[13px] font-medium text-mist-50">
                            {opt.title}
                            {active ? <Check size={13} className="text-azure-300" /> : null}
                          </span>
                          <span className="mt-0.5 block text-[11.5px] leading-relaxed text-mist-400">{opt.desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11.5px] leading-relaxed text-mist-500">
                  Switching to a personal workspace is only possible after removing other members. Switching to Team keeps all existing content and enables invitations in Permissions.
                </p>
              </div>
            </div>
          </Card>

          <Card className="rounded-2xl">
            <h2 className="font-display text-[15px] font-semibold text-mist-50">Region & language</h2>
            <p className="mt-0.5 text-[12px] text-mist-400">Used across the app for formatting and for the language the AI replies in. The interface is in English.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <Field label="Language" hint="AI answers and summaries use this language.">
                <Select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={!canManage || busy}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Timezone" hint="Dates and times across the app.">
                <Select value={timezone} onChange={(e) => setTimezone(e.target.value)} disabled={!canManage || busy}>
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Currency" hint="Default for projects, budgets and simulations.">
                <Select value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={!canManage || busy}>
                  {Array.from(new Set([currency, ...CURRENCIES])).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
              {canManage ? (
                <>
                  <Button variant="primary" icon={Save} loading={busy} disabled={!dirty} onClick={save}>
                    Save changes
                  </Button>
                  {dirty ? (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setName(me.workspace.name);
                        setKind(me.workspace.kind);
                        setLanguage(me.workspace.language);
                        setTimezone(me.workspace.timezone);
                        setCurrency(me.workspace.currency);
                        setError(null);
                      }}
                      disabled={busy}
                    >
                      Discard
                    </Button>
                  ) : (
                    <span className="text-[11.5px] text-mist-500">No unsaved changes.</span>
                  )}
                </>
              ) : (
                <span className="text-[11.5px] text-mist-500">Read-only for your role.</span>
              )}
            </div>
          </Card>

          {/* Data export */}
          <Card className="rounded-2xl">
            <h2 className="font-display text-[15px] font-semibold text-mist-50">Your data</h2>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-mist-400">
              Export everything you are allowed to see in this workspace as a structured JSON file: ideas with their versions and links, memories, projects, tasks, milestones, comments, simulations, research, agents, runs, approvals and your conversations. Private items of other members are excluded.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              {canWrite ? (
                <a href="/api/workspace/export" className="btn btn-secondary btn-sm" download>
                  <Download size={14} /> Download workspace export (JSON)
                </a>
              ) : (
                <span className="text-[11.5px] text-mist-500">Export requires editor access or higher.</span>
              )}
              <span className="text-[11.5px] text-mist-500">Uploaded files themselves stay in your server’s uploads folder.</span>
            </div>
          </Card>

          <DataTools canManage={canManage} isAdmin={me.role === 'admin' || me.role === 'owner'} />

          {/* Danger zone */}
          <Card className="rounded-2xl border-rose-400/20">
            <h2 className="flex items-center gap-2 font-display text-[15px] font-semibold text-rose-200">
              <AlertTriangle size={15} /> Danger zone
            </h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">
              Deleting the workspace permanently removes all of its data from your database: ideas, memories, projects, tasks, documents and extracted text, simulations, research, agents, runs, approvals, conversations, providers and integrations. Uploaded files in the uploads directory are not removed automatically.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              {isOwner ? (
                <Button
                  variant="danger"
                  icon={Trash2}
                  onClick={() => {
                    setDeleteConfirm('');
                    setDeleteError(null);
                    setDeleteOpen(true);
                  }}
                >
                  Delete workspace
                </Button>
              ) : (
                <span className="text-[11.5px] text-mist-500">Only the workspace owner can delete this workspace.</span>
              )}
              <span className="text-[11.5px] text-mist-500">Create a backup first — deletion cannot be undone.</span>
            </div>
          </Card>
        </div>

        {/* Side info */}
        <div className="space-y-5">
          <Card className="rounded-2xl">
            <h2 className="font-display text-[14px] font-semibold text-mist-50">Workspace at a glance</h2>
            <dl className="mt-3 space-y-2.5 text-[12.5px]">
              {[
                { k: 'Name', v: me.workspace.name, icon: Building2 },
                { k: 'Type', v: me.workspace.kind === 'team' ? 'Team' : 'Personal', icon: me.workspace.kind === 'team' ? Users : User },
                { k: 'Your role', v: me.role.charAt(0).toUpperCase() + me.role.slice(1), icon: Lock },
                { k: 'Language', v: LANGUAGES.find((l) => l.code === me.workspace.language)?.label || me.workspace.language, icon: Globe },
                { k: 'Timezone', v: me.workspace.timezone, icon: Clock },
                { k: 'Currency', v: me.workspace.currency, icon: Info },
              ].map((row) => (
                <div key={row.k} className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-2 last:border-0 last:pb-0">
                  <dt className="inline-flex items-center gap-1.5 text-mist-500">
                    <row.icon size={12} /> {row.k}
                  </dt>
                  <dd className="truncate text-right font-medium text-mist-100">{row.v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="rounded-2xl">
            <h2 className="font-display text-[14px] font-semibold text-mist-50">Related settings</h2>
            <div className="mt-3 space-y-1.5">
              <button onClick={() => router.push('/settings/permissions')} className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-left text-[12.5px] text-mist-200 transition hover:border-white/15 hover:text-mist-50">
                <span className="inline-flex items-center gap-2"><Users size={13} className="text-mist-400" /> Members, roles & invitations</span>
                <span className="text-mist-600">→</span>
              </button>
              <button onClick={() => router.push('/settings/ai')} className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-left text-[12.5px] text-mist-200 transition hover:border-white/15 hover:text-mist-50">
                <span className="inline-flex items-center gap-2"><Globe size={13} className="text-mist-400" /> AI connections & routing</span>
                <span className="text-mist-600">→</span>
              </button>
              <button onClick={() => router.push('/settings/integrations')} className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-left text-[12.5px] text-mist-200 transition hover:border-white/15 hover:text-mist-50">
                <span className="inline-flex items-center gap-2"><Globe size={13} className="text-mist-400" /> Web search & email integrations</span>
                <span className="text-mist-600">→</span>
              </button>
            </div>
          </Card>
          <p className="px-1 text-[11px] leading-relaxed text-mist-500">
            AVEL BRAIN is self-hosted. Your workspace data lives in your own database and your uploaded files on your own server. Avel never receives your data or API keys.
          </p>
        </div>
      </div>

      {/* Delete workspace modal */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this workspace permanently"
        description="This cannot be undone. All workspace data is removed from your database immediately."
        icon={Trash2}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)} disabled={deleteBusy}>
              Cancel
            </Button>
            <Button variant="danger" icon={Trash2} loading={deleteBusy} disabled={deleteConfirm.trim() !== me.workspace.name} onClick={deleteWorkspace}>
              Delete workspace forever
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {deleteError ? <InfoNote tone="red">{deleteError}</InfoNote> : null}
          <InfoNote tone="amber" icon={AlertTriangle}>
            Type <span className="font-semibold text-mist-50">{me.workspace.name}</span> below to confirm. If you are the only member of this workspace, your user account is deleted too.
          </InfoNote>
          <Field label="Workspace name">
            <Input value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} placeholder={me.workspace.name} autoComplete="off" disabled={deleteBusy} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
