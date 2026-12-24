'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronRight,
  Copy,
  FlaskConical,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, formatMoney, formatNumber, formatPercent, useApi } from '@/lib/client';
import type { ScenarioResult, SimulationInputs, SimulationResults } from '@/lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Select, Skeleton, Textarea, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { LineChart } from '@/components/charts';

function defaultInputs(currency: string): SimulationInputs {
  return {
    currency,
    model: 'subscription',
    months: 24,
    starting_cash: 10000,
    monthly_price: 49,
    starting_customers: 0,
    new_customers_per_month: 10,
    monthly_growth_rate: 5,
    monthly_churn_rate: 3,
    cogs_per_customer_month: 5,
    unit_price: 200,
    units_per_month: 15,
    unit_growth_rate: 3,
    cogs_per_unit: 60,
    fixed_costs_month: 1500,
    marketing_spend_month: 1000,
    scenario_adjustments: {
      best: { volume_multiplier: 1.25, growth_multiplier: 1.5, price_multiplier: 1.1, cost_multiplier: 0.95, churn_multiplier: 0.8 },
      worst: { volume_multiplier: 0.75, growth_multiplier: 0.5, price_multiplier: 0.9, cost_multiplier: 1.1, churn_multiplier: 1.3 },
    },
  };
}

function mergeInputs(raw: any, currency: string): SimulationInputs {
  const base = defaultInputs(currency);
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    currency: raw.currency || currency,
    scenario_adjustments: {
      best: { ...base.scenario_adjustments.best, ...(raw.scenario_adjustments?.best ?? {}) },
      worst: { ...base.scenario_adjustments.worst, ...(raw.scenario_adjustments?.worst ?? {}) },
    },
  };
}

const SCENARIO_META: Record<string, { label: string; tone: 'azure' | 'emerald' | 'amber'; icon: any }> = {
  base: { label: 'Base case', tone: 'azure', icon: Calculator },
  best: { label: 'Best case', tone: 'emerald', icon: TrendingUp },
  worst: { label: 'Worst case', tone: 'amber', icon: TrendingDown },
};

function NumField({
  label,
  value,
  onChange,
  suffix,
  hint,
  step,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  suffix?: string;
  hint?: string;
  step?: string;
  disabled?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <input
          type="number"
          inputMode="decimal"
          step={step ?? 'any'}
          disabled={disabled}
          className="input-base w-full tabular-nums"
          style={suffix ? { paddingRight: '2.4rem' } : undefined}
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        />
        {suffix ? <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11.5px] text-mist-500">{suffix}</span> : null}
      </div>
    </Field>
  );
}

function money(n: number, currency: string, compact = false): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return formatMoney(n, currency, compact);
}

function monthLabel(m: number | null | undefined): string {
  if (m == null) return 'Not reached';
  return `Month ${m}`;
}

export default function SimulationsPage() {
  const { me, canWrite } = useAuth();
  const { success, error: toastError, info } = useToast();
  const currency = inputsCurrency(me.workspace.currency);
  const savedApi = useApi<{ simulations: any[] }>('/api/simulations');
  const ideasApi = useApi<{ ideas: any[] }>('/api/ideas');
  const [name, setName] = useState('');
  const [ideaId, setIdeaId] = useState('');
  const [inputs, setInputs] = useState<SimulationInputs>(() => defaultInputs(me.workspace.currency));
  const [results, setResults] = useState<SimulationResults | null>(null);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [loadedFrom, setLoadedFrom] = useState<string | null>(null);
  const [simTab, setSimTab] = useState<'base' | 'best' | 'worst'>('base');
  const [chartMetric, setChartMetric] = useState<'cash' | 'cumulative_profit' | 'revenue'>('cash');
  const [compareOverlay, setCompareOverlay] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [renameTarget, setRenameTarget] = useState<any | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const seqRef = useRef(0);
  const topRef = useRef<HTMLDivElement>(null);
  const inputsKey = JSON.stringify(inputs);

  // Auto-preview with debounce — deterministic server-side calculation.
  useEffect(() => {
    const seq = ++seqRef.current;
    const t = window.setTimeout(async () => {
      setPreviewing(true);
      setPreviewError(null);
      try {
        const res = await api<{ results: SimulationResults }>('/api/simulations/preview', { body: { inputs } });
        if (seq === seqRef.current) setResults(res.results);
      } catch (err) {
        if (seq === seqRef.current) setPreviewError(errorMessage(err));
      } finally {
        if (seq === seqRef.current) setPreviewing(false);
      }
    }, 450);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputsKey]);

  // Reset the currency when the workspace currency changes and no simulation is loaded.
  useEffect(() => {
    setInputs((prev) => (prev.currency === me.workspace.currency ? prev : { ...prev, currency: me.workspace.currency }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.workspace.currency]);

  const set = useCallback(<K extends keyof SimulationInputs>(key: K, value: SimulationInputs[K]) => {
    setInputs((prev) => ({ ...prev, [key]: value }));
    setSavedId(null);
  }, []);

  const setAdjust = useCallback((which: 'best' | 'worst', key: keyof SimulationInputs['scenario_adjustments']['best'], value: number) => {
    setInputs((prev) => ({ ...prev, scenario_adjustments: { ...prev.scenario_adjustments, [which]: { ...prev.scenario_adjustments[which], [key]: value } } }));
    setSavedId(null);
  }, []);

  function startNew() {
    setInputs(defaultInputs(me.workspace.currency));
    setName('');
    setIdeaId('');
    setSavedId(null);
    setLoadedFrom(null);
    setResults(null);
    setModelUsed(null);
    setPreviewError(null);
    setSimTab('base');
  }

  async function openSim(id: string) {
    if (loadingId) return;
    setLoadingId(id);
    try {
      const res = await api<{ simulation: any }>(`/api/simulations/${id}`);
      const sim = res.simulation;
      setInputs(mergeInputs(sim.inputs, me.workspace.currency));
      setName(sim.name || '');
      setIdeaId(sim.idea_id || '');
      setResults(sim.results || null);
      setModelUsed(sim.inputs?.model || null);
      setSavedId(sim.id);
      setLoadedFrom(sim.name || 'saved simulation');
      setSimTab('base');
      setPreviewError(null);
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      toastError('Could not open simulation', errorMessage(err));
    } finally {
      setLoadingId(null);
    }
  }

  async function save() {
    if (saving || !canWrite) return;
    setSaveError(null);
    const finalName = name.trim() || (ideaId ? `Simulation ${formatDate(new Date().toISOString(), { timeZone: me.workspace.timezone, short: true })}` : `Untitled simulation`);
    setSaving(true);
    try {
      if (savedId) {
        // Loaded simulation: inputs were changed, so save the edited version as a new copy.
        const res = await api<{ simulation: any }>('/api/simulations', {
          body: { name: finalName, idea_id: ideaId || undefined, currency, inputs: { ...inputs, currency } },
        });
        setSavedId(res.simulation.id);
        setLoadedFrom(null);
        success('Saved as a new simulation', 'The edited version was stored as a separate simulation. The original is unchanged.');
      } else {
        const res = await api<{ simulation: any }>('/api/simulations', {
          body: { name: finalName, idea_id: ideaId || undefined, currency, inputs: { ...inputs, currency } },
        });
        setSavedId(res.simulation.id);
        setLoadedFrom(null);
        success('Simulation saved', 'You can reopen, rename, duplicate or delete it from the saved list.');
      }
      setName(finalName);
      savedApi.refresh();
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api(`/api/simulations/${deleteTarget.id}`, { method: 'DELETE' });
      success('Simulation deleted');
      if (savedId === deleteTarget.id) startNew();
      setDeleteTarget(null);
      savedApi.refresh();
    } catch (err) {
      toastError('Could not delete simulation', errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  async function confirmRename() {
    if (!renameTarget || renameBusy) return;
    const v = renameValue.trim();
    if (!v) {
      toastError('Name cannot be empty');
      return;
    }
    setRenameBusy(true);
    try {
      await api(`/api/simulations/${renameTarget.id}`, { method: 'PATCH', body: { name: v } });
      if (savedId === renameTarget.id) setName(v);
      success('Simulation renamed');
      setRenameTarget(null);
      savedApi.refresh();
    } catch (err) {
      toastError('Could not rename simulation', errorMessage(err));
    } finally {
      setRenameBusy(false);
    }
  }

  const scenario = useMemo<ScenarioResult | null>(() => {
    if (!results?.scenarios?.length) return null;
    return results.scenarios.find((s) => s.scenario === simTab) ?? results.scenarios[0];
  }, [results, simTab]);

  const chartSeries = useMemo(() => {
    if (!scenario) return [];
    if (chartMetric === 'cash') return [{ name: 'Cash balance', color: '#7dd3fc', values: scenario.months.map((m) => m.cash) }];
    if (chartMetric === 'cumulative_profit') return [{ name: 'Cumulative profit', color: '#a78bfa', values: scenario.months.map((m) => m.cumulative_profit) }];
    return [
      { name: 'Revenue', color: '#7dd3fc', values: scenario.months.map((m) => m.revenue) },
      { name: 'Total costs', color: '#fbbf24', values: scenario.months.map((m) => m.cogs + m.marketing + m.fixed_costs) },
    ];
  }, [scenario, chartMetric]);
  const chartLabels = useMemo(() => (scenario ? scenario.months.map((m) => `M${m.month}`) : []), [scenario]);
  const canOverlay = chartMetric !== 'revenue';
  const overlayActive = compareOverlay && canOverlay;
  const overlaySeries = useMemo(() => {
    if (!results?.scenarios?.length) return [];
    const colors: Record<string, string> = { base: '#7dd3fc', best: '#5ee6b4', worst: '#ffc266' };
    return results.scenarios.map((s) => ({
      name: s.label || SCENARIO_META[s.scenario]?.label || s.scenario,
      color: colors[s.scenario] ?? '#7dd3fc',
      values: s.months.map((m) => (chartMetric === 'cash' ? m.cash : m.cumulative_profit)),
    }));
  }, [results, chartMetric]);

  const simulations: any[] = savedApi.data?.simulations ?? [];
  const ideas: any[] = (ideasApi.data?.ideas ?? []).filter((i: any) => !i.archived_at);
  const sub = inputs.model === 'subscription';

  if (savedApi.error && !savedApi.data) {
    return (
      <div>
        <PageHeader eyebrow="Analytics" title="Simulations" />
        <ErrorState message={savedApi.error} onRetry={savedApi.refresh} />
      </div>
    );
  }

  return (
    <div ref={topRef}>
      <PageHeader
        eyebrow="Analytics"
        title="Business Simulator"
        description="Model revenue, costs, cashflow and break-even with deterministic math — base, best and worst scenarios side by side. Every number is computed by the simulator; AI is never used for arithmetic."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={Plus} onClick={startNew}>
              New blank simulation
            </Button>
            {canWrite ? (
              <Button variant="primary" size="sm" icon={Save} loading={saving} onClick={save}>
                {savedId ? 'Save as new copy' : 'Save simulation'}
              </Button>
            ) : null}
          </>
        }
      />

      {!canWrite ? (
        <div className="mb-5">
          <InfoNote>Your role is viewer — you can calculate and inspect simulations, but saving, renaming and deleting require editor access.</InfoNote>
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        {/* LEFT: inputs + saved list */}
        <div className="space-y-5">
          <Card className="ops-panel">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="ops-heading inline-flex items-center gap-2 font-display text-[15px] font-semibold text-mist-50">
                <FlaskConical size={15} className="text-azure-300" /> Assumptions
              </h2>
              {previewing ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-azure-200">
                  <RefreshCw size={11} className="animate-spin" /> Calculating
                </span>
              ) : (
                <span className="text-[11px] text-mist-500">Live preview</span>
              )}
            </div>

            <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.07] bg-white/[0.025] p-1">
              {(
                [
                  ['subscription', 'Subscription'],
                  ['one_time', 'One-time sales'],
                ] as const
              ).map(([m, l]) => (
                <button
                  key={m}
                  onClick={() => set('model', m)}
                  disabled={!canWrite}
                  className={clsx(
                    'rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition disabled:opacity-60',
                    inputs.model === m ? 'bg-azure-500/20 text-azure-50 shadow-[inset_0_0_0_1px_rgba(109,163,255,0.35)]' : 'text-mist-400 hover:text-mist-100'
                  )}
                >
                  {l}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <NumField label="Projection horizon" value={inputs.months} onChange={(n) => set('months', Math.max(1, Math.min(120, Math.round(n))))} suffix="months" step="1" disabled={!canWrite} />
                <NumField label="Starting cash" value={inputs.starting_cash} onChange={(n) => set('starting_cash', n)} suffix={currency} step="100" disabled={!canWrite} />
              </div>

              {sub ? (
                <>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-azure-300/80">Pricing & customers</p>
                  <div className="grid grid-cols-2 gap-3">
                    <NumField label="Monthly price" value={inputs.monthly_price} onChange={(n) => set('monthly_price', n)} suffix={currency} disabled={!canWrite} />
                    <NumField label="Starting customers" value={inputs.starting_customers} onChange={(n) => set('starting_customers', n)} disabled={!canWrite} />
                    <NumField label="New customers / month" value={inputs.new_customers_per_month} onChange={(n) => set('new_customers_per_month', n)} hint="Initial volume" disabled={!canWrite} />
                    <NumField label="Volume growth / month" value={inputs.monthly_growth_rate} onChange={(n) => set('monthly_growth_rate', n)} suffix="%" hint="Applied to new customers" disabled={!canWrite} />
                    <NumField label="Monthly churn" value={inputs.monthly_churn_rate} onChange={(n) => set('monthly_churn_rate', n)} suffix="%" hint="% of customers lost" disabled={!canWrite} />
                    <NumField label="Cost to serve / customer" value={inputs.cogs_per_customer_month} onChange={(n) => set('cogs_per_customer_month', n)} suffix={currency} hint="Per month (COGS)" disabled={!canWrite} />
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-azure-300/80">Pricing & volume</p>
                  <div className="grid grid-cols-2 gap-3">
                    <NumField label="Unit price" value={inputs.unit_price} onChange={(n) => set('unit_price', n)} suffix={currency} disabled={!canWrite} />
                    <NumField label="Units sold / month" value={inputs.units_per_month} onChange={(n) => set('units_per_month', n)} hint="Initial volume" disabled={!canWrite} />
                    <NumField label="Volume growth / month" value={inputs.unit_growth_rate} onChange={(n) => set('unit_growth_rate', n)} suffix="%" disabled={!canWrite} />
                    <NumField label="Cost per unit" value={inputs.cogs_per_unit} onChange={(n) => set('cogs_per_unit', n)} suffix={currency} hint="COGS" disabled={!canWrite} />
                  </div>
                </>
              )}

              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-azure-300/80">Operating costs</p>
              <div className="grid grid-cols-2 gap-3">
                <NumField label="Fixed costs / month" value={inputs.fixed_costs_month} onChange={(n) => set('fixed_costs_month', n)} suffix={currency} hint="Salaries, tools, rent" disabled={!canWrite} />
                <NumField label="Marketing / month" value={inputs.marketing_spend_month} onChange={(n) => set('marketing_spend_month', n)} suffix={currency} disabled={!canWrite} />
              </div>
            </div>

            {/* Advanced scenarios */}
            <button
              onClick={() => setShowAdvanced((v) => !v)}
              className="mt-4 flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-left text-[12px] font-medium text-mist-300 transition hover:text-mist-100"
            >
              <span>Advanced: best & worst case adjustments</span>
              {showAdvanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {showAdvanced ? (
              <div className="mt-3 space-y-4">
                {(['best', 'worst'] as const).map((which) => (
                  <div key={which} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                    <p className={clsx('mb-1 text-[11.5px] font-semibold', which === 'best' ? 'text-emerald-300' : 'text-amber-300')}>{which === 'best' ? 'Best case multipliers' : 'Worst case multipliers'}</p>
                    <p className="mb-2.5 text-[10.5px] leading-relaxed text-mist-500">Multipliers applied to the base assumptions. 1.0 keeps the base value unchanged.</p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <NumField label="Volume ×" value={inputs.scenario_adjustments[which].volume_multiplier} onChange={(n) => setAdjust(which, 'volume_multiplier', n)} step="0.05" disabled={!canWrite} />
                      <NumField label="Growth ×" value={inputs.scenario_adjustments[which].growth_multiplier} onChange={(n) => setAdjust(which, 'growth_multiplier', n)} step="0.05" disabled={!canWrite} />
                      <NumField label="Price ×" value={inputs.scenario_adjustments[which].price_multiplier} onChange={(n) => setAdjust(which, 'price_multiplier', n)} step="0.05" disabled={!canWrite} />
                      <NumField label="Costs ×" value={inputs.scenario_adjustments[which].cost_multiplier} onChange={(n) => setAdjust(which, 'cost_multiplier', n)} step="0.05" disabled={!canWrite} />
                      {sub ? <NumField label="Churn ×" value={inputs.scenario_adjustments[which].churn_multiplier} onChange={(n) => setAdjust(which, 'churn_multiplier', n)} step="0.05" disabled={!canWrite} /> : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </Card>

          {/* Save panel */}
          <Card className="ops-panel">
            <h2 className="ops-heading mb-3 font-display text-[15px] font-semibold text-mist-50">Save this simulation</h2>
            {saveError ? (
              <div className="mb-3">
                <InfoNote tone="red">{saveError}</InfoNote>
              </div>
            ) : null}
            <div className="space-y-3">
              <Field label="Name">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Portal subscription — base plan" maxLength={120} disabled={!canWrite} />
              </Field>
              <Field label="Link to idea (optional)" hint="Saved simulations appear on the idea's linked context and can be used by agents.">
                <Select value={ideaId} onChange={(e) => setIdeaId(e.target.value)} disabled={!canWrite}>
                  <option value="">No linked idea</option>
                  {ideas.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {savedId ? (
                <p className="text-[11.5px] leading-relaxed text-mist-500">
                  {loadedFrom ? `Loaded from “${loadedFrom}”. ` : ''}This simulation is saved. Changing assumptions and saving again stores a <span className="text-mist-300">new copy</span> so the original stays intact.
                </p>
              ) : (
                <p className="text-[11.5px] leading-relaxed text-mist-500">Saving stores the assumptions, the computed results and the currency ({currency}) in your workspace database.</p>
              )}
              {canWrite ? (
                <Button variant="primary" icon={Save} loading={saving} onClick={save} className="w-full">
                  {savedId ? 'Save as new copy' : 'Save simulation'}
                </Button>
              ) : null}
            </div>
          </Card>

          {/* Saved list */}
          <Card className="ops-panel" padded={false}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3.5">
              <h2 className="ops-heading font-display text-[14px] font-semibold text-mist-50">Saved simulations</h2>
              <span className="text-[11px] tabular-nums text-mist-500">{simulations.length}</span>
            </div>
            <div className="max-h-[420px] space-y-2 overflow-y-auto p-3">
              {savedApi.loading && !savedApi.data ? (
                <>
                  <Skeleton className="h-20 rounded-xl" />
                  <Skeleton className="h-20 rounded-xl" />
                </>
              ) : simulations.length === 0 ? (
                <p className="px-2 py-3 text-[12.5px] leading-relaxed text-mist-400">No saved simulations yet. Adjust the assumptions, check the results and save the scenario to compare it later.</p>
              ) : (
                simulations.map((s) => {
                  const profit = s.base_totals?.profit;
                  return (
                    <div key={s.id} className={clsx('rounded-xl border p-3 transition', savedId === s.id ? 'border-azure-400/40 bg-azure-500/[0.08]' : 'border-white/[0.06] bg-white/[0.025]')}>
                      <div className="flex items-start justify-between gap-2">
                        <button onClick={() => openSim(s.id)} className="min-w-0 flex-1 text-left" disabled={!!loadingId}>
                          <p className="truncate text-[13px] font-medium text-mist-50 hover:text-azure-200">{s.name}</p>
                          <p className="mt-0.5 text-[10.5px] text-mist-500">
                            {s.model === 'one_time' ? 'One-time sales' : 'Subscription'} · {s.idea_name ? `${s.idea_name} · ` : ''}
                            {relative(s.created_at)}
                          </p>
                        </button>
                        {canWrite ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              onClick={() => {
                                setRenameTarget(s);
                                setRenameValue(s.name);
                              }}
                              className="rounded-md p-1.5 text-mist-500 transition hover:bg-white/[0.06] hover:text-mist-100"
                              aria-label={`Rename ${s.name}`}
                              title="Rename"
                            >
                              <Pencil size={12} />
                            </button>
                            <button onClick={() => setDeleteTarget(s)} className="rounded-md p-1.5 text-mist-500 transition hover:bg-rose-500/10 hover:text-rose-300" aria-label={`Delete ${s.name}`} title="Delete">
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ) : null}
                      </div>
                      {s.base_totals ? (
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                          <span className={clsx('font-medium tabular-nums', Number(profit) >= 0 ? 'text-emerald-300' : 'text-rose-300')}>
                            Base profit: {money(Number(profit), s.currency || currency, true)}
                          </span>
                          {s.base_totals.end_cash != null ? <span className="tabular-nums text-mist-400">End cash: {money(Number(s.base_totals.end_cash), s.currency || currency, true)}</span> : null}
                        </div>
                      ) : null}
                      <div className="mt-2.5 flex items-center gap-2">
                        <Button variant="secondary" size="sm" icon={Play} loading={loadingId === s.id} onClick={() => openSim(s.id)}>
                          Open
                        </Button>
                        {savedId === s.id ? <Badge tone="blue">Loaded</Badge> : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>

        {/* RIGHT: results */}
        <div className="min-w-0 space-y-5">
          {previewError ? (
            <InfoNote tone="red" icon={AlertTriangle}>
              Could not calculate: {previewError}
            </InfoNote>
          ) : null}

          {!results ? (
            <Card className="ops-panel">
              <div className="flex flex-col items-center px-4 py-16 text-center">
                <Calculator size={24} className="text-mist-500" />
                <p className="mt-3 font-display text-[15px] font-semibold text-mist-100">Calculating your first projection…</p>
                <p className="mt-1 text-[12.5px] text-mist-400">Results appear here automatically from your assumptions.</p>
              </div>
            </Card>
          ) : (
            <>
              {/* Scenario tabs */}
              <div className="flex flex-wrap items-center gap-2">
                {results.scenarios.map((s) => {
                  const meta = SCENARIO_META[s.scenario] ?? SCENARIO_META.base;
                  const active = simTab === s.scenario;
                  return (
                    <button
                      key={s.scenario}
                      onClick={() => setSimTab(s.scenario)}
                      className={clsx(
                        'inline-flex items-center gap-2 rounded-[4px] border px-3.5 py-1.5 text-[12.5px] font-medium transition',
                        active
                          ? s.scenario === 'best'
                            ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100'
                            : s.scenario === 'worst'
                              ? 'border-amber-400/45 bg-amber-500/15 text-amber-100'
                              : 'border-azure-400/45 bg-azure-500/15 text-azure-100'
                          : 'border-white/[0.07] bg-white/[0.025] text-mist-400 hover:border-white/15 hover:text-mist-100'
                      )}
                    >
                      <meta.icon size={13} />
                      {s.label || meta.label}
                    </button>
                  );
                })}
                {previewing ? <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-azure-200"><RefreshCw size={11} className="animate-spin" /> Updating</span> : null}
              </div>

              {scenario ? (
                <>
                  <p className="text-[12px] leading-relaxed text-mist-400">
                    <span className="font-medium text-mist-200">{scenario.label}:</span> {scenario.label_note}
                  </p>

                  {/* Headline numbers — one instrument strip, not four cards */}
                  <div className="instrument-panel sim-strip grid grid-cols-2 lg:grid-cols-4">
                    {[
                      { label: 'Total revenue', value: money(scenario.totals.revenue, currency, true), tone: 'text-mist-50' },
                      { label: 'Net profit', value: money(scenario.totals.profit, currency, true), tone: scenario.totals.profit >= 0 ? 'text-emerald-300' : 'text-rose-300' },
                      { label: 'End cash', value: money(scenario.totals.end_cash, currency, true), tone: scenario.totals.end_cash >= 0 ? 'text-mist-50' : 'text-rose-300' },
                      {
                        label: 'Gross margin',
                        value: scenario.metrics.gross_margin_pct != null ? formatPercent(scenario.metrics.gross_margin_pct / 100) : '—',
                        tone: 'text-mist-50',
                      },
                    ].map((k, i) => (
                      <div key={k.label} className="instrument-cell relative px-4 py-3.5">
                        <span aria-hidden className="absolute left-0 top-0 h-px w-10 bg-gradient-to-r from-[rgba(var(--env-a),0.85)] to-transparent" style={{ opacity: i === 0 ? 1 : 0.4 }} />
                        <p className="hud-label truncate">
                          <span className="mr-1.5 text-mist-600">0{i + 1}</span>
                          {k.label}
                        </p>
                        <p className={clsx('mt-1.5 font-display text-[21px] font-semibold leading-none tracking-tight tabular-nums', k.tone)}>{k.value}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {[
                      { label: 'Cumulative break-even', value: monthLabel(scenario.metrics.cumulative_break_even_month), good: scenario.metrics.cumulative_break_even_month != null },
                      { label: 'Monthly break-even', value: monthLabel(scenario.metrics.monthly_break_even_month), good: scenario.metrics.monthly_break_even_month != null },
                      { label: 'Funding need', value: money(scenario.metrics.funding_need, currency, true), warn: scenario.metrics.funding_need > 0 },
                      { label: 'Annual run-rate', value: money(scenario.metrics.annual_revenue_run_rate, currency, true) },
                      { label: 'Lowest cash point', value: money(scenario.metrics.lowest_cash, currency, true), warn: scenario.metrics.lowest_cash < 0 },
                      {
                        label: sub ? 'Customers at end' : 'Units at end',
                        value: formatNumber(scenario.totals.customers_end),
                      },
                      { label: 'LTV', value: scenario.metrics.ltv != null ? money(scenario.metrics.ltv, currency, true) : '—' },
                      { label: 'CAC', value: scenario.metrics.cac != null ? money(scenario.metrics.cac, currency, true) : '—' },
                      { label: 'LTV : CAC', value: scenario.metrics.ltv_cac_ratio != null ? `${scenario.metrics.ltv_cac_ratio.toFixed(1)}×` : '—' },
                      { label: 'CAC payback', value: scenario.metrics.cac_payback_months != null ? `${scenario.metrics.cac_payback_months.toFixed(1)} mo` : '—' },
                      { label: sub ? 'Customers acquired' : 'Units sold', value: formatNumber(scenario.metrics.customers_acquired) },
                      { label: 'Total costs', value: money(scenario.totals.cogs + scenario.totals.marketing + scenario.totals.fixed_costs, currency, true) },
                    ].map((k) => (
                      <div key={k.label} className="rounded-[3px] border border-white/[0.055] bg-white/[0.016] px-3.5 py-2.5">
                        <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-mist-500">{k.label}</p>
                        <p className={clsx('mt-1 truncate text-[14px] font-semibold tabular-nums', k.warn ? 'text-amber-300' : k.good ? 'text-emerald-300' : 'text-mist-100')}>{k.value}</p>
                      </div>
                    ))}
                  </div>

                  {/* Chart */}
                  <Card className="ops-panel">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="ops-heading font-display text-[14px] font-semibold text-mist-50">
                        {overlayActive ? 'Scenario overlay — base, best and worst' : `${scenario.label} — monthly projection`}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.025] p-0.5">
                          {(
                            [
                              ['cash', 'Cash'],
                              ['cumulative_profit', 'Cumulative profit'],
                              ['revenue', 'Revenue vs costs'],
                            ] as const
                          ).map(([m, l]) => (
                            <button
                              key={m}
                              onClick={() => setChartMetric(m)}
                              aria-pressed={chartMetric === m}
                              className={clsx('rounded-full px-2.5 py-1 text-[11px] font-medium transition', chartMetric === m ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-200')}
                            >
                              {l}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setCompareOverlay((v) => !v)}
                          disabled={!canOverlay}
                          aria-pressed={overlayActive}
                          title={canOverlay ? 'Overlay all three scenarios on one chart' : 'Overlay is available for cash and cumulative profit'}
                          className={clsx(
                            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-40',
                            overlayActive ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-100' : 'border-white/[0.08] bg-white/[0.03] text-mist-300 hover:border-white/20 hover:text-mist-50'
                          )}
                        >
                          <span className={clsx('h-1.5 w-1.5 rounded-full', overlayActive ? 'bg-emerald-300' : 'bg-mist-600')} />
                          Overlay scenarios
                        </button>
                      </div>
                    </div>
                    <LineChart series={overlayActive ? overlaySeries : chartSeries} labels={chartLabels} height={240} formatY={(n) => money(n, currency, true)} />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-mist-500">
                        {overlayActive
                          ? `All three real scenarios computed from the same assumptions over ${scenario.months.length} months. Break-even (${scenario.label.toLowerCase()}): ${monthLabel(scenario.metrics.cumulative_break_even_month).toLowerCase()}.`
                          : `${scenario.months.length} months projected from your assumptions. Break-even month: ${monthLabel(scenario.metrics.cumulative_break_even_month).toLowerCase()}.`}
                      </p>
                      <button onClick={() => setShowTable((v) => !v)} className="inline-flex items-center gap-1 text-[11.5px] font-medium text-azure-300 hover:text-azure-200">
                        {showTable ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        {showTable ? 'Hide' : 'Show'} month-by-month table
                      </button>
                    </div>
                    {showTable ? (
                      <div className="mt-3 max-h-[320px] overflow-auto rounded-xl border border-white/[0.06]">
                        <table className="w-full min-w-[640px] text-right text-[12px]">
                          <thead className="sticky top-0 bg-[#0c111b] text-[10.5px] uppercase tracking-[0.08em] text-mist-500">
                            <tr>
                              <th className="px-3 py-2 text-left font-medium">Month</th>
                              <th className="px-3 py-2 font-medium">{sub ? 'Customers' : 'Units'}</th>
                              <th className="px-3 py-2 font-medium">Revenue</th>
                              <th className="px-3 py-2 font-medium">COGS</th>
                              <th className="px-3 py-2 font-medium">Marketing</th>
                              <th className="px-3 py-2 font-medium">Fixed</th>
                              <th className="px-3 py-2 font-medium">Profit</th>
                              <th className="px-3 py-2 font-medium">Cash</th>
                            </tr>
                          </thead>
                          <tbody className="tabular-nums">
                            {scenario.months.map((m) => (
                              <tr key={m.month} className="border-t border-white/[0.05] text-mist-200">
                                <td className="px-3 py-1.5 text-left text-mist-400">M{m.month}</td>
                                <td className="px-3 py-1.5">{formatNumber(Math.round(m.customers))}</td>
                                <td className="px-3 py-1.5">{money(m.revenue, currency)}</td>
                                <td className="px-3 py-1.5 text-mist-400">{money(m.cogs, currency)}</td>
                                <td className="px-3 py-1.5 text-mist-400">{money(m.marketing, currency)}</td>
                                <td className="px-3 py-1.5 text-mist-400">{money(m.fixed_costs, currency)}</td>
                                <td className={clsx('px-3 py-1.5 font-medium', m.profit >= 0 ? 'text-emerald-300' : 'text-rose-300')}>{money(m.profit, currency)}</td>
                                <td className={clsx('px-3 py-1.5', m.cash < 0 ? 'text-rose-300' : 'text-mist-100')}>{money(m.cash, currency)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                  </Card>

                  {/* Compare scenarios */}
                  <Card className="ops-panel">
                    <h2 className="ops-heading mb-3 font-display text-[14px] font-semibold text-mist-50">Compare scenarios</h2>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[520px] text-right text-[12.5px]">
                        <thead>
                          <tr className="text-[10.5px] uppercase tracking-[0.1em] text-mist-500">
                            <th className="pb-2 pr-3 text-left font-medium">Metric</th>
                            {results.scenarios.map((s) => (
                              <th key={s.scenario} className={clsx('pb-2 pl-3 font-medium', simTab === s.scenario ? 'text-azure-200' : '')}>
                                {s.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {[
                            { label: 'Total revenue', get: (s: ScenarioResult) => money(s.totals.revenue, currency), raw: (s: ScenarioResult) => s.totals.revenue },
                            { label: 'Net profit', get: (s: ScenarioResult) => money(s.totals.profit, currency), raw: (s: ScenarioResult) => s.totals.profit, colored: true },
                            { label: 'End cash', get: (s: ScenarioResult) => money(s.totals.end_cash, currency), raw: (s: ScenarioResult) => s.totals.end_cash, colored: true },
                            { label: 'Funding need', get: (s: ScenarioResult) => money(s.metrics.funding_need, currency), raw: (s: ScenarioResult) => s.metrics.funding_need },
                            { label: 'Cumulative break-even', get: (s: ScenarioResult) => monthLabel(s.metrics.cumulative_break_even_month), raw: (s: ScenarioResult) => -(s.metrics.cumulative_break_even_month ?? 9999) },
                            { label: 'LTV : CAC', get: (s: ScenarioResult) => (s.metrics.ltv_cac_ratio != null ? `${s.metrics.ltv_cac_ratio.toFixed(1)}×` : '—'), raw: (s: ScenarioResult) => s.metrics.ltv_cac_ratio ?? -1 },
                          ].map((row) => (
                            <tr key={row.label} className="border-t border-white/[0.05]">
                              <td className="py-2 pr-3 text-left text-mist-400">{row.label}</td>
                              {results.scenarios.map((s) => (
                                <td
                                  key={s.scenario}
                                  className={clsx(
                                    'py-2 pl-3 font-medium',
                                    row.colored ? (row.raw(s) >= 0 ? 'text-emerald-300' : 'text-rose-300') : 'text-mist-100',
                                    simTab === s.scenario ? 'bg-azure-500/[0.06]' : ''
                                  )}
                                >
                                  {row.get(s)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-3 text-[11px] leading-relaxed text-mist-500">
                      Base, best and worst cases use the multipliers in Advanced. “Funding need” is the extra cash required to keep the balance above zero across the horizon; lowest cash point is{' '}
                      {money(scenario.metrics.lowest_cash, currency)} in the {scenario.label.toLowerCase()}.
                    </p>
                  </Card>

                  {results.notes?.length ? (
                    <Card className="ops-panel">
                      <h2 className="ops-heading mb-2 font-display text-[14px] font-semibold text-mist-50">Assumptions & method</h2>
                      <ul className="space-y-1.5">
                        {results.notes.map((n, i) => (
                          <li key={i} className="flex gap-2 text-[12px] leading-relaxed text-mist-400">
                            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-azure-400/70" />
                            {n}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 text-[11px] leading-relaxed text-mist-500">
                        Calculations run in deterministic application code on your server. Results are estimates based only on the assumptions you enter — they are not forecasts or financial advice.
                      </p>
                    </Card>
                  ) : null}
                </>
              ) : null}
            </>
          )}
        </div>
      </div>

      {/* Rename modal */}
      <Modal
        open={!!renameTarget}
        onClose={() => setRenameTarget(null)}
        title="Rename simulation"
        icon={Pencil}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameTarget(null)} disabled={renameBusy}>
              Cancel
            </Button>
            <Button variant="primary" icon={Save} loading={renameBusy} onClick={confirmRename}>
              Save name
            </Button>
          </>
        }
      >
        <Field label="Name">
          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} maxLength={120} autoFocus onKeyDown={(e) => { if (e.key === 'Enter') void confirmRename(); }} />
        </Field>
      </Modal>

      {/* Delete modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete simulation"
        description="This permanently removes the saved simulation and its stored results."
        icon={Trash2}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" icon={Trash2} loading={deleting} onClick={confirmDelete}>
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">
          Delete <span className="font-medium text-mist-50">{deleteTarget?.name}</span>? This cannot be undone. The linked idea (if any) stays in your library.
        </p>
      </Modal>
    </div>
  );
}

function inputsCurrency(c: string): string {
  return (c || 'USD').toUpperCase();
}

function relative(iso: string): string {
  const d = new Date(iso).getTime();
  if (!Number.isFinite(d)) return '';
  const diff = Date.now() - d;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(iso, { short: true });
}
