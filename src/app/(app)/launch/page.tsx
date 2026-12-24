'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Globe,
  Plus,
  Rocket,
  Sparkles,
} from 'lucide-react';
import { api, errorMessage, relativeTime, useApi } from '@/lib/client';
import { BUSINESS_TYPES, businessTypeLabel, LAUNCH_STAGES, LEGAL_STRUCTURES, legalStructureLabel } from '@/lib/launch';
import { countryName } from '@/lib/countries';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Progress, Select, Skeleton, Switch, Textarea, useToast } from '@/components/ui';
import { CountryMultiSelect, CountrySelect } from '@/components/launch/CountrySelect';
import { useAuth } from '@/components/AuthProvider';

const BUSINESS_TYPE_OPTIONS = BUSINESS_TYPES;

function statusTone(status: string): 'neutral' | 'blue' | 'green' | 'amber' | 'red' {
  if (status === 'queued' || status === 'running' || status === 'researching') return 'blue';
  if (status === 'completed') return 'green';
  if (status === 'failed') return 'red';
  return 'neutral';
}

/** Real launch telemetry: ten-stage roadmap dial built from the workspace's actual launch projects. */
function LaunchDial({ items }: { items: any[] }) {
  const total = items.length;
  const tasksTotal = items.reduce((n, l) => n + (Number(l.tasks_total) || 0), 0);
  const tasksDone = items.reduce((n, l) => n + (Number(l.tasks_done) || 0), 0);
  const pct = tasksTotal ? Math.round((tasksDone / tasksTotal) * 100) : 0;
  const reqTotal = items.reduce((n, l) => n + (Number(l.requirements_total) || 0), 0);
  const docsTotal = items.reduce((n, l) => n + (Number(l.documents_count) || 0), 0);
  const reached = LAUNCH_STAGES.map((s) => items.filter((l) => (Number(l.current_stage) || 0) >= s.n).length);
  const R = 56;
  const C = 2 * Math.PI * R;
  const arc = 64;
  const arcC = 2 * Math.PI * arc;
  return (
    <div className="glass-subtle flex flex-wrap items-center gap-4 rounded-2xl p-4">
      <svg viewBox="0 0 160 160" className="h-[148px] w-[148px] shrink-0" role="img" aria-label={`Roadmap dial: ${pct}% of tasks done across ${total} launch project${total === 1 ? '' : 's'}`}>
        <defs>
          <radialGradient id="launch-dial-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#6fb8ff" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#6fb8ff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="80" cy="80" r="58" fill="url(#launch-dial-glow)" />
        <circle cx="80" cy="80" r="38" fill="rgba(4,9,17,0.72)" stroke="rgba(255,255,255,0.1)" />
        <circle cx="80" cy="80" r={arc} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="3" />
        <circle
          cx="80"
          cy="80"
          r={arc}
          fill="none"
          stroke="#7dd3fc"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * arcC} ${arcC}`}
          transform="rotate(-90 80 80)"
          style={{ filter: 'drop-shadow(0 0 5px rgba(125,211,252,0.8))', transition: 'stroke-dasharray 600ms ease' }}
        />
        {LAUNCH_STAGES.map((s, i) => {
          const a = -Math.PI / 2 + (i / LAUNCH_STAGES.length) * Math.PI * 2;
          const x = 80 + Math.cos(a) * R;
          const y = 80 + Math.sin(a) * R;
          const count = reached[i] ?? 0;
          const lit = count > 0;
          return (
            <g key={s.n}>
              <title>{`${s.n}. ${s.title}: ${count} of ${total} launch${total === 1 ? '' : 'es'} reached`}</title>
              <circle cx={x} cy={y} r={lit ? 6.4 : 4.6} fill={lit ? '#0d2b4d' : '#080e19'} stroke={lit ? '#7dd3fc' : 'rgba(255,255,255,0.16)'} strokeWidth="1" opacity={lit ? 1 : 0.8} />
              {lit ? <circle cx={x} cy={y} r="2.1" fill="#bfeaff" /> : null}
              {lit ? <circle cx={x} cy={y} r="10" fill="none" stroke="#7dd3fc" strokeWidth="0.7" opacity={0.18 + (count / Math.max(1, total)) * 0.45} /> : null}
            </g>
          );
        })}
        <text x="80" y="77" textAnchor="middle" fontSize="22" fontWeight="600" fill="#e6f2ff" className="font-display tabular-nums">
          {pct}%
        </text>
        <text x="80" y="93" textAnchor="middle" fontSize="7" fill="rgba(163,179,204,0.75)" letterSpacing="1.2" className="font-mono uppercase">
          Roadmap done
        </text>
      </svg>
      <div className="min-w-[150px] flex-1 space-y-2.5">
        <p className="hud-label">Launch telemetry</p>
        <div className="grid grid-cols-2 gap-2 text-[12px]">
          <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
            <p className="font-display text-[18px] font-semibold tabular-nums text-mist-50">{total}</p>
            <p className="text-[10.5px] text-mist-400">launch project{total === 1 ? '' : 's'}</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
            <p className="font-display text-[18px] font-semibold tabular-nums text-mist-50">
              {tasksDone}/{tasksTotal}
            </p>
            <p className="text-[10.5px] text-mist-400">tasks done</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
            <p className="font-display text-[18px] font-semibold tabular-nums text-mist-50">{reqTotal}</p>
            <p className="text-[10.5px] text-mist-400">compliance items</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
            <p className="font-display text-[18px] font-semibold tabular-nums text-mist-50">{docsTotal}</p>
            <p className="text-[10.5px] text-mist-400">documents</p>
          </div>
        </div>
        <p className="text-[10.5px] leading-relaxed text-mist-500">Each ring node is a real launch stage reached by your projects.</p>
      </div>
    </div>
  );
}

export default function LaunchListPage() {
  const router = useRouter();
  const { me, canWrite } = useAuth();
  const { success } = useToast();
  const launches = useApi<{ launches: any[] }>('/api/launch');
  const ideas = useApi<{ ideas: any[] }>('/api/ideas');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    concept: '',
    idea_id: '',
    industry: '',
    customer_type: '',
    experience: '',
    business_type: 'undecided',
    legal_structure: 'undecided',
    founder_country: '',
    registration_country: '',
    operating_countries: [] as string[],
    sales_countries: [] as string[],
    sells_worldwide: false,
    remote: true,
    budget: '',
    currency: me.workspace.currency || 'USD',
  });

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function resetForm() {
    setForm({
      name: '',
      concept: '',
      idea_id: '',
      industry: '',
      customer_type: '',
      experience: '',
      business_type: 'undecided',
      legal_structure: 'undecided',
      founder_country: '',
      registration_country: '',
      operating_countries: [],
      sales_countries: [],
      sells_worldwide: false,
      remote: true,
      budget: '',
      currency: me.workspace.currency || 'USD',
    });
    setFormError(null);
  }

  async function create() {
    if (busy || !canWrite) return;
    setFormError(null);
    if (form.name.trim().length < 2) return setFormError('Give your launch project a name.');
    setBusy(true);
    try {
      const res = await api<{ launch: { id: string } }>('/api/launch', {
        body: {
          name: form.name.trim(),
          concept: form.concept.trim(),
          idea_id: form.idea_id || null,
          industry: form.industry.trim(),
          customer_type: form.customer_type.trim(),
          experience: form.experience.trim(),
          business_type: form.business_type,
          legal_structure: form.legal_structure,
          founder_country: form.founder_country,
          registration_country: form.registration_country,
          operating_countries: form.operating_countries,
          sales_countries: form.sales_countries,
          sells_worldwide: form.sells_worldwide,
          remote: form.remote,
          budget: form.budget.trim() === '' ? null : Number(form.budget),
          currency: form.currency,
        },
      });
      success('Launch project created', 'Your tailored 10-stage roadmap is ready.');
      setOpen(false);
      resetForm();
      launches.refresh();
      router.push(`/launch/${res.launch.id}`);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const items = launches.data?.launches ?? [];
  const ideaOptions = ideas.data?.ideas ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="AVEL LAUNCH"
        title="From idea to a real business."
        description="A guided, country-aware path from first concept to launch: validation, business model, legal research, compliance tracking, financial checks, operations and growth. You stay in control; AVEL BRAIN explains and organises."
        actions={
          <>
            <Link href="/compliance" className="btn btn-secondary btn-sm">
              Compliance dashboard
            </Link>
            {canWrite ? (
              <Button variant="primary" size="sm" icon={Plus} onClick={() => setOpen(true)}>
                New launch
              </Button>
            ) : null}
          </>
        }
      />

      {/* Hero journey */}
      <Card padded={false} className="relative mb-6 overflow-hidden rounded-3xl">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(59,139,255,0.22),transparent_58%),radial-gradient(ellipse_at_bottom_right,rgba(127,227,255,0.10),transparent_55%)]" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.28] [background-image:linear-gradient(rgba(255,255,255,0.07)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.07)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_78%)]" />
        <div className="relative p-6 sm:p-8">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,470px)] lg:items-start">
            <div className="max-w-2xl">
              <span className="chip border-azure-400/25 bg-azure-500/10 text-azure-200">
                <Rocket size={12} /> Think. Build. Execute.
              </span>
              <h2 className="mt-3 font-display text-[24px] font-semibold leading-tight tracking-tight text-mist-50 sm:text-[30px]">
                A business creation environment, not a generic checklist.
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-mist-300">
                Country of residence, establishment country and sales markets are tracked separately, because each can trigger different obligations. Every legal finding links to its real source and stays labelled by certainty.
              </p>
            </div>
            {items.length > 0 ? (
              <LaunchDial items={items} />
            ) : (
              <div className="grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-3">
                <div className="glass-subtle rounded-xl px-3 py-2">
                  <p className="font-display text-lg font-semibold text-mist-50">10</p>
                  <p className="text-mist-400">guided stages</p>
                </div>
                <div className="glass-subtle rounded-xl px-3 py-2">
                  <p className="font-display text-lg font-semibold text-mist-50">13</p>
                  <p className="text-mist-400">document types</p>
                </div>
                <div className="glass-subtle col-span-2 rounded-xl px-3 py-2 sm:col-span-1">
                  <p className="font-display text-lg font-semibold text-mist-50">4</p>
                  <p className="text-mist-400">certainty labels</p>
                </div>
              </div>
            )}
          </div>

          <div className="mt-7">
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="AVEL Launch journey">
              {LAUNCH_STAGES.map((s) => (
                <li key={s.n} className="min-w-0">
                  <div className="flex h-full min-w-0 items-start gap-2 rounded-xl border border-white/[0.07] bg-black/20 px-2.5 py-2 backdrop-blur transition hover:border-[rgba(var(--env-a),0.3)] hover:bg-white/[0.04]">
                    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-azure-400/30 bg-azure-500/15 text-[10px] font-semibold text-azure-200">{s.n}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11.5px] font-medium text-mist-100">{s.title}</span>
                      <span className="mt-0.5 block truncate text-[10.5px] text-mist-500">{s.tagline}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Card>

      <div className="mb-5">
        <InfoNote tone="amber">
          <span className="font-medium">AVEL BRAIN is not a law firm or tax adviser.</span> Legal research maps possible requirements from real web sources and never guarantees compliance. Confirm critical items with official authorities or a qualified professional, and record evidence before marking them verified.
        </InfoNote>
      </div>

      {launches.loading && !launches.data ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56 rounded-2xl" />
          ))}
        </div>
      ) : launches.error && !launches.data ? (
        <ErrorState message={launches.error} onRetry={launches.refresh} />
      ) : items.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={Rocket}
            title="Start with a simple idea"
            description="Tell AVEL LAUNCH what you want to build and where you plan to operate. It builds a tailored roadmap, a jurisdiction matrix and a compliance tracker you can verify step by step."
            action={
              canWrite ? (
                <Button variant="primary" icon={Plus} onClick={() => setOpen(true)}>
                  Create your first launch project
                </Button>
              ) : (
                <span className="text-xs text-mist-500">An editor can create a launch project.</span>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((l) => {
            const pct = l.tasks_total ? Math.round((l.tasks_done / l.tasks_total) * 100) : 0;
            const countries = [
              l.registration_country ? `Est. ${countryName(l.registration_country)}` : null,
              l.sells_worldwide ? 'Worldwide sales' : l.sales_countries?.length ? `Sells: ${l.sales_countries.slice(0, 2).map((c: string) => countryName(c)).join(', ')}${l.sales_countries.length > 2 ? ` +${l.sales_countries.length - 2}` : ''}` : null,
            ].filter(Boolean);
            return (
              <Link key={l.id} href={`/launch/${l.id}`} className="scroll-reveal group block rounded-2xl focus:outline-none">
                <Card hover sheen className="flex h-full flex-col rounded-3xl">
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-azure-400/25 bg-gradient-to-br from-azure-500/25 to-aurora/10 text-azure-200">
                      <Rocket size={17} />
                    </span>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Badge tone={l.status === 'launched' ? 'green' : l.status === 'archived' ? 'neutral' : 'blue'}>{l.status}</Badge>
                      <Badge tone={statusTone(l.legal_research_status)}>Legal research: {String(l.legal_research_status || 'not_started').replace(/_/g, ' ')}</Badge>
                    </div>
                  </div>
                  <h3 className="mt-3 font-display text-[16px] font-semibold leading-snug tracking-tight text-mist-50 group-hover:text-azure-100">{l.name}</h3>
                  <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-mist-400">{l.concept || 'No concept description yet.'}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Badge tone="neutral">{businessTypeLabel(l.business_type)}</Badge>
                    <Badge tone="neutral">{legalStructureLabel(l.legal_structure)}</Badge>
                    <Badge tone="neutral">Stage {l.current_stage}/10</Badge>
                    {countries.map((c) => (
                      <Badge key={String(c)} tone="neutral">
                        <Globe size={10} /> {c}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-auto pt-5">
                    <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                      <span className="text-mist-400">Roadmap progress</span>
                      <span className="font-medium text-mist-200 tabular-nums">
                        {l.tasks_done}/{l.tasks_total} tasks · {pct}%
                      </span>
                    </div>
                    <Progress value={pct} tone={pct === 100 ? 'green' : 'blue'} />
                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-mist-500">
                      <span>{l.requirements_total} compliance items{l.requirements_unverified ? ` · ${l.requirements_unverified} unverified` : ''}</span>
                      <span>{l.documents_count} documents</span>
                      <span className="ml-auto inline-flex items-center gap-1 text-azure-300">
                        Open <ArrowRight size={12} className="transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-mist-500">
                      Created {relativeTime(l.created_at)} · Updated {relativeTime(l.updated_at)}
                    </p>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create modal */}
      <Modal
        open={open}
        onClose={() => (!busy ? setOpen(false) : undefined)}
        title="New AVEL Launch project"
        description="Step zero: business geography and market selection. You can leave answers as not decided yet — the roadmap adapts as you learn."
        icon={Rocket}
        size="xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" icon={Sparkles} loading={busy} onClick={create} disabled={!canWrite}>
              Create launch roadmap
            </Button>
          </>
        }
      >
        {formError ? (
          <div className="mb-4">
            <InfoNote tone="red">{formError}</InfoNote>
          </div>
        ) : null}
        <div className="space-y-6">
          <section>
            <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-azure-300/80">1 · The idea</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Launch project name" hint="Often the working business name.">
                <Input value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="e.g. Nordic Closet" autoFocus />
              </Field>
              <Field label="Link to an existing idea (optional)">
                <Select value={form.idea_id} onChange={(e) => update('idea_id', e.target.value)}>
                  <option value="">No linked idea</option>
                  {ideaOptions.map((i: any) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="What is the business idea?" className="md:col-span-2" hint="One or two paragraphs: who is it for, what problem does it solve, what do you sell?">
                <Textarea rows={3} value={form.concept} onChange={(e) => update('concept', e.target.value)} placeholder="e.g. An online clothing brand selling Scandinavian workwear to small-business owners across Europe." />
              </Field>
              <Field label="Customer type" hint="Who buys? e.g. small business owners, clinics, consumers aged 25–40.">
                <Input value={form.customer_type} onChange={(e) => update('customer_type', e.target.value)} placeholder="Describe the first customer group" />
              </Field>
              <Field label="Industry (optional)">
                <Input value={form.industry} onChange={(e) => update('industry', e.target.value)} placeholder="e.g. Fashion, software, dental services" />
              </Field>
              <Field label="Your experience" hint="This helps AVEL BRAIN adjust the level of guidance.">
                <Input value={form.experience} onChange={(e) => update('experience', e.target.value)} placeholder="e.g. First business, 5 years in retail" />
              </Field>
            </div>
          </section>

          <section>
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-azure-300/80">2 · Geography</h3>
            <p className="mb-3 text-xs leading-relaxed text-mist-400">
              These are different legal questions: where you live, where the company is registered, where you operate and where customers are. Selecting one country does not mean only one country&apos;s rules apply.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              <CountrySelect label="Where are you based?" hint="Founder residence or where owners operate." value={form.founder_country} onChange={(v) => update('founder_country', v)} />
              <CountrySelect label="Where will the business be established?" hint="Country of registration. Not sure yet? Leave it blank." value={form.registration_country} onChange={(v) => update('registration_country', v)} />
              <CountryMultiSelect label="Where will you operate or store goods?" hint="Countries where you have staff, warehouses or physical operations." value={form.operating_countries} onChange={(v) => update('operating_countries', v)} />
              <div>
                <CountryMultiSelect
                  label="Where will you sell?"
                  hint="Target customer markets. Leave empty if not decided."
                  value={form.sales_countries}
                  onChange={(v) => update('sales_countries', v)}
                  disabled={form.sells_worldwide}
                />
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-mist-300">
                  <Switch checked={form.sells_worldwide} onChange={(v) => update('sells_worldwide', v)} label="Sell worldwide" />
                  Sell worldwide
                </label>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-mist-300">
                <Switch checked={form.remote} onChange={(v) => update('remote', v)} label="Operate remotely" />
                Operate remotely (no physical premises)
              </label>
            </div>
          </section>

          <section>
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-azure-300/80">3 · Business type and structure</h3>
            <p className="mb-3 text-xs leading-relaxed text-mist-400">
              Not sure about the legal structure? Leave it as “Not decided yet”. Stage 3 helps you compare options for your country. AVEL BRAIN never picks the same structure for every country.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="What kind of business is this?">
                <Select value={form.business_type} onChange={(e) => update('business_type', e.target.value)}>
                  {BUSINESS_TYPE_OPTIONS.map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="How will the business operate?">
                <Select value={form.legal_structure} onChange={(e) => update('legal_structure', e.target.value)}>
                  {LEGAL_STRUCTURES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Starting budget (optional)">
                <div className="flex gap-2">
                  <Input type="number" min={0} step="any" value={form.budget} onChange={(e) => update('budget', e.target.value)} placeholder="e.g. 15000" />
                  <Input className="w-24" value={form.currency} maxLength={8} onChange={(e) => update('currency', e.target.value.toUpperCase())} aria-label="Budget currency" />
                </div>
              </Field>
            </div>
          </section>
        </div>
      </Modal>
    </div>
  );
}
