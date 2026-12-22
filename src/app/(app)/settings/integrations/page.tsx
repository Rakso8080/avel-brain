'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, CheckCircle2, ExternalLink, Globe, Lock, Mail, Plug, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, relativeTime, useApi } from '@/lib/client';
import { WEB_SEARCH_PROVIDERS } from '@/lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, PageHeader, Skeleton, Switch, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

function statusBadge(status: string, configured: boolean) {
  if (!configured) return <Badge tone="neutral">Not connected</Badge>;
  if (status === 'connected') return <Badge tone="green" dot>Connected</Badge>;
  if (status === 'error') return <Badge tone="red" dot>Connection error</Badge>;
  return <Badge tone="amber" dot>Untested</Badge>;
}

export default function IntegrationsSettingsPage() {
  const { canManage } = useAuth();
  const { success, error: toastError } = useToast();
  const apiData = useApi<any>('/api/integrations');
  const [webKeys, setWebKeys] = useState<Record<string, string>>({});
  const [webBusy, setWebBusy] = useState<string | null>(null);
  const [webError, setWebError] = useState<Record<string, string | null>>({});
  const [smtp, setSmtp] = useState({ host: '', port: '587', secure: false, user: '', pass: '', from: '' });
  const [smtpBusy, setSmtpBusy] = useState<string | null>(null);
  const [smtpError, setSmtpError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [smtpLoaded, setSmtpLoaded] = useState(false);

  const data = apiData.data;
  const refresh = () => apiData.refresh();

  useEffect(() => {
    if (!data?.smtp || smtpLoaded) return;
    const c = data.smtp.config || {};
    setSmtp({ host: c.host || '', port: String(c.port || 587), secure: !!c.secure, user: c.user || '', pass: '', from: c.from || '' });
    setSmtpLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.smtp]);

  async function connectWeb(kind: string) {
    if (webBusy) return;
    setWebError((e) => ({ ...e, [kind]: null }));
    const key = (webKeys[kind] || '').trim();
    const existing = data?.web_search?.items?.find((i: any) => i.kind === kind);
    if (!key && !existing?.configured) {
      setWebError((e) => ({ ...e, [kind]: 'Paste the API key from the provider first.' }));
      return;
    }
    setWebBusy(kind);
    try {
      await api(`/api/integrations/${kind}`, { method: 'PUT', body: { api_key: key || undefined } });
      setWebKeys((k) => ({ ...k, [kind]: '' }));
      success('Web search connected', 'The connection was verified with a real search request. The Discover radar can now use it.');
      refresh();
    } catch (err) {
      setWebError((e) => ({ ...e, [kind]: errorMessage(err) }));
      refresh();
    } finally {
      setWebBusy(null);
    }
  }

  async function retest(kind: string) {
    if (webBusy || smtpBusy) return;
    if (kind === 'smtp') setSmtpBusy('test');
    else setWebBusy(kind);
    try {
      await api(`/api/integrations/${kind}`, { method: 'POST' });
      success(kind === 'smtp' ? 'SMTP connection verified' : 'Search connection verified', 'The saved credentials passed the live test.');
      refresh();
    } catch (err) {
      if (kind === 'smtp') setSmtpError(errorMessage(err));
      else setWebError((e) => ({ ...e, [kind]: errorMessage(err) }));
      toastError('Connection test failed', errorMessage(err));
      refresh();
    } finally {
      setWebBusy(null);
      setSmtpBusy(null);
    }
  }

  async function remove(kind: string) {
    if (confirmRemove !== kind) {
      setConfirmRemove(kind);
      return;
    }
    if (webBusy || smtpBusy) return;
    if (kind === 'smtp') setSmtpBusy('remove');
    else setWebBusy(kind);
    try {
      await api(`/api/integrations/${kind}`, { method: 'DELETE' });
      setConfirmRemove(null);
      if (kind === 'smtp') {
        setSmtp({ host: '', port: '587', secure: false, user: '', pass: '', from: '' });
        setSmtpLoaded(false);
      }
      success(kind === 'smtp' ? 'Email integration removed' : 'Search provider removed');
      refresh();
    } catch (err) {
      toastError('Could not remove integration', errorMessage(err));
    } finally {
      setWebBusy(null);
      setSmtpBusy(null);
    }
  }

  async function saveSmtp() {
    if (smtpBusy) return;
    setSmtpError(null);
    if (!smtp.host.trim()) return setSmtpError('Enter the SMTP server host, e.g. smtp.yourdomain.com.');
    if (!/^\S+@\S+\.\S+$/.test(smtp.from.trim())) return setSmtpError('Enter a valid sender email address in “From address”.');
    if (smtp.user.trim() && !smtp.pass && !data?.smtp?.pass_hint) return setSmtpError('Enter the SMTP password or app password.');
    setSmtpBusy('save');
    try {
      await api('/api/integrations/smtp', {
        method: 'PUT',
        body: {
          host: smtp.host.trim(),
          port: Number(smtp.port) || 587,
          secure: smtp.secure,
          user: smtp.user.trim(),
          pass: smtp.pass || undefined,
          from: smtp.from.trim(),
        },
      });
      setSmtp((s) => ({ ...s, pass: '' }));
      success('SMTP connected', 'A real test email was sent through your mail server to verify the settings.');
      refresh();
      setSmtpLoaded(false);
    } catch (err) {
      setSmtpError(errorMessage(err));
      refresh();
    } finally {
      setSmtpBusy(null);
    }
  }

  if (apiData.error && !data) {
    return (
      <div>
        <PageHeader eyebrow="Settings" title="Integrations" />
        {!canManage ? (
          <Card className="rounded-3xl">
            <EmptyState
              icon={Lock}
              title="Integrations are managed by administrators"
              description="Web search and email connections hold encrypted API keys and can only be viewed or changed by workspace owners and administrators."
              action={
                <Link href="/discover" className="btn btn-secondary btn-sm">
                  <Globe size={14} /> Go to Discover
                </Link>
              }
            />
          </Card>
        ) : (
          <ErrorState message={apiData.error} onRetry={refresh} />
        )}
      </div>
    );
  }

  const webItems: any[] = data?.web_search?.items ?? [];
  const activeKind: string | null = data?.web_search?.active_kind ?? null;
  const smtpData = data?.smtp ?? { configured: false, status: 'untested', config: {}, pass_hint: null };

  return (
    <div>
      <PageHeader
        eyebrow="Settings"
        title="Integrations"
        description="Optional external services that make AVEL BRAIN more capable: live web search for the Opportunity Radar and SMTP email for invitations and approved agent emails. Everything runs with your own keys."
        actions={
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refresh}>
            Refresh
          </Button>
        }
      />

      {!canManage ? (
        <div className="mb-5">
          <InfoNote tone="amber" icon={Lock}>Your role is read-only for integrations. Only workspace owners and administrators can change connections; keys stay masked at all times.</InfoNote>
        </div>
      ) : null}

      {apiData.loading && !data ? (
        <div className="space-y-5">
          <Skeleton className="h-64 rounded-3xl" />
          <Skeleton className="h-72 rounded-3xl" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Web search */}
          <section>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-azure-400/25 bg-azure-500/10 text-azure-200">
                <Globe size={16} />
              </span>
              <div>
                <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">Web search — Opportunity Radar</h2>
                <p className="text-[12px] text-mist-400">Required for Discover and web research tools. Only one search provider is active at a time — connecting another replaces it.</p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {WEB_SEARCH_PROVIDERS.map((prov) => {
                const item = webItems.find((i: any) => i.kind === prov.kind) ?? { kind: prov.kind, configured: false, status: 'untested', key_hint: null, last_error: null, last_tested_at: null, active: false };
                const isActive = activeKind === prov.kind && item.configured;
                const err = webError[prov.kind];
                const busy = webBusy === prov.kind;
                return (
                  <Card key={prov.kind} className={clsx('flex flex-col rounded-2xl', isActive && 'border-azure-400/30')}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-[14.5px] font-semibold text-mist-50">{prov.name}</h3>
                        <p className="mt-0.5 text-[12px] leading-relaxed text-mist-400">{prov.description}</p>
                      </div>
                      {isActive ? <Badge tone="blue" dot>Active</Badge> : null}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {statusBadge(item.status, item.configured)}
                      {item.key_hint ? <span className="font-mono text-[11px] text-mist-400">{item.key_hint}</span> : null}
                      {item.last_tested_at ? <span className="text-[11px] text-mist-500">tested {relativeTime(item.last_tested_at)}</span> : null}
                      <a href={prov.keyUrl} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-azure-300 hover:text-azure-200">
                        Get API key <ExternalLink size={11} />
                      </a>
                    </div>

                    {item.last_error ? (
                      <p className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-rose-400/20 bg-rose-500/[0.06] px-2.5 py-2 text-[11.5px] leading-relaxed text-rose-200">
                        <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {item.last_error}
                      </p>
                    ) : null}

                    <div className="mt-3.5 flex-1 space-y-2.5">
                      <Field label={item.configured ? 'Replace API key (optional)' : 'API key'}>
                        <Input
                          type="password"
                          value={webKeys[prov.kind] || ''}
                          onChange={(e) => setWebKeys((k) => ({ ...k, [prov.kind]: e.target.value }))}
                          placeholder={item.configured ? `${item.key_hint || '••••••••'} — leave blank to keep` : `Paste your ${prov.name} API key`}
                          autoComplete="off"
                          spellCheck={false}
                          disabled={!canManage || busy}
                        />
                      </Field>
                    </div>

                    {err ? (
                      <div className="mt-2.5">
                        <InfoNote tone="red">{err}</InfoNote>
                      </div>
                    ) : null}

                    {canManage ? (
                      <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3.5">
                        <Button variant={isActive ? 'secondary' : 'primary'} size="sm" icon={item.configured && !(webKeys[prov.kind] || '').trim() ? Send : Check} loading={busy && confirmRemove !== prov.kind} onClick={() => (item.configured && !(webKeys[prov.kind] || '').trim() ? retest(prov.kind) : connectWeb(prov.kind))}>
                          {item.configured && !(webKeys[prov.kind] || '').trim() ? 'Test connection' : item.configured ? 'Update key & test' : 'Connect & test'}
                        </Button>
                        {item.configured ? (
                          <Button variant={confirmRemove === prov.kind ? 'danger' : 'ghost'} size="sm" icon={Trash2} loading={busy && confirmRemove === prov.kind} onClick={() => remove(prov.kind)} className={confirmRemove === prov.kind ? '' : 'text-rose-300'}>
                            {confirmRemove === prov.kind ? 'Confirm remove' : 'Remove'}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </Card>
                );
              })}
            </div>
            <p className="mt-2.5 text-[11.5px] leading-relaxed text-mist-500">
              Keys are verified with a real search request before they are saved, then encrypted with your installation’s APP_SECRET. Without a search provider, the Opportunity Radar explains what is missing instead of inventing results.
            </p>
          </section>

          {/* SMTP */}
          <section>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/10 text-violet-200">
                <Mail size={16} />
              </span>
              <div>
                <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">Email (SMTP)</h2>
                <p className="text-[12px] text-mist-400">Used to send workspace invitations and agent emails. Every agent email always requires your approval in Approvals before it is sent.</p>
              </div>
            </div>

            <Card className="rounded-2xl">
              <div className="flex flex-wrap items-center gap-2">
                {statusBadge(smtpData.status, smtpData.configured)}
                {smtpData.pass_hint ? <span className="text-[11px] text-mist-500">Password saved ({smtpData.pass_hint})</span> : null}
                {smtpData.last_tested_at ? <span className="text-[11px] text-mist-500">· tested {formatDate(smtpData.last_tested_at, { withTime: true })}</span> : null}
                {smtpData.configured && smtpData.config?.host ? <span className="text-[11px] text-mist-400">· {smtpData.config.host}:{smtpData.config.port} {smtpData.config.secure ? '(TLS)' : '(STARTTLS)'}</span> : null}
              </div>

              {smtpData.last_error ? (
                <div className="mt-3">
                  <InfoNote tone="red" icon={AlertTriangle}>{smtpData.last_error}</InfoNote>
                </div>
              ) : null}
              {smtpError ? (
                <div className="mt-3">
                  <InfoNote tone="red">{smtpError}</InfoNote>
                </div>
              ) : null}

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="SMTP host" className="lg:col-span-2">
                  <Input value={smtp.host} onChange={(e) => setSmtp({ ...smtp, host: e.target.value })} placeholder="smtp.yourdomain.com" disabled={!canManage || !!smtpBusy} autoComplete="off" />
                </Field>
                <Field label="Port">
                  <Input type="number" value={smtp.port} onChange={(e) => setSmtp({ ...smtp, port: e.target.value })} placeholder="587" disabled={!canManage || !!smtpBusy} />
                </Field>
                <Field label="Encryption">
                  <label className="flex h-[38px] cursor-pointer items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 text-[12.5px] text-mist-200">
                    <Switch checked={smtp.secure} onChange={(v) => setSmtp({ ...smtp, secure: v, port: v && smtp.port === '587' ? '465' : !v && smtp.port === '465' ? '587' : smtp.port })} disabled={!canManage || !!smtpBusy} label="Implicit TLS" />
                    Implicit TLS (port 465)
                  </label>
                </Field>
                <Field label="Username" hint="Usually your full email address." className="lg:col-span-2">
                  <Input value={smtp.user} onChange={(e) => setSmtp({ ...smtp, user: e.target.value })} placeholder="you@yourdomain.com" disabled={!canManage || !!smtpBusy} autoComplete="off" />
                </Field>
                <Field label="Password / app password" hint={smtpData.pass_hint ? 'Leave blank to keep the saved password.' : 'Stored encrypted.'}>
                  <Input type="password" value={smtp.pass} onChange={(e) => setSmtp({ ...smtp, pass: e.target.value })} placeholder={smtpData.pass_hint ? '•••••••• (saved)' : 'SMTP password'} disabled={!canManage || !!smtpBusy} autoComplete="new-password" />
                </Field>
                <Field label="From address" hint="Sender shown to recipients. Must be allowed by your mail server.">
                  <Input type="email" value={smtp.from} onChange={(e) => setSmtp({ ...smtp, from: e.target.value })} placeholder="AVEL BRAIN <no-reply@yourdomain.com>" disabled={!canManage || !!smtpBusy} autoComplete="off" />
                </Field>
              </div>

              {canManage ? (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
                  <Button variant="primary" size="sm" icon={Save} loading={smtpBusy === 'save' || smtpBusy === 'test'} onClick={smtpData.configured && !smtp.pass && smtp.host === smtpData.config?.host && Number(smtp.port) === Number(smtpData.config?.port) && smtp.user === smtpData.config?.user && smtp.from === smtpData.config?.from && smtp.secure === !!smtpData.config?.secure ? () => retest('smtp') : saveSmtp}>
                    {smtpData.configured && smtp.host === smtpData.config?.host && Number(smtp.port) === Number(smtpData.config?.port) && smtp.user === smtpData.config?.user && smtp.from === smtpData.config?.from && smtp.secure === !!smtpData.config?.secure && !smtp.pass ? 'Test connection' : 'Save & send test email'}
                  </Button>
                  {smtpData.configured ? (
                    <Button variant={confirmRemove === 'smtp' ? 'danger' : 'ghost'} size="sm" icon={Trash2} loading={smtpBusy === 'remove'} onClick={() => remove('smtp')} className={confirmRemove === 'smtp' ? '' : 'text-rose-300'}>
                      {confirmRemove === 'smtp' ? 'Confirm remove' : 'Remove'}
                    </Button>
                  ) : null}
                  <p className="text-[11.5px] text-mist-500">Saving sends a real test email to your own “From” address to verify the server.</p>
                </div>
              ) : null}
            </Card>
            <p className="mt-2.5 text-[11.5px] leading-relaxed text-mist-500">
              <Plug size={11} className="mr-1 inline" /> Not connected? Invitations can still be created — you copy the invite link and share it yourself. Agent email tools stay unavailable until SMTP is connected.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
