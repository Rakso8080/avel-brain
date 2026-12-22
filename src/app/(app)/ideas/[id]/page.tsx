'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Check,
  CircleDollarSign,
  Copy,
  FileText,
  FolderKanban,
  GitBranch,
  History,
  Lightbulb,
  Link2,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Target,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, formatDate, relativeTime, useApi } from '@/lib/client';
import {
  ANALYSIS_DIMENSIONS,
  IDEA_CATEGORIES,
  IDEA_STATUSES,
  IDEA_STATUS_LABELS,
  type IdeaAnalysis,
  type IdeaStatus,
} from '@/lib/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  InfoNote,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  SkeletonPage,
  Textarea,
  toneForStatus,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

const RELATIONS = [
  { value: 'related', label: 'Related' },
  { value: 'similar', label: 'Similar' },
  { value: 'combined_from', label: 'Combined from' },
  { value: 'derived_from', label: 'Derived from' },
];

const VERDICT_META: Record<string, { label: string; tone: 'cyan' | 'amber' | 'red' | 'neutral' }> = {
  promising: { label: 'Promising', tone: 'cyan' },
  promising_with_risks: { label: 'Promising with risks', tone: 'amber' },
  weak: { label: 'Weak', tone: 'red' },
  insufficient_info: { label: 'Needs more info', tone: 'neutral' },
};

function scoreColor(score: number): string {
  if (score >= 7) return 'text-emerald-300';
  if (score >= 5) return 'text-amber-300';
  return 'text-rose-300';
}

function basisTone(basis: string): 'green' | 'amber' | 'neutral' {
  return basis === 'evidence' ? 'green' : basis === 'assumption' ? 'amber' : 'neutral';
}

export default function IdeaDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id as string;
  const router = useRouter();
  const { canWrite } = useAuth();
  const { success, error: toastError, info } = useToast();
  const data = useApi<any>(`/api/ideas/${id}`);
  const [tab, setTab] = useState('overview');
  const [editing, setEditing] = useState(false);
  const idea = data.data?.idea;

  const [form, setForm] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [analyzing, setAnalyzing] = useState<'quick' | 'deep' | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [aiAction, setAiAction] = useState<string | null>(null);
  const [aiResults, setAiResults] = useState<Record<string, any>>({});
  const [aiErrors, setAiErrors] = useState<Record<string, string>>({});

  const [versions, setVersions] = useState<any[] | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [comments, setComments] = useState<any[] | null>(null);
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const allIdeas = useApi<{ ideas: any[] }>('/api/ideas');
  const [linkTo, setLinkTo] = useState('');
  const [linkRelation, setLinkRelation] = useState('related');
  const [linkBusy, setLinkBusy] = useState(false);

  useEffect(() => {
    if (tab === 'versions' && idea && versions === null && !versionsLoading) {
      setVersionsLoading(true);
      api<{ versions: any[] }>(`/api/ideas/${id}/versions`)
        .then((res) => setVersions(res.versions || []))
        .catch((err) => toastError('Could not load versions', errorMessage(err)))
        .finally(() => setVersionsLoading(false));
    }
    if (tab === 'comments' && idea && comments === null) {
      api<{ comments: any[] }>(`/api/comments?entity_type=idea&entity_id=${id}`)
        .then((res) => setComments(res.comments || []))
        .catch((err) => toastError('Could not load comments', errorMessage(err)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, idea]);

  function startEdit() {
    if (!idea) return;
    setForm({
      name: idea.name,
      description: idea.description || '',
      category: idea.category || 'Uncategorized',
      status: idea.status,
      target_audience: idea.target_audience || '',
      problem: idea.problem || '',
      solution: idea.solution || '',
      business_model: idea.business_model || '',
      revenue_potential: idea.revenue_potential || '',
      startup_cost_estimate: idea.startup_cost_estimate || '',
      competition: idea.competition || '',
      risks: idea.risks || '',
      difficulty: idea.difficulty ?? '',
      visibility: idea.visibility || 'workspace',
      version_note: '',
    });
    setEditing(true);
    setTab('overview');
  }

  async function saveEdit() {
    if (!form || saving) return;
    if (form.name.trim().length < 2) {
      toastError('Name too short', 'Give the idea a name with at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      const res = await api<any>(`/api/ideas/${id}`, {
        method: 'PATCH',
        body: {
          name: form.name.trim(),
          description: form.description,
          category: form.category || 'Uncategorized',
          status: form.status,
          target_audience: form.target_audience || null,
          problem: form.problem || null,
          solution: form.solution || null,
          business_model: form.business_model || null,
          revenue_potential: form.revenue_potential || null,
          startup_cost_estimate: form.startup_cost_estimate || null,
          competition: form.competition || null,
          risks: form.risks || null,
          difficulty: form.difficulty === '' || form.difficulty == null ? null : Number(form.difficulty),
          visibility: form.visibility,
          version_note: form.version_note.trim() || undefined,
        },
      });
      success('Idea saved', `Saved as version ${res.idea?.version ?? 'new'}. The Brain re-indexed it.`);
      setEditing(false);
      data.refresh();
    } catch (err) {
      toastError('Could not save idea', errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive() {
    if (!idea || busyAction) return;
    setBusyAction('archive');
    try {
      const res = await api<any>(`/api/ideas/${id}/archive`, { body: { archived: !idea.archived_at } });
      success(idea.archived_at ? 'Idea restored' : 'Idea archived', idea.archived_at ? 'It is active in your library again.' : 'Archived ideas are hidden from default lists and retrieval.');
      if (res.idea) data.setData((prev: any) => (prev ? { ...prev, idea: { ...prev.idea, ...res.idea } } : prev));
      data.refresh();
    } catch (err) {
      toastError('Action failed', errorMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function confirmDelete() {
    if (deleting) return;
    setDeleting(true);
    try {
      await api(`/api/ideas/${id}`, { method: 'DELETE' });
      router.push('/ideas');
    } catch (err) {
      toastError('Could not delete idea', errorMessage(err));
      setDeleting(false);
    }
  }

  async function convert() {
    if (busyAction) return;
    setBusyAction('convert');
    try {
      const res = await api<any>(`/api/ideas/${id}/convert`, { method: 'POST' });
      success(res.created ? 'Project created' : 'Project already exists', `“${res.project.name}” is ready for execution.`);
      router.push(`/projects/${res.project.id}`);
    } catch (err) {
      toastError('Could not convert idea', errorMessage(err));
      setBusyAction(null);
    }
  }

  async function runAnalysis(depth: 'quick' | 'deep') {
    if (analyzing) return;
    setAnalyzing(depth);
    setAnalysisError(null);
    try {
      const res = await api<{ analysis: IdeaAnalysis; idea: any }>(`/api/ideas/${id}/analyze`, { body: { depth } });
      success(depth === 'deep' ? 'Deep analysis complete' : 'Analysis complete', 'The scores and findings are saved on this idea.');
      data.setData((prev: any) => (prev ? { ...prev, idea: res.idea ? { ...prev.idea, ...res.idea, analysis: res.analysis } : { ...prev.idea, analysis: res.analysis } } : prev));
      data.refresh();
    } catch (err) {
      setAnalysisError(errorMessage(err));
    } finally {
      setAnalyzing(null);
    }
  }

  async function runAi(action: string) {
    if (aiAction) return;
    setAiAction(action);
    setAiErrors((prev) => ({ ...prev, [action]: '' }));
    try {
      const res = await api<any>(`/api/ideas/${id}/ai`, { body: { action } });
      setAiResults((prev) => ({ ...prev, [action]: res }));
    } catch (err) {
      setAiErrors((prev) => ({ ...prev, [action]: errorMessage(err) }));
    } finally {
      setAiAction(null);
    }
  }

  async function applyImprovement(proposal: any) {
    setBusyAction('apply');
    try {
      await api(`/api/ideas/${id}`, {
        method: 'PATCH',
        body: {
          name: (proposal.name || idea.name).slice(0, 160),
          description: proposal.description || idea.description || '',
          problem: proposal.problem || idea.problem || null,
          solution: proposal.solution || idea.solution || null,
          target_audience: proposal.target_audience || idea.target_audience || null,
          business_model: proposal.business_model || idea.business_model || null,
          revenue_potential: proposal.revenue_potential || idea.revenue_potential || null,
          category: proposal.category || idea.category,
          version_note: 'Improved with AI',
        },
      });
      success('Improvement applied', 'The previous version is kept in version history.');
      setAiResults((prev) => ({ ...prev, improve: undefined }));
      data.refresh();
      setTab('overview');
    } catch (err) {
      toastError('Could not apply changes', errorMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function saveAlternative(alt: any) {
    setBusyAction('alt');
    try {
      const res = await api<{ idea: { id: string } }>('/api/ideas', {
        body: {
          name: (alt.name || 'Alternative idea').slice(0, 160),
          description: [alt.description, alt.angle ? `Angle: ${alt.angle}` : ''].filter(Boolean).join('\n\n'),
          problem: alt.problem || null,
          solution: alt.solution || null,
          target_audience: alt.target_audience || null,
          business_model: alt.business_model || null,
          category: IDEA_CATEGORIES.includes(alt.category) ? alt.category : 'Uncategorized',
          status: 'seed',
          source: 'ai',
        },
      });
      await api(`/api/ideas/${id}/links`, { body: { to_idea_id: res.idea.id, relation: 'derived_from' } }).catch(() => undefined);
      success('Alternative saved', 'Created as a new idea linked to this one.');
      router.push(`/ideas/${res.idea.id}`);
    } catch (err) {
      toastError('Could not save alternative', errorMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function addLink() {
    if (!linkTo || linkBusy) return;
    setLinkBusy(true);
    try {
      await api(`/api/ideas/${id}/links`, { body: { to_idea_id: linkTo, relation: linkRelation } });
      success('Link created', 'The ideas are now connected in your Idea Tree.');
      setLinkTo('');
      data.refresh();
    } catch (err) {
      toastError('Could not create link', errorMessage(err));
    } finally {
      setLinkBusy(false);
    }
  }

  async function removeLink(linkId: string) {
    try {
      await api(`/api/idea-links/${linkId}`, { method: 'DELETE' });
      data.refresh();
      success('Link removed');
    } catch (err) {
      toastError('Could not remove link', errorMessage(err));
    }
  }

  async function addComment() {
    if (!commentText.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      const res = await api<{ comment: any }>('/api/comments', { body: { entity_type: 'idea', entity_id: id, body: commentText.trim() } });
      setComments((prev) => [...(prev ?? []), res.comment]);
      setCommentText('');
    } catch (err) {
      toastError('Could not add comment', errorMessage(err));
    } finally {
      setCommentBusy(false);
    }
  }

  if (data.loading && !data.data) return <SkeletonPage />;
  if (data.error && !data.data) {
    return (
      <div>
        <Link href="/ideas" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-mist-400 hover:text-mist-100">
          <ArrowLeft size={14} /> All ideas
        </Link>
        <ErrorState message={data.error} onRetry={data.refresh} />
      </div>
    );
  }
  if (!idea) return null;

  const a: IdeaAnalysis | null = idea.analysis && typeof idea.analysis === 'object' ? idea.analysis : null;
  const similar: any[] = data.data?.similar ?? [];
  const links: any[] = data.data?.links ?? [];
  const docs: any[] = data.data?.documents ?? [];
  const project = data.data?.project;
  const isArchived = !!idea.archived_at;
  const linkedOtherIds = new Set(links.map((l) => (l.from_idea_id === id ? l.to_idea_id : l.from_idea_id)));

  const tabs = [
    { key: 'overview', label: 'Overview' },
    { key: 'analysis', label: 'Analysis', badge: a ? a.overall_score.toFixed(1) : null },
    { key: 'studio', label: 'AI Studio', badge: null },
    { key: 'links', label: 'Links & Similar', badge: links.length + similar.length || null },
    { key: 'versions', label: 'Versions', badge: idea.version || null },
    { key: 'comments', label: 'Comments', badge: null },
  ];

  return (
    <div>
      <Link href="/ideas" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-mist-400 transition hover:text-mist-100">
        <ArrowLeft size={14} /> All ideas
      </Link>

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={toneForStatus(idea.status)} dot>
              {IDEA_STATUS_LABELS[idea.status as IdeaStatus] ?? idea.status}
            </Badge>
            <span className="chip">{idea.category || 'Uncategorized'}</span>
            {idea.visibility === 'private' ? (
              <span className="chip border-amber-400/20 bg-amber-400/10 text-amber-200">
                <Lock size={10} /> Private
              </span>
            ) : null}
            {isArchived ? <Badge tone="neutral">Archived</Badge> : null}
            <span className="text-[11.5px] text-mist-500">v{idea.version} · updated {relativeTime(idea.updated_at)}</span>
          </div>
          <h1 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.025em] text-mist-50 sm:text-[32px]">{idea.name}</h1>
        </div>
        {canWrite ? (
          <div className="flex flex-wrap items-center gap-2">
            {!editing ? (
              <Button variant="secondary" size="sm" icon={Pencil} onClick={startEdit}>
                Edit
              </Button>
            ) : null}
            {project ? (
              <Link href={`/projects/${project.id}`} className="btn btn-secondary btn-sm">
                <FolderKanban size={14} /> Open project
              </Link>
            ) : (
              <Button variant="primary" size="sm" icon={FolderKanban} loading={busyAction === 'convert'} onClick={convert}>
                Convert to project
              </Button>
            )}
            <Button variant="ghost" size="sm" icon={isArchived ? ArchiveRestore : Archive} loading={busyAction === 'archive'} onClick={toggleArchive}>
              {isArchived ? 'Restore' : 'Archive'}
            </Button>
            <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeleteOpen(true)} className="text-rose-300" aria-label="Delete idea">
              Delete
            </Button>
          </div>
        ) : null}
      </div>

      {isArchived ? (
        <div className="mb-5">
          <InfoNote tone="amber">This idea is archived. It is hidden from default lists, the Idea Tree and AI retrieval until you restore it.</InfoNote>
        </div>
      ) : null}

      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-1 rounded-xl border border-white/[0.06] bg-white/[0.025] p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium transition',
              tab === t.key ? 'bg-white/[0.09] text-mist-50 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.07)]' : 'text-mist-400 hover:text-mist-200'
            )}
          >
            {t.label}
            {t.badge != null ? <span className={clsx('text-[11px] tabular-nums', tab === t.key ? 'text-azure-300' : 'text-mist-500')}>{t.badge}</span> : null}
          </button>
        ))}
      </div>

      {/* ───────────── Overview ───────────── */}
      {tab === 'overview' ? (
        editing && form ? (
          <Card className="rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-[15px] font-semibold text-mist-50">Edit idea</h2>
              <span className="text-[11.5px] text-mist-500">Saving creates version {Number(idea.version || 1) + 1}</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" className="sm:col-span-2">
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={160} />
              </Field>
              <Field label="Description" className="sm:col-span-2">
                <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4} maxLength={20000} />
              </Field>
              <Field label="Category">
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {Array.from(new Set([...IDEA_CATEGORIES, form.category].filter(Boolean))).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Status">
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {IDEA_STATUSES.filter((s) => s !== 'archived').map((s) => (
                    <option key={s} value={s}>
                      {IDEA_STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Target audience">
                <Textarea value={form.target_audience} onChange={(e) => setForm({ ...form, target_audience: e.target.value })} rows={2} maxLength={4000} />
              </Field>
              <Field label="Problem being solved">
                <Textarea value={form.problem} onChange={(e) => setForm({ ...form, problem: e.target.value })} rows={2} maxLength={4000} />
              </Field>
              <Field label="Proposed solution">
                <Textarea value={form.solution} onChange={(e) => setForm({ ...form, solution: e.target.value })} rows={2} maxLength={4000} />
              </Field>
              <Field label="Business model">
                <Textarea value={form.business_model} onChange={(e) => setForm({ ...form, business_model: e.target.value })} rows={2} maxLength={2000} />
              </Field>
              <Field label="Potential revenue">
                <Textarea value={form.revenue_potential} onChange={(e) => setForm({ ...form, revenue_potential: e.target.value })} rows={2} maxLength={2000} />
              </Field>
              <Field label="Startup cost estimate">
                <Textarea value={form.startup_cost_estimate} onChange={(e) => setForm({ ...form, startup_cost_estimate: e.target.value })} rows={2} maxLength={2000} />
              </Field>
              <Field label="Competition">
                <Textarea value={form.competition} onChange={(e) => setForm({ ...form, competition: e.target.value })} rows={2} maxLength={2000} />
              </Field>
              <Field label="Risks">
                <Textarea value={form.risks} onChange={(e) => setForm({ ...form, risks: e.target.value })} rows={2} maxLength={2000} />
              </Field>
              <Field label="Development difficulty (1 = easy, 5 = very hard)">
                <Select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
                  <option value="">Not set</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Visibility" hint={form.visibility === 'private' ? 'Private: only you and the AI acting for you can access it.' : 'Shared with all members of this workspace.'}>
                <Select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}>
                  <option value="workspace">Shared with workspace</option>
                  <option value="private">Private to me</option>
                </Select>
              </Field>
              <Field label="Version note (optional)" className="sm:col-span-2">
                <Input value={form.version_note} onChange={(e) => setForm({ ...form, version_note: e.target.value })} placeholder="What changed? e.g. Sharpened pricing and narrowed audience" maxLength={200} />
              </Field>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2 border-t border-white/[0.06] pt-4">
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button variant="primary" icon={Save} loading={saving} onClick={saveEdit}>
                Save as new version
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-4">
              <Card className="rounded-3xl">
                <h2 className="mb-2 font-display text-[13px] font-semibold uppercase tracking-[0.12em] text-mist-500">Description</h2>
                <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-mist-100">{idea.description || 'No description yet. Edit the idea to describe it in plain language.'}</p>
              </Card>
              <div className="grid gap-4 sm:grid-cols-2">
                <FieldCard icon={Target} label="Problem being solved" value={idea.problem} />
                <FieldCard icon={Sparkles} label="Proposed solution" value={idea.solution} />
                <FieldCard icon={Lightbulb} label="Target audience" value={idea.target_audience} />
                <FieldCard icon={CircleDollarSign} label="Business model" value={idea.business_model} />
                <FieldCard icon={CircleDollarSign} label="Potential revenue" value={idea.revenue_potential} />
                <FieldCard icon={CircleDollarSign} label="Startup cost estimate" value={idea.startup_cost_estimate} />
                <FieldCard icon={BarChart3} label="Competition" value={idea.competition} />
                <FieldCard icon={AlertTriangle} label="Risks" value={idea.risks} />
              </div>
            </div>
            <div className="space-y-4">
              <Card className="rounded-3xl">
                <h2 className="mb-3 font-display text-[13px] font-semibold uppercase tracking-[0.12em] text-mist-500">Execution</h2>
                {project ? (
                  <Link href={`/projects/${project.id}`} className="glass-subtle block rounded-xl p-3.5 transition hover:border-azure-400/25 hover:bg-white/[0.05]">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">Project</p>
                    <p className="mt-1 flex items-center gap-2 text-[13.5px] font-medium text-mist-50">
                      <FolderKanban size={14} className="text-azure-300" /> {project.name}
                    </p>
                    <p className="mt-1 text-[11.5px] capitalize text-mist-400">{project.status} · open project →</p>
                  </Link>
                ) : (
                  <div>
                    <p className="text-[12.5px] leading-relaxed text-mist-400">This idea is not a project yet. Convert it to create a project with tasks, milestones and owners.</p>
                    {canWrite ? (
                      <Button variant="secondary" size="sm" icon={FolderKanban} className="mt-3 w-full" loading={busyAction === 'convert'} onClick={convert}>
                        Convert to project
                      </Button>
                    ) : null}
                  </div>
                )}
              </Card>
              <Card className="rounded-3xl">
                <h2 className="mb-3 font-display text-[13px] font-semibold uppercase tracking-[0.12em] text-mist-500">Documents</h2>
                {docs.length === 0 ? (
                  <p className="text-[12.5px] leading-relaxed text-mist-400">No documents are attached to this idea. Upload documents in the Knowledge Center and link them from there.</p>
                ) : (
                  <div className="space-y-1.5">
                    {docs.map((d) => (
                      <Link key={d.id} href={`/knowledge?doc=${d.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-mist-200 transition hover:bg-white/[0.05]">
                        <FileText size={13} className="shrink-0 text-mist-400" />
                        <span className="truncate">{d.name}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
              <Card className="rounded-3xl">
                <h2 className="mb-3 font-display text-[13px] font-semibold uppercase tracking-[0.12em] text-mist-500">Details</h2>
                <dl className="space-y-2 text-[12.5px]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-mist-500">Difficulty</dt>
                    <dd className="text-mist-200">{idea.difficulty ? `${idea.difficulty} / 5` : 'Not set'}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-mist-500">Created</dt>
                    <dd className="text-mist-200">{formatDate(idea.created_at)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-mist-500">Last updated</dt>
                    <dd className="text-mist-200">{formatDate(idea.updated_at, { withTime: true })}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-mist-500">Versions</dt>
                    <dd className="text-mist-200">{data.data?.versions_count ?? idea.version}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-mist-500">Connections</dt>
                    <dd className="text-mist-200">{links.length}</dd>
                  </div>
                </dl>
              </Card>
            </div>
          </div>
        )
      ) : null}

      {/* ───────────── Analysis ───────────── */}
      {tab === 'analysis' ? (
        <div className="space-y-5">
          <Card className="rounded-3xl">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">Structured business analysis</h2>
                <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-mist-400">
                  Nine dimensions scored by your configured AI model, with every finding labelled as evidence, assumption or estimate. The overall score is computed by AVEL BRAIN from the dimension scores. The model never invents market statistics.
                </p>
              </div>
              {canWrite ? (
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button variant="secondary" size="sm" icon={Sparkles} loading={analyzing === 'quick'} disabled={!!analyzing} onClick={() => runAnalysis('quick')}>
                    {a ? 'Re-analyze' : 'Quick analysis'}
                  </Button>
                  <Button variant="primary" size="sm" icon={Wand2} loading={analyzing === 'deep'} disabled={!!analyzing} onClick={() => runAnalysis('deep')}>
                    Deep analysis
                  </Button>
                </div>
              ) : null}
            </div>
            {analysisError ? (
              <div className="mt-4">
                <InfoNote tone="red">{analysisError}</InfoNote>
              </div>
            ) : null}
            {analyzing ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-azure-400/20 bg-azure-500/[0.06] px-4 py-3 text-[13px] text-azure-100">
                <span className="h-2 w-2 animate-pulse rounded-full bg-azure-300" />
                {analyzing === 'deep' ? 'Running a deep analysis — searching your knowledge and documents for evidence…' : 'Analyzing the idea across nine dimensions…'}
              </div>
            ) : null}
          </Card>

          {!a ? (
            <Card className="rounded-3xl">
              <EmptyState
                icon={BarChart3}
                title="No analysis yet"
                description="Run an analysis to evaluate market opportunity, competition, differentiation, demand, profitability, scalability, capital requirements, execution complexity and risk. Findings distinguish evidence from assumptions."
                action={
                  canWrite ? (
                    <Button variant="primary" icon={Sparkles} loading={analyzing === 'quick'} onClick={() => runAnalysis('quick')}>
                      Analyze this idea
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <>
              <Card className="rounded-3xl">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                  <div className="flex shrink-0 items-center gap-4">
                    <div className="flex h-20 w-20 flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
                      <span className={clsx('font-display text-[26px] font-semibold leading-none tabular-nums', scoreColor(a.overall_score))}>{Number(a.overall_score).toFixed(1)}</span>
                      <span className="mt-1 text-[10px] uppercase tracking-widest text-mist-500">of 10</span>
                    </div>
                    <div>
                      <Badge tone={VERDICT_META[a.verdict]?.tone ?? 'neutral'}>{VERDICT_META[a.verdict]?.label ?? a.verdict}</Badge>
                      <p className="mt-2 text-[11px] text-mist-500">
                        {a.depth === 'deep' ? 'Deep analysis' : 'Quick analysis'} · {relativeTime(a.analyzed_at)}
                      </p>
                      <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-mist-500">Model: {a.model}</p>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] leading-relaxed text-mist-100">{a.summary}</p>
                  </div>
                </div>
                {a.evidence_note ? (
                  <div className="mt-4">
                    <InfoNote tone="blue">Evidence note: {a.evidence_note}</InfoNote>
                  </div>
                ) : null}
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="rounded-3xl lg:col-span-2">
                  <h3 className="mb-4 font-display text-[14px] font-semibold text-mist-50">Dimension scores</h3>
                  <div className="grid gap-x-8 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
                    {ANALYSIS_DIMENSIONS.map((dim) => {
                      const d = a.dimensions?.find((x) => x.key === dim.key);
                      if (!d) return null;
                      return (
                        <div key={dim.key}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] font-medium text-mist-100">{d.label || dim.label}</span>
                            <span className={clsx('text-[12.5px] font-semibold tabular-nums', scoreColor(d.score))}>{Number(d.score).toFixed(1)}/10</span>
                          </div>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                            <div
                              className={clsx('h-full rounded-full', d.score >= 7 ? 'bg-gradient-to-r from-emerald-500 to-emerald-300' : d.score >= 5 ? 'bg-gradient-to-r from-amber-500 to-amber-300' : 'bg-gradient-to-r from-rose-500 to-rose-300')}
                              style={{ width: `${Math.max(4, Math.min(100, d.score * 10))}%` }}
                            />
                          </div>
                          <p className="mt-2 text-[11.5px] leading-relaxed text-mist-400">{d.assessment}</p>
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <Badge tone={basisTone(d.basis)}>{d.basis}</Badge>
                            <span className="text-[10.5px] text-mist-500">{d.level} confidence</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>

                <ListCard title="Strengths" tone="green" items={a.strengths} />
                <ListCard title="Weaknesses" tone="red" items={a.weaknesses} />
                <ListCard title="Recommended next steps" tone="blue" items={a.next_steps} />
                <ListCard title="Assumptions to validate" tone="amber" items={a.assumptions} />
              </div>

              {a.sources && a.sources.length > 0 ? (
                <Card className="rounded-3xl">
                  <h3 className="mb-3 font-display text-[14px] font-semibold text-mist-50">Sources used</h3>
                  <div className="flex flex-wrap gap-2">
                    {a.sources.map((s, i) => (
                      <a key={i} href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="chip transition hover:border-azure-400/40 hover:bg-azure-500/10 hover:text-azure-100">
                        <BookOpen size={11} /> {s.title || s.url} <ArrowUpRight size={11} />
                      </a>
                    ))}
                  </div>
                </Card>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* ───────────── AI Studio ───────────── */}
      {tab === 'studio' ? (
        <div className="space-y-5">
          <InfoNote tone="blue">
            AI Studio generates proposals from this idea and your workspace context. Nothing changes until you click Apply or Save — every action is yours to approve.
          </InfoNote>
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Improve */}
            <Card className="rounded-3xl">
              <StudioHeader icon={Wand2} title="Improve this idea" text="Make it more specific, more commercially viable and easier to validate, without changing its core." action={<Button variant="secondary" size="sm" loading={aiAction === 'improve'} disabled={!canWrite || !!aiAction} onClick={() => runAi('improve')}>{aiResults.improve ? 'Regenerate' : 'Improve'}</Button>} />
              {aiErrors.improve ? <InfoNote tone="red">{aiErrors.improve}</InfoNote> : null}
              {aiResults.improve?.proposal ? (
                <div className="mt-4 space-y-3">
                  {aiResults.improve.proposal.changes?.length ? (
                    <ul className="space-y-1 text-[12.5px] text-mist-200">
                      {aiResults.improve.proposal.changes.map((c: string, i: number) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check size={13} className="mt-0.5 shrink-0 text-emerald-300" /> {c}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="rounded-xl border border-white/[0.06] bg-black/20 p-3 text-[12.5px] leading-relaxed text-mist-200">
                    <p className="font-medium text-mist-50">{aiResults.improve.proposal.name}</p>
                    <p className="mt-1">{aiResults.improve.proposal.description}</p>
                    {aiResults.improve.proposal.rationale ? <p className="mt-2 text-mist-400">Rationale: {aiResults.improve.proposal.rationale}</p> : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" size="sm" icon={Check} loading={busyAction === 'apply'} onClick={() => applyImprovement(aiResults.improve.proposal)}>
                      Apply as new version
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setAiResults((p) => ({ ...p, improve: undefined }))}>
                      Discard
                    </Button>
                  </div>
                </div>
              ) : null}
            </Card>

            {/* Critique */}
            <Card className="rounded-3xl">
              <StudioHeader icon={AlertTriangle} title="Find weaknesses" text="A candid red-team review: the reasons this idea could fail and a cheap test for each one." action={<Button variant="secondary" size="sm" loading={aiAction === 'critique'} disabled={!canWrite || !!aiAction} onClick={() => runAi('critique')}>{aiResults.critique ? 'Regenerate' : 'Critique'}</Button>} />
              {aiErrors.critique ? <InfoNote tone="red">{aiErrors.critique}</InfoNote> : null}
              {aiResults.critique?.critique ? (
                <div className="mt-4 space-y-2.5">
                  {(aiResults.critique.critique.weaknesses || []).map((w: any, i: number) => (
                    <div key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                      <p className="text-[12.5px] font-medium text-mist-50">{w.weakness}</p>
                      <p className="mt-1 text-[12px] leading-relaxed text-mist-400">{w.why_it_matters}</p>
                      <p className="mt-1.5 text-[11.5px] leading-relaxed text-azure-200">Cheap test: {w.cheap_test}</p>
                    </div>
                  ))}
                  {aiResults.critique.critique.killer_question ? (
                    <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-3.5 py-3 text-[12.5px] text-amber-100">
                      <span className="font-semibold">Killer question:</span> {aiResults.critique.critique.killer_question}
                    </div>
                  ) : null}
                  {aiResults.critique.critique.verdict ? <p className="text-[12px] leading-relaxed text-mist-400">Verdict: {aiResults.critique.critique.verdict}</p> : null}
                </div>
              ) : null}
            </Card>

            {/* Alternatives */}
            <Card className="rounded-3xl">
              <StudioHeader icon={GitBranch} title="Alternative directions" text="Three genuinely different ways to take this idea — different customer, model or angle." action={<Button variant="secondary" size="sm" loading={aiAction === 'alternatives'} disabled={!canWrite || !!aiAction} onClick={() => runAi('alternatives')}>{aiResults.alternatives ? 'Regenerate' : 'Generate'}</Button>} />
              {aiErrors.alternatives ? <InfoNote tone="red">{aiErrors.alternatives}</InfoNote> : null}
              {aiResults.alternatives?.alternatives ? (
                <div className="mt-4 space-y-3">
                  {aiResults.alternatives.alternatives.map((alt: any, i: number) => (
                    <div key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                      <Badge tone="violet">{alt.angle || 'Alternative'}</Badge>
                      <p className="mt-2 text-[13px] font-semibold text-mist-50">{alt.name}</p>
                      <p className="mt-1 text-[12px] leading-relaxed text-mist-300">{alt.description}</p>
                      {alt.business_model ? <p className="mt-1.5 text-[11.5px] text-mist-400">Model: {alt.business_model}</p> : null}
                      <Button variant="secondary" size="sm" icon={Plus} className="mt-2.5" loading={busyAction === 'alt'} disabled={!canWrite || !!busyAction} onClick={() => saveAlternative(alt)}>
                        Save as new idea
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>

            {/* Business models */}
            <Card className="rounded-3xl">
              <StudioHeader icon={CircleDollarSign} title="Business model options" text="Three distinct ways this idea could make money, with pricing, trade-offs and a recommendation." action={<Button variant="secondary" size="sm" loading={aiAction === 'business_models'} disabled={!canWrite || !!aiAction} onClick={() => runAi('business_models')}>{aiResults.business_models ? 'Regenerate' : 'Generate'}</Button>} />
              {aiErrors.business_models ? <InfoNote tone="red">{aiErrors.business_models}</InfoNote> : null}
              {aiResults.business_models?.result ? (
                <div className="mt-4 space-y-3">
                  {(aiResults.business_models.result.models || []).map((m: any, i: number) => (
                    <div key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                      <p className="text-[13px] font-semibold text-mist-50">{m.name}</p>
                      <p className="mt-1 text-[12px] leading-relaxed text-mist-300">{m.how_it_makes_money}</p>
                      {m.pricing ? <p className="mt-1.5 text-[11.5px] text-azure-200">Pricing: {m.pricing}</p> : null}
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <div>
                          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-emerald-300/80">Pros</p>
                          <ul className="mt-0.5 list-disc pl-4 text-[11.5px] leading-relaxed text-mist-300">
                            {(m.pros || []).map((p: string, k: number) => (
                              <li key={k}>{p}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-rose-300/80">Cons</p>
                          <ul className="mt-0.5 list-disc pl-4 text-[11.5px] leading-relaxed text-mist-300">
                            {(m.cons || []).map((p: string, k: number) => (
                              <li key={k}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                      {m.best_for ? <p className="mt-1.5 text-[11.5px] text-mist-400">Best for: {m.best_for}</p> : null}
                    </div>
                  ))}
                  {aiResults.business_models.result.recommendation ? (
                    <div className="rounded-xl border border-azure-400/25 bg-azure-500/[0.07] px-3.5 py-3 text-[12.5px] leading-relaxed text-azure-100">
                      <span className="font-semibold">Recommendation:</span> {aiResults.business_models.result.recommendation}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </Card>
          </div>
          <p className="text-[11px] leading-relaxed text-mist-500">
            These proposals are AI-generated suggestions and can be wrong. Validate them with real customers, real costs and the Business Simulator before you commit.
          </p>
        </div>
      ) : null}

      {/* ───────────── Links & Similar ───────────── */}
      {tab === 'links' ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="rounded-3xl">
            <h2 className="font-display text-[15px] font-semibold text-mist-50">Connections</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">Explicit links appear as lines on the Idea Tree and help the Brain connect related knowledge.</p>
            {canWrite ? (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Select value={linkTo} onChange={(e) => setLinkTo(e.target.value)} className="flex-1">
                  <option value="">Choose an idea to link…</option>
                  {(allIdeas.data?.ideas ?? [])
                    .filter((x) => x.id !== id && !x.archived_at && !linkedOtherIds.has(x.id))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </Select>
                <Select value={linkRelation} onChange={(e) => setLinkRelation(e.target.value)} className="sm:w-[150px]">
                  {RELATIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </Select>
                <Button variant="secondary" icon={Link2} loading={linkBusy} disabled={!linkTo} onClick={addLink}>
                  Link
                </Button>
              </div>
            ) : null}
            <div className="mt-4 space-y-2">
              {links.length === 0 ? (
                <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[12.5px] text-mist-400">No explicit connections yet. Link related ideas here, or let similarity detection suggest them.</p>
              ) : (
                links.map((l) => {
                  const otherId = l.from_idea_id === id ? l.to_idea_id : l.from_idea_id;
                  const otherName = l.from_idea_id === id ? l.to_name : l.from_name;
                  return (
                    <div key={l.id} className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5">
                      <GitBranch size={14} className="shrink-0 text-azure-300" />
                      <Link href={`/ideas/${otherId}`} className="min-w-0 flex-1 truncate text-[13px] font-medium text-mist-100 hover:text-azure-200">
                        {otherName}
                      </Link>
                      <Badge tone="neutral">{l.relation.replace(/_/g, ' ')}</Badge>
                      {l.score != null ? <span className="text-[11px] tabular-nums text-mist-500">{Math.round(Number(l.score) * 100)}%</span> : null}
                      {canWrite ? (
                        <button onClick={() => removeLink(l.id)} className="rounded-md p-1.5 text-mist-500 transition hover:bg-rose-500/10 hover:text-rose-300" aria-label="Remove link" title="Remove link">
                          <X size={13} />
                        </button>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          <Card className="rounded-3xl">
            <h2 className="font-display text-[15px] font-semibold text-mist-50">Similar ideas</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">Detected automatically from your library using {data.data?.similar?.[0]?.method === 'semantic' ? 'semantic embeddings' : 'keyword similarity'}. Strong matches are linked automatically.</p>
            <div className="mt-4 space-y-2">
              {similar.length === 0 ? (
                <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[12.5px] text-mist-400">No similar ideas found yet. As your library grows, related concepts will show up here.</p>
              ) : (
                similar.map((s) => (
                  <div key={s.id} className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/ideas/${s.id}`} className="min-w-0 flex-1 truncate text-[13px] font-medium text-mist-100 hover:text-azure-200">
                        {s.name}
                      </Link>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {s.duplicate ? <Badge tone="amber">Likely duplicate</Badge> : null}
                        <Badge tone="cyan">{Math.round(Number(s.score) * 100)}%</Badge>
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] text-mist-500">
                      {s.category || 'Uncategorized'} · {s.status} · {s.method === 'semantic' ? 'semantic similarity' : 'keyword similarity'}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Link href={`/ideas/${s.id}`} className="btn btn-ghost btn-sm">
                        Open
                      </Link>
                      {canWrite && !linkedOtherIds.has(s.id) ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Link2}
                          loading={linkBusy}
                          onClick={async () => {
                            setLinkTo(s.id);
                            setLinkRelation('similar');
                            setLinkBusy(true);
                            try {
                              await api(`/api/ideas/${id}/links`, { body: { to_idea_id: s.id, relation: 'similar' } });
                              success('Linked', `“${s.name}” is now connected to this idea.`);
                              data.refresh();
                            } catch (err) {
                              toastError('Could not link', errorMessage(err));
                            } finally {
                              setLinkBusy(false);
                            }
                          }}
                        >
                          Link
                        </Button>
                      ) : linkedOtherIds.has(s.id) ? (
                        <span className="text-[11px] text-emerald-300">Already linked</span>
                      ) : null}
                      <Link href={`/ideas?combine=${id}`} className="btn btn-ghost btn-sm">
                        <Wand2 size={12} /> Combine
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      ) : null}

      {/* ───────────── Versions ───────────── */}
      {tab === 'versions' ? (
        <Card className="rounded-3xl">
          <h2 className="font-display text-[15px] font-semibold text-mist-50">Version history</h2>
          <p className="mt-1 text-[12.5px] text-mist-400">Every edit, AI improvement and status change is snapshotted so you can compare how the idea evolved.</p>
          <div className="mt-4 space-y-2.5">
            {versionsLoading || versions === null ? (
              <>
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-16 w-full rounded-xl" />
              </>
            ) : versions.length === 0 ? (
              <EmptyState compact icon={History} title="No versions recorded yet" description="Versions are created automatically when the idea is edited." />
            ) : (
              versions.map((v) => (
                <details key={v.id} className="group rounded-2xl border border-white/[0.06] bg-white/[0.025] px-4 py-3" open={v.version === idea.version}>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-azure-400/25 bg-azure-500/10 text-[11px] font-semibold text-azure-200">v{v.version}</span>
                      <span className="text-[12.5px] text-mist-200">
                        {v.note || 'No note'}
                        <span className="ml-2 text-mist-500">{v.author_name || 'System'} · {relativeTime(v.created_at)}</span>
                      </span>
                    </span>
                    {v.version === idea.version ? <Badge tone="green">Current</Badge> : <span className="text-[11px] text-mist-500 group-open:hidden">Show snapshot</span>}
                  </summary>
                  <div className="mt-3 grid gap-2 border-t border-white/[0.06] pt-3 text-[12.5px] sm:grid-cols-2">
                    <SnapshotRow label="Name" value={v.snapshot?.name} />
                    <SnapshotRow label="Status" value={v.snapshot?.status} />
                    <SnapshotRow label="Category" value={v.snapshot?.category} />
                    <SnapshotRow label="Visibility" value={v.snapshot?.visibility} />
                    <div className="sm:col-span-2">
                      <SnapshotRow label="Description" value={v.snapshot?.description} />
                    </div>
                    {v.snapshot?.problem ? (
                      <div className="sm:col-span-2">
                        <SnapshotRow label="Problem" value={v.snapshot.problem} />
                      </div>
                    ) : null}
                  </div>
                </details>
              ))
            )}
          </div>
        </Card>
      ) : null}

      {/* ───────────── Comments ───────────── */}
      {tab === 'comments' ? (
        <Card className="rounded-3xl">
          <h2 className="font-display text-[15px] font-semibold text-mist-50">Team discussion</h2>
          <p className="mt-1 text-[12.5px] text-mist-400">Share context and decisions about this idea with your workspace.</p>
          <div className="mt-4 space-y-3">
            {comments === null ? (
              <Skeleton className="h-14 w-full rounded-xl" />
            ) : comments.length === 0 ? (
              <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-4 text-center text-[12.5px] text-mist-400">No comments yet. Start the discussion below.</p>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-[11px] font-semibold text-mist-200">
                    {(c.author_name || '?').split(' ').map((p: string) => p[0]).slice(0, 2).join('').toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5">
                    <p className="text-[12px] font-medium text-mist-100">
                      {c.author_name || 'Member'} <span className="ml-1.5 font-normal text-mist-500">{relativeTime(c.created_at)}</span>
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-mist-200">{c.body}</p>
                  </div>
                </div>
              ))
            )}
          </div>
          {canWrite ? (
            <div className="mt-4 border-t border-white/[0.06] pt-4">
              <Textarea value={commentText} onChange={(e) => setCommentText(e.target.value)} rows={3} placeholder="Write a comment…" maxLength={4000} />
              <div className="mt-2 flex justify-end">
                <Button variant="primary" size="sm" icon={MessageSquare} loading={commentBusy} disabled={!commentText.trim()} onClick={addComment}>
                  Post comment
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this idea?"
        description="This permanently removes the idea, its versions, links and comments. This cannot be undone. If you only want to hide it, archive it instead."
        icon={Trash2}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" icon={Trash2} loading={deleting} onClick={confirmDelete}>
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-mist-300">
          You are about to delete <span className="font-medium text-mist-50">“{idea.name}”</span>.
        </p>
      </Modal>
    </div>
  );
}

function FieldCard({ icon: Icon, label, value }: { icon: any; label: string; value: string | null }) {
  return (
    <Card className="rounded-2xl">
      <div className="flex items-center gap-2">
        <Icon size={14} className="text-azure-300/80" />
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-mist-500">{label}</h3>
      </div>
      <p className={clsx('mt-2 whitespace-pre-wrap text-[13px] leading-relaxed', value ? 'text-mist-100' : 'text-mist-500')}>{value || 'Not set yet'}</p>
    </Card>
  );
}

function SnapshotRow({ label, value }: { label: string; value: any }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-mist-500">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-mist-200">{String(value)}</p>
    </div>
  );
}

function ListCard({ title, tone, items }: { title: string; tone: 'green' | 'red' | 'blue' | 'amber'; items: string[] | undefined }) {
  if (!items || items.length === 0) return null;
  const dot = { green: 'bg-emerald-400', red: 'bg-rose-400', blue: 'bg-azure-400', amber: 'bg-amber-400' }[tone];
  return (
    <Card className="rounded-3xl">
      <h3 className="mb-3 font-display text-[14px] font-semibold text-mist-50">{title}</h3>
      <ul className="space-y-2">
        {items.map((t, i) => (
          <li key={i} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-mist-200">
            <span className={clsx('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', dot)} />
            {t}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function StudioHeader({ icon: Icon, title, text, action }: { icon: any; title: string; text: string; action: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 font-display text-[15px] font-semibold text-mist-50">
          <Icon size={15} className="text-azure-300" /> {title}
        </h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-mist-400">{text}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}
