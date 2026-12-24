'use client';

import { useEffect, useMemo, useState } from 'react';
import { History, Lock, Pencil, Plus, Search, Trash2, Undo2, X, BookOpen, Sparkles, Archive, ArchiveRestore } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, relativeTime, useApi } from '@/lib/client';
import { MEMORY_CATEGORIES, MEMORY_CATEGORY_COLORS, MEMORY_CATEGORY_LABELS, type MemoryCategory } from '@/lib/types';
import { Badge, Button, EmptyState, Field, InfoNote, Input, Modal, Select, Skeleton, Switch, Textarea, useToast } from '@/components/ui';

interface MemoryRow {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  visibility: 'workspace' | 'private';
  importance: number;
  version: number;
  source_type: string;
  source_id: string | null;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  owner_id?: string;
}

type Mode = 'active' | 'archived' | 'trash';

export function MemoriesPanel({ initialMemoryId, className }: { initialMemoryId?: string | null; className?: string }) {
  const { success, error: toastError } = useToast();
  const [mode, setMode] = useState<Mode>('active');
  const [category, setCategory] = useState<string>('');
  const [q, setQ] = useState('');
  const [detailId, setDetailId] = useState<string | null>(initialMemoryId ?? null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (initialMemoryId) setDetailId(initialMemoryId);
  }, [initialMemoryId]);

  const query = mode === 'archived' ? '?archived=1' : mode === 'trash' ? '?deleted=1' : '';
  const list = useApi<{ memories: MemoryRow[] }>(`/api/memories${query}`);

  const memories = useMemo(() => {
    let rows = list.data?.memories ?? [];
    if (category) rows = rows.filter((m) => m.category === category);
    const term = q.trim().toLowerCase();
    if (term) rows = rows.filter((m) => m.title.toLowerCase().includes(term) || m.content.toLowerCase().includes(term));
    return rows;
  }, [list.data, category, q]);

  const counts = useMemo(() => {
    const by: Record<string, number> = {};
    for (const m of memories) by[m.category] = (by[m.category] ?? 0) + 1;
    return by;
  }, [memories]);

  async function action(id: string, act: 'archive' | 'unarchive' | 'delete' | 'restore' | 'purge') {
    try {
      await api(`/api/memories/${id}/action`, { body: { action: act } });
      if (act === 'purge' || (act === 'delete' && mode !== 'trash') || (act === 'archive' && mode !== 'archived')) {
        if (detailId === id) setDetailId(null);
      }
      success(
        act === 'archive' ? 'Memory archived' : act === 'unarchive' ? 'Memory restored to active' : act === 'delete' ? 'Memory moved to trash' : act === 'restore' ? 'Memory restored' : 'Memory permanently deleted',
        act === 'purge' ? 'It and its version history were removed from your database.' : undefined
      );
      list.refresh();
    } catch (err) {
      toastError('Action failed', errorMessage(err));
    }
  }

  return (
    <div className={clsx('flex min-h-0 flex-col', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-white/[0.06] bg-white/[0.025] p-1">
          {(
            [
              ['active', 'Memories'],
              ['archived', 'Archived'],
              ['trash', 'Trash'],
            ] as [Mode, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setMode(k)}
              className={clsx('rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition', mode === k ? 'bg-white/[0.09] text-mist-50' : 'text-mist-400 hover:text-mist-200')}
            >
              {label}
            </button>
          ))}
        </div>
        <Button variant="primary" size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
          Add memory
        </Button>
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-500" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter memories…" className="pl-9" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="sm:w-[190px]">
          <option value="">All categories</option>
          {MEMORY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {MEMORY_CATEGORY_LABELS[c]}
              {counts[c] ? ` (${counts[c]})` : ''}
            </option>
          ))}
        </Select>
      </div>

      <div className="mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
        {list.loading && !list.data ? (
          <>
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
          </>
        ) : list.error && !list.data ? (
          <InfoNote tone="red">{list.error}</InfoNote>
        ) : memories.length === 0 ? (
          <EmptyState
            compact
            icon={BookOpen}
            title={mode === 'active' ? 'No memories yet' : mode === 'archived' ? 'Nothing archived' : 'Trash is empty'}
            description={
              mode === 'active'
                ? 'Memories are durable facts the Brain can recall: your preferences, decisions, business context and research findings. Add one, or let the Brain save them while you chat.'
                : mode === 'archived'
                  ? 'Archived memories stay out of retrieval but can be restored anytime.'
                  : 'Deleted memories stay here until you restore or permanently delete them.'
            }
            action={
              mode === 'active' ? (
                <Button variant="primary" size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
                  Add your first memory
                </Button>
              ) : undefined
            }
          />
        ) : (
          memories.map((m) => (
            <button
              key={m.id}
              onClick={() => setDetailId(m.id)}
              className="group flex w-full items-start gap-3 rounded-xl border border-white/[0.05] bg-white/[0.022] px-3 py-2.5 text-left transition hover:border-azure-400/25 hover:bg-white/[0.05]"
            >
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: MEMORY_CATEGORY_COLORS[m.category] ?? '#63a6ff' }} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-medium text-mist-50">{m.title}</span>
                  {m.visibility === 'private' ? <Lock size={11} className="shrink-0 text-amber-300/80" aria-label="Private memory" /> : null}
                </span>
                <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-mist-400">{m.content}</span>
                <span className="mt-1 block text-[10.5px] text-mist-500" suppressHydrationWarning>
                  {MEMORY_CATEGORY_LABELS[m.category] ?? m.category} · v{m.version} · updated {relativeTime(m.updated_at)}
                </span>
              </span>
            </button>
          ))
        )}
      </div>

      <CreateMemoryModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setCreateOpen(false);
          list.refresh();
          setDetailId(id);
        }}
      />
      {detailId ? (
        <MemoryDetailModal
          id={detailId}
          mode={mode}
          onClose={() => setDetailId(null)}
          onOpenOther={(id) => setDetailId(id)}
          onChanged={() => list.refresh()}
          onAction={action}
        />
      ) : null}
    </div>
  );
}

function CreateMemoryModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { error: toastError } = useToast();
  const [category, setCategory] = useState<MemoryCategory>('business');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [visibility, setVisibility] = useState<'workspace' | 'private'>('workspace');
  const [importance, setImportance] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    setError(null);
    if (title.trim().length < 2) return setError('Give the memory a title.');
    if (content.trim().length < 3) return setError('Write the memory content.');
    setBusy(true);
    try {
      const res = await api<{ memory: { id: string } }>('/api/memories', {
        body: { category, title: title.trim(), content: content.trim(), visibility, importance },
      });
      setTitle('');
      setContent('');
      onCreated(res.memory.id);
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
      title="Add a memory"
      description="A durable fact the Business Brain can recall later. Memories are versioned and you stay in control."
      icon={Sparkles}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={save} icon={Plus}>
            Save memory
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value as MemoryCategory)}>
              {MEMORY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {MEMORY_CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Visibility" hint={visibility === 'private' ? 'Only you and the AI acting for you can retrieve it.' : 'Visible to all workspace members.'}>
            <Select value={visibility} onChange={(e) => setVisibility(e.target.value as 'workspace' | 'private')}>
              <option value="workspace">Shared with workspace</option>
              <option value="private">Private to me</option>
            </Select>
          </Field>
        </div>
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Pricing decision for the Q1 launch" maxLength={160} autoFocus />
        </Field>
        <Field label="Content">
          <Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={5} placeholder="What should the Brain remember?" maxLength={20000} />
        </Field>
        <Field label="Importance">
          <Select value={importance} onChange={(e) => setImportance(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} — {n <= 2 ? 'Low' : n === 3 ? 'Normal' : n === 4 ? 'High' : 'Critical'}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

function MemoryDetailModal({
  id,
  mode,
  onClose,
  onOpenOther,
  onChanged,
  onAction,
}: {
  id: string;
  mode: Mode;
  onClose: () => void;
  onOpenOther: (id: string) => void;
  onChanged: () => void;
  onAction: (id: string, act: 'archive' | 'unarchive' | 'delete' | 'restore' | 'purge') => Promise<void>;
}) {
  const { success, error: toastError } = useToast();
  const detail = useApi<{ memory: MemoryRow; versions: any[]; links: any[] }>(`/api/memories/${id}`);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<{ title: string; content: string; category: MemoryCategory; visibility: 'workspace' | 'private'; importance: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const m = detail.data?.memory;

  function startEdit() {
    if (!m) return;
    setForm({ title: m.title, content: m.content, category: m.category, visibility: m.visibility, importance: m.importance });
    setEditing(true);
  }

  async function save() {
    if (!form || busy) return;
    setBusy(true);
    try {
      await api(`/api/memories/${id}`, { method: 'PATCH', body: form });
      success('Memory updated', 'A new version was saved to the history.');
      setEditing(false);
      detail.refresh();
      onChanged();
    } catch (err) {
      toastError('Could not save', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const isDeleted = !!m?.deleted_at || mode === 'trash';
  const isArchived = !!m?.archived_at || mode === 'archived';

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={editing ? 'Edit memory' : m?.title || 'Memory'}
      description={m ? `${MEMORY_CATEGORY_LABELS[m.category] ?? m.category} · version ${m.version} · updated ${relativeTime(m.updated_at)}` : undefined}
      icon={BookOpen}
      footer={
        !m ? null : editing ? (
          <>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={save}>
              Save changes
            </Button>
          </>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {isDeleted ? (
                <>
                  <Button variant="secondary" size="sm" icon={Undo2} onClick={() => onAction(id, 'restore')}>
                    Restore
                  </Button>
                  {confirmPurge ? (
                    <Button variant="danger" size="sm" icon={Trash2} onClick={() => onAction(id, 'purge')}>
                      Confirm permanent delete
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setConfirmPurge(true)} className="text-rose-300">
                      Delete permanently
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button variant="secondary" size="sm" icon={Pencil} onClick={startEdit}>
                    Edit
                  </Button>
                  {isArchived ? (
                    <Button variant="ghost" size="sm" icon={ArchiveRestore} onClick={() => onAction(id, 'unarchive')}>
                      Unarchive
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" icon={Archive} onClick={() => onAction(id, 'archive')}>
                      Archive
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" icon={Trash2} onClick={() => onAction(id, 'delete')} className="text-rose-300">
                    Move to trash
                  </Button>
                </>
              )}
            </div>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        )
      }
    >
      {detail.loading && !m ? (
        <div className="space-y-3">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : detail.error && !m ? (
        <InfoNote tone="red">{detail.error}</InfoNote>
      ) : m ? (
        <div className="space-y-5">
          {isDeleted ? <InfoNote tone="amber">This memory is in the trash. It is hidden from retrieval until you restore it.</InfoNote> : null}
          {isArchived && !isDeleted ? <InfoNote tone="amber">This memory is archived. It is hidden from retrieval until you unarchive it.</InfoNote> : null}

          {editing && form ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Category">
                  <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as MemoryCategory })}>
                    {MEMORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {MEMORY_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Visibility">
                  <Select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value as 'workspace' | 'private' })}>
                    <option value="workspace">Shared with workspace</option>
                    <option value="private">Private to me</option>
                  </Select>
                </Field>
              </div>
              <Field label="Title">
                <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={160} />
              </Field>
              <Field label="Content">
                <Textarea value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} rows={6} maxLength={20000} />
              </Field>
              <Field label="Importance">
                <Select value={form.importance} onChange={(e) => setForm({ ...form, importance: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="neutral" dot>
                  <span style={{ color: MEMORY_CATEGORY_COLORS[m.category] }}>{MEMORY_CATEGORY_LABELS[m.category] ?? m.category}</span>
                </Badge>
                {m.visibility === 'private' ? (
                  <Badge tone="amber">
                    <Lock size={10} /> Private
                  </Badge>
                ) : (
                  <Badge tone="blue">Shared</Badge>
                )}
                <Badge tone="neutral">Importance {m.importance}/5</Badge>
                <Badge tone="neutral">Source: {m.source_type.replace(/_/g, ' ')}</Badge>
              </div>
              <div className="rounded-2xl border border-white/[0.06] bg-black/20 px-4 py-3.5 text-[13.5px] leading-relaxed text-mist-100 whitespace-pre-wrap">{m.content}</div>
            </>
          )}

          {detail.data?.links && detail.data.links.length > 0 ? (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">Linked memories</p>
              <div className="flex flex-wrap gap-1.5">
                {detail.data.links.map((l: any) => (
                  <button key={l.id} onClick={() => onOpenOther(l.other_id)} className="chip transition hover:border-azure-400/40 hover:bg-azure-500/10 hover:text-azure-100">
                    {l.other_title} <span className="text-mist-500">· {l.relation.replace(/_/g, ' ')}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {detail.data?.versions && detail.data.versions.length > 0 ? (
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">
                <History size={12} /> Version history
              </p>
              <div className="space-y-1.5">
                {detail.data.versions.slice(0, 8).map((v: any) => (
                  <details key={v.id} className="group rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[12px] text-mist-300">
                      <span suppressHydrationWarning>
                        <span className="font-medium text-mist-100">v{v.version}</span> · {v.author_name || 'System'} · {relativeTime(v.created_at)}
                      </span>
                      <span className="text-[11px] text-mist-500 group-open:hidden">Show</span>
                    </summary>
                    <div className="mt-2 border-t border-white/[0.06] pt-2">
                      <p className="text-[12.5px] font-medium text-mist-100">{v.snapshot?.title}</p>
                      <p className="mt-1 whitespace-pre-wrap text-[12px] leading-relaxed text-mist-400">{v.snapshot?.content}</p>
                    </div>
                  </details>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
