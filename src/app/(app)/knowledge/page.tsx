'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  BookOpen,
  BrainCircuit,
  ExternalLink,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderKanban,
  Link2,
  Lock,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, relativeTime, truncate, useApi } from '@/lib/client';
import { Badge, Button, Card, EmptyState, ErrorState, Field, InfoNote, Input, Modal, PageHeader, Select, Skeleton, Spinner, Switch, toneForStatus, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { KnowledgeConstellation } from '@/components/knowledge/KnowledgeConstellation';

function fileIcon(mime: string, name: string) {
  const m = (mime || '').toLowerCase();
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return FileImage;
  if (m.includes('sheet') || m.includes('excel') || ['xlsx', 'xls', 'csv'].includes(ext)) return FileSpreadsheet;
  if (m.includes('pdf') || ext === 'pdf') return FileText;
  return File;
}

function humanSize(bytes: number): string {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function KnowledgeInner() {
  const sp = useSearchParams();
  const { canWrite } = useAuth();
  const { success, error: toastError } = useToast();
  const docs = useApi<{ documents: any[] }>('/api/documents');
  const projects = useApi<{ projects: any[] }>('/api/projects');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [detailId, setDetailId] = useState<string | null>(sp.get('doc'));

  useEffect(() => {
    const d = sp.get('doc');
    if (d) setDetailId(d);
  }, [sp]);

  const list: any[] = docs.data?.documents ?? [];
  const processing = list.some((d) => d.status === 'processing');

  useEffect(() => {
    if (!processing) return;
    const id = setInterval(() => docs.refresh(), 3000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processing]);

  const folders = useMemo(() => Array.from(new Set(list.map((d) => d.folder || 'General'))).sort(), [list]);
  const filtered = useMemo(() => {
    let rows = list.slice();
    if (folder !== 'all') rows = rows.filter((d) => (d.folder || 'General') === folder);
    if (projectFilter !== 'all') rows = rows.filter((d) => (projectFilter === 'none' ? !d.project_id : d.project_id === projectFilter));
    const term = q.trim().toLowerCase();
    if (term) rows = rows.filter((d) => d.name?.toLowerCase().includes(term) || d.summary?.toLowerCase().includes(term));
    return rows;
  }, [list, folder, projectFilter, q]);

  const stats = useMemo(() => {
    const ready = list.filter((d) => d.status === 'ready').length;
    const failed = list.filter((d) => d.status === 'failed').length;
    return { total: list.length, ready, failed, processing: list.filter((d) => d.status === 'processing').length };
  }, [list]);

  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Knowledge Center"
        description="Your searchable business knowledge base. Upload documents and the Brain extracts, indexes and cites them when answering questions."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => docs.refresh()}>
              Refresh
            </Button>
            {canWrite ? (
              <Button variant="primary" size="sm" icon={Upload} onClick={() => setUploadOpen(true)}>
                Upload documents
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-3 xl:grid-cols-[minmax(0,1fr)_264px]">
        <Card className="rounded-2xl p-3.5">
          <KnowledgeConstellation docs={list} onOpen={(id) => setDetailId(id)} onChanged={() => docs.refresh()} />
        </Card>
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            {[
              ['Documents', stats.total, 'In this workspace'],
              ['Ready & indexed', stats.ready, 'Searchable by Brain'],
              ['Processing', stats.processing, 'Extracting text'],
              ['Failed', stats.failed, 'Needs attention'],
            ].map(([label, value, sub]) => (
              <div key={String(label)} className="glass relative flex flex-col justify-between overflow-hidden rounded-xl px-3 py-2.5">
                <span className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-[rgba(var(--env-a),0.65)] to-transparent" />
                <p className="font-mono text-[8px] font-medium uppercase tracking-[0.18em] text-mist-500">{label}</p>
                <p className="mt-1.5 font-display text-[24px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-mist-50">{value}</p>
                <p className="mt-1 text-[9.5px] text-mist-500">{sub}</p>
              </div>
            ))}
          </div>
          <div className="glass relative flex-1 overflow-hidden rounded-xl p-3">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[8px] font-medium uppercase tracking-[0.2em] text-mist-500">Folder index</p>
              <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-mist-500">{folders.length} clusters</span>
            </div>
            {folders.length === 0 ? (
              <p className="mt-2 text-[11px] leading-relaxed text-mist-500">Folders appear here when you upload documents.</p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {folders.slice(0, 6).map((f) => {
                  const count = list.filter((d) => (d.folder || 'General') === f).length;
                  const pct = Math.max(8, Math.round((count / Math.max(1, list.length)) * 100));
                  return (
                    <div key={f}>
                      <div className="flex items-baseline justify-between gap-2 text-[10.5px]">
                        <span className="truncate text-mist-300">{f}</span>
                        <span className="shrink-0 font-mono text-[9px] tabular-nums text-mist-500">{count}</span>
                      </div>
                      <div className="mt-1 h-[2px] w-full overflow-hidden rounded-full bg-white/[0.055]">
                        <div className="h-full rounded-full bg-gradient-to-r from-[rgba(var(--env-a),0.75)] to-[rgba(var(--env-c),0.65)]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
                {folders.length > 6 ? <p className="text-[9.5px] text-mist-500">+{folders.length - 6} more folders in the filter above.</p> : null}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist-500" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search documents by name or summary…" className="pl-9" />
        </div>
        <Select value={folder} onChange={(e) => setFolder(e.target.value)} className="sm:w-[180px]">
          <option value="all">All folders</option>
          {folders.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </Select>
        <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="sm:w-[200px]">
          <option value="all">All projects</option>
          <option value="none">No project</option>
          {(projects.data?.projects ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>

      {docs.error && !docs.data ? (
        <ErrorState message={docs.error} onRetry={docs.refresh} />
      ) : docs.loading && !docs.data ? (
        <div className="space-y-2">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      ) : list.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState
            icon={BookOpen}
            title="Your Knowledge Center is empty"
            description={
              <>
                Upload business plans, research, contracts, spreadsheets or notes. Supported: PDF, DOCX, XLSX, CSV, TXT, Markdown, HTML and JSON (up to 25 MB). Images are stored and listed, but OCR is not available yet, so their text is not indexed.
              </>
            }
            action={
              canWrite ? (
                <Button variant="primary" icon={Upload} onClick={() => setUploadOpen(true)}>
                  Upload your first document
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rounded-3xl">
          <EmptyState compact icon={Search} title="No documents match" description="Try a different search, folder or project filter." action={<Button variant="secondary" size="sm" onClick={() => { setQ(''); setFolder('all'); setProjectFilter('all'); }}>Clear filters</Button>} />
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((d) => {
            const Icon = fileIcon(d.mime, d.name);
            return (
              <button
                key={d.id}
                onClick={() => setDetailId(d.id)}
                className="glass glass-hover flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-azure-200">
                  <Icon size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[13.5px] font-medium text-mist-50">{d.name}</span>
                    {d.visibility === 'private' ? <Lock size={11} className="text-amber-300/80" /> : null}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-mist-500">
                    <span className="inline-flex items-center gap-1">
                      <Folder size={10} /> {d.folder || 'General'}
                    </span>
                    {d.project_name ? (
                      <span className="inline-flex items-center gap-1">
                        <FolderKanban size={10} /> {d.project_name}
                      </span>
                    ) : null}
                    <span>{humanSize(d.size)}</span>
                    {d.page_count ? <span>{d.page_count} page{d.page_count === 1 ? '' : 's'}</span> : null}
                    <span>{relativeTime(d.created_at)}</span>
                  </span>
                  {d.summary ? <span className="mt-1 line-clamp-1 block text-[12px] leading-relaxed text-mist-400">{truncate(d.summary, 160)}</span> : null}
                  {d.error && d.status === 'ready' ? <span className="mt-1 block text-[11px] text-amber-300/90">{truncate(d.error, 160)}</span> : null}
                </span>
                <Badge tone={toneForStatus(d.status)} dot>
                  {d.status === 'processing' ? 'Processing' : d.status}
                </Badge>
              </button>
            );
          })}
        </div>
      )}

      <SourcesCard canWrite={canWrite} />

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        folders={folders}
        projects={projects.data?.projects ?? []}
        defaultProject={projectFilter !== 'all' && projectFilter !== 'none' ? projectFilter : ''}
        onUploaded={(id) => {
          setUploadOpen(false);
          docs.refresh();
          setDetailId(id);
        }}
      />

      {detailId ? <DocumentDetail id={detailId} onClose={() => setDetailId(null)} onChanged={() => docs.refresh()} onOpenOther={setDetailId} canWrite={canWrite} /> : null}
    </div>
  );
}

function SourcesCard({ canWrite }: { canWrite: boolean }) {
  const { success, error: toastError } = useToast();
  const sources = useApi<{ sources: any[] }>('/api/sources');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const list: any[] = sources.data?.sources ?? [];

  function host(value: string): string {
    try {
      return new URL(value).hostname.replace(/^www\./, '');
    } catch {
      return value;
    }
  }

  async function addSource() {
    if (busy) return;
    if (!url.trim() || !title.trim()) {
      toastError('Missing fields', 'Add a link and a title.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/sources', { body: { url: url.trim(), title: title.trim(), note: note.trim() || null } });
      setUrl('');
      setTitle('');
      setNote('');
      sources.refresh();
      success('Source saved', 'It is now in your shared sources library.');
    } catch (err) {
      toastError('Could not save source', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeSource(id: string, name: string) {
    if (!window.confirm(`Delete the source “${name}”?`)) return;
    try {
      await api(`/api/sources/${id}`, { method: 'DELETE' });
      sources.refresh();
      success('Source deleted');
    } catch (err) {
      toastError('Could not delete source', errorMessage(err));
    }
  }

  return (
    <Card className="mt-5 rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-[15px] font-semibold text-mist-50">
            <Link2 size={15} className="text-azure-300" /> Saved sources
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-mist-400">
            Keep useful links together — market reports, competitor pages, regulator sites — so the whole team can find them later.
          </p>
        </div>
        <Badge tone="neutral">{list.length} saved</Badge>
      </div>

      {canWrite ? (
        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Field label="Link">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/report" maxLength={2000} inputMode="url" />
          </Field>
          <Field label="Title">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is this source?" maxLength={300} />
          </Field>
          <Field label="Note (optional)" className="sm:col-span-2">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why it matters, or what you learned" maxLength={2000} />
          </Field>
          <div className="sm:col-span-2">
            <Button variant="primary" size="sm" loading={busy} onClick={addSource}>
              Save source
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-4 border-t border-white/[0.06] pt-3">
        {sources.loading && !sources.data ? (
          <Skeleton className="h-14 w-full rounded-xl" />
        ) : sources.error && !sources.data ? (
          <InfoNote tone="red">{sources.error}</InfoNote>
        ) : list.length === 0 ? (
          <p className="text-[12.5px] leading-relaxed text-mist-500">No saved sources yet. Add the first link above.</p>
        ) : (
          <div className="space-y-2">
            {list.map((s) => (
              <div key={s.id} className="glass flex items-start gap-3 rounded-xl px-3.5 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-azure-200">
                  <Link2 size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex max-w-full items-center gap-1.5 text-[13.5px] font-medium text-mist-50 hover:text-azure-200"
                  >
                    <span className="truncate">{s.title}</span>
                    <ExternalLink size={12} className="shrink-0 text-mist-500 group-hover:text-azure-300" />
                  </a>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-mist-500">
                    <span>{host(s.url)}</span>
                    <span>· saved {relativeTime(s.created_at)}</span>
                    {s.visibility === 'private' ? (
                      <span className="inline-flex items-center gap-1 text-amber-300/80">
                        <Lock size={10} /> Private
                      </span>
                    ) : null}
                  </p>
                  {s.note ? <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-mist-400">{s.note}</p> : null}
                </div>
                {canWrite ? (
                  <button
                    type="button"
                    onClick={() => removeSource(s.id, s.title)}
                    aria-label={`Delete source ${s.title}`}
                    className="shrink-0 rounded-lg p-2 text-mist-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

function UploadModal({
  open,
  onClose,
  folders,
  projects,
  defaultProject,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  folders: string[];
  projects: any[];
  defaultProject: string;
  onUploaded: (id: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [folder, setFolder] = useState('General');
  const [projectId, setProjectId] = useState(defaultProject);
  const [visibility, setVisibility] = useState<'workspace' | 'private'>('workspace');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setFile(null);
      setError(null);
      setProgress(null);
      setProjectId(defaultProject);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function upload() {
    if (!file || busy) return;
    setError(null);
    if (file.size > 25 * 1024 * 1024) {
      setError('That file is larger than 25 MB. Split it or compress it first.');
      return;
    }
    setBusy(true);
    setProgress('Uploading…');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', folder.trim() || 'General');
      if (projectId) fd.append('project_id', projectId);
      fd.append('visibility', visibility);
      const res = await api<any>('/api/documents', { formData: fd });
      onUploaded(res.document.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => onClose()}
      title="Upload documents"
      description="Files are processed on your server: text is extracted, chunked, indexed for search and summarised when AI is connected."
      icon={Upload}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" icon={Upload} loading={busy} disabled={!file} onClick={upload}>
            {progress || 'Upload & index'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) setFile(f);
          }}
          onClick={() => inputRef.current?.click()}
          className={clsx(
            'flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-8 text-center transition',
            dragging ? 'border-azure-400/60 bg-azure-500/10' : 'border-white/15 bg-white/[0.02] hover:border-azure-400/35 hover:bg-white/[0.04]'
          )}
        >
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md,.markdown,.html,.htm,.json,.png,.jpg,.jpeg,.webp,.gif"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setFile(f);
              e.target.value = '';
            }}
          />
          <Upload size={20} className="text-azure-300" />
          {file ? (
            <>
              <p className="mt-2.5 max-w-full truncate text-[13.5px] font-medium text-mist-50">{file.name}</p>
              <p className="mt-0.5 text-[11.5px] text-mist-400">{humanSize(file.size)} · click to choose another file</p>
            </>
          ) : (
            <>
              <p className="mt-2.5 text-[13.5px] font-medium text-mist-100">Drop a file here, or click to browse</p>
              <p className="mt-1 text-[11.5px] text-mist-400">PDF, DOCX, XLSX, CSV, TXT, MD, HTML, JSON, images · max 25 MB</p>
            </>
          )}
        </div>
        <InfoNote tone="amber" icon={AlertTriangle}>
          Images (PNG, JPG, WebP, GIF) are stored in your library, but OCR is not available in this version — their text is not extracted or searchable. PDFs that are scans without a text layer behave the same way.
        </InfoNote>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Folder" hint="Group related documents, e.g. Legal, Research, Finance.">
            <Input value={folder} onChange={(e) => setFolder(e.target.value)} list="doc-folders" maxLength={60} placeholder="General" />
            <datalist id="doc-folders">
              {folders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </Field>
          <Field label="Visibility">
            <Select value={visibility} onChange={(e) => setVisibility(e.target.value as 'workspace' | 'private')}>
              <option value="workspace">Shared with workspace</option>
              <option value="private">Private to me</option>
            </Select>
          </Field>
          <Field label="Link to project (optional)" className="sm:col-span-2">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function DocumentDetail({
  id,
  onClose,
  onChanged,
  onOpenOther,
  canWrite,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
  onOpenOther: (id: string) => void;
  canWrite: boolean;
}) {
  const { success, error: toastError } = useToast();
  const [detail, setDetail] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAllChunks, setShowAllChunks] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api<any>(`/api/documents/${id}`);
      setDetail(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    setDetail(null);
    setConfirmDelete(false);
    setShowAllChunks(false);
    void load();
  }, [id, load]);

  // Refresh while processing
  useEffect(() => {
    if (detail?.document?.status !== 'processing') return;
    const t = setInterval(async () => {
      await load();
      onChanged();
    }, 3000);
    return () => clearInterval(t);
  }, [detail?.document?.status, load, onChanged]);

  async function reprocess() {
    setBusy('reprocess');
    try {
      await api(`/api/documents/${id}/reprocess`, { method: 'POST' });
      success('Reprocessing started', 'Text extraction and indexing will refresh in a moment.');
      await load();
      onChanged();
    } catch (err) {
      toastError('Could not reprocess', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy('delete');
    try {
      await api(`/api/documents/${id}`, { method: 'DELETE' });
      success('Document deleted', 'It was removed from the library and from AI retrieval.');
      onChanged();
      onClose();
    } catch (err) {
      toastError('Could not delete document', errorMessage(err));
      setBusy(null);
    }
  }

  const doc = detail?.document;
  const chunks: any[] = detail?.chunks ?? [];
  const memory = detail?.memory;
  const Icon = doc ? fileIcon(doc.mime, doc.name) : FileText;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={doc?.name || 'Document'}
      description={doc ? `${doc.folder || 'General'} · ${humanSize(doc.size)} · uploaded ${formatDate(doc.created_at, { withTime: true })}` : undefined}
      icon={Icon}
      footer={
        doc ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {canWrite ? (
                <>
                  <Button variant="secondary" size="sm" icon={RefreshCw} loading={busy === 'reprocess'} disabled={doc.status === 'processing'} onClick={reprocess}>
                    Reprocess
                  </Button>
                  <Button variant={confirmDelete ? 'danger' : 'ghost'} size="sm" icon={Trash2} loading={busy === 'delete'} onClick={remove} className={confirmDelete ? '' : 'text-rose-300'}>
                    {confirmDelete ? 'Confirm permanent delete' : 'Delete'}
                  </Button>
                </>
              ) : null}
            </div>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : null
      }
    >
      {loading && !doc ? (
        <div className="space-y-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error && !doc ? (
        <InfoNote tone="red">{error}</InfoNote>
      ) : doc ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={toneForStatus(doc.status)} dot>
              {doc.status === 'processing' ? 'Processing…' : doc.status}
            </Badge>
            {doc.visibility === 'private' ? (
              <Badge tone="amber">
                <Lock size={10} /> Private
              </Badge>
            ) : (
              <Badge tone="blue">Shared</Badge>
            )}
            {doc.page_count ? <Badge tone="neutral">{doc.page_count} pages</Badge> : null}
            {doc.char_count ? <Badge tone="neutral">{doc.char_count.toLocaleString()} characters</Badge> : null}
            {chunks.length ? (
              <Badge tone="neutral">
                {chunks.length} chunks · {chunks.filter((c) => c.embedded).length} embedded
              </Badge>
            ) : null}
          </div>

          {doc.status === 'processing' ? (
            <div className="flex items-center gap-2 rounded-xl border border-azure-400/20 bg-azure-500/[0.06] px-3.5 py-3 text-[13px] text-azure-100">
              <Spinner size={14} /> Extracting text and building the search index…
            </div>
          ) : null}
          {doc.error ? (
            <InfoNote tone={doc.status === 'failed' ? 'red' : 'amber'} icon={AlertTriangle}>
              {doc.error}
            </InfoNote>
          ) : null}

          {doc.summary ? (
            <div>
              <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">AI summary</p>
              <div className="rounded-2xl border border-white/[0.06] bg-black/20 px-4 py-3 text-[13.5px] leading-relaxed text-mist-100 whitespace-pre-wrap">{doc.summary}</div>
            </div>
          ) : null}

          {memory ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5">
              <span className="inline-flex items-center gap-2 text-[12.5px] text-mist-200">
                <BrainCircuit size={14} className="text-azure-300" /> Linked memory: <span className="font-medium text-mist-50">{memory.title}</span>
              </span>
              <Link href={`/brain?tab=memories&id=${memory.id}`} onClick={onClose} className="text-[12px] font-medium text-azure-300 hover:text-azure-200">
                Open memory →
              </Link>
            </div>
          ) : null}

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-mist-500">Extracted content ({chunks.length} chunks)</p>
              {chunks.length > 4 ? (
                <button onClick={() => setShowAllChunks((v) => !v)} className="text-[11.5px] text-azure-300 hover:text-azure-200">
                  {showAllChunks ? 'Show fewer' : `Show all ${chunks.length}`}
                </button>
              ) : null}
            </div>
            {chunks.length === 0 ? (
              <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[12.5px] leading-relaxed text-mist-400">
                {doc.status === 'processing' ? 'Content will appear here when processing finishes.' : 'No extractable text was found in this document.'}
              </p>
            ) : (
              <div className="space-y-2">
                {(showAllChunks ? chunks : chunks.slice(0, 4)).map((c) => (
                  <div key={c.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                    <div className="mb-1.5 flex items-center gap-2 text-[10.5px] text-mist-500">
                      <span>Chunk {c.chunk_index + 1}</span>
                      {c.page ? <span>· page {c.page}</span> : null}
                      <span className={clsx('ml-auto rounded-full border px-1.5 py-px', c.embedded ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300' : 'border-white/10 text-mist-500')}>{c.embedded ? 'Semantic index' : 'Keyword index'}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-mist-300">{c.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-[11px] leading-relaxed text-mist-500">
            Answers that use this document cite it with its name and page. Extracted text is chunked for retrieval; the original file stays in your server&apos;s uploads directory.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}

export default function KnowledgePage() {
  return (
    <Suspense fallback={null}>
      <KnowledgeInner />
    </Suspense>
  );
}
