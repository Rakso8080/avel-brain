'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  BrainCircuit,
  Building2,
  Check,
  CheckCircle2,
  CircleDollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  FolderKanban,
  Globe,
  KeyRound,
  Lightbulb,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, ApiClientError, errorMessage } from '@/lib/client';
import { FREE_AI_DEFAULT_MODEL } from '@/lib/free-ai';
import { filterModelsForRole, isLegacyDefaultModel, pickBestModel } from '@/lib/model-choice';
import {
  CURRENCIES,
  LANGUAGES,
  MODEL_ROLES,
  PROVIDER_KINDS,
  PROVIDER_META,
  type ModelRoleKey,
  type ProviderKind,
} from '@/lib/types';
import { AvelMark, Brand } from '@/components/Brand';
import { Badge, Button, Field, InfoNote, Input, Markdown, Select, Spinner } from '@/components/ui';

interface WizardProps {
  mode: 'first' | 'continue';
  workspace: { name: string; language: string; timezone: string; currency: string } | null;
  ownerName: string;
}

interface AiProvider {
  id: string;
  kind: ProviderKind;
  label: string;
  base_url: string | null;
  api_key_hint: string | null;
  has_key: boolean;
  status: string;
  last_error: string | null;
  last_tested_at: string | null;
  models: { model_id: string; display_name: string | null; source: string }[];
}

interface AiOverview {
  providers: AiProvider[];
  routes: Record<string, { configured: boolean; provider_id: string | null; model_id: string | null; fallback_provider_id: string | null; fallback_model_id: string | null; resolved: any }>;
}

const STEPS = ['Workspace', 'Connect AI', 'Validate', 'Models', 'Test Brain', 'Ready'];

const KIND_STYLES: Record<ProviderKind, string> = {
  free: 'from-teal-400/25 to-emerald-500/5 text-teal-200 border-teal-300/25',
  openai: 'from-emerald-400/25 to-teal-500/5 text-emerald-200 border-emerald-300/25',
  anthropic: 'from-orange-400/25 to-amber-500/5 text-orange-200 border-orange-300/25',
  gemini: 'from-blue-400/25 to-violet-500/10 text-blue-200 border-blue-300/25',
  ollama: 'from-slate-300/20 to-slate-500/5 text-slate-200 border-slate-300/20',
  custom: 'from-azure-400/25 to-azure-600/5 text-azure-100 border-azure-300/25',
};

function timezones(): string[] {
  try {
    const list = (Intl as any).supportedValuesOf?.('timeZone');
    if (Array.isArray(list) && list.length) return list as string[];
  } catch {
    /* fallthrough */
  }
  return ['UTC', 'Europe/Oslo', 'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'];
}

function ProviderMark({ kind, size = 40 }: { kind: ProviderKind; size?: number }) {
  const meta = PROVIDER_META[kind];
  return (
    <span
      className={clsx(
        'flex shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br font-display font-semibold tracking-tight',
        KIND_STYLES[kind]
      )}
      style={{ width: size, height: size, fontSize: size * 0.34 }}
      aria-hidden
    >
      {meta.mark}
    </span>
  );
}

function StepDots({ step, onGo }: { step: number; onGo?: (n: number) => void }) {
  return (
    <ol className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < step;
        const current = n === step;
        return (
          <li key={label} className="flex items-center gap-2">
            <button
              type="button"
              disabled={!onGo || (!done && !current)}
              onClick={() => onGo?.(n)}
              className={clsx(
                'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                current && 'border-azure-400/40 bg-azure-500/15 text-azure-100',
                done && 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200',
                !current && !done && 'border-white/[0.07] bg-white/[0.02] text-mist-500'
              )}
            >
              <span className={clsx('flex h-4 w-4 items-center justify-center rounded-full text-[9.5px] font-semibold', current ? 'bg-azure-400 text-ink-950' : done ? 'bg-emerald-400/25 text-emerald-200' : 'bg-white/[0.06]')}>
                {done ? <Check size={10} /> : n}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </button>
            {i < STEPS.length - 1 ? <span className="hidden h-px w-4 bg-white/10 sm:block" /> : null}
          </li>
        );
      })}
    </ol>
  );
}

export function OnboardingWizard({ mode, workspace, ownerName }: WizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(mode === 'continue' ? 2 : 1);
  const [floatDone, setFloatDone] = useState(false);

  // Step 1
  const [form, setForm] = useState({
    owner_name: ownerName,
    email: '',
    password: '',
    workspace_name: '',
    kind: 'team' as 'personal' | 'team',
    language: 'en',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    currency: 'USD',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [step1Busy, setStep1Busy] = useState(false);
  const [step1Error, setStep1Error] = useState<string | null>(null);
  const tzList = useMemo(() => timezones(), []);

  // AI state
  const [ai, setAi] = useState<AiOverview | null>(null);
  const [aiLoading, setAiLoading] = useState(mode === 'continue');
  const refreshAi = useCallback(async () => {
    try {
      const res = await api<AiOverview>('/api/ai');
      setAi(res);
      return res;
    } catch {
      return null;
    } finally {
      setAiLoading(false);
    }
  }, []);
  useEffect(() => {
    if (mode === 'continue') void refreshAi();
  }, [mode, refreshAi]);

  // Step 2 provider connect
  const [selectedKind, setSelectedKind] = useState<ProviderKind | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectForm, setConnectForm] = useState({ base_url: '', api_key: '', label: '' });
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const providers = ai?.providers ?? [];
  const connected = providers.filter((p) => p.status === 'connected');
  const allModels = providers.flatMap((p) => p.models.map((m) => ({ ...m, provider: p })));
  const freeProvider = providers.find((p) => p.kind === 'free' && p.status === 'connected') ?? null;
  const usingFreeForBrain = !!freeProvider && ai?.routes?.brain?.resolved?.provider_id === freeProvider.id;

  // Step 4 routing
  const [routes, setRoutes] = useState<Record<string, { provider_id: string; model_id: string }>>({});
  const [routesLoaded, setRoutesLoaded] = useState(false);
  const [routesBusy, setRoutesBusy] = useState(false);
  const [routesError, setRoutesError] = useState<string | null>(null);
  useEffect(() => {
    if (step === 4 && ai && !routesLoaded) {
      const usableProviders = (ai.providers ?? []).filter((p) => p.status === 'connected' && p.models.length > 0);
      const preferred = usableProviders.find((p) => p.kind !== 'free') ?? usableProviders.find((p) => p.kind === 'free') ?? usableProviders[0];
      const init: Record<string, { provider_id: string; model_id: string }> = {};
      for (const role of MODEL_ROLES) {
        const r = ai.routes?.[role.key];
        let providerId = r?.provider_id ?? '';
        let modelId = r?.model_id ?? '';
        if (role.key === 'brain') {
          let prov = usableProviders.find((p) => p.id === providerId) ?? null;
          if (!prov) {
            prov = preferred ?? null;
            providerId = prov?.id ?? '';
            modelId = '';
          }
          if (prov) {
            const roleModels = filterModelsForRole(prov.models, prov.kind, role.key);
            const usable = roleModels.length ? roleModels : prov.models;
            const current = !!modelId && usable.some((m) => m.model_id === modelId) && !isLegacyDefaultModel(modelId, prov.kind);
            if (!current) modelId = pickBestModel(usable, prov.kind);
          }
        } else if (role.key === 'embeddings') {
          const prov = usableProviders.find((p) => p.id === providerId) ?? null;
          let embModel = prov && prov.kind !== 'free' ? modelId : '';
          if (prov && prov.kind !== 'free') {
            const embModels = filterModelsForRole(prov.models, prov.kind, 'embeddings');
            if (!embModel || !embModels.some((m) => m.model_id === embModel)) embModel = '';
            if (!embModel) providerId = '';
          } else {
            providerId = '';
          }
          modelId = embModel;
        } else if (providerId && modelId) {
          const prov = usableProviders.find((p) => p.id === providerId) ?? null;
          if (prov) {
            const roleModels = filterModelsForRole(prov.models, prov.kind, role.key);
            const usable = roleModels.length ? roleModels : prov.models;
            const current = usable.some((m) => m.model_id === modelId) && !isLegacyDefaultModel(modelId, prov.kind);
            if (!current) modelId = pickBestModel(usable, prov.kind);
          } else {
            providerId = '';
            modelId = '';
          }
        } else {
          providerId = '';
          modelId = '';
        }
        init[role.key] = { provider_id: providerId, model_id: modelId };
      }
      setRoutes(init);
      setRoutesLoaded(true);
    }
  }, [step, ai, routesLoaded]);

  // Step 5 test
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; reply?: string; model?: string; provider?: string; used_fallback?: boolean; latency_ms?: number; input_tokens?: number; output_tokens?: number } | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState('');
  const [askError, setAskError] = useState<string | null>(null);

  // Step 6
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);

  const runProviderTest = useCallback(async () => {
    setTestBusy(true);
    setTestError(null);
    setTestResult(null);
    try {
      const res = await api<any>('/api/ai/test', { body: { role: 'brain' } });
      setTestResult(res);
      if (res?.ok) await refreshAi();
    } catch (err) {
      setTestError(errorMessage(err));
    } finally {
      setTestBusy(false);
    }
  }, [refreshAi]);

  async function switchToFreeAndTest() {
    if (!freeProvider || testBusy) return;
    setTestBusy(true);
    setTestError(null);
    setTestResult(null);
    try {
      await api('/api/ai/routes', { method: 'PUT', body: { role: 'brain', provider_id: freeProvider.id, model_id: FREE_AI_DEFAULT_MODEL } });
      await refreshAi();
      const res = await api<any>('/api/ai/test', { body: { role: 'brain' } });
      setTestResult(res);
      if (res?.ok) await refreshAi();
    } catch (err) {
      setTestError(errorMessage(err));
    } finally {
      setTestBusy(false);
    }
  }

  useEffect(() => {
    if (step === 5 && !testResult && !testBusy && !testError) void runProviderTest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // ───────────── Step handlers ─────────────

  async function submitWorkspace() {
    if (step1Busy) return;
    setStep1Error(null);
    if (!form.owner_name.trim()) return setStep1Error('Enter your name.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) return setStep1Error('Enter a valid email address.');
    if (form.password.length < 10) return setStep1Error('Use a password with at least 10 characters.');
    if (!form.workspace_name.trim()) return setStep1Error('Give your workspace a name.');
    setStep1Busy(true);
    try {
      await api('/api/onboarding/workspace', { body: { ...form, timezone: form.timezone || 'UTC', language: form.language, currency: form.currency } });
      await refreshAi();
      setRoutesLoaded(false);
      setStep(2);
      setFloatDone(false);
    } catch (err) {
      setStep1Error(errorMessage(err));
    } finally {
      setStep1Busy(false);
    }
  }

  function startConnect(kind: ProviderKind) {
    setSelectedKind(kind);
    setConnectForm({ base_url: PROVIDER_META[kind].needsBaseUrl ? PROVIDER_META[kind].defaultBaseUrl : '', api_key: '', label: '' });
    setConnectError(null);
    setConnectOpen(true);
  }

  async function connectProvider() {
    if (!selectedKind || connectBusy) return;
    setConnectError(null);
    const meta = PROVIDER_META[selectedKind];
    if (meta.needsKey && !connectForm.api_key.trim()) return setConnectError(`Enter your ${meta.keyLabel.toLowerCase()}.`);
    if (meta.needsBaseUrl && !connectForm.base_url.trim()) return setConnectError('Enter the base URL of your endpoint.');
    setConnectBusy(true);
    try {
      await api('/api/ai/providers', {
        body: {
          kind: selectedKind,
          api_key: connectForm.api_key.trim() || null,
          base_url: connectForm.base_url.trim() || null,
          label: connectForm.label.trim() || undefined,
        },
      });
      await refreshAi();
      setRoutesLoaded(false);
      setConnectOpen(false);
      setStep(3);
    } catch (err) {
      setConnectError(errorMessage(err));
    } finally {
      setConnectBusy(false);
    }
  }

  async function retestProvider(id: string) {
    try {
      await api(`/api/ai/providers/${id}/test`, { method: 'POST' });
      await refreshAi();
    } catch (err) {
      await refreshAi();
    }
  }

  async function removeProvider(id: string) {
    try {
      await api(`/api/ai/providers/${id}`, { method: 'DELETE' });
      await refreshAi();
    } catch {
      /* ignore */
    }
  }

  async function saveRoutes() {
    if (routesBusy) return;
    setRoutesError(null);
    const brain = routes.brain;
    if (!brain?.provider_id || !brain?.model_id) {
      setRoutesError('Choose a provider and model for the Main Business Brain.');
      return;
    }
    setRoutesBusy(true);
    try {
      for (const role of MODEL_ROLES) {
        const sel = routes[role.key];
        const existingExplicit = ai?.routes?.[role.key]?.provider_id ?? null;
        if (role.key === 'brain') {
          await api('/api/ai/routes', { method: 'PUT', body: { role: 'brain', provider_id: sel.provider_id, model_id: sel.model_id } });
        } else if (sel?.provider_id && sel?.model_id) {
          await api('/api/ai/routes', { method: 'PUT', body: { role: role.key, provider_id: sel.provider_id, model_id: sel.model_id } });
        } else if (existingExplicit) {
          await api('/api/ai/routes', { method: 'PUT', body: { role: role.key, provider_id: null, model_id: null } });
        }
      }
      await refreshAi();
      setTestResult(null);
      setTestError(null);
      setAnswer('');
      setAskError(null);
      setStep(5);
    } catch (err) {
      setRoutesError(errorMessage(err));
    } finally {
      setRoutesBusy(false);
    }
  }

  async function askTestQuestion() {
    const q = question.trim();
    if (!q || asking) return;
    setAsking(true);
    setAnswer('');
    setAskError(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ message: q }),
      });
      const ctype = res.headers.get('content-type') || '';
      if (!res.ok || !ctype.includes('text/event-stream')) {
        let data: any = null;
        try {
          data = await res.json();
        } catch {
          /* ignore */
        }
        throw new ApiClientError(res.status, data?.error || `The request failed (HTTP ${res.status}).`, data?.code);
      }
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let acc = '';
      let failure: string | null = null;
      let done = false;
      while (!done) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          let ev = 'message';
          const dataLines: string[] = [];
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) ev = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (!dataLines.length) continue;
          let data: any;
          try {
            data = JSON.parse(dataLines.join('\n'));
          } catch {
            continue;
          }
          if (ev === 'delta') {
            acc += data.text || '';
            setAnswer(acc);
          } else if (ev === 'done') {
            done = true;
          } else if (ev === 'error') {
            failure = data.error || 'The AI request failed.';
            done = true;
          }
        }
      }
      if (failure) throw new Error(failure);
      if (!acc.trim()) setAskError('The model returned an empty answer. Try again.');
    } catch (err) {
      setAskError(errorMessage(err));
    } finally {
      setAsking(false);
    }
  }

  async function completeSetup() {
    if (completing) return;
    setCompleting(true);
    setCompleteError(null);
    try {
      await api('/api/onboarding/complete', { method: 'POST' });
      setStep(6);
      setFloatDone(true);
    } catch (err) {
      setCompleteError(errorMessage(err));
    } finally {
      setCompleting(false);
    }
  }

  function goTo(href: string) {
    router.push(href);
    router.refresh();
  }

  const canNavigate = (n: number) => {
    if (n === step) return true;
    if (mode === 'first' && step === 1) return false;
    if (n === 1) return false;
    if (n === 2) return true;
    if (n === 3) return connected.length > 0;
    if (n === 4) return connected.length > 0;
    if (n === 5) return !!ai?.routes?.brain?.configured;
    return false;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen px-4 py-8 sm:px-6 sm:py-10">
        <div className="mx-auto w-full max-w-[980px]">
          <div className="mb-7 flex items-center justify-between">
            <Link href={step === 1 ? '/onboarding' : '/command'} className="pointer-events-none">
              <Brand size={34} />
            </Link>
                                    {step > 1 && step < 6 ? (
              <span className="hidden items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-mist-300 sm:inline-flex">
                <ShieldCheck size={13} className="text-emerald-300" />
                Self-hosted · keys encrypted at rest
              </span>
            ) : null}
          </div>

          <div className="mb-7">
            <StepDots step={step} onGo={(n) => (canNavigate(n) ? setStep(n) : undefined)} />
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* ───────── Step 1: Workspace ───────── */}
              {step === 1 ? (
                <div className="grid gap-6 lg:grid-cols-[1fr_1.05fr] lg:items-start">
                  <div className="px-1 lg:pt-6">
                    <div className="relative mb-7 inline-flex">
                      <div className="absolute inset-0 rounded-3xl bg-azure-500/35 blur-2xl" />
                      <AvelMark size={68} className="relative" />
                    </div>
                    <h1 className="font-display text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] text-mist-50 sm:text-[42px]">
                      Welcome to your new <span className="text-gradient">Business Brain.</span>
                    </h1>
                    <p className="mt-4 max-w-md text-[15px] leading-relaxed text-mist-300">
                      Let&apos;s connect your intelligence and build your workspace.
                    </p>
                    <ul className="mt-8 space-y-3 text-[13px] text-mist-300">
                      {[
                        'Runs on your own server. Your business data stays yours.',
                        'Use built-in Free AI with no key, or connect your own AI provider.',
                        'API keys are encrypted, masked and never sent to the browser.',
                      ].map((t) => (
                        <li key={t} className="flex items-start gap-2.5">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-azure-400/25 bg-azure-500/10 text-azure-300">
                            <Check size={11} />
                          </span>
                          {t}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="glass-strong auth-shell rounded-[28px] p-6 sm:p-7">
                    <div className="page-eyebrow">Initialize workspace</div>
                    <h2 className="font-display text-[24px] font-semibold tracking-[-0.03em] text-mist-50">Create your workspace</h2>
                    <p className="mt-1 text-[13px] text-mist-400">This takes less than a minute. Everything runs on your infrastructure.</p>
                    <div className="mt-6 space-y-4">
                      {step1Error ? <InfoNote tone="red">{step1Error}</InfoNote> : null}
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Your name" htmlFor="ob-name">
                          <Input id="ob-name" value={form.owner_name} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} placeholder="Alex Morgan" autoComplete="name" autoFocus />
                        </Field>
                        <Field label="Email address" htmlFor="ob-email">
                          <Input id="ob-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@company.com" autoComplete="email" />
                        </Field>
                      </div>
                      <Field label="Password" htmlFor="ob-pass" hint="At least 10 characters. This becomes the workspace owner account.">
                        <div className="relative">
                          <Input
                            id="ob-pass"
                            type={showPassword ? 'text' : 'password'}
                            value={form.password}
                            onChange={(e) => setForm({ ...form, password: e.target.value })}
                            placeholder="Choose a strong password"
                            autoComplete="new-password"
                            className="pr-11"
                          />
                          <button type="button" onClick={() => setShowPassword((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-mist-400 hover:bg-white/8 hover:text-mist-100" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </Field>
                      <Field label="Workspace name" htmlFor="ob-ws">
                        <Input id="ob-ws" value={form.workspace_name} onChange={(e) => setForm({ ...form, workspace_name: e.target.value })} placeholder="e.g. Acme Studio, My Ventures" maxLength={120} />
                      </Field>
                      <Field label="Workspace type">
                        <div className="grid grid-cols-2 gap-2">
                          {(['personal', 'team'] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => setForm({ ...form, kind: k })}
                              className={clsx(
                                'flex items-start gap-2.5 rounded-xl border p-3 text-left transition',
                                form.kind === k ? 'border-azure-400/50 bg-azure-500/12' : 'border-white/10 bg-white/[0.025] hover:border-white/20'
                              )}
                            >
                              {k === 'personal' ? <User size={15} className="mt-0.5 text-azure-300" /> : <Building2 size={15} className="mt-0.5 text-azure-300" />}
                              <span>
                                <span className="block text-[13px] font-medium capitalize text-mist-100">{k}</span>
                                <span className="block text-[11px] text-mist-400">{k === 'personal' ? 'Just for you' : 'Invite your team later'}</span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </Field>
                      <div className="grid gap-4 sm:grid-cols-3">
                        <Field label="Language" htmlFor="ob-lang">
                          <Select id="ob-lang" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                            {LANGUAGES.map((l) => (
                              <option key={l.code} value={l.code}>
                                {l.label}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Currency" htmlFor="ob-cur">
                          <Select id="ob-cur" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                            {CURRENCIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Timezone" htmlFor="ob-tz">
                          <Select id="ob-tz" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
                            {(tzList.includes(form.timezone) ? tzList : [form.timezone, ...tzList]).map((tz) => (
                              <option key={tz} value={tz}>
                                {tz}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      </div>
                      <Button variant="primary" size="lg" className="mt-2 w-full" loading={step1Busy} icon={ArrowRight} onClick={submitWorkspace}>
                        {step1Busy ? 'Creating your workspace…' : 'Create workspace & continue'}
                      </Button>
                      <p className="text-center text-[11px] leading-relaxed text-mist-500">
                        By continuing you confirm you own or administer this installation. No data is sent to Avel.
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* ───────── Step 2: Connect AI provider ───────── */}
              {step === 2 ? (
                <div>
                  <div className="mb-6 max-w-2xl">
                    <p className="page-eyebrow">Step 2 · Connect intelligence</p>
                    <h2 className="font-display text-[28px] font-semibold tracking-tight text-mist-50">Connect your AI provider</h2>
                    <p className="mt-2 text-sm leading-relaxed text-mist-300">
                      Free AI works with no key and is always available as a backup. You can also connect your own provider — AVEL BRAIN never sees your provider password, and you pay the provider directly.
                    </p>
                    {workspace?.name ? (
                      <p className="mt-2 text-xs text-mist-400">
                        Workspace: <span className="font-medium text-mist-200">{workspace.name}</span>
                      </p>
                    ) : null}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {PROVIDER_KINDS.map((kind) => {
                      const meta = PROVIDER_META[kind];
                      const existing = providers.find((p) => p.kind === kind && p.status === 'connected');
                      const freeLocked = kind === 'free' && !!existing;
                      return (
                        <div key={kind} className={clsx('glass glass-hover sheen relative flex flex-col rounded-2xl p-5', existing && 'border-emerald-400/20')}>
                          <div className="flex items-start justify-between gap-3">
                            <ProviderMark kind={kind} />
                            {existing ? (
                              <Badge tone="green" dot>
                                Connected
                              </Badge>
                            ) : (
                              <Badge tone="neutral">Not connected</Badge>
                            )}
                          </div>
                          <h3 className="mt-3.5 font-display text-[15px] font-semibold tracking-tight text-mist-50">{meta.name}</h3>
                          <p className="mt-1 text-[12px] font-medium text-azure-200/90">{meta.tagline}</p>
                          <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-mist-400">{meta.description}</p>
                          <Button
                            variant={existing ? 'secondary' : 'primary'}
                            size="sm"
                            className="mt-4 w-full"
                            icon={freeLocked ? Check : existing ? Plus : Sparkles}
                            disabled={freeLocked}
                            onClick={() => startConnect(kind)}
                          >
                            {freeLocked ? 'Free AI is active' : existing ? `Connect another ${meta.name.split(' ')[0]}` : kind === 'free' ? 'Use Free AI' : `Connect ${meta.name.split(' (')[0].split(' OpenAI')[0]}`}
                          </Button>
                        </div>
                      );
                    })}
                  </div>

                  {providers.length > 0 ? (
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3">
                      <p className="text-[13px] text-mist-300">
                        <span className="font-medium text-mist-100">{connected.length}</span> provider{connected.length === 1 ? '' : 's'} connected
                        {allModels.length ? ` · ${allModels.length} models available` : ''}
                      </p>
                      <Button variant="primary" icon={ArrowRight} disabled={connected.length === 0} onClick={() => setStep(3)}>
                        Continue to validation
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* ───────── Step 3: Validate connection ───────── */}
              {step === 3 ? (
                <div className="mx-auto max-w-3xl">
                  <div className="mb-6">
                    <p className="page-eyebrow">Step 3 · Validate connection</p>
                    <h2 className="font-display text-[28px] font-semibold tracking-tight text-mist-50">Connection validated</h2>
                    <p className="mt-2 text-sm leading-relaxed text-mist-300">
                      We tested each provider with a live request to its API. Authentication and model discovery are checked — nothing is marked connected without a real successful response.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {aiLoading ? (
                      <div className="glass flex items-center gap-2 rounded-2xl p-5 text-sm text-mist-300">
                        <Spinner /> Loading providers…
                      </div>
                    ) : null}
                    {providers.map((p) => (
                      <div key={p.id} className="glass rounded-2xl p-5">
                        <div className="flex flex-wrap items-start gap-4">
                          <ProviderMark kind={p.kind} size={44} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-[15px] font-semibold text-mist-50">{p.label}</h3>
                              {p.status === 'connected' ? (
                                <Badge tone="green" dot>
                                  Validated
                                </Badge>
                              ) : (
                                <Badge tone="red" dot>
                                  Connection failed
                                </Badge>
                              )}
                              {p.api_key_hint ? <span className="chip font-mono">{p.api_key_hint}</span> : null}
                            </div>
                            <p className="mt-1 text-[12px] text-mist-400">
                              {p.base_url ? <span className="font-mono text-mist-400">{p.base_url}</span> : PROVIDER_META[p.kind].defaultBaseUrl}
                              {p.last_tested_at ? ` · tested ${new Date(p.last_tested_at).toLocaleTimeString()}` : ''}
                            </p>
                            {p.last_error ? (
                              <div className="mt-2">
                                <InfoNote tone="red" icon={AlertTriangle}>
                                  {p.last_error}
                                </InfoNote>
                              </div>
                            ) : null}
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {p.models.slice(0, 8).map((m) => (
                                <span key={m.model_id} className="chip font-mono text-[10.5px]">
                                  {m.model_id}
                                </span>
                              ))}
                              {p.models.length > 8 ? <span className="chip">+{p.models.length - 8} more</span> : null}
                              {p.models.length === 0 ? <span className="text-[12px] text-amber-300">No models were returned by this provider.</span> : null}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => void retestProvider(p.id)}>
                              Test again
                            </Button>
                            <button onClick={() => void removeProvider(p.id)} className="rounded-lg p-2 text-mist-400 transition hover:bg-rose-500/10 hover:text-rose-300" aria-label={`Remove ${p.label}`} title="Remove provider">
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                    <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep(2)}>
                      Add another provider
                    </Button>
                    <Button variant="primary" icon={ArrowRight} disabled={connected.length === 0 || connected.every((p) => p.models.length === 0)} onClick={() => setStep(4)}>
                      Choose models
                    </Button>
                  </div>
                  {connected.length > 0 && connected.every((p) => p.models.length === 0) ? (
                    <div className="mt-3">
                      <InfoNote tone="amber">At least one connected provider must return models before you can continue. Load a model or add a custom model ID.</InfoNote>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* ───────── Step 4: Select models ───────── */}
              {step === 4 ? (
                <div className="mx-auto max-w-4xl">
                  <div className="mb-6">
                    <p className="page-eyebrow">Step 4 · Select models</p>
                    <h2 className="font-display text-[28px] font-semibold tracking-tight text-mist-50">Route the right model to each task</h2>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mist-300">
                      Not every task needs the same model. Recommended current models are selected for you — review them and save. Roles left on “Same as Main Business Brain” reuse the brain route, and Free AI is the automatic backup.
                    </p>
                  </div>
                  {routesError ? (
                    <div className="mb-4">
                      <InfoNote tone="red">{routesError}</InfoNote>
                    </div>
                  ) : null}
                  <div className="space-y-3">
                    {MODEL_ROLES.map((role) => {
                      const sel = routes[role.key] ?? { provider_id: '', model_id: '' };
                      const isBrain = role.key === 'brain';
                      const isEmbeddings = role.key === 'embeddings';
                      const prov = providers.find((p) => p.id === sel.provider_id) ?? null;
                      const models = prov ? filterModelsForRole(prov.models, prov.kind, role.key) : [];
                      const inherited = !isBrain && !isEmbeddings && !sel.provider_id;
                      return (
                        <div key={role.key} className={clsx('glass rounded-2xl p-4 sm:p-5', isBrain && 'border-azure-400/25')}>
                          <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
                            <div className="lg:w-[38%]">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-display text-[14px] font-semibold text-mist-50">{role.label}</h3>
                                {isBrain ? <Badge tone="blue">Required</Badge> : null}
                                {isEmbeddings ? <Badge tone="neutral">Optional</Badge> : null}
                                {inherited ? <Badge tone="neutral">Inherits brain</Badge> : null}
                              </div>
                              <p className="mt-1 text-[12px] leading-relaxed text-mist-400">{role.description}</p>
                            </div>
                            <div className="grid flex-1 gap-3 sm:grid-cols-2">
                              <Field label="Provider">
                                <Select
                                  value={sel.provider_id}
                                  onChange={(e) => {
                                    const pid = e.target.value;
                                    const p = providers.find((x) => x.id === pid);
                                    const firstModel = p ? pickBestModel(filterModelsForRole(p.models, p.kind, role.key).length ? filterModelsForRole(p.models, p.kind, role.key) : p.models, p.kind) : '';
                                    setRoutes({ ...routes, [role.key]: { provider_id: pid, model_id: firstModel } });
                                  }}
                                >
                                  <option value="">{isBrain ? 'Choose a provider…' : isEmbeddings ? 'Not configured (keyword search)' : 'Same as Main Business Brain'}</option>
                                  {providers
                                    .filter((p) => p.status === 'connected' && filterModelsForRole(p.models, p.kind, role.key).length > 0)
                                    .map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.label}
                                      </option>
                                    ))}
                                </Select>
                              </Field>
                              <Field label="Model">
                                {sel.provider_id ? (
                                  <Select
                                    value={sel.model_id}
                                    onChange={(e) => setRoutes({ ...routes, [role.key]: { ...sel, model_id: e.target.value } })}
                                  >
                                    {models.length === 0 ? <option value="">No models available</option> : null}
                                    {sel.model_id && !models.some((m) => m.model_id === sel.model_id) ? <option value={sel.model_id}>{sel.model_id}</option> : null}
                                    {models.map((m) => (
                                      <option key={m.model_id} value={m.model_id}>
                                        {m.display_name ? `${m.display_name} (${m.model_id})` : m.model_id}
                                      </option>
                                    ))}
                                  </Select>
                                ) : (
                                  <Input
                                    disabled
                                    value={isBrain ? 'Select a provider first' : isEmbeddings ? 'Keyword retrieval will be used' : 'Inherits Main Business Brain'}
                                    onChange={() => undefined}
                                  />
                                )}
                              </Field>
                            </div>
                          </div>
                          {isEmbeddings ? (
                            <p className="mt-3 text-[11.5px] leading-relaxed text-mist-500">
                              Embeddings enable semantic memory search, similar-idea detection and semantic document retrieval. Without them the Brain uses reliable keyword search (PostgreSQL full-text). You can add embeddings later.
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                    <Button variant="ghost" icon={ArrowLeft} onClick={() => { setRoutesLoaded(false); setStep(3); }}>
                      Back
                    </Button>
                    <Button variant="primary" size="lg" loading={routesBusy} icon={ArrowRight} onClick={() => void saveRoutes()}>
                      Save model routing
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* ───────── Step 5: Test the AI Brain ───────── */}
              {step === 5 ? (
                <div className="mx-auto max-w-3xl">
                  <div className="mb-6">
                    <p className="page-eyebrow">Step 5 · Test the AI Brain</p>
                    <h2 className="font-display text-[28px] font-semibold tracking-tight text-mist-50">Test your AI Brain</h2>
                    <p className="mt-2 text-sm leading-relaxed text-mist-300">
                      We send a real request through your configured model route. Setup is only marked complete after this succeeds.
                    </p>
                  </div>

                  <div className="glass rounded-2xl p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <AvelMark size={30} />
                        <div>
                          <p className="text-[13px] font-semibold text-mist-50">Connection test</p>
                          <p className="text-[11.5px] text-mist-400">
                            {ai?.routes?.brain?.resolved ? `${ai.routes.brain.resolved.provider_label} · ${ai.routes.brain.resolved.model_id}` : 'Main Business Brain route'}
                          </p>
                        </div>
                      </div>
                      <Button variant="secondary" size="sm" icon={RefreshCw} loading={testBusy} onClick={() => void runProviderTest()}>
                        Test again
                      </Button>
                    </div>
                    <div className="mt-4">
                      {testBusy ? (
                        <div className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-black/20 px-4 py-3 text-[13px] text-mist-300">
                          <Loader2 size={15} className="animate-spin text-azure-300" /> Contacting your provider and waiting for a real response…
                        </div>
                      ) : testResult?.ok ? (
                        <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] px-4 py-3.5">
                          <div className="flex items-start gap-2.5">
                            <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-300" />
                            <div className="min-w-0 flex-1">
                              <p className="text-[13.5px] font-medium text-emerald-100">Your AI connection is working.</p>
                              <p className="mt-1 text-[12.5px] leading-relaxed text-mist-300">
                                “Hello! I am your new Business Brain. Your AI connection is working.” — verified with a live response from{' '}
                                <span className="font-medium text-mist-100">{testResult.model}</span>
                                {testResult.provider ? ` via ${testResult.provider}` : ''}.
                              </p>
                              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                                <span className="chip">Reply: “{testResult.reply || 'OK'}”</span>
                                {typeof testResult.latency_ms === 'number' ? <span className="chip">{testResult.latency_ms} ms</span> : null}
                                {testResult.input_tokens != null ? <span className="chip">{testResult.input_tokens + (testResult.output_tokens ?? 0)} tokens</span> : null}
                                {testResult.used_fallback ? <span className="chip text-amber-200">Fallback model used</span> : null}
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : testError ? (
                        <div className="space-y-3">
                          <InfoNote tone="red" icon={AlertTriangle}>
                            {testError}{' '}
                            <Link href="/settings/ai" className="underline">
                              Open AI Connections
                            </Link>{' '}
                            to fix the provider or route.
                          </InfoNote>
                          {freeProvider && !usingFreeForBrain ? (
                            <Button variant="secondary" size="sm" icon={Sparkles} loading={testBusy} onClick={() => void switchToFreeAndTest()}>
                              Use Free AI and test again
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="glass mt-4 rounded-2xl p-5">
                    <p className="text-[13px] font-semibold text-mist-50">Ask a test question</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-mist-400">Optional. Try the full Business Brain loop with a real question about your workspace.</p>
                    <div className="mt-3 flex gap-2">
                      <Input
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void askTestQuestion();
                        }}
                        placeholder="e.g. What should I focus on first in my new workspace?"
                        disabled={asking || !testResult?.ok}
                        maxLength={2000}
                      />
                      <Button variant="primary" icon={asking ? undefined : MessageSquare} loading={asking} disabled={!question.trim() || !testResult?.ok} onClick={() => void askTestQuestion()}>
                        Ask
                      </Button>
                    </div>
                    {askError ? (
                      <div className="mt-3">
                        <InfoNote tone="red">{askError}</InfoNote>
                      </div>
                    ) : null}
                    {answer ? (
                      <div className="mt-3 rounded-xl border border-white/[0.07] bg-black/25 px-4 py-3">
                        <Markdown>{answer}</Markdown>
                        {asking ? (
                          <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-mist-400">
                            <Spinner size={11} /> Writing…
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {completeError ? (
                    <div className="mt-4">
                      <InfoNote tone="red">{completeError}</InfoNote>
                    </div>
                  ) : null}

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                    <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep(4)}>
                      Back to models
                    </Button>
                    <Button variant="primary" size="lg" loading={completing} disabled={!testResult?.ok} icon={Rocket} onClick={() => void completeSetup()}>
                      Complete setup
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* ───────── Step 6: Complete ───────── */}
              {step === 6 && floatDone ? (
                <div className="mx-auto max-w-3xl text-center">
                  <div className="relative mx-auto mb-6 inline-flex">
                    <div className="absolute inset-0 rounded-full bg-azure-500/40 blur-3xl" />
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                      <CheckCircle2 size={30} />
                    </div>
                  </div>
                  <h1 className="font-display text-[32px] font-semibold tracking-[-0.03em] text-mist-50 sm:text-[38px]">
                    Your <span className="text-gradient">Business Brain</span> is ready.
                  </h1>
                  <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-mist-300">
                    Your workspace is set up, your AI connection is verified, and your seven specialist agents are standing by. Here is where to start:
                  </p>
                  <div className="mt-8 grid gap-3 text-left sm:grid-cols-2">
                    {[
                      { icon: Lightbulb, title: 'Create your first idea', text: 'Capture an idea and let the AI analyze it and connect it to your knowledge.', href: '/ideas?new=1', primary: true },
                      { icon: FolderKanban, title: 'Add your first project', text: 'Turn a validated idea into a project with tasks, milestones and owners.', href: '/projects?new=1', primary: false },
                      { icon: BrainCircuit, title: 'Explore the AI Brain', text: 'Ask questions and watch the Dreaming Brain visualise real memory activity.', href: '/brain', primary: false },
                      { icon: Bot, title: 'Configure AI agents', text: 'Review autonomy levels, tools and approvals for your agent team.', href: '/agents', primary: false },
                    ].map((c) => {
                      const Icon = c.icon;
                      return (
                        <button
                          key={c.href}
                          onClick={() => goTo(c.href)}
                          className={clsx(
                            'glass glass-hover sheen group flex items-start gap-3.5 rounded-2xl p-4 text-left',
                            c.primary && 'border-azure-400/30 bg-azure-500/[0.08]'
                          )}
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-azure-400/25 bg-azure-500/10 text-azure-200">
                            <Icon size={18} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2 font-display text-[14.5px] font-semibold text-mist-50">
                              {c.title}
                              <ArrowRight size={14} className="text-mist-500 transition group-hover:translate-x-0.5 group-hover:text-azure-300" />
                            </span>
                            <span className="mt-1 block text-[12.5px] leading-relaxed text-mist-400">{c.text}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-8">
                    <Button variant="primary" size="lg" icon={ArrowRight} onClick={() => goTo('/command')}>
                      Go to Command Center
                    </Button>
                  </div>
                  <p className="mt-5 text-[12px] text-mist-500">
                    You can change providers, models, keys and spending limits at any time in Settings → AI Connections.
                  </p>
                </div>
              ) : null}

              {step === 6 && !floatDone ? (
                <div className="glass mx-auto flex max-w-md items-center gap-2 rounded-2xl p-6 text-sm text-mist-300">
                  <Spinner /> Finishing setup…
                </div>
              ) : null}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Connect provider dialog */}
        <AnimatePresence>
          {connectOpen && selectedKind ? (
            <div className="fixed inset-0 z-[150] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true">
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/70 backdrop-blur-md" onClick={() => (connectBusy ? undefined : setConnectOpen(false))} />
              <motion.div
                initial={{ opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                className="glass-strong relative z-10 flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
              >
                <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] px-6 py-4">
                  <div className="flex items-center gap-3">
                    <ProviderMark kind={selectedKind} size={38} />
                    <div>
                      <h2 className="font-display text-[17px] font-semibold text-mist-50">
                        {selectedKind === 'free' ? 'Use Free AI' : selectedKind === 'openai' ? 'Connect OpenAI' : selectedKind === 'anthropic' ? 'Connect Anthropic' : selectedKind === 'gemini' ? 'Connect Google Gemini' : selectedKind === 'ollama' ? 'Connect Ollama' : 'Connect custom endpoint'}
                      </h2>
                      <p className="text-[12px] text-mist-400">{PROVIDER_META[selectedKind].tagline}</p>
                    </div>
                  </div>
                  <button onClick={() => (connectBusy ? undefined : setConnectOpen(false))} className="rounded-lg p-1.5 text-mist-400 hover:bg-white/8 hover:text-mist-100" aria-label="Close">
                    <X size={16} />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                  <ol className="space-y-2.5">
                    {PROVIDER_META[selectedKind].steps.map((s, i) => (
                      <li key={i} className="flex items-start gap-3 text-[13px] leading-relaxed text-mist-200">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-[10.5px] font-semibold text-azure-200">{i + 1}</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>

                  {PROVIDER_META[selectedKind].keyUrl ? (
                    <a
                      href={PROVIDER_META[selectedKind].keyUrl!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm mt-4"
                    >
                      <ExternalLink size={13} />
                      {selectedKind === 'ollama' ? 'Download Ollama' : selectedKind === 'openai' ? 'Open OpenAI Platform' : selectedKind === 'anthropic' ? 'Open Anthropic Console' : 'Open Google AI Studio'}
                    </a>
                  ) : null}

                  <div className="mt-5 space-y-4">
                    {connectError ? (
                      <InfoNote tone="red" icon={AlertTriangle}>
                        {connectError}
                      </InfoNote>
                    ) : null}
                    {PROVIDER_META[selectedKind].needsBaseUrl ? (
                      <Field
                        label="Base URL"
                        htmlFor="cp-url"
                        hint={selectedKind === 'ollama' ? 'Default: http://localhost:11434. In Docker use http://host.docker.internal:11434.' : 'The OpenAI-compatible base URL, usually ending in /v1.'}
                      >
                        <Input id="cp-url" value={connectForm.base_url} onChange={(e) => setConnectForm({ ...connectForm, base_url: e.target.value })} placeholder={PROVIDER_META[selectedKind].defaultBaseUrl} autoComplete="off" spellCheck={false} />
                      </Field>
                    ) : null}
                    {selectedKind !== 'free' ? (
                      <Field
                        label={PROVIDER_META[selectedKind].keyLabel}
                        htmlFor="cp-key"
                        hint={
                          PROVIDER_META[selectedKind].needsKey
                            ? 'Your key is encrypted (AES-256-GCM) before it is stored and is never returned to the browser. It is only shown masked.'
                            : 'Leave empty unless your Ollama server is protected by a proxy that requires a key.'
                        }
                      >
                        <div className="relative">
                          <KeyRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-500" />
                          <Input
                            id="cp-key"
                            type="password"
                            value={connectForm.api_key}
                            onChange={(e) => setConnectForm({ ...connectForm, api_key: e.target.value })}
                            placeholder={PROVIDER_META[selectedKind].needsKey ? 'Paste your API key' : 'Optional'}
                            autoComplete="off"
                            spellCheck={false}
                            className="pl-9 font-mono text-[12.5px]"
                          />
                        </div>
                      </Field>
                    ) : null}
                    <Field label="Display name (optional)" htmlFor="cp-label">
                      <Input id="cp-label" value={connectForm.label} onChange={(e) => setConnectForm({ ...connectForm, label: e.target.value })} placeholder={selectedKind === 'openai' ? 'e.g. OpenAI · Production' : selectedKind === 'free' ? 'Free AI' : 'How this connection appears in AVEL BRAIN'} maxLength={80} />
                    </Field>
                  </div>
                  <p className="mt-4 text-[11.5px] leading-relaxed text-mist-500">
                    {selectedKind === 'free'
                      ? 'Free AI sends a small real test request through the free endpoints. No key or signup is needed. If the test fails, nothing is saved.'
                      : 'Never enter your provider account password. AVEL BRAIN only needs an API key. Clicking “Test connection” makes a real request to the provider from your server — if it fails, nothing is saved.'}
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-white/[0.06] bg-black/20 px-6 py-4">
                  <Button variant="ghost" disabled={connectBusy} onClick={() => setConnectOpen(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" loading={connectBusy} icon={connectBusy ? undefined : Sparkles} onClick={() => void connectProvider()}>
                    {connectBusy ? 'Testing connection…' : 'Test connection'}
                  </Button>
                </div>
              </motion.div>
            </div>
          ) : null}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
