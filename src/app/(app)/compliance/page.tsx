'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Globe,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { api, errorMessage, useApi } from '@/lib/client';
import {
  COMPLIANCE_STATUSES,
  COMPLIANCE_STATUS_LABELS,
  REQUIREMENT_TYPES,
  REQUIREMENT_TYPE_LABELS,
  complianceTone,
  legalAreaLabel,
  requirementTypeTone,
} from '@/lib/launch';
import { countryName } from '@/lib/countries';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, PageHeader, Select, Skeleton, useToast } from '@/components/ui';
import { RequirementCard } from '@/components/launch/RequirementCard';
import { useAuth } from '@/components/AuthProvider';

const SEARCH_LABEL = 'Tavily, Brave Search or Serper';

export default function ComplianceDashboardPage() {
  const { canWrite } = useAuth();
  const { error: toastError, info } = useToast();
  const apiData = useApi<any>('/api/compliance');
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');
  const [country, setCountry] = useState('');
  const [launchId, setLaunchId] = useState('all');
  const [q, setQ] = useState('');
  const [rechecking, setRechecking] = useState<string | null>(null);
  const [recheckNotes, setRecheckNotes] = useState<Record<string, any>>({});

  const data = apiData.data;
  const requirements: any[] = data?.requirements ?? [];
  const launches: any[] = data?.launches ?? [];
  const summary = data?.summary;
  const readiness = data?.readiness;

  const countries = useMemo(() => {
    const codes = Array.from(new Set(requirements.map((r) => r.country).filter(Boolean))) as string[];
    return codes.sort((a, b) => countryName(a).localeCompare(countryName(b)));
  }, [requirements]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return requirements.filter((r) => {
      if (status !== 'all' && r.status !== status) return false;
      if (type !== 'all' && r.requirement_type !== type) return false;
      if (country && r.country !== country) return false;
      if (launchId !== 'all' && r.launch_id !== launchId) return false;
      if (needle) {
        const hay = `${r.title} ${r.summary} ${r.action} ${r.unresolved_questions} ${r.source_title} ${legalAreaLabel(r.area)} ${countryName(r.country)}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [requirements, status, type, country, launchId, q]);

  const deadlines = useMemo(
    () =>
      requirements
        .filter((r) => r.deadline)
        .slice()
        .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline))),
    [requirements]
  );

  async function recheck(launch: any) {
    if (rechecking || !canWrite) return;
    setRechecking(launch.id);
    try {
      const res = await api<any>(`/api/launch/${launch.id}/compliance`, { method: 'PUT', body: {} });
      setRecheckNotes((prev) => ({ ...prev, [launch.id]: res }));
      info('Source recheck finished', `${launch.name}: ${res.checked} fetched · ${res.changed} changed · ${res.failed} failed`);
      apiData.refresh();
    } catch (err) {
      toastError('Source recheck failed', errorMessage(err));
    } finally {
      setRechecking(null);
    }
  }

  if (apiData.loading && !data) {
    return (
      <div>
        <PageHeader title="Compliance Dashboard" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="mt-5 h-64 rounded-3xl" />
      </div>
    );
  }
  if (apiData.error && !data) {
    return (
      <div>
        <PageHeader title="Compliance Dashboard" />
        <ErrorState message={apiData.error} onRetry={apiData.refresh} />
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        eyebrow="Legal & regulatory"
        title="Compliance Dashboard"
        description="See every tracked requirement across your launch projects: status, country, legal area, source, verification date, evidence and responsible person. Tracked items are research and planning records — not a compliance certificate."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => apiData.refresh()}>
              Refresh
            </Button>
            <Link href="/launch" className="btn btn-primary btn-sm">
              <Plus size={14} /> Launch projects
            </Link>
          </>
        }
      />

      <div className="mb-5">
        <InfoNote tone="amber" icon={AlertTriangle}>
          {data?.note || 'AVEL BRAIN is an information and planning tool, not a law firm or tax advisory service. It does not guarantee compliance. Verify critical requirements with official authorities or a qualified professional, and keep evidence of what you completed.'}
        </InfoNote>
      </div>

      {readiness && (!readiness.ai_configured || !readiness.search_configured) ? (
        <div className="mb-5">
          <InfoNote tone="blue" icon={Globe}>
            {!readiness.search_configured ? (
              <>
                <span className="font-medium">Web search is not connected.</span> Legal research needs a search provider ({SEARCH_LABEL}). Without it, research stops with a clear message and creates no legal findings. You can still add requirements manually in each launch project.{' '}
              </>
            ) : null}
            {!readiness.ai_configured ? (
              <>
                <span className="font-medium">No AI provider is connected.</span> Connect one in Settings → AI Connections to run legal research or the AI Business Builder. Manual compliance tracking still works.
              </>
            ) : null}
            <Link href="/settings/integrations" className="ml-1 underline underline-offset-2">Open integrations</Link>
          </InfoNote>
        </div>
      ) : null}

      {/* Summary */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="rounded-2xl">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-mist-400">Tracked items</p>
              <p className="mt-2 font-display text-[26px] font-semibold leading-none text-mist-50 tabular-nums">{summary?.total ?? 0}</p>
              <p className="mt-2 text-[11.5px] text-mist-400">{summary?.open ?? 0} still open · {summary?.verified ?? 0} verified/completed</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-azure-400/20 bg-azure-500/10 text-azure-300"><Scale size={16} /></span>
          </div>
        </Card>
        <Card className="rounded-2xl">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-mist-400">Unverified issues</p>
              <p className="mt-2 font-display text-[26px] font-semibold leading-none text-rose-300 tabular-nums">{summary?.by_type?.unverified ?? 0}</p>
              <p className="mt-2 text-[11.5px] text-mist-400">{summary?.by_status?.awaiting_professional_review ?? 0} awaiting professional review</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-400/20 bg-rose-400/10 text-rose-300"><AlertTriangle size={16} /></span>
          </div>
        </Card>
        <Card className="rounded-2xl">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-mist-400">Sources changed / stale</p>
              <p className="mt-2 font-display text-[26px] font-semibold leading-none text-amber-300 tabular-nums">{summary?.stale ?? 0}</p>
              <p className="mt-2 text-[11.5px] text-mist-400">Needs re-reading of the official source</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/20 bg-amber-400/10 text-amber-300"><RefreshCw size={16} /></span>
          </div>
        </Card>
        <Card className="rounded-2xl">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-mist-400">Deadlines recorded</p>
              <p className="mt-2 font-display text-[26px] font-semibold leading-none text-mist-50 tabular-nums">{deadlines.length}</p>
              <p className="mt-2 text-[11.5px] text-mist-400">{summary?.overdue ? `${summary.overdue} overdue` : 'Only dates stated by cited sources'}</p>
            </div>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-300"><ShieldCheck size={16} /></span>
          </div>
        </Card>
      </div>

      {/* Research readiness per launch */}
      {launches.length ? (
        <Card className="mb-5 rounded-3xl">
          <h2 className="font-display text-[15px] font-semibold text-mist-50">Launch projects and source rechecks</h2>
          <p className="mt-1 max-w-3xl text-[12px] leading-relaxed text-mist-400">
            Recheck tracked sources on demand: AVEL BRAIN fetches each linked page, compares its text with the stored snapshot and creates a review task when a change is found. This is not continuous automatic monitoring. Confirm changes on the official site before acting.
          </p>
          <div className="mt-3 space-y-2">
            {launches.map((l) => (
              <div key={l.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link href={`/launch/${l.id}`} className="text-[13px] font-medium text-mist-100 hover:text-azure-200">
                      {l.name}
                    </Link>
                    <Badge tone={l.legal_research_status === 'completed' ? 'green' : l.legal_research_status === 'failed' ? 'red' : l.legal_research_status === 'not_started' ? 'neutral' : 'blue'}>
                      Research: {String(l.legal_research_status || 'not_started').replace(/_/g, ' ')}
                    </Badge>
                    <Badge tone="neutral">{countryName(l.registration_country) || 'Establishment not decided'}</Badge>
                  </div>
                  {l.legal_research_error ? <p className="mt-1 text-[11.5px] text-rose-300">Last run: {l.legal_research_error}</p> : null}
                  {recheckNotes[l.id] ? (
                    <p className="mt-1 text-[11.5px] leading-relaxed text-mist-400">
                      Recheck: {recheckNotes[l.id].checked} pages fetched · {recheckNotes[l.id].changed} changed · {recheckNotes[l.id].failed} failed. {recheckNotes[l.id].note}
                      {recheckNotes[l.id].errors?.length ? ` Errors: ${recheckNotes[l.id].errors.map((e: any) => e.error).join('; ')}` : ''}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/launch/${l.id}`} className="btn btn-ghost btn-sm">
                    Open <ArrowRight size={13} />
                  </Link>
                  {canWrite ? (
                    <Button variant="secondary" size="sm" icon={RefreshCw} loading={rechecking === l.id} disabled={!!rechecking} onClick={() => recheck(l)}>
                      Recheck sources
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {deadlines.length ? (
        <Card className="mb-5 rounded-3xl">
          <h2 className="font-display text-[15px] font-semibold text-mist-50">Recorded deadlines</h2>
          <p className="mt-1 text-[12px] text-mist-400">AI research records a deadline only when a cited source explicitly states that date. Always verify with the authority.</p>
          <div className="mt-3 space-y-1.5">
            {deadlines.map((r) => {
              const overdue = String(r.deadline).slice(0, 10) < today && r.status !== 'completed';
              return (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <span className={`text-[12px] font-medium tabular-nums ${overdue ? 'text-rose-300' : 'text-mist-100'}`}>{String(r.deadline).slice(0, 10)}{overdue ? ' · overdue' : ''}</span>
                    <span className="truncate text-[12.5px] text-mist-300">{r.title}</span>
                    <Badge tone={complianceTone(r.status)}>{COMPLIANCE_STATUS_LABELS[r.status as keyof typeof COMPLIANCE_STATUS_LABELS] ?? r.status}</Badge>
                  </div>
                  <Link href={`/launch/${r.launch_id}`} className="text-[11.5px] text-azure-300 hover:underline">
                    {r.launch_name}
                  </Link>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {requirements.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={Scale}
            title="Nothing tracked yet"
            description="Compliance items come from AVEL Launch legal research or from requirements you add manually with a real source link. AVEL BRAIN will never fill this with invented legal facts."
            action={
              <Link href="/launch" className="btn btn-primary">
                Open AVEL Launch
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <Card className="mb-4 rounded-3xl">
            <div className="grid gap-3 md:grid-cols-5">
              <Field label="Search" className="md:col-span-2">
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, source, action…" />
              </Field>
              <Field label="Status">
                <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="all">All statuses</option>
                  {COMPLIANCE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {COMPLIANCE_STATUS_LABELS[s]} ({summary?.by_status?.[s] ?? 0})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Certainty label">
                <Select value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="all">All labels</option>
                  {REQUIREMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {REQUIREMENT_TYPE_LABELS[t]} ({summary?.by_type?.[t] ?? 0})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Country">
                <Select value={country} onChange={(e) => setCountry(e.target.value)}>
                  <option value="">All countries</option>
                  {countries.map((c) => (
                    <option key={c} value={c}>
                      {countryName(c)}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {launches.length > 1 ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[11.5px] text-mist-500">Launch:</span>
                <button type="button" onClick={() => setLaunchId('all')} className={`rounded-lg border px-2.5 py-1 text-[12px] transition ${launchId === 'all' ? 'border-azure-400/40 bg-azure-500/15 text-mist-50' : 'border-white/[0.07] text-mist-400 hover:text-mist-200'}`}>
                  All
                </button>
                {launches.map((l) => (
                  <button key={l.id} type="button" onClick={() => setLaunchId(l.id)} className={`rounded-lg border px-2.5 py-1 text-[12px] transition ${launchId === l.id ? 'border-azure-400/40 bg-azure-500/15 text-mist-50' : 'border-white/[0.07] text-mist-400 hover:text-mist-200'}`}>
                    {l.name}
                  </button>
                ))}
              </div>
            ) : null}
            <p className="mt-3 text-[11.5px] text-mist-500">
              Showing {filtered.length} of {requirements.length} items. Select “Details & update” on an item to change its status, responsible person, deadline or evidence.
            </p>
          </Card>

          {filtered.length === 0 ? (
            <Card className="rounded-3xl"><p className="py-8 text-center text-[13px] text-mist-400">No compliance items match these filters.</p></Card>
          ) : (
            <div className="space-y-3">
              {filtered.map((r) => (
                <div key={r.id}>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1">
                    <Link href={`/launch/${r.launch_id}`} className="inline-flex items-center gap-1.5 text-[11.5px] text-mist-400 transition hover:text-azure-200">
                      <span className="font-medium text-mist-300">{r.launch_name}</span> · {countryName(r.country) || 'Jurisdiction not set'} · {legalAreaLabel(r.area)}
                      <ArrowRight size={11} />
                    </Link>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-mist-500">
                      {r.verified_by_name ? <span>Verified by {r.verified_by_name}</span> : null}
                      {r.responsible ? <span>· Responsible: {r.responsible}</span> : null}
                      <Badge tone={requirementTypeTone(r.requirement_type)}>{REQUIREMENT_TYPE_LABELS[r.requirement_type as keyof typeof REQUIREMENT_TYPE_LABELS] ?? r.requirement_type}</Badge>
                    </div>
                  </div>
                  <RequirementCard requirement={r} launchId={r.launch_id} canWrite={canWrite} onChanged={() => apiData.refresh()} onDeleted={() => apiData.refresh()} />
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
