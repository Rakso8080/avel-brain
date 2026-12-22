'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Combine, FileText, Link2, Lightbulb, Plus, Sparkles, Wand2 } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage } from '@/lib/client';
import { IDEA_CATEGORIES, IDEA_STATUSES, IDEA_STATUS_LABELS, type IdeaStatus } from '@/lib/types';
import { Badge, Button, Field, InfoNote, Input, Markdown, Modal, Select, Spinner, Textarea, useToast } from '@/components/ui';

interface Proposal {
  name: string;
  description: string;
  problem: string;
  solution: string;
  target_audience: string;
  business_model: string;
  category: string;
}

const EMPTY_FORM: Proposal & { status: IdeaStatus; visibility: 'workspace' | 'private' } = {
  name: '',
  description: '',
  problem: '',
  solution: '',
  target_audience: '',
  business_model: '',
  category: 'Uncategorized',
  status: 'seed',
  visibility: 'workspace',
};

export function IdeaCreateModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { error: toastError, info } = useToast();
  const [source, setSource] = useState<'text' | 'link' | 'document'>('text');
  const [raw, setRaw] = useState('');
  const [url, setUrl] = useState('');
  const [docs, setDocs] = useState<{ id: string; name: string; status: string }[] | null>(null);
  const [docId, setDocId] = useState('');
  const [cases, setCases] = useState('');
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [busy, setBusy] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => {
    if (!open) {
      setSource('text');
      setRaw('');
      setUrl('');
      setDocId('');
      setForm({ ...EMPTY_FORM });
      setError(null);
      setNote(null);
      setWarnings([]);
      setCases('');
    }
  }, [open]);

  useEffect(() => {
    if (open && source === 'document' && docs === null) {
      api<{ documents: { id: string; name: string; status: string }[] }>('/api/documents')
        .then((res) => {
          const ready = (res.documents || []).filter((d) => d.status === 'ready');
          setDocs(ready);
          if (ready[0]) setDocId(ready[0].id);
        })
        .catch((err) => {
          setDocs([]);
          setError(errorMessage(err));
        });
    }
  }, [open, source, docs]);

  async function extract() {
    if (extracting) return;
    setError(null);
    setNote(null);
    setWarnings([]);
    if (source === 'text' && raw.trim().length < 10) {
      setError('Paste at least 10 characters of text to structure.');
      return;
    }
    if (source === 'link' && !url.trim()) {
      setError('Enter the link URL.');
      return;
    }
    if (source === 'document' && !docId) {
      setError('Choose a ready document.');
      return;
    }
    setExtracting(true);
    try {
      const res = await api<any>('/api/ideas/extract', {
        body: { kind: source, text: source === 'text' ? raw : undefined, url: source === 'link' ? url : undefined, document_id: source === 'document' ? docId : undefined },
      });
      const p = res.proposal || {};
      setForm((f) => ({
        ...f,
        name: (p.name || f.name || '').slice(0, 160),
        description: p.description || f.description,
        problem: p.problem || f.problem,
        solution: p.solution || f.solution,
        target_audience: p.target_audience || f.target_audience,
        business_model: p.business_model || f.business_model,
        category: IDEA_CATEGORIES.includes(p.category) ? p.category : p.category ? p.category : f.category,
      }));
      setWarnings(Array.isArray(res.warnings) ? res.warnings : []);
      if (res.ai_used) setNote(`Structured by ${res.model}. Review and edit before saving.`);
      else if (res.hint) setNote(res.hint);
      else setNote('Text prepared below. Review and edit before saving.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setExtracting(false);
    }
  }

  async function save() {
    if (busy) return;
    setError(null);
    if (form.name.trim().length < 2) {
      setError('Give the idea a name (at least 2 characters).');
      return;
    }
    setBusy(true);
    try {
      const ideaSource = source === 'link' ? 'link' : source === 'document' ? 'document' : 'manual';
      const res = await api<{ idea: { id: string } }>('/api/ideas', {
        body: {
          name: form.name.trim(),
          description: form.description,
          category: form.category || 'Uncategorized',
          status: form.status,
          target_audience: form.target_audience || null,
          problem: form.problem || null,
          solution: form.solution || null,
          business_model: form.business_model || null,
          visibility: form.visibility,
          source: ideaSource,
        },
      });
      onCreated(res.idea.id);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Capture an idea"
      description="Write it, paste a link, or pull it out of a document. The Brain indexes it and connects it to what you already know."
      icon={Lightbulb}
      footer={
        <>
          <span className="mr-auto hidden text-[11.5px] text-mist-500 sm:block">
            Saved ideas are indexed immediately and visible in your Idea Tree.
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={save} icon={Plus}>
            Save idea
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['text', 'Write or paste', Lightbulb],
              ['link', 'From a link', Link2],
              ['document', 'From a document', FileText],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setSource(k);
                setError(null);
                setNote(null);
              }}
              className={clsx(
                'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-[12.5px] font-medium transition',
                source === k ? 'border-azure-400/45 bg-azure-500/12 text-mist-50' : 'border-white/[0.08] bg-white/[0.025] text-mist-300 hover:border-white/20'
              )}
            >
              <Icon size={14} className={source === k ? 'text-azure-300' : 'text-mist-500'} />
              {label}
            </button>
          ))}
        </div>

        {source === 'text' ? (
          <div>
            <Field label="Raw idea or note" hint="One sentence or a rough paragraph is enough. Then let the Brain structure it — or fill the fields yourself.">
              <Textarea value={raw} onChange={(e) => setRaw(e.target.value)} rows={4} placeholder="e.g. A subscription service that helps independent dentists automate appointment reminders and recall via WhatsApp…" maxLength={30000} />
            </Field>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" icon={Wand2} loading={extracting} onClick={extract} disabled={raw.trim().length < 10}>
                Structure with AI
              </Button>
              {cases ? null : null}
              <span className="text-[11px] text-mist-500">Optional — you can also skip this and fill the fields below.</span>
            </div>
          </div>
        ) : null}

        {source === 'link' ? (
          <div>
            <Field label="Link URL" hint="The page is fetched from your server and converted into a draft idea. Login walls and private addresses cannot be read.">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/article" spellCheck={false} />
            </Field>
            <Button variant="secondary" size="sm" icon={Wand2} loading={extracting} onClick={extract} disabled={!url.trim()} className="mt-2">
              Read link & structure
            </Button>
          </div>
        ) : null}

        {source === 'document' ? (
          <div>
            <Field label="Document" hint="Ready documents in your Knowledge Center. Image files have no extracted text (OCR is not available) — describe those manually.">
              {docs === null ? (
                <div className="flex items-center gap-2 py-2 text-xs text-mist-400">
                  <Spinner size={13} /> Loading documents…
                </div>
              ) : docs.length === 0 ? (
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3 text-[12.5px] leading-relaxed text-mist-300">
                  No ready documents yet. Upload a PDF, DOCX, XLSX, TXT or Markdown file in the{' '}
                  <a href="/knowledge" className="text-azure-300 underline">
                    Knowledge Center
                  </a>
                  , then come back here.
                </div>
              ) : (
                <Select value={docId} onChange={(e) => setDocId(e.target.value)}>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Button variant="secondary" size="sm" icon={Wand2} loading={extracting} onClick={extract} disabled={!docId} className="mt-2">
              Extract idea from document
            </Button>
          </div>
        ) : null}

        {note ? <InfoNote tone="blue">{note}</InfoNote> : null}
        {warnings.map((w, i) => (
          <InfoNote key={i} tone="amber">
            {w}
          </InfoNote>
        ))}

        <div className="h-px bg-white/[0.06]" />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Idea name" htmlFor="idea-name" className="sm:col-span-2">
            <Input id="idea-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="A short, memorable name" maxLength={160} />
          </Field>
          <Field label="Category">
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {IDEA_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              {!IDEA_CATEGORIES.includes(form.category) && form.category ? <option value={form.category}>{form.category}</option> : null}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as IdeaStatus })}>
              {IDEA_STATUSES.filter((s) => s !== 'archived').map((s) => (
                <option key={s} value={s}>
                  {IDEA_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} placeholder="What is the idea, in plain language?" maxLength={20000} />
          </Field>
          <Field label="Problem being solved">
            <Textarea value={form.problem} onChange={(e) => setForm({ ...form, problem: e.target.value })} rows={2} placeholder="Who suffers from what pain today?" maxLength={4000} />
          </Field>
          <Field label="Proposed solution">
            <Textarea value={form.solution} onChange={(e) => setForm({ ...form, solution: e.target.value })} rows={2} placeholder="How does the idea solve it?" maxLength={4000} />
          </Field>
          <Field label="Target audience">
            <Input value={form.target_audience} onChange={(e) => setForm({ ...form, target_audience: e.target.value })} placeholder="e.g. Independent dental clinics in Europe" maxLength={1000} />
          </Field>
          <Field label="Business model">
            <Input value={form.business_model} onChange={(e) => setForm({ ...form, business_model: e.target.value })} placeholder="e.g. SaaS subscription per clinic" maxLength={1000} />
          </Field>
          <Field label="Visibility" hint={form.visibility === 'private' ? 'Only you can see this idea. The AI will never surface it to other members.' : 'All workspace members can see this idea.'}>
            <Select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value as 'workspace' | 'private' })}>
              <option value="workspace">Shared with workspace</option>
              <option value="private">Private to me</option>
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

// ───────────────────────────── Combine ideas ─────────────────────────────

interface IdeaLite {
  id: string;
  name: string;
  category: string;
  status: string;
}

export function CombineModal({
  open,
  onClose,
  ideas,
  initialSelected,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  ideas: IdeaLite[];
  initialSelected?: string[];
  onSaved: (ideaId: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ combination: any; model?: string; source_ideas: { id: string; name: string }[] } | null>(null);
  const [nameOverride, setNameOverride] = useState('');

  useEffect(() => {
    if (open) {
      setSelected((initialSelected ?? []).filter((id) => ideas.some((i) => i.id === id)).slice(0, 5));
      setResult(null);
      setError(null);
      setFilter('');
      setNameOverride('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, JSON.stringify(initialSelected)]);

  const filtered = useMemo(() => {
    const t = filter.trim().toLowerCase();
    return t ? ideas.filter((i) => i.name.toLowerCase().includes(t) || i.category.toLowerCase().includes(t)) : ideas;
  }, [ideas, filter]);

  function toggle(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 5 ? prev : [...prev, id]));
  }

  async function combine() {
    if (busy || selected.length < 2) return;
    setError(null);
    setBusy(true);
    setResult(null);
    try {
      const res = await api<any>('/api/ideas/combine', { body: { idea_ids: selected } });
      setResult(res);
      setNameOverride(res.combination?.name || '');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!result || saving) return;
    setError(null);
    const name = nameOverride.trim();
    if (name.length < 2) {
      setError('Give the combined idea a name.');
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ idea: { id: string } }>('/api/ideas/combine/save', {
        body: { idea_ids: selected, combination: { ...result.combination, name } },
      });
      onSaved(res.idea.id);
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  const c = result?.combination;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Combine ideas"
      description="Pick 2–5 ideas. The Brain finds the real synergy and drafts one stronger concept, saved as a new idea linked to its sources."
      icon={Combine}
      footer={
        result ? (
          <>
            <Button variant="ghost" onClick={() => setResult(null)}>
              Back to selection
            </Button>
            <Button variant="primary" loading={saving} icon={Plus} onClick={save}>
              Save as new idea
            </Button>
          </>
        ) : (
          <>
            <span className="mr-auto text-[12px] text-mist-400">{selected.length}/5 selected</span>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} icon={Sparkles} disabled={selected.length < 2} onClick={combine}>
              {busy ? 'Finding synergy…' : 'Combine with AI'}
            </Button>
          </>
        )
      }
    >
      {error ? (
        <div className="mb-4">
          <InfoNote tone="red">{error}</InfoNote>
        </div>
      ) : null}

      {!result ? (
        <>
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter ideas…" className="mb-3" />
          {ideas.length < 2 ? (
            <InfoNote tone="amber">You need at least two ideas in the workspace to combine them.</InfoNote>
          ) : (
            <div className="max-h-[46vh] space-y-1.5 overflow-y-auto pr-1">
              {filtered.map((i) => {
                const idx = selected.indexOf(i.id);
                const active = idx !== -1;
                return (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => toggle(i.id)}
                    className={clsx(
                      'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition',
                      active ? 'border-azure-400/40 bg-azure-500/10' : 'border-white/[0.06] bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.05]'
                    )}
                  >
                    <span className={clsx('flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[10px] font-semibold', active ? 'border-azure-400/60 bg-azure-500/40 text-white' : 'border-white/15 text-transparent')}>
                      {active ? idx + 1 : <Check size={11} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-mist-100">{i.name}</span>
                      <span className="block text-[11px] text-mist-500">
                        {i.category} · {i.status}
                      </span>
                    </span>
                  </button>
                );
              })}
              {filtered.length === 0 ? <p className="px-2 py-4 text-center text-xs text-mist-400">No ideas match “{filter}”.</p> : null}
            </div>
          )}
        </>
      ) : c ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {result.source_ideas.map((s) => (
              <Badge key={s.id} tone="blue">
                {s.name}
              </Badge>
            ))}
            {result.model ? <Badge tone="neutral">{result.model}</Badge> : null}
          </div>
          <Field label="Combined idea name">
            <Input value={nameOverride} onChange={(e) => setNameOverride(e.target.value)} maxLength={160} />
          </Field>
          <div className="rounded-2xl border border-azure-400/20 bg-azure-500/[0.05] p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-azure-300/80">The synergy</p>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-mist-100">{c.synergy}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ['Description', c.description],
                ['Problem', c.problem],
                ['Solution', c.solution],
                ['Target audience', c.target_audience],
                ['Business model', c.business_model],
                ['Next step', c.next_step],
              ] as [string, string][]
            )
              .filter(([, v]) => v)
              .map(([label, value]) => (
                <div key={label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">{label}</p>
                  <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-mist-200">{value}</p>
                </div>
              ))}
          </div>
          {Array.isArray(c.risks) && c.risks.length > 0 ? (
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">Risks to watch</p>
              <ul className="list-disc space-y-1 pl-5 text-[12.5px] leading-relaxed text-mist-300">
                {c.risks.map((r: string, i: number) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-[11px] leading-relaxed text-mist-500">AI-generated proposal based only on the selected ideas. Review it before you rely on it.</p>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-mist-300">
          <Spinner /> Combining…
        </div>
      )}
    </Modal>
  );
}
