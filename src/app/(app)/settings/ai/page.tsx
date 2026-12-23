'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BrainCircuit,
  Check,
  CheckCircle2,
  CircleDollarSign,
  ExternalLink,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Route,
  Save,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatMoney, formatNumber, relativeTime, useApi } from '@/lib/client';
import { MODEL_ROLES, PROVIDER_KINDS, PROVIDER_META, type ModelRoleKey, type ProviderKind } from '@/lib/types';
import { filterModelsForRole, pickBestModel } from '@/lib/model-choice';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Select, Skeleton, Spinner, Switch, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

const MARK_CLS: Record<string, string> = {
  free: 'from-teal-400/25 to-emerald-400/5 text-teal-200 border-teal-400/25',
  openai: 'from-emerald-400/25 to-emerald-400/5 text-emerald-200 border-emerald-400/25',
  anthropic: 'from-amber-400/25 to-amber-400/5 text-amber-200 border-amber-400/25',
  gemini: 'from-azure-400/25 to-violet-400/10 text-azure-200 border-azure-400/25',
  ollama: 'from-mist-400/20 to-mist-400/5 text-mist-100 border-white/15',
  custom: 'from-violet-400/25 to-violet-400/5 text-violet-200 border-violet-400/25',
};

function providerLabel(p: { kind: string; label: string }) {
  return p.label || PROVIDER_META[p.kind as ProviderKind]?.name || p.kind;
}

export default function AISettingsPage() {
  const { canManage } = useAuth();
  const { success, error: toastError } = useToast();
  const ai = useApi<any>('/api/ai');
  const usageApi = useApi<any>(canManage ? '/api/usage' : null);
  const [addOpen, setAddOpen] = useState(false);
  const [keyTarget, setKeyTarget] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [limitValue, setLimitValue] = useState('');
  const [limitLoaded, setLimitLoaded] = useState(false);
  const [limitBusy, setLimitBusy] = useState(false);
  const [routeVersion, setRouteVersion] = useState(0);

  const data = ai.data;
  const providers: any[] = data?.providers ?? [];
  const routes = data?.routes ?? {};
  const usage = data?.usage ?? null;
  const semantic = data?.semantic ?? { configured: false };

  const refreshAll = useCallback(() => {
    ai.refresh();
    if (canManage) usageApi.refresh();
    setRouteVersion((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage]);

  useEffect(() => {
    if (data && !limitLoaded) {
      setLimitValue(data.spending_limit_usd != null ? String(data.spending_limit_usd) : '');
      setLimitLoaded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  async function testProvider(p: any) {
    if (actionBusy) return;
    setActionBusy(`test:${p.id}`);
    setTestResults((r) => ({ ...r, [p.id]: undefined as any }));
    try {
      const res = await api<{ ok: boolean; models: number }>(`/api/ai/providers/${p.id}/test`, { method: 'POST' });
      setTestResults((r) => ({ ...r, [p.id]: { ok: true, message: `Connection verified — ${res.models} model${res.models === 1 ? '' : 's'} available.` } }));
      success(`${providerLabel(p)} is connected`, `Live test passed · ${res.models} models found.`);
      refreshAll();
    } catch (err) {
      const msg = errorMessage(err);
      setTestResults((r) => ({ ...r, [p.id]: { ok: false, message: msg } }));
      toastError('Connection test failed', msg);
      refreshAll();
    } finally {
      setActionBusy(null);
    }
  }

  async function deleteProvider() {
    if (!deleteTarget || actionBusy) return;
    setActionBusy(`delete:${deleteTarget.id}`);
    try {
      await api(`/api/ai/providers/${deleteTarget.id}`, { method: 'DELETE' });
      success('Provider removed', `${providerLabel(deleteTarget)} and its encryption key were deleted. Routes that used it must be reconfigured.`);
      setDeleteTarget(null);
      setLimitLoaded(false);
      refreshAll();
    } catch (err) {
      toastError('Could not remove provider', errorMessage(err));
    } finally {
      setActionBusy(null);
    }
  }

  async function saveLimit() {
    if (limitBusy || !canManage) return;
    const raw = limitValue.trim();
    let value: number | null = null;
    if (raw !== '') {
      value = Number(raw);
      if (!Number.isFinite(value) || value < 0) {
        toastError('Invalid amount', 'Enter a positive number in USD, or leave the field empty for no limit.');
        return;
      }
    }
    setLimitBusy(true);
    try {
      await api('/api/ai/settings', { method: 'PUT', body: { spending_limit_usd: value } });
      success(value ? `Monthly limit set to ${formatMoney(value, 'USD')}` : 'Monthly spending limit removed');
      setLimitLoaded(false);
      refreshAll();
    } catch (err) {
      toastError('Could not save limit', errorMessage(err));
    } finally {
      setLimitBusy(false);
    }
  }

  if (ai.error && !data) {
    return (
      <div>
        <PageHeader eyebrow="Settings" title="AI Connections" />
        <ErrorState message={ai.error} onRetry={refreshAll} />
      </div>
    );
  }

  const monthCost = Number(usage?.month_cost_usd ?? 0);
  const limitUsd: number | null = data?.spending_limit_usd ?? null;
  const limitPct = limitUsd && limitUsd > 0 ? Math.min(100, Math.round((monthCost / limitUsd) * 100)) : null;

  return (
    <div>
      <PageHeader
        eyebrow="Settings"
        title="AI Connections"
        description="Connect your own AI providers or use the built-in Free AI, route each task to the right model, and control spending. Keys are validated with a real call, encrypted at rest and never shown again after saving. If a provider runs out of tokens or fails, AVEL BRAIN switches to Free AI automatically."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refreshAll}>
              Refresh
            </Button>
            {canManage ? (
              <Button variant="primary" size="sm" icon={Plus} onClick={() => setAddOpen(true)}>
                Add provider
              </Button>
            ) : (
              <Link href="/onboarding" className="btn btn-secondary btn-sm">
                <Sparkles size={14} /> Setup wizard
              </Link>
            )}
          </>
        }
      />

      {!canManage ? (
        <div className="mb-5">
          <InfoNote tone="amber" icon={Lock}>
            Only workspace owners and administrators can add providers or change model routes. You can view the configuration here.
          </InfoNote>
        </div>
      ) : null}

      {ai.loading && !data ? (
        <div className="space-y-5">
          <Skeleton className="h-44 rounded-3xl" />
          <Skeleton className="h-72 rounded-3xl" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Providers */}
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">Providers</h2>
              <span className="text-[11.5px] text-mist-500">{providers.length} connected</span>
            </div>

            {providers.length === 0 ? (
              <Card className="rounded-3xl">
                <EmptyState
                  icon={Sparkles}
                  title="No AI provider connected yet"
                  description="AVEL BRAIN needs at least one AI provider to power the Brain, analysis, research and agents. Use the built-in Free AI with no key, or connect OpenAI, Anthropic, Google Gemini, a local Ollama server or any OpenAI-compatible endpoint. You pay your provider directly."
                  action={
                    canManage ? (
                      <Button variant="primary" icon={Plus} onClick={() => setAddOpen(true)}>
                        Connect your first provider
                      </Button>
                    ) : undefined
                  }
                />
              </Card>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {providers.map((p) => {
                  const meta = PROVIDER_META[p.kind as ProviderKind];
                  const tr = testResults[p.id];
                  const routeCount = MODEL_ROLES.filter((r) => routes[r.key]?.provider_id === p.id || routes[r.key]?.fallback_provider_id === p.id).length;
                  return (
                    <Card key={p.id} className="rounded-2xl">
                      <div className="flex items-start gap-3">
                        <span className={clsx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br font-display text-[12px] font-bold tracking-wider', MARK_CLS[p.kind] ?? MARK_CLS.custom)}>{meta?.mark || 'AI'}</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate font-display text-[15px] font-semibold text-mist-50">{providerLabel(p)}</h3>
                            {p.status === 'connected' ? <Badge tone="green" dot>Connected</Badge> : p.status === 'error' ? <Badge tone="red" dot>Error</Badge> : <Badge tone="amber" dot>Untested</Badge>}
                          </div>
                          <p className="mt-0.5 text-[11.5px] text-mist-500">
                            {meta?.name || p.kind}
                            {p.base_url ? (
                              <>
                                {' · '}
                                <span className="font-mono text-mist-400">{p.base_url}</span>
                              </>
                            ) : null}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-mist-400">
                            <span className="inline-flex items-center gap-1">
                              <KeyRound size={11} className="text-mist-500" /> {p.has_key ? p.api_key_hint || 'Key saved (hidden)' : 'No key required'}
                            </span>
                            <span>{p.models?.length ?? 0} model{(p.models?.length ?? 0) === 1 ? '' : 's'}</span>
                            {p.last_tested_at ? <span>tested {relativeTime(p.last_tested_at)}</span> : <span>never tested</span>}
                            {routeCount > 0 ? <span className="text-azure-300/90">used by {routeCount} route{routeCount === 1 ? '' : 's'}</span> : null}
                          </div>
                        </div>
                      </div>

                      {p.last_error ? (
                        <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-rose-400/20 bg-rose-500/[0.06] px-2.5 py-2 text-[11.5px] leading-relaxed text-rose-200">
                          <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {p.last_error}
                        </p>
                      ) : null}
                      {tr ? (
                        <p className={clsx('mt-3 flex items-start gap-1.5 rounded-lg border px-2.5 py-2 text-[11.5px] leading-relaxed', tr.ok ? 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200' : 'border-rose-400/20 bg-rose-500/[0.06] text-rose-200')}>
                          {tr.ok ? <CheckCircle2 size={12} className="mt-0.5 shrink-0" /> : <AlertTriangle size={12} className="mt-0.5 shrink-0" />} {tr.message}
                        </p>
                      ) : null}

                      {canManage ? (
                        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3.5">
                          <Button variant="secondary" size="sm" icon={RefreshCw} loading={actionBusy === `test:${p.id}`} onClick={() => testProvider(p)}>
                            Test connection
                          </Button>
                          {p.kind !== 'free' ? (
                            <Button variant="secondary" size="sm" icon={KeyRound} onClick={() => setKeyTarget(p)}>
                              Update key
                            </Button>
                          ) : null}
                          <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeleteTarget(p)} className="ml-auto text-rose-300">
                            Remove
                          </Button>
                        </div>
                      ) : null}
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Model routing */}
          {providers.length > 0 ? (
            <section>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-azure-400/25 bg-azure-500/10 text-azure-200">
                  <Route size={16} />
                </span>
                <div>
                  <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">Model routing</h2>
                  <p className="text-[12px] text-mist-400">Choose which provider and model handles each kind of work. Roles without their own route use the Main Business Brain route. If the primary fails or runs out of tokens, AVEL BRAIN tries the fallback and then Free AI automatically.</p>
                </div>
              </div>
              <div className="mt-4 space-y-2.5">
                {MODEL_ROLES.map((r) => (
                  <RouteRow key={`${r.key}-${routeVersion}`} roleKey={r.key} roleLabel={r.label} roleDescription={r.description} info={routes[r.key] ?? {}} providers={providers} canManage={canManage} onSaved={refreshAll} />
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[12px] text-mist-400">
                <BrainCircuit size={14} className={semantic?.configured ? 'text-emerald-300' : 'text-amber-300'} />
                {semantic?.configured ? (
                  <>
                    <span className="font-medium text-mist-100">Semantic memory is active</span> — embeddings via {semantic.providerLabel || 'your provider'} ({semantic.model}). Memories, documents and ideas are retrieved by meaning, and similarity detection is stronger.
                  </>
                ) : (
                  <>
                    <span className="font-medium text-mist-100">Semantic memory is off.</span> The Brain still works using PostgreSQL keyword search and full-text retrieval. Connect an embeddings route (for example OpenAI text-embedding-3-small, Gemini or a local Ollama embedding model) to enable semantic retrieval. Existing memories and documents are embedded automatically in the background.
                  </>
                )}
              </div>
            </section>
          ) : null}

          {/* Usage and limit */}
          <section>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10 text-amber-200">
                <Wallet size={16} />
              </span>
              <div>
                <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">Usage & spending limit</h2>
                <p className="text-[12px] text-mist-400">Costs are estimates from the built-in price table and token counts reported by your providers. Your provider invoice is the source of truth.</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { label: 'This month', value: formatMoney(monthCost, 'USD'), sub: `${usage?.month_requests ?? 0} requests` },
                { label: 'All time', value: formatMoney(Number(usage?.cost_usd ?? 0), 'USD'), sub: `${usage?.requests ?? 0} requests` },
                { label: 'Monthly limit', value: limitUsd ? formatMoney(limitUsd, 'USD') : 'None', sub: limitPct != null ? `${limitPct}% used` : 'No limit set' },
                { label: 'Tokens used', value: formatNumber(Number(usage?.input_tokens ?? 0) + Number(usage?.output_tokens ?? 0)), sub: `${formatNumber(Number(usage?.input_tokens ?? 0))} in · ${formatNumber(Number(usage?.output_tokens ?? 0))} out` },
              ].map((k) => (
                <div key={k.label} className="glass rounded-2xl px-4 py-3.5">
                  <p className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-mist-500">{k.label}</p>
                  <p className="mt-1.5 font-display text-[20px] font-semibold tracking-tight tabular-nums text-mist-50">{k.value}</p>
                  <p className="mt-0.5 truncate text-[11px] text-mist-500">{k.sub}</p>
                </div>
              ))}
            </div>

            {limitUsd && limitUsd > 0 ? (
              <div className="mt-3">
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div className={clsx('h-full rounded-full transition-[width] duration-500', (limitPct ?? 0) >= 90 ? 'bg-gradient-to-r from-rose-500 to-rose-400' : (limitPct ?? 0) >= 70 ? 'bg-gradient-to-r from-amber-500 to-amber-300' : 'bg-gradient-to-r from-azure-600 to-azure-300')} style={{ width: `${Math.max(2, limitPct ?? 0)}%` }} />
                </div>
                <p className="mt-1.5 text-[11.5px] text-mist-500">
                  {(limitPct ?? 0) >= 100 ? 'The limit is reached — AI requests are blocked until next month or until you raise the limit.' : `AI requests stop automatically when this month's estimated cost reaches ${formatMoney(limitUsd, 'USD')}.`}
                </p>
              </div>
            ) : null}

            {canManage ? (
              <Card className="mt-4 rounded-2xl">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <Field label="Monthly spending limit (USD)" hint="Estimated cost per calendar month. Leave empty for no limit." className="flex-1">
                    <Input type="number" min="0" step="1" value={limitValue} onChange={(e) => setLimitValue(e.target.value)} placeholder="No limit" />
                  </Field>
                  <Button variant="primary" icon={Save} loading={limitBusy} onClick={saveLimit}>
                    Save limit
                  </Button>
                </div>
              </Card>
            ) : null}

            {canManage && usageApi.data?.by_model?.length ? (
              <Card className="mt-4 rounded-2xl" padded={false}>
                <div className="border-b border-white/[0.06] px-4 py-3">
                  <h3 className="font-display text-[13.5px] font-semibold text-mist-50">Usage by model & role</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-right text-[12px]">
                    <thead className="text-[10.5px] uppercase tracking-[0.1em] text-mist-500">
                      <tr>
                        <th className="px-4 py-2.5 text-left font-medium">Model</th>
                        <th className="px-4 py-2.5 text-left font-medium">Role</th>
                        <th className="px-4 py-2.5 font-medium">Requests</th>
                        <th className="px-4 py-2.5 font-medium">Tokens</th>
                        <th className="px-4 py-2.5 font-medium">Est. cost</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {usageApi.data.by_model.slice(0, 20).map((m: any, i: number) => (
                        <tr key={i} className="border-t border-white/[0.05]">
                          <td className="px-4 py-2 text-left font-mono text-[11.5px] text-mist-200">{m.model}</td>
                          <td className="px-4 py-2 text-left capitalize text-mist-400">{String(m.role || '').replace(/_/g, ' ')}</td>
                          <td className="px-4 py-2 text-mist-200">{formatNumber(m.requests)}</td>
                          <td className="px-4 py-2 text-mist-200">{formatNumber(Number(m.input_tokens) + Number(m.output_tokens))}</td>
                          <td className="px-4 py-2 font-medium text-mist-100">{formatMoney(Number(m.cost_usd), 'USD')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ) : null}

            {usageApi.error && canManage ? (
              <p className="mt-2 text-[11.5px] text-mist-500">Detailed usage could not be loaded: {usageApi.error}</p>
            ) : null}
          </section>
        </div>
      )}

      <AddProviderModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={(label, count) => {
          setAddOpen(false);
          success('Provider connected', `${label} passed a live connection test · ${count} model${count === 1 ? '' : 's'} available.`);
          setLimitLoaded(false);
          refreshAll();
        }}
      />

      <UpdateKeyModal
        provider={keyTarget}
        onClose={() => setKeyTarget(null)}
        onSaved={(label) => {
          setKeyTarget(null);
          success('Provider updated', `${label} passed a live connection test with the new settings.`);
          refreshAll();
        }}
      />

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Remove AI provider"
        description="This deletes the provider and its encrypted API key from your database."
        icon={Trash2}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={actionBusy?.startsWith('delete:')}>
              Cancel
            </Button>
            <Button variant="danger" icon={Trash2} loading={actionBusy?.startsWith('delete:')} onClick={deleteProvider}>
              Remove provider
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">
          Remove <span className="font-medium text-mist-50">{deleteTarget?.label}</span>? Any model routes that use it (as primary or fallback) are cleared and must be reassigned. Your provider account and API key are not affected.
        </p>
      </Modal>
    </div>
  );
}

/* ---------- Routing row ---------- */
function RouteRow({
  roleKey,
  roleLabel,
  roleDescription,
  info,
  providers,
  canManage,
  onSaved,
}: {
  roleKey: ModelRoleKey;
  roleLabel: string;
  roleDescription: string;
  info: any;
  providers: any[];
  canManage: boolean;
  onSaved: () => void;
}) {
  const { success, error: toastError } = useToast();
  const [providerId, setProviderId] = useState<string>(info.provider_id || '');
  const [modelId, setModelId] = useState<string>(info.model_id || '');
  const [manual, setManual] = useState(false);
  const [fbProviderId, setFbProviderId] = useState<string>(info.fallback_provider_id || '');
  const [fbModelId, setFbModelId] = useState<string>(info.fallback_model_id || '');
  const [fbManual, setFbManual] = useState(false);
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const prov = providers.find((p) => p.id === providerId) || null;
  const fbProv = providers.find((p) => p.id === fbProviderId) || null;
  const provModels: any[] = prov ? filterModelsForRole(prov.models ?? [], prov.kind, roleKey) : [];
  const fbModels: any[] = fbProv ? filterModelsForRole(fbProv.models ?? [], fbProv.kind, roleKey) : [];

  const dirty = providerId !== (info.provider_id || '') || modelId !== (info.model_id || '') || fbProviderId !== (info.fallback_provider_id || '') || fbModelId !== (info.fallback_model_id || '');
  const configured = !!info.configured;
  const inherited = !info.provider_id && !!info.resolved;
  const isEmbeddings = roleKey === 'embeddings';

  // Keep UI states coherent when the model id is not in the fetched list.
  useEffect(() => {
    if (prov && modelId && provModels.length > 0 && !provModels.some((m) => m.model_id === modelId)) setManual(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prov?.id]);

  function pickPrimary(id: string) {
    setProviderId(id);
    const p = providers.find((x) => x.id === id);
    const ms = p ? filterModelsForRole(p.models ?? [], p.kind, roleKey) : [];
    setModelId(p ? pickBestModel(ms, p.kind) : '');
    setManual(false);
    if (fbProviderId === id) {
      setFbProviderId('');
      setFbModelId('');
      setFbManual(false);
    }
  }

  async function save() {
    if (busy || !canManage) return;
    setError(null);
    if (providerId && !modelId.trim()) {
      setError('Choose a model for this route, or clear the provider to use inheritance.');
      return;
    }
    if (fbProviderId && !fbModelId.trim()) {
      setError('Choose a fallback model, or set the fallback provider to “None”.');
      return;
    }
    if (!providerId && fbProviderId) {
      setError('Set a primary provider before adding a fallback.');
      return;
    }
    setBusy('save');
    try {
      await api('/api/ai/routes', {
        method: 'PUT',
        body: {
          role: roleKey,
          provider_id: providerId || null,
          model_id: providerId ? modelId.trim() : null,
          fallback_provider_id: fbProviderId || null,
          fallback_model_id: fbProviderId ? fbModelId.trim() : null,
        },
      });
      success(`${roleLabel} route saved`, providerId ? `Runs on ${prov ? providerLabel(prov) : 'provider'} · ${modelId.trim()}` : 'Route cleared — falls back to the Main Business Brain route.');
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function clearRoute() {
    if (busy || !canManage) return;
    setBusy('clear');
    setError(null);
    try {
      await api('/api/ai/routes', { method: 'PUT', body: { role: roleKey, provider_id: null, model_id: null } });
      success(`${roleLabel} route cleared`);
      onSaved();
    } catch (err) {
      toastError('Could not clear route', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className={clsx('rounded-2xl', dirty && 'border-azure-400/25')}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-[14px] font-semibold text-mist-50">{roleLabel}</h3>
              {configured ? <Badge tone="green">Configured</Badge> : inherited ? <Badge tone="blue">Uses Brain route</Badge> : isEmbeddings ? <Badge tone="neutral">Off · keyword search</Badge> : <Badge tone="amber">Not configured</Badge>}
              {info.fallback_configured ? <Badge tone="violet">Fallback set</Badge> : null}
            </div>
            <p className="mt-0.5 text-[12px] leading-relaxed text-mist-400">{roleDescription}</p>
            <p className="mt-1.5 text-[11.5px] text-mist-500">
              {configured && info.resolved ? (
                <>
                  Active: <span className="text-mist-200">{info.resolved.provider_label}</span> · <span className="font-mono text-mist-300">{info.resolved.model_id}</span>
                </>
              ) : inherited ? (
                <>
                  Using <span className="text-mist-200">Main Business Brain</span> route · <span className="font-mono text-mist-300">{info.resolved.model_id}</span>
                </>
              ) : isEmbeddings ? (
                'No embeddings route. Retrieval uses PostgreSQL full-text search.'
              ) : (
                'No route and no Brain route yet — this capability is unavailable.'
              )}
              {info.fallback_resolved ? (
                <>
                  {' '}
                  · Fallback: <span className="text-mist-200">{info.fallback_resolved.provider_label}</span> · <span className="font-mono text-mist-300">{info.fallback_resolved.model_id}</span>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {(!configured || dirty) && canManage ? (
            <Button variant={open || dirty ? 'primary' : 'secondary'} size="sm" icon={configured && dirty ? Save : Route} loading={busy === 'save'} onClick={configured && dirty ? save : () => setOpen((v) => !v)}>
              {configured && dirty ? 'Save route' : open ? 'Close editor' : 'Configure'}
            </Button>
          ) : null}
          {configured || info.fallback_configured ? (
            canManage ? (
              <Button variant="ghost" size="sm" icon={X} loading={busy === 'clear'} onClick={clearRoute}>
                Clear
              </Button>
            ) : null
          ) : null}
        </div>
      </div>

      {open || dirty ? (
        <div className="mt-4 space-y-3 border-t border-white/[0.06] pt-4">
          {error ? <InfoNote tone="red">{error}</InfoNote> : null}
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Primary provider">
              <Select value={providerId} onChange={(e) => pickPrimary(e.target.value)} disabled={!canManage}>
                <option value="">{isEmbeddings ? 'Off — keyword search only' : 'Inherit from Main Business Brain'}</option>
                {providers
                  .filter((p) => p.status === 'connected' && filterModelsForRole(p.models ?? [], p.kind, roleKey).length > 0)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {providerLabel(p)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Primary model">
              {prov && !manual && provModels.length > 0 ? (
                <>
                  <Select value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={!canManage}>
                    <option value="">Choose a model…</option>
                    {provModels.map((m) => (
                      <option key={m.model_id} value={m.model_id}>
                        {m.display_name || m.model_id}{m.source === 'manual' ? ' (manual)' : ''}
                      </option>
                    ))}
                  </Select>
                  <button type="button" onClick={() => { setManual(true); setModelId(''); }} className="mt-1 text-[11px] text-azure-300 hover:text-azure-200">
                    Enter a model ID manually
                  </button>
                </>
              ) : (
                <>
                  <Input value={modelId} onChange={(e) => setModelId(e.target.value)} placeholder={prov ? 'e.g. gpt-4o-mini, claude-sonnet-4-5, llama3.1' : 'Choose a provider first'} disabled={!prov || !canManage} spellCheck={false} className="font-mono text-[12px]" />
                  {prov && provModels.length > 0 && manual ? (
                    <button type="button" onClick={() => { setManual(false); setModelId(''); }} className="mt-1 text-[11px] text-azure-300 hover:text-azure-200">
                      Pick from {provModels.length} available models instead
                    </button>
                  ) : null}
                </>
              )}
            </Field>
            <Field label="Fallback provider (optional)" hint="Used automatically when the primary provider fails.">
              <Select
                value={fbProviderId}
                onChange={(e) => {
                  const id = e.target.value;
                  setFbProviderId(id);
                  const p = providers.find((x) => x.id === id);
                  const ms = p ? filterModelsForRole(p.models ?? [], p.kind, roleKey) : [];
                  setFbModelId(p ? pickBestModel(ms, p.kind) : '');
                  setFbManual(false);
                }}
                disabled={!canManage || !providerId}
              >
                <option value="">No fallback</option>
                {providers
                  .filter((p) => p.id !== providerId && p.status === 'connected' && filterModelsForRole(p.models ?? [], p.kind, roleKey).length > 0)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {providerLabel(p)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Fallback model">
              {fbProv && !fbManual && fbModels.length > 0 ? (
                <>
                  <Select value={fbModelId} onChange={(e) => setFbModelId(e.target.value)} disabled={!canManage}>
                    <option value="">Choose a fallback model…</option>
                    {fbModels.map((m) => (
                      <option key={m.model_id} value={m.model_id}>
                        {m.display_name || m.model_id}{m.source === 'manual' ? ' (manual)' : ''}
                      </option>
                    ))}
                  </Select>
                  <button type="button" onClick={() => { setFbManual(true); setFbModelId(''); }} className="mt-1 text-[11px] text-azure-300 hover:text-azure-200">
                    Enter a model ID manually
                  </button>
                </>
              ) : (
                <>
                  <Input value={fbModelId} onChange={(e) => setFbModelId(e.target.value)} placeholder={fbProv ? 'Fallback model ID' : 'Choose a fallback provider first'} disabled={!fbProv || !canManage} spellCheck={false} className="font-mono text-[12px]" />
                  {fbProv && fbModels.length > 0 && fbManual ? (
                    <button type="button" onClick={() => { setFbManual(false); setFbModelId(''); }} className="mt-1 text-[11px] text-azure-300 hover:text-azure-200">
                      Pick from {fbModels.length} available models instead
                    </button>
                  ) : null}
                </>
              )}
            </Field>
          </div>
          {canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" icon={Check} loading={busy === 'save'} onClick={save}>
                Save route
              </Button>
              <span className="text-[11px] text-mist-500">
                {dirty ? 'Unsaved changes — save to apply.' : 'A route without its own setting inherits the Main Business Brain route.'}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

/* ---------- Add provider modal ---------- */
function AddProviderModal({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (label: string, models: number) => void }) {
  const [kind, setKind] = useState<ProviderKind>('openai');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = PROVIDER_META[kind];

  useEffect(() => {
    if (!open) return;
    setBaseUrl(PROVIDER_META[kind].needsBaseUrl ? PROVIDER_META[kind].defaultBaseUrl : '');
    setApiKey('');
    setLabel('');
    setError(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind]);

  async function connect() {
    if (busy) return;
    setError(null);
    if (meta.needsBaseUrl && !baseUrl.trim()) {
      setError('Enter the base URL of your endpoint.');
      return;
    }
    if (meta.needsKey && !apiKey.trim()) {
      setError(`Enter your ${meta.keyLabel}. An empty key will not connect.`);
      return;
    }
    setBusy(true);
    try {
      const res = await api<any>('/api/ai/providers', {
        body: {
          kind,
          base_url: meta.needsBaseUrl ? baseUrl.trim() : undefined,
          api_key: apiKey.trim() || undefined,
          label: label.trim() || undefined,
        },
      });
      onAdded(res.provider?.label || meta.name, res.provider?.models?.length ?? 0);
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
      size="lg"
      title="Connect an AI provider"
      description="The connection is tested for real before it is saved. If the test fails, nothing is stored and the error explains what to fix."
      icon={Sparkles}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={Check} loading={busy} onClick={connect}>
            {busy ? 'Testing connection…' : 'Test & connect'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Kind picker */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {PROVIDER_KINDS.map((k) => {
            const m = PROVIDER_META[k];
            const active = kind === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                disabled={busy}
                className={clsx(
                  'flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition',
                  active ? 'border-azure-400/50 bg-azure-500/10' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'
                )}
              >
                <span className={clsx('flex h-8 w-8 items-center justify-center rounded-lg border bg-gradient-to-br font-display text-[10.5px] font-bold tracking-wider', MARK_CLS[k])}>{m.mark}</span>
                <span className="text-[11.5px] font-medium leading-tight text-mist-100">{k === 'custom' ? 'Custom API' : k === 'ollama' ? 'Ollama' : k === 'gemini' ? 'Gemini' : k === 'free' ? 'Free AI' : m.name}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-[14.5px] font-semibold text-mist-50">Connect {meta.name}</h3>
              <p className="mt-0.5 text-[12px] leading-relaxed text-mist-400">{meta.tagline}</p>
            </div>
            {meta.keyUrl ? (
              <a href={meta.keyUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm shrink-0">
                <ExternalLink size={13} /> Open {kind === 'ollama' ? 'Ollama' : kind === 'custom' ? 'docs' : 'provider platform'}
              </a>
            ) : null}
          </div>
          <ol className="mt-3 space-y-1.5">
            {meta.steps.map((s, i) => (
              <li key={i} className="flex gap-2.5 text-[12.5px] leading-relaxed text-mist-300">
                <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] pt-px text-[10px] font-semibold tabular-nums text-mist-400" style={{ width: 18, height: 18 }}>
                  {i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </div>

        {error ? <InfoNote tone="red">{error}</InfoNote> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {meta.needsBaseUrl ? (
            <Field label="Base URL" hint={kind === 'custom' ? 'Must include /v1 for OpenAI-compatible servers.' : 'Where Ollama is reachable from the AVEL BRAIN server.'} className="sm:col-span-2">
              <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={meta.defaultBaseUrl} spellCheck={false} autoComplete="off" disabled={busy} />
            </Field>
          ) : null}
          {kind !== 'free' ? (
            <Field label={meta.keyLabel} hint={meta.needsKey ? 'Stored encrypted with AES-256-GCM and shown only as a masked hint afterwards.' : 'Ollama runs locally — a key is not needed unless your proxy uses one.'}>
              <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={meta.needsKey ? 'Paste your API key' : 'Optional'} autoComplete="off" spellCheck={false} disabled={busy} />
            </Field>
          ) : null}
          <Field label="Display name (optional)" hint="Defaults to the provider name.">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={meta.name} maxLength={80} disabled={busy} />
          </Field>
        </div>
        <p className="text-[11.5px] leading-relaxed text-mist-500">
          AVEL BRAIN never asks for your provider account password. Keys are sent only from your server to the provider, never to Avel. You can remove a key or provider at any time on this page.
        </p>
      </div>
    </Modal>
  );
}

/* ---------- Update key modal ---------- */
function UpdateKeyModal({ provider, onClose, onSaved }: { provider: any | null; onClose: () => void; onSaved: (label: string) => void }) {
  const [apiKey, setApiKey] = useState('');
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!provider) return;
    setApiKey('');
    setLabel(provider.label || '');
    setBaseUrl(provider.base_url || '');
    setError(null);
    setBusy(false);
  }, [provider?.id]);

  if (!provider) return null;
  const editableBase = provider.kind === 'custom' || provider.kind === 'ollama';
  const meta = PROVIDER_META[provider.kind as ProviderKind];

  async function save() {
    if (busy) return;
    setError(null);
    if (label.trim().length < 1) {
      setError('The display name cannot be empty.');
      return;
    }
    if (editableBase && baseUrl.trim() !== (provider.base_url || '') && !baseUrl.trim()) {
      setError('Enter the base URL of your endpoint.');
      return;
    }
    const body: any = { label: label.trim() };
    if (editableBase && baseUrl.trim() !== (provider.base_url || '')) body.base_url = baseUrl.trim();
    if (apiKey.trim()) body.api_key = apiKey.trim();
    if (Object.keys(body).length === 1 && body.label === provider.label) {
      setError('Enter a new API key, change the display name or change the base URL to update.');
      return;
    }
    setBusy(true);
    try {
      await api(`/api/ai/providers/${provider.id}`, { method: 'PATCH', body });
      onSaved(label.trim());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={!!provider}
      onClose={onClose}
      title={`Update ${provider.label}`}
      description="A new key or base URL is tested against the provider before it replaces the saved one. If the test fails, the old settings stay active."
      icon={KeyRound}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={Save} loading={busy} onClick={save}>
            Test & save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <Field label="Display name">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} disabled={busy} />
        </Field>
        {editableBase ? (
          <Field label="Base URL">
            <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={meta?.defaultBaseUrl} spellCheck={false} autoComplete="off" disabled={busy} />
          </Field>
        ) : null}
        <Field label="New API key" hint={`Current key: ${provider.api_key_hint || 'saved (hidden)'}. Leave empty to keep it.`}>
          <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Paste a new API key" autoComplete="off" spellCheck={false} disabled={busy} />
        </Field>
        <p className="text-[11.5px] leading-relaxed text-mist-500">After a successful test, the provider’s model list is refreshed. Model routes stay as they are.</p>
      </div>
    </Modal>
  );
}
