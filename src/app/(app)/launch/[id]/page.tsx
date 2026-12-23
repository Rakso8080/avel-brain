'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Globe,
  ListChecks,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatMoney, relativeTime, useApi } from '@/lib/client';
import {
  BUSINESS_TYPES,
  COMPLIANCE_STATUS_LABELS,
  LAUNCH_DOCUMENT_KINDS,
  LAUNCH_STAGES,
  LEGAL_STRUCTURES,
  REQUIREMENT_TYPE_LABELS,
  businessTypeLabel,
  legalAreaLabel,
  legalStructureLabel,
} from '@/lib/launch';
import { countryName } from '@/lib/countries';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Field,
  InfoNote,
  Input,
  Markdown,
  Modal,
  PageHeader,
  Progress,
  Select,
  Skeleton,
  Switch,
  Tabs,
  Textarea,
  useToast,
} from '@/components/ui';
import { CountryMultiSelect, CountrySelect } from '@/components/launch/CountrySelect';
import { RequirementCard } from '@/components/launch/RequirementCard';
import { useAuth } from '@/components/AuthProvider';
import type { SimulationInputs, SimulationResults } from '@/lib/types';

const FIN_DEFAULTS: SimulationInputs = {
  model: 'subscription',
  months: 24,
  starting_cash: 10000,
  monthly_price: 49,
  starting_customers: 0,
  new_customers_per_month: 15,
  monthly_growth_rate: 6,
  monthly_churn_rate: 4,
  cogs_per_customer_month: 5,
  unit_price: 200,
  units_per_month: 15,
  unit_growth_rate: 3,
  cogs_per_unit: 60,
  fixed_costs_month: 1500,
  marketing_spend_month: 1000,
  scenario_adjustments: {
    best: { volume_multiplier: 1.3, growth_multiplier: 1.4, price_multiplier: 1.05, cost_multiplier: 0.95, churn_multiplier: 0.8 },
    worst: { volume_multiplier: 0.7, growth_multiplier: 0.6, price_multiplier: 0.95, cost_multiplier: 1.1, churn_multiplier: 1.3 },
  },
};

function mergeFinance(raw: any): SimulationInputs {
  const base = FIN_DEFAULTS;
  if (!raw || typeof raw !== 'object') return { ...base, scenario_adjustments: { best: { ...base.scenario_adjustments.best }, worst: { ...base.scenario_adjustments.worst } } };
  return {
    ...base,
    ...raw,
    scenario_adjustments: {
      best: { ...base.scenario_adjustments.best, ...(raw.scenario_adjustments?.best ?? {}) },
      worst: { ...base.scenario_adjustments.worst, ...(raw.scenario_adjustments?.worst ?? {}) },
    },
  };
}

function NumInput({
  label,
  value,
  onChange,
  suffix,
  hint,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  suffix?: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <input
          type="number"
          step="any"
          disabled={disabled}
          className="input-base w-full tabular-nums"
          style={suffix ? { paddingRight: '2.5rem' } : undefined}
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        />
        {suffix ? <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-mist-500">{suffix}</span> : null}
      </div>
    </Field>
  );
}

function FinancePanel({
  launchId,
  currency,
  saved,
  canWrite,
  onSaved,
}: {
  launchId: string;
  currency: string;
  saved: any;
  canWrite: boolean;
  onSaved: () => void;
}) {
  const { success, error: toastError } = useToast();
  const [inputs, setInputs] = useState<SimulationInputs>(() => mergeFinance(saved));
  const [results, setResults] = useState<SimulationResults | null>(null);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const seqRef = useRef(0);
  const key = JSON.stringify(inputs);

  const set = <K extends keyof SimulationInputs>(k: K, v: SimulationInputs[K]) => setInputs((prev) => ({ ...prev, [k]: v }));

  useEffect(() => {
    const seq = ++seqRef.current;
    setCalculating(true);
    setCalcError(null);
    const t = window.setTimeout(async () => {
      try {
        const res = await api<{ results: SimulationResults }>('/api/simulations/preview', { body: { inputs: { ...inputs, currency } } });
        if (seq === seqRef.current) setResults(res.results);
      } catch (err) {
        if (seq === seqRef.current) setCalcError(errorMessage(err));
      } finally {
        if (seq === seqRef.current) setCalculating(false);
      }
    }, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, currency]);

  async function save() {
    if (saving || !canWrite) return;
    setSaving(true);
    try {
      await api(`/api/launch/${launchId}`, { method: 'PATCH', body: { answers: { finance: { ...inputs, currency } } } });
      success('Financial assumptions saved', 'The deterministic simulator results are now available for the financial plan document.');
      onSaved();
    } catch (err) {
      toastError('Could not save assumptions', errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const base = results?.scenarios[0];
  return (
    <div className="mt-5 rounded-2xl border border-white/[0.07] bg-black/20 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
            <Wallet size={15} className="text-emerald-300" /> Deterministic finance check
          </h4>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-mist-400">
            Enter your assumptions. The server calculates all numbers with fixed formulas; AI is not used for arithmetic. Base, optimistic and pessimistic cases are forecasts, not guarantees. Save the assumptions to include them in your financial plan.
          </p>
        </div>
        <Badge tone="green">Deterministic</Badge>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Revenue model">
          <Select value={inputs.model} onChange={(e) => set('model', e.target.value as any)} disabled={!canWrite}>
            <option value="subscription">Subscription</option>
            <option value="one_time">One-time sales</option>
          </Select>
        </Field>
        <NumInput label="Projection period" value={inputs.months} onChange={(n) => set('months', Math.max(1, Math.min(120, Math.round(n))))} suffix="months" disabled={!canWrite} />
        <NumInput label="Starting cash" value={inputs.starting_cash} onChange={(n) => set('starting_cash', n)} suffix={currency} disabled={!canWrite} />
        <NumInput label="Fixed costs / month" value={inputs.fixed_costs_month} onChange={(n) => set('fixed_costs_month', n)} suffix={currency} disabled={!canWrite} />
        {inputs.model === 'subscription' ? (
          <>
            <NumInput label="Monthly price" value={inputs.monthly_price} onChange={(n) => set('monthly_price', n)} suffix={currency} disabled={!canWrite} />
            <NumInput label="Starting customers" value={inputs.starting_customers} onChange={(n) => set('starting_customers', n)} disabled={!canWrite} />
            <NumInput label="New customers (month 1)" value={inputs.new_customers_per_month} onChange={(n) => set('new_customers_per_month', n)} disabled={!canWrite} />
            <NumInput label="Monthly growth" value={inputs.monthly_growth_rate} onChange={(n) => set('monthly_growth_rate', n)} suffix="%" disabled={!canWrite} />
            <NumInput label="Monthly churn" value={inputs.monthly_churn_rate} onChange={(n) => set('monthly_churn_rate', n)} suffix="%" disabled={!canWrite} />
            <NumInput label="Cost to serve / customer / month" value={inputs.cogs_per_customer_month} onChange={(n) => set('cogs_per_customer_month', n)} suffix={currency} disabled={!canWrite} />
          </>
        ) : (
          <>
            <NumInput label="Unit price" value={inputs.unit_price} onChange={(n) => set('unit_price', n)} suffix={currency} disabled={!canWrite} />
            <NumInput label="Units sold (month 1)" value={inputs.units_per_month} onChange={(n) => set('units_per_month', n)} disabled={!canWrite} />
            <NumInput label="Monthly unit growth" value={inputs.unit_growth_rate} onChange={(n) => set('unit_growth_rate', n)} suffix="%" disabled={!canWrite} />
            <NumInput label="Cost per unit" value={inputs.cogs_per_unit} onChange={(n) => set('cogs_per_unit', n)} suffix={currency} disabled={!canWrite} />
          </>
        )}
        <NumInput label="Marketing spend / month" value={inputs.marketing_spend_month} onChange={(n) => set('marketing_spend_month', n)} suffix={currency} disabled={!canWrite} />
      </div>

      {calcError ? <div className="mt-3"><InfoNote tone="red">{calcError}</InfoNote></div> : null}
      {base ? (
        <div className="mt-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-mist-500">
            Base case forecast{calculating ? ' · calculating…' : ''}
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total revenue', value: formatMoney(base.totals.revenue, currency) },
              { label: 'Total profit', value: formatMoney(base.totals.profit, currency) },
              { label: 'End cash', value: formatMoney(base.totals.end_cash, currency) },
              { label: 'Funding need', value: formatMoney(base.metrics.funding_need, currency) },
              { label: 'First profitable month', value: base.metrics.monthly_break_even_month ? `Month ${base.metrics.monthly_break_even_month}` : 'Not reached' },
              { label: 'Cumulative break-even', value: base.metrics.cumulative_break_even_month ? `Month ${base.metrics.cumulative_break_even_month}` : 'Not reached' },
              { label: 'Gross margin', value: base.metrics.gross_margin_pct != null ? `${base.metrics.gross_margin_pct}%` : '—' },
              { label: 'Blended CAC', value: base.metrics.cac != null ? formatMoney(base.metrics.cac, currency) : '—' },
            ].map((m) => (
              <div key={m.label} className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5">
                <p className="text-[10.5px] uppercase tracking-[0.08em] text-mist-500">{m.label}</p>
                <p className="mt-1 font-display text-[15px] font-semibold tabular-nums text-mist-50">{m.value}</p>
              </div>
            ))}
          </div>
          {results?.notes?.length ? (
            <ul className="mt-2 space-y-1 text-[11.5px] leading-relaxed text-mist-400">
              {results.notes.slice(0, 3).map((n, i) => (
                <li key={i}>• {n}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" icon={Save} loading={saving} disabled={!canWrite || calculating} onClick={save}>
          Save assumptions for documents
        </Button>
        <Link href="/simulations" className="btn btn-secondary btn-sm">
          Open full simulator <ArrowRight size={13} />
        </Link>
        {saved ? <span className="text-[11.5px] text-emerald-300/90">Saved assumptions are available for the financial plan.</span> : <span className="text-[11.5px] text-mist-500">Not saved yet.</span>}
      </div>
    </div>
  );
}

export default function LaunchDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const router = useRouter();
  const { canWrite } = useAuth();
  const { success, error: toastError, info } = useToast();
  const detail = useApi<any>(`/api/launch/${id}`);
  const [tab, setTab] = useState('roadmap');
  const [stage, setStage] = useState(1);
  const [stageInit, setStageInit] = useState(false);
  const [taskBusy, setTaskBusy] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskBusy, setNewTaskBusy] = useState(false);
  const [noteTask, setNoteTask] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [researchBusy, setResearchBusy] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [recheckBusy, setRecheckBusy] = useState(false);
  const [recheckResult, setRecheckResult] = useState<any | null>(null);
  const [reqFilter, setReqFilter] = useState('all');
  const [addReqOpen, setAddReqOpen] = useState(false);
  const [reqBusy, setReqBusy] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);
  const [reqForm, setReqForm] = useState({
    title: '',
    country: '',
    area: 'company_registration',
    requirement_type: 'unverified',
    confidence: 'low',
    summary: '',
    applies_reason: '',
    action: '',
    unresolved_questions: '',
    source_title: '',
    source_url: '',
    source_official: false,
    status: 'not_investigated',
  });
  const [docBusy, setDocBusy] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [docOpen, setDocOpen] = useState<any | null>(null);
  const [docEdit, setDocEdit] = useState(false);
  const [docDraft, setDocDraft] = useState({ title: '', content: '', status: 'draft' });
  const [docSaving, setDocSaving] = useState(false);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [msg, setMsg] = useState('');
  const [asking, setAsking] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupForm, setSetupForm] = useState<any>(null);
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const data = detail.data;
  const l = data?.launch;
  const runs: any[] = data?.research_runs ?? [];
  const latestRun = runs[0] ?? null;
  const researchActive = l?.legal_research_status === 'queued' || l?.legal_research_status === 'researching' || latestRun?.status === 'queued' || latestRun?.status === 'running';

  useEffect(() => {
    if (data?.launch && !stageInit) {
      setStage(data.launch.current_stage || 1);
      setStageInit(true);
    }
  }, [data, stageInit]);

  useEffect(() => {
    if (!researchActive) return;
    const t = window.setInterval(() => detail.refresh(), 3000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [researchActive]);

  const stageDef = LAUNCH_STAGES.find((s) => s.n === stage) ?? LAUNCH_STAGES[0];
  const stageTasks = useMemo(() => (data?.tasks ?? []).filter((t: any) => t.stage === stage), [data, stage]);
  const stageProgress = useMemo(() => (data?.stage_progress ?? []).find((s: any) => s.n === stage), [data, stage]);
  const requirements: any[] = data?.requirements ?? [];
  const docs: any[] = data?.documents ?? [];
  const filteredReqs = requirements.filter((r) => reqFilter === 'all' || r.requirement_type === reqFilter || r.status === reqFilter);

  const openStage = useCallback(
    async (n: number) => {
      setStage(n);
      if (l && n !== l.current_stage && canWrite) {
        try {
          await api(`/api/launch/${id}`, { method: 'PATCH', body: { current_stage: n } });
          detail.refresh();
        } catch {
          /* navigation still works even if saving the current stage fails */
        }
      }
    },
    [canWrite, detail, id, l]
  );

  async function toggleTask(task: any) {
    if (!canWrite || taskBusy) return;
    setTaskBusy(task.id);
    try {
      await api(`/api/launch/${id}/tasks`, { method: 'PATCH', body: { task_id: task.id, status: task.status === 'done' ? 'todo' : 'done' } });
      detail.refresh();
    } catch (err) {
      toastError('Could not update task', errorMessage(err));
    } finally {
      setTaskBusy(null);
    }
  }

  async function addTask() {
    if (!canWrite || newTaskBusy) return;
    const title = newTaskTitle.trim();
    if (title.length < 2) return;
    setNewTaskBusy(true);
    try {
      await api(`/api/launch/${id}/tasks`, { body: { stage, title } });
      setNewTaskTitle('');
      detail.refresh();
    } catch (err) {
      toastError('Could not add task', errorMessage(err));
    } finally {
      setNewTaskBusy(false);
    }
  }

  async function saveTaskNote(taskId: string) {
    if (!canWrite) return;
    try {
      await api(`/api/launch/${id}/tasks`, { method: 'PATCH', body: { task_id: taskId, evidence: noteText } });
      setNoteTask(null);
      setNoteText('');
      detail.refresh();
      success('Evidence note saved');
    } catch (err) {
      toastError('Could not save note', errorMessage(err));
    }
  }

  async function deleteTask(taskId: string) {
    if (!canWrite) return;
    try {
      await api(`/api/launch/${id}/tasks`, { method: 'DELETE', body: { task_id: taskId } });
      detail.refresh();
    } catch (err) {
      toastError('Could not delete task', errorMessage(err));
    }
  }

  async function startResearch() {
    if (researchBusy || !canWrite) return;
    setResearchError(null);
    setResearchBusy(true);
    try {
      await api(`/api/launch/${id}/research`, { body: {} });
      success('Legal research started', 'The agent is searching real sources and mapping possible requirements. You will see results here when the run finishes.');
      detail.refresh();
    } catch (err) {
      const m = errorMessage(err);
      setResearchError(m);
      toastError('Legal research could not start', m);
    } finally {
      setResearchBusy(false);
    }
  }

  async function recheckSources() {
    if (recheckBusy || !canWrite) return;
    setRecheckBusy(true);
    setRecheckResult(null);
    try {
      const res = await api<any>(`/api/launch/${id}/compliance`, { method: 'PUT', body: {} });
      setRecheckResult(res);
      detail.refresh();
      info('Source recheck finished', `${res.checked} fetched · ${res.changed} changed · ${res.failed} failed`);
    } catch (err) {
      toastError('Source recheck failed', errorMessage(err));
    } finally {
      setRecheckBusy(false);
    }
  }

  async function addManualRequirement() {
    if (reqBusy || !canWrite) return;
    setReqError(null);
    if (reqForm.title.trim().length < 2) return setReqError('Enter a requirement title.');
    setReqBusy(true);
    try {
      await api(`/api/launch/${id}/compliance`, { body: reqForm });
      setAddReqOpen(false);
      setReqForm({ title: '', country: '', area: 'company_registration', requirement_type: 'unverified', confidence: 'low', summary: '', applies_reason: '', action: '', unresolved_questions: '', source_title: '', source_url: '', source_official: false, status: 'not_investigated' });
      success('Compliance item added', 'Link a real source and verify it before marking it completed.');
      detail.refresh();
    } catch (err) {
      setReqError(errorMessage(err));
    } finally {
      setReqBusy(false);
    }
  }

  async function generateDoc(kind: string) {
    if (docBusy || !canWrite) return;
    setDocError(null);
    setDocBusy(kind);
    try {
      await api(`/api/launch/${id}/documents`, { body: { kind } });
      success('Document generated', 'Review it, edit anything that is wrong, and mark it final when you are satisfied.');
      detail.refresh();
    } catch (err) {
      const m = errorMessage(err);
      setDocError(m);
      toastError('Document generation failed', m);
    } finally {
      setDocBusy(null);
    }
  }

  function openDoc(doc: any) {
    setDocOpen(doc);
    setDocDraft({ title: doc.title, content: doc.content, status: doc.status });
    setDocEdit(false);
  }

  async function saveDoc() {
    if (!docOpen || docSaving) return;
    setDocSaving(true);
    try {
      await api(`/api/launch/${id}/documents`, { method: 'PATCH', body: { document_id: docOpen.id, ...docDraft } });
      success('Document saved');
      setDocOpen(null);
      detail.refresh();
    } catch (err) {
      toastError('Could not save document', errorMessage(err));
    } finally {
      setDocSaving(false);
    }
  }

  async function deleteDoc(docId: string) {
    if (!canWrite) return;
    try {
      await api(`/api/launch/${id}/documents`, { method: 'DELETE', body: { document_id: docId } });
      setDocOpen(null);
      documentDeletedToast();
      detail.refresh();
    } catch (err) {
      toastError('Could not delete document', errorMessage(err));
    }
  }
  function documentDeletedToast() {
    success('Document deleted');
  }

  function downloadDoc(doc: any) {
    const blob = new Blob([doc.content || ''], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(doc.title || 'document').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 80)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function sendMessage(text?: string) {
    const content = (text ?? msg).trim();
    if (!content || asking) return;
    const history = messages.slice(-8);
    setMessages((prev) => [...prev, { role: 'user', content }]);
    setMsg('');
    setAsking(true);
    try {
      const res = await api<{ reply: string }>(`/api/launch/${id}/assistant`, { body: { message: content, history, stage } });
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply || 'No answer was returned.' }]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', content: `I could not answer: ${errorMessage(err)}` }]);
    } finally {
      setAsking(false);
    }
  }

  function openSetup() {
    if (!l) return;
    setSetupForm({
      name: l.name,
      concept: l.concept || '',
      business_type: l.business_type || 'undecided',
      industry: l.industry || '',
      legal_structure: l.legal_structure || 'undecided',
      founder_country: l.founder_country || '',
      registration_country: l.registration_country || '',
      operating_countries: l.operating_countries || [],
      sales_countries: l.sales_countries || [],
      sells_worldwide: !!l.sells_worldwide,
      remote: !!l.remote,
      budget: l.budget != null ? String(l.budget) : '',
      currency: l.currency || 'USD',
      customer_type: l.customer_type || '',
      experience: l.experience || '',
    });
    setSetupError(null);
    setSetupOpen(true);
  }

  async function saveSetup() {
    if (!setupForm || setupBusy) return;
    setSetupBusy(true);
    setSetupError(null);
    try {
      await api(`/api/launch/${id}`, {
        method: 'PATCH',
        body: {
          ...setupForm,
          budget: setupForm.budget === '' ? null : Number(setupForm.budget),
        },
      });
      success('Launch setup updated', 'The jurisdiction matrix now reflects the new answers.');
      setSetupOpen(false);
      detail.refresh();
    } catch (err) {
      setSetupError(errorMessage(err));
    } finally {
      setSetupBusy(false);
    }
  }

  async function markLaunched() {
    if (!canWrite) return;
    try {
      await api(`/api/launch/${id}`, { method: 'PATCH', body: { status: 'launched', current_stage: 10 } });
      success('Marked as launched', 'Stage 10 now helps you track growth and recheck obligations.');
      detail.refresh();
    } catch (err) {
      toastError('Could not update status', errorMessage(err));
    }
  }

  async function deleteLaunch() {
    if (deleting) return;
    setDeleting(true);
    try {
      await api(`/api/launch/${id}`, { method: 'DELETE' });
      success('Launch project deleted');
      router.push('/launch');
    } catch (err) {
      toastError('Could not delete launch', errorMessage(err));
      setDeleting(false);
    }
  }

  if (detail.loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 rounded-3xl" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-96 rounded-3xl lg:col-span-2" />
          <Skeleton className="h-96 rounded-3xl" />
        </div>
      </div>
    );
  }
  if (detail.error && !data) {
    return (
      <div>
        <PageHeader title="AVEL Launch" />
        <ErrorState message={detail.error} onRetry={detail.refresh} />
      </div>
    );
  }
  if (!l) return null;

  const matrix = [
    { label: 'Founder residence', value: countryName(l.founder_country) || 'Not decided', note: 'Where the owners live and work. Can trigger personal tax and reporting duties.' },
    { label: 'Establishment', value: countryName(l.registration_country) || 'Not decided', note: 'Where the entity is registered. Company, tax and employment rules often start here.' },
    { label: 'Operations', value: (l.operating_countries || []).map((c: string) => countryName(c)).join(', ') || (l.remote ? 'Remote / no fixed premises' : 'Not specified'), note: 'Where staff, stock or physical activities are located.' },
    { label: 'Sales markets', value: l.sells_worldwide ? 'Worldwide' : (l.sales_countries || []).map((c: string) => countryName(c)).join(', ') || 'Domestic / not decided', note: 'Where customers are. Consumer, privacy, tax and customs rules can follow the customer.' },
  ];

  return (
    <div>
      <Link href="/launch" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-mist-400 transition hover:text-mist-100">
        <ArrowLeft size={14} /> All launch projects
      </Link>

      <PageHeader
        eyebrow={`AVEL LAUNCH · Stage ${l.current_stage}/10`}
        title={l.name}
        description={l.concept || 'Add a concept description in Edit setup so the AI builder and document drafts have context.'}
        actions={
          <>
            {canWrite ? (
              <Button variant="secondary" size="sm" icon={Pencil} onClick={openSetup}>
                Edit setup
              </Button>
            ) : null}
            {canWrite && l.status === 'active' && l.current_stage >= 9 ? (
              <Button variant="primary" size="sm" icon={Rocket} onClick={markLaunched}>
                Mark launched
              </Button>
            ) : null}
            {canWrite ? (
              <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeleteOpen(true)} aria-label="Delete launch project" />
            ) : null}
          </>
        }
      />

      {/* Overview strip */}
      <Card padded={false} className="mb-5 overflow-hidden rounded-3xl">
        <div className="relative">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(59,139,255,0.18),transparent_58%)]" />
          <div className="relative p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={l.status === 'launched' ? 'green' : l.status === 'archived' ? 'neutral' : 'blue'}>{l.status}</Badge>
                <Badge tone="neutral">{businessTypeLabel(l.business_type)}</Badge>
                <Badge tone="neutral">{legalStructureLabel(l.legal_structure)}</Badge>
                {countryName(l.registration_country) ? <Badge tone="neutral"><Globe size={10} /> {countryName(l.registration_country)}</Badge> : null}
                {l.sells_worldwide ? <Badge tone="cyan">Worldwide sales</Badge> : null}
                {l.idea_id && data.launch.idea_name ? <Badge tone="violet">Idea: {l.idea_name}</Badge> : null}
                <Badge tone={l.legal_research_status === 'completed' ? 'green' : l.legal_research_status === 'failed' ? 'red' : l.legal_research_status === 'not_started' ? 'neutral' : 'blue'}>
                  Legal research: {String(l.legal_research_status || 'not_started').replace(/_/g, ' ')}
                </Badge>
              </div>
              <div className="min-w-[220px] flex-1 sm:max-w-xs">
                <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                  <span className="text-mist-400">Overall progress</span>
                  <span className="font-medium text-mist-100 tabular-nums">
                    {data.progress.done}/{data.progress.total} tasks · {data.progress.percent}%
                  </span>
                </div>
                <Progress value={data.progress.percent} tone={data.progress.percent === 100 ? 'green' : 'blue'} />
                <p className="mt-1.5 text-[11px] text-mist-500">
                  {data.progress.stages_complete}/10 stages complete · {data.compliance_summary.total} compliance items ({data.compliance_summary.unverified} unverified) · {docs.length} documents
                </p>
              </div>
            </div>

            {/* Interactive roadmap map */}
            <ol className="mt-5 grid grid-cols-5 gap-2 lg:grid-cols-10" aria-label="Launch stages">
              {LAUNCH_STAGES.map((s) => {
                const sp = (data.stage_progress ?? []).find((x: any) => x.n === s.n);
                const active = s.n === stage && tab === 'roadmap';
                const done = !!sp?.complete;
                return (
                  <li key={s.n}>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('roadmap');
                        openStage(s.n);
                      }}
                      className={clsx(
                        'group flex w-full flex-col items-start gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-all',
                        active
                          ? 'border-azure-400/45 bg-azure-500/15 shadow-[0_0_0_1px_rgba(99,166,255,0.12),0_8px_30px_-14px_rgba(59,139,255,0.6)]'
                          : done
                            ? 'border-emerald-400/20 bg-emerald-400/[0.05] hover:border-emerald-400/40'
                            : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.045]'
                      )}
                      aria-current={active ? 'step' : undefined}
                    >
                      <span className="flex w-full items-center justify-between">
                        <span
                          className={clsx(
                            'flex h-6 w-6 items-center justify-center rounded-full border text-[10.5px] font-semibold',
                            done
                              ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-200'
                              : active
                                ? 'border-azure-300/60 bg-azure-400/20 text-azure-100'
                                : 'border-white/10 bg-white/[0.04] text-mist-400'
                          )}
                        >
                          {done ? <Check size={12} /> : s.n}
                        </span>
                        {sp && sp.total > 0 ? <span className="text-[10px] tabular-nums text-mist-500">{sp.done}/{sp.total}</span> : null}
                      </span>
                      <span className={clsx('text-[11.5px] font-medium leading-tight', active ? 'text-mist-50' : 'text-mist-300')}>{s.title}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </Card>

      <div className="mb-5">
        <Tabs
          tabs={[
            { key: 'roadmap', label: 'Roadmap', icon: ListChecks },
            { key: 'compliance', label: 'Legal & compliance', icon: Scale },
            { key: 'documents', label: 'Documents', icon: FileText, count: docs.length },
            { key: 'assistant', label: 'AI Business Builder', icon: MessageSquare },
          ]}
          active={tab}
          onChange={setTab}
        />
      </div>

      {/* ROADMAP TAB */}
      {tab === 'roadmap' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0 space-y-4">
            <Card className="rounded-3xl">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-azure-300/80">Stage {stageDef.n} of 10</p>
                  <h2 className="mt-1 font-display text-[22px] font-semibold tracking-tight text-mist-50">{stageDef.title}</h2>
                  <p className="mt-1 text-[13px] font-medium text-azure-200/90">{stageDef.tagline}</p>
                  <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-mist-300">{stageDef.what}</p>
                </div>
                {stageProgress ? (
                  <div className="w-full max-w-[200px]">
                    <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                      <span className="text-mist-400">Stage tasks</span>
                      <span className="tabular-nums text-mist-200">{stageProgress.done}/{stageProgress.total}</span>
                    </div>
                    <Progress value={stageProgress.percent} tone={stageProgress.complete ? 'green' : 'blue'} />
                    {stageProgress.complete ? (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-emerald-300"><CheckCircle2 size={11} /> Required tasks done</p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {/* Stage-specific panels */}
              {stage === 3 ? (
                <div className="mt-5 rounded-2xl border border-white/[0.07] bg-black/20 p-4">
                  <h4 className="inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                    <Globe size={15} className="text-azure-300" /> Your jurisdiction matrix
                  </h4>
                  <p className="mt-1 text-[12px] leading-relaxed text-mist-400">
                    Residence, registration, operations and customer locations are separate questions. Cross-border activity can create obligations in more than one country. Confirm the analysis with a qualified adviser.
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {matrix.map((m) => (
                      <div key={m.label} className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5">
                        <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">{m.label}</p>
                        <p className="mt-1 text-[13px] font-medium text-mist-100">{m.value}</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-mist-400">{m.note}</p>
                      </div>
                    ))}
                  </div>
                  {canWrite ? (
                    <Button variant="secondary" size="sm" icon={Pencil} className="mt-3" onClick={openSetup}>
                      Update geography & structure
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {stage === 4 ? (
                <div className="mt-5 rounded-2xl border border-amber-400/20 bg-amber-400/[0.045] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h4 className="inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                        <Scale size={15} className="text-amber-300" /> Legal & regulatory research
                      </h4>
                      <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-mist-300">
                        Research maps possible requirements for your jurisdictions and business type from real web search results. Every finding keeps its source, check date, confidence and unresolved questions. It needs your AI provider and a connected search provider (Tavily, Brave or Serper). Without them, no findings are created.
                      </p>
                      <p className="mt-1.5 text-[11.5px] leading-relaxed text-amber-100/80">
                        AVEL BRAIN is not a law firm. It never marks a requirement verified or completed for you, and it cannot guarantee compliance. High-risk items need official or professional confirmation.
                      </p>
                    </div>
                    {canWrite ? (
                      <Button variant="primary" size="sm" icon={Sparkles} loading={researchBusy || researchActive} onClick={startResearch} disabled={researchActive}>
                        {researchActive ? 'Researching…' : latestRun?.status === 'completed' ? 'Run research again' : 'Start legal research'}
                      </Button>
                    ) : null}
                  </div>
                  {researchError ? <div className="mt-3"><InfoNote tone="red">{researchError}</InfoNote></div> : null}
                  {l.legal_research_error && !researchError ? <div className="mt-3"><InfoNote tone="red">Last run failed: {l.legal_research_error}</InfoNote></div> : null}
                  {latestRun ? (
                    <div className="mt-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5 text-[12px] text-mist-300">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={latestRun.status === 'completed' ? 'green' : latestRun.status === 'failed' ? 'red' : 'blue'}>{latestRun.status}</Badge>
                        <span>Provider: {latestRun.provider || 'unknown'}</span>
                        <span>· {latestRun.sources_count} sources · {latestRun.requirements_count} findings</span>
                        <span>· {relativeTime(latestRun.created_at)}</span>
                      </div>
                      {latestRun.summary ? <p className="mt-1.5 leading-relaxed text-mist-400">{latestRun.summary}</p> : null}
                      {latestRun.error ? <p className="mt-1.5 text-rose-300">{latestRun.error}</p> : null}
                    </div>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" icon={ShieldCheck} onClick={() => setTab('compliance')}>
                      Open compliance ({requirements.length})
                    </Button>
                    {canWrite ? (
                      <Button variant="secondary" size="sm" icon={RefreshCw} loading={recheckBusy} onClick={recheckSources} disabled={requirements.length === 0}>
                        Recheck source pages
                      </Button>
                    ) : null}
                  </div>
                  {recheckResult ? (
                    <p className="mt-2 text-[11.5px] leading-relaxed text-mist-400">
                      Checked {recheckResult.checked} pages · {recheckResult.changed} changed · {recheckResult.baseline} baseline saved · {recheckResult.failed} failed. {recheckResult.note}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {stage === 5 ? (
                <FinancePanel
                  launchId={id}
                  currency={l.currency || 'USD'}
                  saved={l.answers?.finance}
                  canWrite={canWrite}
                  onSaved={() => detail.refresh()}
                />
              ) : null}

              {/* Tasks */}
              <div className="mt-6">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <h3 className="font-display text-[15px] font-semibold text-mist-50">Tasks for this stage</h3>
                  <span className="text-[11.5px] text-mist-500">Only you can mark a task done</span>
                </div>
                <div className="space-y-2">
                  {stageTasks.length === 0 ? <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-4 text-[12.5px] text-mist-400">No tasks in this stage yet. Add one below.</p> : null}
                  {stageTasks.map((t: any) => {
                    const done = t.status === 'done';
                    return (
                      <div key={t.id} className={clsx('rounded-xl border px-3 py-3 transition-colors', done ? 'border-emerald-400/15 bg-emerald-400/[0.035]' : 'border-white/[0.06] bg-white/[0.02]')}>
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            disabled={!canWrite || taskBusy === t.id}
                            onClick={() => toggleTask(t)}
                            aria-label={done ? `Mark "${t.title}" as not done` : `Mark "${t.title}" as done`}
                            aria-pressed={done}
                            className={clsx(
                              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition',
                              done ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200' : 'border-white/15 bg-white/[0.03] text-transparent hover:border-azure-400/50 hover:bg-azure-400/10',
                              !canWrite && 'cursor-not-allowed opacity-60'
                            )}
                          >
                            <Check size={12} />
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className={clsx('text-[13px] font-medium leading-snug', done ? 'text-mist-300 line-through decoration-mist-600' : 'text-mist-100')}>{t.title}</p>
                              {t.required ? <Badge tone="neutral">Required</Badge> : <Badge tone="neutral">Optional</Badge>}
                              {t.status === 'in_progress' ? <Badge tone="blue">In progress</Badge> : null}
                              {t.status === 'blocked' ? <Badge tone="red">Blocked</Badge> : null}
                            </div>
                            {t.detail ? <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">{t.detail}</p> : null}
                            {t.evidence ? (
                              <p className="mt-2 rounded-lg border border-white/[0.06] bg-black/20 px-2.5 py-1.5 text-[12px] leading-relaxed text-mist-300">
                                <span className="font-medium text-mist-200">Evidence note:</span> {t.evidence}
                              </p>
                            ) : null}
                            {noteTask === t.id ? (
                              <div className="mt-2">
                                <Textarea rows={2} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="What evidence exists for this task? e.g. link to notes, reference number, who confirmed it." />
                                <div className="mt-1.5 flex gap-2">
                                  <Button variant="primary" size="sm" icon={Save} onClick={() => saveTaskNote(t.id)} disabled={!canWrite}>Save note</Button>
                                  <Button variant="ghost" size="sm" onClick={() => setNoteTask(null)}>Cancel</Button>
                                </div>
                              </div>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            {canWrite ? (
                              <>
                                {t.evidence ? (
                                  <span className="mr-1 text-[11px] text-mist-500">{relativeTime(t.updated_at)}</span>
                                ) : null}
                                <button
                                  type="button"
                                  className="rounded-lg p-1.5 text-mist-500 transition hover:bg-white/8 hover:text-mist-100"
                                  aria-label={`Add evidence note to "${t.title}"`}
                                  title="Add evidence note"
                                  onClick={() => {
                                    setNoteTask(noteTask === t.id ? null : t.id);
                                    setNoteText(t.evidence || '');
                                  }}
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="rounded-lg p-1.5 text-mist-600 transition hover:bg-rose-500/10 hover:text-rose-300"
                                  aria-label={`Delete task "${t.title}"`}
                                  title="Delete task"
                                  onClick={() => deleteTask(t.id)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {canWrite ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Input
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addTask();
                        }
                      }}
                      placeholder={`Add a task to stage ${stage}…`}
                      className="min-w-[200px] flex-1"
                      aria-label="New task title"
                    />
                    <Button variant="secondary" size="sm" icon={Plus} loading={newTaskBusy} onClick={addTask} disabled={newTaskTitle.trim().length < 2}>
                      Add task
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-4">
                <Button variant="ghost" size="sm" icon={ArrowLeft} disabled={stage <= 1} onClick={() => openStage(Math.max(1, stage - 1))}>
                  Previous stage
                </Button>
                <Button variant="secondary" size="sm" onClick={() => { setTab('assistant'); }} icon={MessageSquare}>
                  Ask the Business Builder about this stage
                </Button>
                <Button variant="secondary" size="sm" disabled={stage >= 10} onClick={() => openStage(Math.min(10, stage + 1))}>
                  Next stage <ArrowRight size={14} />
                </Button>
              </div>
            </Card>
          </div>

          {/* Side panel */}
          <div className="space-y-4">
            <Card className="rounded-3xl">
              <h3 className="inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                <Clock size={15} className="text-azure-300" /> Stage guide
              </h3>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Why it matters</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-mist-300">{stageDef.why}</p>
              <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Estimated effort</p>
              <p className="mt-1 text-[12.5px] text-mist-200">{stageDef.effort}</p>
              <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Deliverables</p>
              <ul className="mt-1.5 space-y-1">
                {stageDef.deliverables.map((d) => (
                  <li key={d} className="flex items-start gap-1.5 text-[12.5px] text-mist-300">
                    <Circle size={6} className="mt-1.5 shrink-0 fill-azure-300/70 text-azure-300/70" /> {d}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Documents you may need</p>
              <ul className="mt-1.5 space-y-1">
                {stageDef.requiredDocs.map((d) => (
                  <li key={d} className="flex items-start gap-1.5 text-[12.5px] text-mist-300">
                    <FileText size={12} className="mt-0.5 shrink-0 text-mist-500" /> {d}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Dependencies</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-mist-300">
                {stage === 1
                  ? 'None. Start here.'
                  : stageProgress?.unlocked
                    ? `Required tasks from stage ${stage - 1} are done. You can proceed.`
                    : `Stage ${stage - 1} still has required tasks open. You can explore this stage, but finish the earlier required tasks for a reliable plan.`}
              </p>
            </Card>
            <Card className="rounded-3xl">
              <h3 className="inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                <ShieldCheck size={15} className="text-emerald-300" /> Compliance snapshot
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  { label: 'Confirmed', value: data.compliance_summary.by_type?.confirmed ?? 0, tone: 'text-emerald-300' },
                  { label: 'Conditional', value: data.compliance_summary.by_type?.conditional ?? 0, tone: 'text-amber-300' },
                  { label: 'Good practice', value: data.compliance_summary.by_type?.recommended ?? 0, tone: 'text-azure-300' },
                  { label: 'Unverified', value: data.compliance_summary.by_type?.unverified ?? 0, tone: 'text-rose-300' },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                    <p className={clsx('font-display text-lg font-semibold tabular-nums', s.tone)}>{s.value}</p>
                    <p className="text-[11px] text-mist-400">{s.label}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11.5px] leading-relaxed text-mist-500">
                Counts describe tracked research items, not a compliance score. Verified or completed items require your evidence.
              </p>
              <Button variant="secondary" size="sm" className="mt-3 w-full" icon={Scale} onClick={() => setTab('compliance')}>
                Open compliance tracker
              </Button>
            </Card>
          </div>
        </div>
      ) : null}

      {/* COMPLIANCE TAB */}
      {tab === 'compliance' ? (
        <div className="space-y-4">
          <Card className="rounded-3xl">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="inline-flex items-center gap-2 font-display text-[17px] font-semibold text-mist-50">
                  <Scale size={18} className="text-amber-300" /> Compliance tracker for {l.name}
                </h2>
                <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-mist-300">
                  Use the four labels to separate what sources state from what is conditional, good practice or unverified. Every item keeps its source, check date and confidence. AVEL BRAIN never marks a legal task as completed from AI output — you record evidence and confirm.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {canWrite ? (
                  <>
                    <Button variant="secondary" size="sm" icon={Plus} onClick={() => { setReqError(null); setAddReqOpen(true); }}>
                      Add item manually
                    </Button>
                    <Button variant="primary" size="sm" icon={Sparkles} loading={researchBusy || researchActive} onClick={startResearch} disabled={researchActive}>
                      {researchActive ? 'Researching…' : latestRun?.status === 'completed' ? 'Run legal research again' : 'Start legal research'}
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
            {researchError ? <div className="mt-3"><InfoNote tone="red">{researchError}</InfoNote></div> : null}
            {l.legal_research_error && !researchError ? <div className="mt-3"><InfoNote tone="red">Last research run failed: {l.legal_research_error}</InfoNote></div> : null}
            <div className="mt-3">
              <InfoNote tone="amber">
                Legal research requires an AI provider and a real web search provider (Tavily, Brave or Serper). Without them it stops with a clear message and creates no findings. Sources on recognised official domains are labelled “official-domain signal”; always open the link and verify it yourself. Not legal advice.
              </InfoNote>
            </div>
            {latestRun ? (
              <div className="mt-3 rounded-2xl border border-white/[0.06] bg-black/20 p-3">
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-mist-300">
                  <Badge tone={latestRun.status === 'completed' ? 'green' : latestRun.status === 'failed' ? 'red' : 'blue'}>{latestRun.status}</Badge>
                  <span>Latest research run · {latestRun.provider || 'search provider'}</span>
                  <span>· {latestRun.sources_count} sources · {latestRun.requirements_count} possible requirements</span>
                  <span>· {relativeTime(latestRun.created_at)}</span>
                </div>
                {latestRun.summary ? <p className="mt-2 text-[12.5px] leading-relaxed text-mist-300">{latestRun.summary}</p> : null}
                {Array.isArray(latestRun.queries) && latestRun.queries.length ? (
                  <details className="mt-2 text-[12px] text-mist-400">
                    <summary className="cursor-pointer text-mist-300">Search queries used ({latestRun.queries.length})</summary>
                    <ul className="mt-1.5 space-y-1">
                      {latestRun.queries.map((q: any, i: number) => (
                        <li key={i}>• {q.query || String(q)}</li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                {Array.isArray(latestRun.sources) && latestRun.sources.length ? (
                  <details className="mt-2 text-[12px] text-mist-400">
                    <summary className="cursor-pointer text-mist-300">Sources retrieved ({latestRun.sources.length})</summary>
                    <ul className="mt-1.5 space-y-1">
                      {latestRun.sources.map((s: any, i: number) => (
                        <li key={i} className="flex flex-wrap items-center gap-2">
                          <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 break-all text-azure-300 hover:underline">
                            <ExternalLink size={11} /> {s.title || s.url}
                          </a>
                          <Badge tone={s.official ? 'green' : 'amber'}>{s.official ? 'Official-domain signal' : 'Not confirmed official'}</Badge>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            ) : null}
          </Card>

          {requirements.length > 0 ? (
            <Card className="rounded-3xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { key: 'all', label: `All (${requirements.length})` },
                    { key: 'confirmed', label: `Confirmed (${data.compliance_summary.by_type?.confirmed ?? 0})` },
                    { key: 'conditional', label: `Conditional (${data.compliance_summary.by_type?.conditional ?? 0})` },
                    { key: 'recommended', label: `Good practice (${data.compliance_summary.by_type?.recommended ?? 0})` },
                    { key: 'unverified', label: `Unverified (${data.compliance_summary.by_type?.unverified ?? 0})` },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setReqFilter(f.key)}
                      className={clsx('rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition', reqFilter === f.key ? 'border-azure-400/40 bg-azure-500/15 text-mist-50' : 'border-white/[0.07] bg-white/[0.02] text-mist-400 hover:text-mist-200')}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                {canWrite ? (
                  <Button variant="secondary" size="sm" icon={RefreshCw} loading={recheckBusy} onClick={recheckSources}>
                    Recheck source pages
                  </Button>
                ) : null}
              </div>
              {recheckResult ? (
                <p className="mt-2 text-[11.5px] leading-relaxed text-mist-400">
                  Checked {recheckResult.checked} pages · {recheckResult.changed} changed · {recheckResult.failed} failed. {recheckResult.note}
                </p>
              ) : null}
            </Card>
          ) : null}

          {filteredReqs.length === 0 ? (
            <Card className="rounded-3xl">
              <div className="py-8 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-amber-300">
                  <Scale size={21} />
                </span>
                <h3 className="mt-3 font-display text-[15px] font-semibold text-mist-50">{requirements.length ? 'No items match this filter' : 'No legal requirements tracked yet'}</h3>
                <p className="mx-auto mt-1.5 max-w-lg text-[13px] leading-relaxed text-mist-400">
                  {requirements.length
                    ? 'Choose another filter to see the other tracked items.'
                    : 'Run legal research when AI and web search are connected, or add a requirement yourself with a real source link. AVEL BRAIN will never fill this with invented legal facts.'}
                </p>
                {canWrite && !requirements.length ? (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button variant="primary" size="sm" icon={Sparkles} loading={researchBusy || researchActive} onClick={startResearch} disabled={researchActive}>
                      Start legal research
                    </Button>
                    <Button variant="secondary" size="sm" icon={Plus} onClick={() => { setReqError(null); setAddReqOpen(true); }}>
                      Add item manually
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredReqs.map((r) => (
                <RequirementCard key={r.id} requirement={r} launchId={id} canWrite={canWrite} onChanged={() => detail.refresh()} onDeleted={() => detail.refresh()} />
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* DOCUMENTS TAB */}
      {tab === 'documents' ? (
        <div className="space-y-5">
          <Card className="rounded-3xl">
            <h2 className="inline-flex items-center gap-2 font-display text-[17px] font-semibold text-mist-50">
              <FileText size={17} className="text-azure-300" /> Generate business documents
            </h2>
            <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-mist-300">
              Drafts use your saved launch answers and permission-filtered workspace excerpts. The financial plan, compliance action plan and roadmap are generated deterministically from real records. Other drafts are AI-written and must be reviewed; legal drafts are not legal advice and require professional review where needed.
            </p>
            {docError ? <div className="mt-3"><InfoNote tone="red">{docError}</InfoNote></div> : null}
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {LAUNCH_DOCUMENT_KINDS.map((k) => (
                <div key={k.kind} className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-mist-100">{k.label}</p>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-mist-400">{k.description}</p>
                    <p className="mt-1 text-[10.5px] uppercase tracking-[0.08em] text-mist-500">Stage {k.stage} · {k.kind === 'financial_plan' || k.kind === 'compliance_action_plan' || k.kind === 'project_roadmap' ? 'Deterministic' : 'AI draft'}</p>
                  </div>
                  {canWrite ? (
                    <Button variant="secondary" size="sm" icon={Sparkles} loading={docBusy === k.kind} disabled={!!docBusy} onClick={() => generateDoc(k.kind)}>
                      {docBusy === k.kind ? 'Working…' : 'Generate'}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
            {!canWrite ? <p className="mt-3 text-[12px] text-mist-500">You have read-only access. An editor can generate documents.</p> : null}
          </Card>

          <div>
            <h3 className="mb-2 font-display text-[15px] font-semibold text-mist-50">Saved documents ({docs.length})</h3>
            {docs.length === 0 ? (
              <Card className="rounded-3xl"><p className="py-6 text-center text-[13px] text-mist-400">No documents generated yet. Start with a business model canvas or financial plan.</p></Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {docs.map((d: any) => (
                  <button key={d.id} type="button" onClick={() => openDoc(d)} className="block rounded-2xl text-left focus:outline-none">
                    <Card hover sheen className="h-full rounded-3xl">
                      <div className="flex items-start justify-between gap-2">
                        <FileText size={17} className="text-azure-300" />
                        <Badge tone={d.status === 'final' ? 'green' : 'amber'}>{d.status}</Badge>
                      </div>
                      <h4 className="mt-2.5 font-display text-[14px] font-semibold leading-snug text-mist-50">{d.title}</h4>
                      <p className="mt-1.5 line-clamp-3 text-[12px] leading-relaxed text-mist-400">{String(d.content || '').replace(/[#*`>|-]/g, ' ').replace(/\s+/g, ' ').slice(0, 180)}</p>
                      <p className="mt-3 text-[11px] text-mist-500">
                        {LAUNCH_DOCUMENT_KINDS.find((k) => k.kind === d.kind)?.label ?? d.kind} · {relativeTime(d.created_at)}{d.model === 'deterministic' ? ' · deterministic' : ' · AI draft'}
                      </p>
                    </Card>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* ASSISTANT TAB */}
      {tab === 'assistant' ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Card padded={false} className="flex min-h-[560px] flex-col overflow-hidden rounded-3xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-azure-400/25 bg-azure-500/10 text-azure-300">
                  <Sparkles size={15} />
                </span>
                <div>
                  <p className="text-[13px] font-semibold text-mist-50">AI Business Builder</p>
                  <p className="text-[11px] text-mist-400">Knows your launch setup and stage {stage} · advises, does not change records</p>
                </div>
              </div>
              {messages.length ? (
                <Button variant="ghost" size="sm" onClick={() => setMessages([])}>
                  Clear
                </Button>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
              {messages.length === 0 ? (
                <div className="mx-auto max-w-lg py-6 text-center">
                  <h3 className="font-display text-[16px] font-semibold text-mist-50">What should we work through next?</h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-400">
                    The assistant uses your saved answers — founder country, establishment country, sales markets, business type and structure — so it will not ask again for what you already provided. It never invents legal sources or financial calculations.
                  </p>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {[
                      'Explain the choices in my jurisdiction matrix in simple language.',
                      'What should I validate before spending money on this idea?',
                      'Help me outline the next three actions for this stage.',
                      'Which legal areas should I ask a local professional about?',
                    ].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendMessage(q)}
                        className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2.5 text-left text-[12.5px] leading-relaxed text-mist-300 transition hover:border-azure-400/30 hover:bg-azure-500/[0.07] hover:text-mist-100"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m, i) => (
                  <div key={i} className={clsx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                    <div
                      className={clsx(
                        'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed',
                        m.role === 'user' ? 'border border-azure-400/25 bg-azure-500/15 text-mist-50' : 'border border-white/[0.07] bg-white/[0.03] text-mist-200'
                      )}
                    >
                      {m.role === 'assistant' ? <Markdown>{m.content}</Markdown> : m.content}
                    </div>
                  </div>
                ))
              )}
              {asking ? (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5 text-[12.5px] text-mist-400">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-azure-300/30 border-t-azure-300" /> Thinking…
                  </div>
                </div>
              ) : null}
            </div>
            <div className="border-t border-white/[0.06] p-3">
              <div className="flex items-end gap-2">
                <Textarea
                  rows={2}
                  value={msg}
                  onChange={(e) => setMsg(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                  placeholder={`Ask about stage ${stage}: ${stageDef.title}…`}
                  className="min-h-[44px] flex-1"
                  aria-label="Message the AI Business Builder"
                />
                <Button variant="primary" icon={Send} loading={asking} disabled={!msg.trim() || asking} onClick={() => sendMessage()}>
                  Send
                </Button>
              </div>
            </div>
          </Card>
          <div className="space-y-4">
            <Card className="rounded-3xl">
              <h3 className="font-display text-[14px] font-semibold text-mist-50">What the assistant knows</h3>
              <ul className="mt-2.5 space-y-1.5 text-[12.5px] leading-relaxed text-mist-300">
                <li>• Concept: {l.concept ? 'provided' : 'not provided yet'}</li>
                <li>• Founder country: {countryName(l.founder_country) || 'not decided'}</li>
                <li>• Establishment: {countryName(l.registration_country) || 'not decided'}</li>
                <li>• Sales markets: {l.sells_worldwide ? 'worldwide' : (l.sales_countries || []).map((c: string) => countryName(c)).join(', ') || 'domestic / not decided'}</li>
                <li>• Business type: {businessTypeLabel(l.business_type)}</li>
                <li>• Legal structure: {legalStructureLabel(l.legal_structure)}</li>
                <li>• {data.progress.done}/{data.progress.total} roadmap tasks done</li>
                <li>• {requirements.length} tracked compliance items</li>
              </ul>
              {!l.concept || !countryName(l.registration_country) || !l.customer_type ? (
                <div className="mt-3">
                  <InfoNote tone="amber">Some setup answers are missing. Add them in Edit setup so the assistant gives more specific guidance.</InfoNote>
                </div>
              ) : null}
            </Card>
            <Card className="rounded-3xl">
              <h3 className="font-display text-[14px] font-semibold text-mist-50">Safety boundaries</h3>
              <p className="mt-2 text-[12.5px] leading-relaxed text-mist-400">
                The assistant only advises. It cannot edit records, run research, send messages or mark tasks done. Legal explanations are general information, not legal advice. Financial figures must come from the deterministic finance panel.
              </p>
            </Card>
          </div>
        </div>
      ) : null}

      {/* Add manual requirement modal */}
      <Modal
        open={addReqOpen}
        onClose={() => (!reqBusy ? setAddReqOpen(false) : undefined)}
        title="Add compliance item manually"
        description="For requirements you found yourself or confirmed with an authority. Include the real source link so it can be reviewed later."
        icon={Scale}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddReqOpen(false)} disabled={reqBusy}>
              Cancel
            </Button>
            <Button variant="primary" icon={Plus} loading={reqBusy} onClick={addManualRequirement}>
              Add item
            </Button>
          </>
        }
      >
        {reqError ? <div className="mb-4"><InfoNote tone="red">{reqError}</InfoNote></div> : null}
        <div className="space-y-4">
          <Field label="Requirement or question">
            <Input value={reqForm.title} onChange={(e) => setReqForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Register for VAT before selling to consumers" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <CountrySelect label="Country" value={reqForm.country} onChange={(v) => setReqForm((p) => ({ ...p, country: v }))} emptyLabel="Not country-specific" />
            <Field label="Legal area">
              <Select value={reqForm.area} onChange={(e) => setReqForm((p) => ({ ...p, area: e.target.value }))}>
                {['company_registration', 'tax_accounting', 'consumer_protection', 'privacy_data', 'intellectual_property', 'employment', 'product_service', 'import_export', 'marketing_sales', 'payments_finance'].map((k) => (
                  <option key={k} value={k}>
                    {legalAreaLabel(k)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Certainty label">
              <Select value={reqForm.requirement_type} onChange={(e) => setReqForm((p) => ({ ...p, requirement_type: e.target.value }))}>
                {Object.entries(REQUIREMENT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Confidence">
              <Select value={reqForm.confidence} onChange={(e) => setReqForm((p) => ({ ...p, confidence: e.target.value }))}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </Field>
            <Field label="Initial status">
              <Select value={reqForm.status} onChange={(e) => setReqForm((p) => ({ ...p, status: e.target.value }))}>
                {(['not_investigated', 'action_required', 'waiting_for_documents', 'awaiting_professional_review'] as const).map((s) => (
                  <option key={s} value={s}>
                    {COMPLIANCE_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="What does it mean?">
            <Textarea rows={2} value={reqForm.summary} onChange={(e) => setReqForm((p) => ({ ...p, summary: e.target.value }))} placeholder="Plain-language explanation. Do not paste AI speculation." />
          </Field>
          <Field label="Why may it apply to this business?">
            <Textarea rows={2} value={reqForm.applies_reason} onChange={(e) => setReqForm((p) => ({ ...p, applies_reason: e.target.value }))} />
          </Field>
          <Field label="What should you do?">
            <Textarea rows={2} value={reqForm.action} onChange={(e) => setReqForm((p) => ({ ...p, action: e.target.value }))} />
          </Field>
          <Field label="Unresolved questions">
            <Textarea rows={2} value={reqForm.unresolved_questions} onChange={(e) => setReqForm((p) => ({ ...p, unresolved_questions: e.target.value }))} placeholder="What still needs confirmation, and from whom?" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Source title">
              <Input value={reqForm.source_title} onChange={(e) => setReqForm((p) => ({ ...p, source_title: e.target.value }))} placeholder="e.g. Tax authority guidance page" />
            </Field>
            <Field label="Source URL" hint="Direct link to the official page or document.">
              <Input value={reqForm.source_url} onChange={(e) => setReqForm((p) => ({ ...p, source_url: e.target.value }))} placeholder="https://…" />
            </Field>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-mist-300">
            <Switch checked={reqForm.source_official} onChange={(v) => setReqForm((p) => ({ ...p, source_official: v }))} label="Source is on an official government or regulator domain" />
            I confirmed this source is on an official government or regulator domain
          </label>
        </div>
      </Modal>

      {/* Document modal */}
      <Modal
        open={!!docOpen}
        onClose={() => (!docSaving ? setDocOpen(null) : undefined)}
        title={docEdit ? 'Edit document' : docOpen?.title || 'Document'}
        description={docOpen ? `${LAUNCH_DOCUMENT_KINDS.find((k) => k.kind === docOpen.kind)?.label ?? docOpen.kind} · ${docOpen.model === 'deterministic' ? 'Deterministic output' : 'AI draft — review before use'}` : undefined}
        icon={FileText}
        size="lg"
        footer={
          docOpen ? (
            <>
              <Button variant="ghost" icon={Trash2} onClick={() => deleteDoc(docOpen.id)} disabled={!canWrite || docSaving}>
                Delete
              </Button>
              <span className="flex-1" />
              {docEdit ? (
                <>
                  <Button variant="secondary" onClick={() => { setDocEdit(false); setDocDraft({ title: docOpen.title, content: docOpen.content, status: docOpen.status }); }} disabled={docSaving}>
                    Cancel edit
                  </Button>
                  <Button variant="primary" icon={Save} loading={docSaving} onClick={saveDoc}>
                    Save changes
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" icon={Download} onClick={() => downloadDoc(docOpen)}>
                    Download .md
                  </Button>
                  {canWrite ? (
                    <>
                      <Button variant="secondary" icon={Pencil} onClick={() => setDocEdit(true)}>
                        Edit
                      </Button>
                      <Button
                        variant="primary"
                        icon={Check}
                        onClick={async () => {
                          try {
                            await api(`/api/launch/${id}/documents`, { method: 'PATCH', body: { document_id: docOpen.id, status: docOpen.status === 'final' ? 'draft' : 'final' } });
                            success(docOpen.status === 'final' ? 'Marked as draft' : 'Marked as final');
                            setDocOpen(null);
                            detail.refresh();
                          } catch (err) {
                            toastError('Could not update document', errorMessage(err));
                          }
                        }}
                      >
                        {docOpen.status === 'final' ? 'Mark as draft' : 'Mark final'}
                      </Button>
                    </>
                  ) : null}
                </>
              )}
            </>
          ) : undefined
        }
      >
        {docOpen ? (
          docEdit ? (
            <div className="space-y-3">
              <Field label="Title">
                <Input value={docDraft.title} onChange={(e) => setDocDraft((p) => ({ ...p, title: e.target.value }))} />
              </Field>
              <Field label="Content (Markdown)" hint="Edit facts and assumptions. You remain responsible for what you send to others.">
                <Textarea rows={20} value={docDraft.content} onChange={(e) => setDocDraft((p) => ({ ...p, content: e.target.value }))} className="font-mono text-[12px]" />
              </Field>
              <Field label="Status">
                <Select value={docDraft.status} onChange={(e) => setDocDraft((p) => ({ ...p, status: e.target.value }))}>
                  <option value="draft">Draft</option>
                  <option value="final">Final</option>
                </Select>
              </Field>
            </div>
          ) : (
            <div>
              {docOpen.kind === 'financial_plan' || docOpen.kind === 'compliance_action_plan' || docOpen.kind === 'project_roadmap' ? null : (
                <div className="mb-4">
                  <InfoNote tone="amber">This is an AI-written draft. Check facts, assumptions and legal statements before using it. It is not legal advice.</InfoNote>
                </div>
              )}
              <Markdown>{docOpen.content || ''}</Markdown>
              <p className="mt-4 border-t border-white/[0.06] pt-3 text-[11px] text-mist-500">
                Created {new Date(docOpen.created_at).toLocaleString()} · Updated {new Date(docOpen.updated_at).toLocaleString()}
              </p>
            </div>
          )
        ) : null}
      </Modal>

      {/* Setup modal */}
      <Modal
        open={setupOpen}
        onClose={() => (!setupBusy ? setSetupOpen(false) : undefined)}
        title="Edit launch setup"
        description="Update the business geography, model and structure. Changing these answers updates the jurisdiction matrix; regenerate or adjust tasks as your plan changes."
        icon={Pencil}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSetupOpen(false)} disabled={setupBusy}>
              Cancel
            </Button>
            <Button variant="primary" icon={Save} loading={setupBusy} onClick={saveSetup}>
              Save setup
            </Button>
          </>
        }
      >
        {setupForm ? (
          <>
            {setupError ? <div className="mb-4"><InfoNote tone="red">{setupError}</InfoNote></div> : null}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Launch project name" className="md:col-span-2">
                <Input value={setupForm.name} onChange={(e) => setSetupForm((p: any) => ({ ...p, name: e.target.value }))} />
              </Field>
              <Field label="Concept" className="md:col-span-2">
                <Textarea rows={3} value={setupForm.concept} onChange={(e) => setSetupForm((p: any) => ({ ...p, concept: e.target.value }))} />
              </Field>
              <CountrySelect label="Where are you based?" value={setupForm.founder_country} onChange={(v) => setSetupForm((p: any) => ({ ...p, founder_country: v }))} />
              <CountrySelect label="Where will the business be established?" value={setupForm.registration_country} onChange={(v) => setSetupForm((p: any) => ({ ...p, registration_country: v }))} />
              <CountryMultiSelect label="Where will you operate or store goods?" value={setupForm.operating_countries} onChange={(v) => setSetupForm((p: any) => ({ ...p, operating_countries: v }))} />
              <div>
                <CountryMultiSelect label="Where will you sell?" value={setupForm.sales_countries} onChange={(v) => setSetupForm((p: any) => ({ ...p, sales_countries: v }))} disabled={setupForm.sells_worldwide} />
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-mist-300">
                  <Switch checked={setupForm.sells_worldwide} onChange={(v) => setSetupForm((p: any) => ({ ...p, sells_worldwide: v }))} label="Sell worldwide" />
                  Sell worldwide
                </label>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-mist-300">
                <Switch checked={setupForm.remote} onChange={(v) => setSetupForm((p: any) => ({ ...p, remote: v }))} label="Operate remotely" />
                Operate remotely
              </label>
              <Field label="Business type">
                <Select value={setupForm.business_type} onChange={(e) => setSetupForm((p: any) => ({ ...p, business_type: e.target.value }))}>
                  {BUSINESS_TYPES.map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Legal structure preference">
                <Select value={setupForm.legal_structure} onChange={(e) => setSetupForm((p: any) => ({ ...p, legal_structure: e.target.value }))}>
                  {LEGAL_STRUCTURES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Industry">
                <Input value={setupForm.industry} onChange={(e) => setSetupForm((p: any) => ({ ...p, industry: e.target.value }))} />
              </Field>
              <Field label="Customer type">
                <Input value={setupForm.customer_type} onChange={(e) => setSetupForm((p: any) => ({ ...p, customer_type: e.target.value }))} />
              </Field>
              <Field label="Experience">
                <Input value={setupForm.experience} onChange={(e) => setSetupForm((p: any) => ({ ...p, experience: e.target.value }))} />
              </Field>
              <Field label="Starting budget">
                <div className="flex gap-2">
                  <Input type="number" min={0} step="any" value={setupForm.budget} onChange={(e) => setSetupForm((p: any) => ({ ...p, budget: e.target.value }))} />
                  <Input className="w-24" value={setupForm.currency} maxLength={8} onChange={(e) => setSetupForm((p: any) => ({ ...p, currency: e.target.value.toUpperCase() }))} aria-label="Currency" />
                </div>
              </Field>
            </div>
          </>
        ) : null}
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={deleteOpen}
        onClose={() => (!deleting ? setDeleteOpen(false) : undefined)}
        title="Delete this launch project?"
        description="This removes the roadmap, compliance items, research runs and generated documents for this launch project. It cannot be undone."
        icon={AlertTriangle}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" icon={Trash2} loading={deleting} onClick={deleteLaunch}>
              Delete launch project
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">
          The linked idea, projects and other workspace items are not deleted. Only the AVEL Launch project “{l.name}” and its launch-specific records are removed.
        </p>
      </Modal>
    </div>
  );
}
