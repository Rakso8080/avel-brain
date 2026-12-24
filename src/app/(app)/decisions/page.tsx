'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Lightbulb,
  Plus,
  Scale,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, relativeTime, useApi } from '@/lib/client';
import { DECISION_OUTCOME_STATUSES } from '@/lib/launch';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Select, Skeleton, Textarea, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

const OUTCOME_LABELS: Record<string, string> = {
  pending: 'Not reviewed yet',
  positive: 'Positive outcome',
  mixed: 'Mixed outcome',
  negative: 'Negative outcome',
};

const RISK_TONE: Record<string, 'green' | 'amber' | 'red'> = { low: 'green', medium: 'amber', high: 'red' };

export default function DecisionsPage() {
  const { canWrite } = useAuth();
  const { success, error: toastError } = useToast();
  const listApi = useApi<{ decisions: any[] }>('/api/decisions');
  const ideasApi = useApi<{ ideas: any[] }>('/api/ideas');
  const projectsApi = useApi<{ projects: any[] }>('/api/projects');
  const launchesApi = useApi<{ launches: any[] }>('/api/launch');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '',
    context: '',
    options: [
      { label: '', description: '' },
      { label: '', description: '' },
    ],
    linked_idea_id: '',
    linked_project_id: '',
    linked_launch_id: '',
  });
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [chosenOption, setChosenOption] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [decideBusy, setDecideBusy] = useState(false);
  const [changingDecision, setChangingDecision] = useState(false);
  const [outcomeStatus, setOutcomeStatus] = useState('pending');
  const [outcomeNotes, setOutcomeNotes] = useState('');
  const [outcomeReviewAt, setOutcomeReviewAt] = useState('');
  const [outcomeBusy, setOutcomeBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const decisions = listApi.data?.decisions ?? [];
  const selected = decisions.find((d) => d.id === selectedId) ?? decisions[0] ?? null;

  useEffect(() => {
    if (selected) {
      setSelectedId(selected.id);
      setChosenOption(selected.chosen_option || '');
      setDecisionNote(selected.decision_note || '');
      setOutcomeStatus(selected.outcome_status || 'pending');
      setOutcomeNotes(selected.outcome_notes || '');
      setOutcomeReviewAt(selected.outcome_review_at ? String(selected.outcome_review_at).slice(0, 10) : '');
      setChangingDecision(false);
      setEvalError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  function openCreate() {
    setForm({ title: '', context: '', options: [{ label: '', description: '' }, { label: '', description: '' }], linked_idea_id: '', linked_project_id: '', linked_launch_id: '' });
    setCreateError(null);
    setCreateOpen(true);
  }

  async function createDecision() {
    if (createBusy || !canWrite) return;
    setCreateError(null);
    if (form.title.trim().length < 3) return setCreateError('Give the decision a clear title.');
    const options = form.options.map((o) => ({ label: o.label.trim(), description: o.description.trim() })).filter((o) => o.label);
    if (options.length < 2) return setCreateError('Add at least two distinct options to compare.');
    setCreateBusy(true);
    try {
      const res = await api<{ decision: any }>('/api/decisions', {
        body: {
          title: form.title.trim(),
          context: form.context.trim(),
          options,
          linked_idea_id: form.linked_idea_id || null,
          linked_project_id: form.linked_project_id || null,
          linked_launch_id: form.linked_launch_id || null,
        },
      });
      success('Decision opened', 'Evaluate it with AI to structure the options, risks and evidence.');
      setCreateOpen(false);
      setSelectedId(res.decision.id);
      listApi.refresh();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreateBusy(false);
    }
  }

  async function evaluate() {
    if (!selected || evalBusy || !canWrite) return;
    setEvalBusy(true);
    setEvalError(null);
    try {
      await api(`/api/decisions/${selected.id}/evaluate`, { body: {} });
      success('Evaluation ready', 'Review the options, evidence and risks. The decision is still yours to make.');
      listApi.refresh();
    } catch (err) {
      const m = errorMessage(err);
      setEvalError(m);
      toastError('Could not evaluate decision', m);
    } finally {
      setEvalBusy(false);
    }
  }

  async function recordDecision() {
    if (!selected || decideBusy || !canWrite) return;
    if (!chosenOption) return toastError('Choose an option', 'Select the option you decided on.');
    if (decisionNote.trim().length < 3) return toastError('Add a decision note', 'Explain briefly why you chose this option and what you expect.');
    setDecideBusy(true);
    try {
      await api(`/api/decisions/${selected.id}`, { method: 'PATCH', body: { status: 'decided', chosen_option: chosenOption, decision_note: decisionNote.trim() } });
      success('Decision recorded', 'You own this decision. Use the outcome tracker after you see results.');
      setChangingDecision(false);
      listApi.refresh();
    } catch (err) {
      toastError('Could not record decision', errorMessage(err));
    } finally {
      setDecideBusy(false);
    }
  }

  async function saveOutcome() {
    if (!selected || outcomeBusy || !canWrite) return;
    setOutcomeBusy(true);
    try {
      await api(`/api/decisions/${selected.id}`, {
        method: 'PATCH',
        body: { outcome_status: outcomeStatus, outcome_notes: outcomeNotes.trim(), outcome_review_at: outcomeReviewAt || null },
      });
      success('Outcome saved');
      listApi.refresh();
    } catch (err) {
      toastError('Could not save outcome', errorMessage(err));
    } finally {
      setOutcomeBusy(false);
    }
  }

  async function reopen() {
    if (!selected || !canWrite) return;
    try {
      await api(`/api/decisions/${selected.id}`, { method: 'PATCH', body: { status: 'open' } });
      success('Decision reopened', 'The previous choice was cleared. You can decide again when ready.');
      listApi.refresh();
    } catch (err) {
      toastError('Could not reopen decision', errorMessage(err));
    }
  }

  async function removeDecision() {
    if (!selected || deleting) return;
    setDeleting(true);
    try {
      await api(`/api/decisions/${selected.id}`, { method: 'DELETE' });
      success('Decision deleted');
      setDeleteOpen(false);
      setSelectedId(null);
      listApi.refresh();
    } catch (err) {
      toastError('Could not delete decision', errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  const analysis = selected?.analysis;
  const analysisOptions: any[] = analysis?.options ?? [];
  const optionLabels: string[] = (selected?.options ?? []).map((o: any) => o.label);
  const isDecided = selected?.status === 'decided';
  const sourceLinks = useMemo(
    () =>
      selected
        ? [
            selected.launch_name ? { label: `Launch: ${selected.launch_name}`, href: `/launch/${selected.linked_launch_id}` } : null,
            selected.project_name ? { label: `Project: ${selected.project_name}`, href: `/projects/${selected.linked_project_id}` } : null,
            selected.idea_name ? { label: `Idea: ${selected.idea_name}`, href: `/ideas/${selected.linked_idea_id}` } : null,
          ].filter(Boolean)
        : [],
    [selected]
  );

  return (
    <div>
      <PageHeader
        eyebrow="Decision Intelligence"
        title="Decision Room"
        description="For important decisions: frame the situation, compare options, review evidence and risks, save your choice and track what actually happened. AVEL BRAIN analyses; you decide."
        actions={
          <>
            <Link href="/simulations" className="btn btn-secondary btn-sm">
              <Scale size={14} /> Test numbers in Simulator
            </Link>
            {canWrite ? (
              <Button variant="primary" size="sm" icon={Plus} onClick={openCreate}>
                New decision
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-5">
        <InfoNote tone="blue" icon={Lightbulb}>
          AI evaluations use only the context you provide and permission-filtered workspace excerpts. They can be wrong, and they never decide for you. For financial outcomes, use the deterministic Simulator. The recommended option is advice, not a guarantee.
        </InfoNote>
      </div>

      {listApi.loading && !listApi.data ? (
        <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <Skeleton className="h-96 rounded-3xl" />
          <Skeleton className="h-96 rounded-3xl" />
        </div>
      ) : listApi.error && !listApi.data ? (
        <ErrorState message={listApi.error} onRetry={listApi.refresh} />
      ) : decisions.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={Scale}
            title="No decisions in the room yet"
            description="Open a decision when the choice matters: pricing, hiring, a new market, a supplier or a launch. Add at least two real options so the comparison is useful."
            action={
              canWrite ? (
                <Button variant="primary" icon={Plus} onClick={openCreate}>
                  Open your first decision
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
          {/* List */}
          <div className="space-y-2">
            {decisions.map((d) => {
              const active = selected?.id === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedId(d.id)}
                  className={clsx(
                    'block w-full rounded-2xl border px-3.5 py-3 text-left transition-all',
                    active ? 'border-azure-400/40 bg-azure-500/10 shadow-[0_8px_30px_-18px_rgba(59,139,255,0.7)]' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-2 text-[13px] font-medium leading-snug text-mist-50">{d.title}</p>
                    <Badge tone={d.status === 'decided' ? 'green' : d.status === 'deferred' ? 'amber' : 'blue'}>{d.status}</Badge>
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-[11.5px] text-mist-400">{(d.options || []).map((o: any) => o.label).join(' · ')}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-mist-500">
                    <span>{relativeTime(d.created_at)}</span>
                    {d.analysis ? <span>· AI evaluation ready</span> : <span>· not evaluated</span>}
                    {d.status === 'decided' ? <span>· outcome: {d.outcome_status}</span> : null}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail */}
          {selected ? (
            <div className="min-w-0 space-y-4">
              <Card className="rounded-3xl">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={selected.status === 'decided' ? 'green' : selected.status === 'deferred' ? 'amber' : 'blue'}>{selected.status}</Badge>
                      {selected.status === 'decided' ? (
                        <Badge tone={selected.outcome_status === 'positive' ? 'green' : selected.outcome_status === 'negative' ? 'red' : selected.outcome_status === 'mixed' ? 'amber' : 'neutral'}>
                          {OUTCOME_LABELS[selected.outcome_status] ?? selected.outcome_status}
                        </Badge>
                      ) : null}
                      {selected.recommended_option ? <Badge tone="cyan">AI suggestion: {selected.recommended_option}</Badge> : null}
                    </div>
                    <h2 className="mt-2 font-display text-[21px] font-semibold leading-tight tracking-tight text-mist-50">{selected.title}</h2>
                    {sourceLinks.length ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {sourceLinks.map((s: any) => (
                          <Link key={s.href} href={s.href} className="chip border-white/10 bg-white/[0.04] text-mist-300 transition hover:border-azure-400/30 hover:text-azure-200">
                            {s.label} <ArrowRight size={11} />
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canWrite ? (
                      <>
                        <Button variant="primary" size="sm" icon={Sparkles} loading={evalBusy} onClick={evaluate}>
                          {selected.analysis ? 'Evaluate again' : 'Evaluate with AI'}
                        </Button>
                        <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeleteOpen(true)} aria-label="Delete decision" />
                      </>
                    ) : null}
                  </div>
                </div>
                {selected.context ? <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-mist-300">{selected.context}</p> : <p className="mt-3 text-[12.5px] text-mist-500">No context was added.</p>}
                {evalError ? <div className="mt-3"><InfoNote tone="red">{evalError}</InfoNote></div> : null}
                {!canWrite ? <p className="mt-3 text-[12px] text-mist-500">You have read-only access. An editor can run evaluations and record decisions.</p> : null}
              </Card>

              {/* Option comparison */}
              <div>
                <h3 className="mb-2 font-display text-[15px] font-semibold text-mist-50">Options compared ({optionLabels.length})</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {(selected.options || []).map((opt: any) => {
                    const a = analysisOptions.find((x: any) => x.label === opt.label);
                    const suggested = analysis?.recommendation?.option === opt.label;
                    const chosen = selected.chosen_option === opt.label;
                    return (
                      <Card key={opt.label} className={clsx('rounded-2xl', suggested && 'border-azure-400/30', chosen && 'border-emerald-400/40 bg-emerald-400/[0.04]')}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h4 className="font-display text-[14px] font-semibold leading-snug text-mist-50">{opt.label}</h4>
                          <div className="flex flex-wrap gap-1.5">
                            {chosen ? <Badge tone="green">Your decision</Badge> : null}
                            {suggested ? <Badge tone="cyan">AI suggestion</Badge> : null}
                          </div>
                        </div>
                        {opt.description ? <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-400">{opt.description}</p> : null}
                        {a ? (
                          <div className="mt-3 space-y-2.5 text-[12.5px] leading-relaxed">
                            {a.benefits?.length ? (
                              <div>
                                <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-emerald-300/90">Benefits</p>
                                <ul className="mt-1 space-y-1 text-mist-300">{a.benefits.map((x: string, i: number) => <li key={i}>+ {x}</li>)}</ul>
                              </div>
                            ) : null}
                            {a.disadvantages?.length ? (
                              <div>
                                <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-amber-300/90">Disadvantages</p>
                                <ul className="mt-1 space-y-1 text-mist-300">{a.disadvantages.map((x: string, i: number) => <li key={i}>− {x}</li>)}</ul>
                              </div>
                            ) : null}
                            {a.costs_and_consequences ? (
                              <div>
                                <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">Costs & consequences</p>
                                <p className="mt-1 text-mist-300">{a.costs_and_consequences}</p>
                              </div>
                            ) : null}
                            {a.risks?.length ? (
                              <div>
                                <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-rose-300/90">Risks</p>
                                <ul className="mt-1 space-y-1 text-mist-300">{a.risks.map((x: string, i: number) => <li key={i}>• {x}</li>)}</ul>
                              </div>
                            ) : null}
                            {a.evidence?.length ? (
                              <div>
                                <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">Evidence noted</p>
                                <ul className="mt-1 space-y-1 text-mist-400">{a.evidence.map((x: string, i: number) => <li key={i}>◦ {x}</li>)}</ul>
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <p className="mt-3 text-[12px] text-mist-500">No AI comparison for this option yet.</p>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </div>

              {/* AI Analysis */}
              {analysis ? (
                <Card className="rounded-3xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-[16px] font-semibold text-mist-50">Decision analysis</h3>
                    <span className="text-[11px] text-mist-500">
                      {selected.analyzed_at ? `Evaluated ${relativeTime(selected.analyzed_at)}` : ''}{selected.analysis_model ? ` · ${selected.analysis_model}` : ''}
                    </span>
                  </div>
                  {analysis.situation ? <p className="mt-3 text-[13px] leading-relaxed text-mist-200">{analysis.situation}</p> : null}

                  {analysis.recommendation?.option || analysis.recommendation?.rationale ? (
                    <div className="mt-4 rounded-2xl border border-azure-400/25 bg-gradient-to-br from-azure-500/[0.12] to-aurora/[0.04] p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-azure-200"><Sparkles size={12} /> AI recommendation</span>
                        {analysis.recommendation.option ? <Badge tone="cyan">{analysis.recommendation.option}</Badge> : null}
                        <Badge tone={analysis.recommendation.confidence === 'high' ? 'green' : analysis.recommendation.confidence === 'medium' ? 'amber' : 'neutral'}>Confidence: {analysis.recommendation.confidence}</Badge>
                      </div>
                      {analysis.recommendation.rationale ? <p className="mt-2 text-[13px] leading-relaxed text-mist-100">{analysis.recommendation.rationale}</p> : null}
                      {analysis.recommendation.conditions?.length ? (
                        <div className="mt-2.5">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-400">Conditions</p>
                          <ul className="mt-1 space-y-1 text-[12.5px] leading-relaxed text-mist-300">{analysis.recommendation.conditions.map((c: string, i: number) => <li key={i}>• {c}</li>)}</ul>
                        </div>
                      ) : null}
                      <p className="mt-3 text-[11px] text-mist-400">This is advice from an AI model using the supplied context. It can be incomplete or wrong. You remain responsible for the decision.</p>
                    </div>
                  ) : (
                    <div className="mt-4"><InfoNote tone="amber">The model did not recommend an option. That usually means the available information is too thin. Add facts or ask the Brain to research the gaps.</InfoNote></div>
                  )}

                  {analysis.key_risks?.length ? (
                    <div className="mt-5">
                      <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist-500">Key risks</h4>
                      <div className="mt-2 space-y-2">
                        {analysis.key_risks.map((r: any, i: number) => (
                          <div key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-[13px] font-medium text-mist-100">{r.risk}</p>
                              <Badge tone={RISK_TONE[r.likelihood] ?? 'neutral'}>Likelihood: {r.likelihood}</Badge>
                              <Badge tone={RISK_TONE[r.impact] ?? 'neutral'}>Impact: {r.impact}</Badge>
                            </div>
                            {r.mitigation ? <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-400">Mitigation: {r.mitigation}</p> : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    {analysis.supporting_evidence?.length ? (
                      <div>
                        <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist-500">Supporting evidence</h4>
                        <ul className="mt-1.5 space-y-1 text-[12.5px] leading-relaxed text-mist-300">{analysis.supporting_evidence.map((x: string, i: number) => <li key={i}>• {x}</li>)}</ul>
                      </div>
                    ) : null}
                    {analysis.open_questions?.length ? (
                      <div>
                        <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist-500">Open questions</h4>
                        <ul className="mt-1.5 space-y-1 text-[12.5px] leading-relaxed text-amber-100/90">{analysis.open_questions.map((x: string, i: number) => <li key={i}>• {x}</li>)}</ul>
                      </div>
                    ) : null}
                    {analysis.assumptions?.length ? (
                      <div>
                        <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist-500">Assumptions</h4>
                        <ul className="mt-1.5 space-y-1 text-[12.5px] leading-relaxed text-mist-400">{analysis.assumptions.map((x: string, i: number) => <li key={i}>• {x}</li>)}</ul>
                      </div>
                    ) : null}
                    {analysis.limitations ? (
                      <div>
                        <h4 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist-500">Limitations</h4>
                        <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-400">{analysis.limitations}</p>
                      </div>
                    ) : null}
                  </div>
                </Card>
              ) : (
                <Card className="rounded-3xl">
                  <p className="text-[13px] leading-relaxed text-mist-400">
                    This decision has not been evaluated yet. Select “Evaluate with AI” to structure benefits, disadvantages, costs, risks and evidence for each option. The model cannot decide for you and will flag missing information.
                  </p>
                </Card>
              )}

              {/* User decision */}
              <Card className="rounded-3xl">
                <h3 className="font-display text-[16px] font-semibold text-mist-50">Your decision</h3>
                {!isDecided ? (
                  canWrite ? (
                    <div className="mt-3 space-y-3">
                      <p className="text-[12.5px] leading-relaxed text-mist-400">Choose an option and write down your reasoning. The AI recommendation is optional input; the decision and its consequences are yours.</p>
                      <div className="grid gap-3 md:grid-cols-2">
                        <Field label="Chosen option">
                          <Select value={chosenOption} onChange={(e) => setChosenOption(e.target.value)}>
                            <option value="">Choose the option you decided on…</option>
                            {optionLabels.map((label) => (
                              <option key={label} value={label}>
                                {label}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Short decision note" className="md:col-span-1">
                          <Textarea rows={2} value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} placeholder="Why this option? What do you expect to happen?" />
                        </Field>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button variant="primary" icon={CheckCircle2} loading={decideBusy} onClick={recordDecision} disabled={!chosenOption || decisionNote.trim().length < 3}>
                          Record my decision
                        </Button>
                        {chosenOption && analysis?.recommendation?.option && chosenOption !== analysis.recommendation.option ? (
                          <span className="text-[11.5px] text-amber-300">You chose a different option than the AI suggestion. That is allowed — add your reasoning.</span>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-[12.5px] text-mist-500">No decision has been recorded. An editor can record it.</p>
                  )
                ) : (
                  <div className="mt-3 space-y-4">
                    <div className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300">Recorded decision</p>
                      <p className="mt-1.5 font-display text-[17px] font-semibold text-mist-50">{selected.chosen_option}</p>
                      <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-mist-200">{selected.decision_note}</p>
                      <p className="mt-2 text-[11px] text-mist-500">
                        {selected.decided_by_name ? `Recorded by ${selected.decided_by_name}` : 'Recorded'} · {selected.decided_at ? formatDate(selected.decided_at, { short: true } as any) : ''}
                      </p>
                    </div>
                    {canWrite ? (
                      <div className="flex flex-wrap gap-2">
                        {!changingDecision ? (
                          <>
                            <Button variant="secondary" size="sm" icon={Scale} onClick={() => { setChosenOption(selected.chosen_option || ''); setDecisionNote(selected.decision_note || ''); setChangingDecision(true); }}>
                              Change recorded decision
                            </Button>
                            <Button variant="ghost" size="sm" onClick={reopen}>
                              Reopen decision
                            </Button>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                    {changingDecision ? (
                      <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3">
                        <div className="grid gap-3 md:grid-cols-2">
                          <Field label="Chosen option">
                            <Select value={chosenOption} onChange={(e) => setChosenOption(e.target.value)}>
                              {optionLabels.map((label) => (
                                <option key={label} value={label}>
                                  {label}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          <Field label="Decision note" className="md:col-span-1">
                            <Textarea rows={2} value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} />
                          </Field>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button variant="primary" size="sm" icon={CheckCircle2} loading={decideBusy} onClick={recordDecision} disabled={!chosenOption || decisionNote.trim().length < 3}>
                            Save changed decision
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setChangingDecision(false)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {/* Outcome tracker */}
                    <div className="border-t border-white/[0.06] pt-4">
                      <h4 className="inline-flex items-center gap-2 font-display text-[14px] font-semibold text-mist-50">
                        <Circle size={13} className="text-azure-300" /> Outcome tracking
                      </h4>
                      <p className="mt-1 text-[12px] leading-relaxed text-mist-400">Return later and record what actually happened. This keeps a real record of decisions and results.</p>
                      <div className="mt-3 grid gap-3 md:grid-cols-3">
                        <Field label="Outcome so far">
                          <Select value={outcomeStatus} onChange={(e) => setOutcomeStatus(e.target.value)} disabled={!canWrite}>
                            {DECISION_OUTCOME_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {OUTCOME_LABELS[s] ?? s}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Review date">
                          <Input type="date" value={outcomeReviewAt} onChange={(e) => setOutcomeReviewAt(e.target.value)} disabled={!canWrite} />
                        </Field>
                        <Field label="Outcome notes" className="md:col-span-3">
                          <Textarea rows={2} value={outcomeNotes} onChange={(e) => setOutcomeNotes(e.target.value)} placeholder="What happened? What did you learn?" disabled={!canWrite} />
                        </Field>
                      </div>
                      {canWrite ? (
                        <Button variant="secondary" size="sm" icon={CheckCircle2} className="mt-3" loading={outcomeBusy} onClick={saveOutcome}>
                          Save outcome
                        </Button>
                      ) : null}
                    </div>
                  </div>
                )}
              </Card>
            </div>
          ) : null}
        </div>
      )}

      {/* Create modal */}
      <Modal
        open={createOpen}
        onClose={() => (!createBusy ? setCreateOpen(false) : undefined)}
        title="Open a decision"
        description="Frame the situation and list the real options. More than two options is fine. Evaluate after creating."
        icon={Scale}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={createBusy}>
              Cancel
            </Button>
            <Button variant="primary" icon={Plus} loading={createBusy} onClick={createDecision} disabled={!canWrite}>
              Create decision
            </Button>
          </>
        }
      >
        {createError ? <div className="mb-4"><InfoNote tone="red">{createError}</InfoNote></div> : null}
        <div className="space-y-4">
          <Field label="Decision title">
            <Input value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Hire a first employee or use contractors for launch?" autoFocus />
          </Field>
          <Field label="Situation and context" hint="Facts, constraints, deadlines and what you already know. Mark assumptions as assumptions.">
            <Textarea rows={4} value={form.context} onChange={(e) => setForm((p) => ({ ...p, context: e.target.value }))} />
          </Field>
          <div>
            <p className="label">Options (at least two)</p>
            <div className="space-y-2">
              {form.options.map((opt, i) => (
                <div key={i} className="rounded-xl border border-white/[0.07] bg-black/20 p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1 space-y-2">
                      <Input value={opt.label} onChange={(e) => setForm((p) => ({ ...p, options: p.options.map((o, j) => (j === i ? { ...o, label: e.target.value } : o)) }))} placeholder={`Option ${i + 1} name`} aria-label={`Option ${i + 1} name`} />
                      <Input value={opt.description} onChange={(e) => setForm((p) => ({ ...p, options: p.options.map((o, j) => (j === i ? { ...o, description: e.target.value } : o)) }))} placeholder="Short description (optional)" aria-label={`Option ${i + 1} description`} />
                    </div>
                    {form.options.length > 2 ? (
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-mist-500 hover:bg-white/8 hover:text-rose-300"
                        aria-label={`Remove option ${i + 1}`}
                        onClick={() => setForm((p) => ({ ...p, options: p.options.filter((_, j) => j !== i) }))}
                      >
                        <X size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            {form.options.length < 8 ? (
              <Button variant="ghost" size="sm" icon={Plus} className="mt-2" onClick={() => setForm((p) => ({ ...p, options: [...p.options, { label: '', description: '' }] }))}>
                Add another option
              </Button>
            ) : null}
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="Link a launch (optional)">
              <Select value={form.linked_launch_id} onChange={(e) => setForm((p) => ({ ...p, linked_launch_id: e.target.value }))}>
                <option value="">None</option>
                {(launchesApi.data?.launches ?? []).map((l: any) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Link a project (optional)">
              <Select value={form.linked_project_id} onChange={(e) => setForm((p) => ({ ...p, linked_project_id: e.target.value }))}>
                <option value="">None</option>
                {(projectsApi.data?.projects ?? []).map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Link an idea (optional)">
              <Select value={form.linked_idea_id} onChange={(e) => setForm((p) => ({ ...p, linked_idea_id: e.target.value }))}>
                <option value="">None</option>
                {(ideasApi.data?.ideas ?? []).map((i: any) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <p className="text-[11.5px] leading-relaxed text-mist-500">
            The evaluator can read the linked item and permission-filtered workspace memories/documents. It cannot read other users&apos; private items.
          </p>
        </div>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => (!deleting ? setDeleteOpen(false) : undefined)}
        title="Delete this decision?"
        description="The decision, its AI evaluation, your notes and outcome record will be removed. This cannot be undone."
        icon={AlertTriangle}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)} disabled={deleting}>Cancel</Button>
            <Button variant="danger" icon={Trash2} loading={deleting} onClick={removeDecision}>Delete decision</Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">“{selected?.title}” will be deleted from this workspace.</p>
      </Modal>
    </div>
  );
}
