'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Save,
  Trash2,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate } from '@/lib/client';
import {
  COMPLIANCE_STATUSES,
  COMPLIANCE_STATUS_LABELS,
  REQUIREMENT_TYPE_LABELS,
  REQUIREMENT_TYPE_DESCRIPTIONS,
  complianceTone,
  legalAreaLabel,
  requirementTypeTone,
} from '@/lib/launch';
import { countryName } from '@/lib/countries';
import { Badge, Button, Field, Select, Textarea, useToast } from '@/components/ui';

export function RequirementCard({
  requirement: r,
  launchId,
  canWrite,
  onChanged,
  onDeleted,
  defaultOpen = false,
}: {
  requirement: any;
  launchId: string;
  canWrite: boolean;
  onChanged?: () => void;
  onDeleted?: () => void;
  defaultOpen?: boolean;
}) {
  const { success, error: toastError } = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [status, setStatus] = useState(r.status);
  const [evidence, setEvidence] = useState(r.evidence || '');
  const [responsible, setResponsible] = useState(r.responsible || '');
  const [deadline, setDeadline] = useState(r.deadline ? String(r.deadline).slice(0, 10) : '');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setStatus(r.status);
    setEvidence(r.evidence || '');
    setResponsible(r.responsible || '');
    setDeadline(r.deadline ? String(r.deadline).slice(0, 10) : '');
  }, [r.updated_at, r.status, r.evidence, r.responsible, r.deadline]);

  const needsEvidence = (status === 'verified_by_user' || status === 'completed') && !evidence.trim();
  const dirty =
    status !== r.status ||
    (evidence || '') !== (r.evidence || '') ||
    (responsible || '') !== (r.responsible || '') ||
    deadline !== (r.deadline ? String(r.deadline).slice(0, 10) : '');
  const sources: any[] = Array.isArray(r.sources) && r.sources.length ? r.sources : r.source_url ? [{ title: r.source_title, url: r.source_url, official: r.source_official }] : [];

  async function save() {
    if (busy) return;
    if (needsEvidence) {
      toastError('Evidence needed', 'Add evidence or a confirmation note before marking this item verified or completed. AI text is not proof.');
      return;
    }
    setBusy(true);
    try {
      await api(`/api/launch/${launchId}/compliance`, {
        method: 'PATCH',
        body: {
          requirement_id: r.id,
          status,
          evidence: evidence.trim(),
          responsible: responsible.trim(),
          deadline: deadline || null,
        },
      });
      success('Compliance item updated');
      onChanged?.();
    } catch (err) {
      toastError('Could not update item', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    try {
      await api(`/api/launch/${launchId}/compliance`, { method: 'DELETE', body: { requirement_id: r.id } });
      success('Compliance item deleted');
      onDeleted?.();
    } catch (err) {
      toastError('Could not delete item', errorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <div className={clsx('rounded-2xl border bg-white/[0.025] p-4 transition-colors', r.stale ? 'border-rose-400/30' : 'border-white/[0.07]')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={requirementTypeTone(r.requirement_type)} dot>
              {REQUIREMENT_TYPE_LABELS[r.requirement_type as keyof typeof REQUIREMENT_TYPE_LABELS] ?? r.requirement_type}
            </Badge>
            <Badge tone={complianceTone(r.status)}>{COMPLIANCE_STATUS_LABELS[r.status as keyof typeof COMPLIANCE_STATUS_LABELS] ?? r.status}</Badge>
            {r.stale ? (
              <Badge tone="red">
                <AlertTriangle size={11} /> Source changed — review
              </Badge>
            ) : null}
            <Badge tone="neutral">{countryName(r.country) || 'Jurisdiction not set'}</Badge>
            <Badge tone="neutral">{legalAreaLabel(r.area)}</Badge>
            <Badge tone={r.confidence === 'high' ? 'green' : r.confidence === 'medium' ? 'amber' : 'neutral'}>Confidence: {r.confidence}</Badge>
          </div>
          <h3 className="mt-2 font-display text-[15px] font-semibold leading-snug text-mist-50">{r.title}</h3>
          {r.summary ? <p className="mt-1.5 text-[13px] leading-relaxed text-mist-300">{r.summary}</p> : null}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[12px] text-mist-300 transition hover:bg-white/[0.07] hover:text-mist-50"
          aria-expanded={open}
        >
          {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          {open ? 'Hide details' : 'Details & update'}
        </button>
      </div>

      {!open ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-mist-500">
          {r.source_url ? (
            <a href={r.source_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex max-w-full items-center gap-1 truncate text-azure-300 hover:underline">
              <ExternalLink size={11} /> {r.source_title || r.source_url}
            </a>
          ) : (
            <span>No source link</span>
          )}
          <span>Checked: {r.checked_at ? formatDate(r.checked_at, { short: true } as any) : 'not recorded'}</span>
          {r.deadline ? <span>Deadline: {String(r.deadline).slice(0, 10)}</span> : null}
        </div>
      ) : null}

      {open ? (
        <div className="mt-4 space-y-4 border-t border-white/[0.06] pt-4">
          <div className="rounded-xl border border-white/[0.06] bg-black/15 p-3 text-[12px] leading-relaxed text-mist-400">
            <span className="font-medium text-mist-200">{REQUIREMENT_TYPE_LABELS[r.requirement_type as keyof typeof REQUIREMENT_TYPE_LABELS] ?? r.requirement_type}:</span>{' '}
            {REQUIREMENT_TYPE_DESCRIPTIONS[r.requirement_type as keyof typeof REQUIREMENT_TYPE_DESCRIPTIONS] ?? ''}
          </div>
          <dl className="grid gap-3 text-[12.5px] leading-relaxed md:grid-cols-2">
            {r.applies_reason ? (
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Why it may apply</dt>
                <dd className="mt-1 text-mist-200">{r.applies_reason}</dd>
              </div>
            ) : null}
            {r.action ? (
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">What to do</dt>
                <dd className="mt-1 text-mist-200">{r.action}</dd>
              </div>
            ) : null}
            {r.unresolved_questions ? (
              <div className="md:col-span-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-300">Unresolved questions</dt>
                <dd className="mt-1 text-amber-100">{r.unresolved_questions}</dd>
              </div>
            ) : null}
          </dl>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Sources</p>
            {sources.length ? (
              <ul className="mt-1.5 space-y-1.5">
                {sources.map((s, i) => (
                  <li key={`${s.url}-${i}`} className="flex flex-wrap items-start gap-2 text-[12px]">
                    <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-w-0 items-center gap-1 break-all text-azure-300 hover:underline">
                      <ExternalLink size={11} className="shrink-0" /> {s.title || s.url}
                    </a>
                    <Badge tone={s.official ? 'green' : 'amber'}>{s.official ? 'Official-domain signal' : 'Official status not confirmed'}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[12px] text-mist-500">No source link is recorded. Add or verify one before relying on this item.</p>
            )}
            <p className="mt-1.5 text-[11px] text-mist-500">
              Originally checked: {r.checked_at ? new Date(r.checked_at).toLocaleString() : 'not recorded'}
              {r.last_checked_at ? ` · Last recheck: ${new Date(r.last_checked_at).toLocaleString()}` : ''}
              {r.origin === 'research' ? ' · Found by AI research' : ' · Added manually'}
            </p>
            {sources.some((s) => !s.official) ? (
              <p className="mt-1 text-[11px] text-amber-300/90">At least one source is not on a recognised official domain. Confirm it directly with the authority before relying on it.</p>
            ) : null}
          </div>

          {canWrite ? (
            <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3">
              <div className="grid gap-3 md:grid-cols-3">
                <Field label="Status">
                  <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                    {COMPLIANCE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {COMPLIANCE_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Responsible person">
                  <input className="input-base w-full" value={responsible} onChange={(e) => setResponsible(e.target.value)} placeholder="Who owns this?" />
                </Field>
                <Field label="Deadline (if verified)">
                  <input type="date" className="input-base w-full" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                </Field>
              </div>
              <Field
                label="Evidence or confirmation note"
                hint="Required before marking an item verified by user or completed. Record what you checked, reference numbers or official replies — not a copy of AI text."
                className="mt-3"
              >
                <Textarea rows={2} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="e.g. Confirmed with the tax authority on 2026-12-20; registration reference …" />
              </Field>
              {r.verified_at ? (
                <p className="mt-1.5 text-[11px] text-emerald-300/90">Last verified by user on {new Date(r.verified_at).toLocaleString()}.</p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button variant="primary" size="sm" icon={Check} loading={busy} disabled={!dirty || needsEvidence} onClick={save}>
                  Save changes
                </Button>
                <Button variant="ghost" size="sm" icon={Trash2} loading={deleting} onClick={remove}>
                  Delete
                </Button>
                {needsEvidence ? <span className="text-[11.5px] text-amber-300">Add evidence or a note before verifying or completing.</span> : null}
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-mist-500">You have read-only access. An editor can update this compliance item.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
