'use client';

import { useEffect, useState } from 'react';
import { Link2, Lightbulb, ListTodo, Plus, StickyNote } from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage } from '@/lib/client';
import { MEMORY_CATEGORIES, MEMORY_CATEGORY_LABELS, type MemoryCategory } from '@/lib/types';
import { useAuth } from '@/components/AuthProvider';
import { Button, Field, InfoNote, Input, Modal, Select, Textarea, useToast } from '@/components/ui';

type Kind = 'idea' | 'note' | 'task' | 'link';

const KINDS: { key: Kind; label: string; icon: typeof Lightbulb; hint: string }[] = [
  { key: 'idea', label: 'Idea', icon: Lightbulb, hint: 'Save a business idea. The Brain indexes it.' },
  { key: 'note', label: 'Note', icon: StickyNote, hint: 'Save a fact or insight to workspace memory.' },
  { key: 'task', label: 'Task', icon: ListTodo, hint: 'Add a task to one of your projects.' },
  { key: 'link', label: 'Link', icon: Link2, hint: 'Save a web link with a short note.' },
];

/**
 * One-tap capture that sits on every workspace screen. On a phone it is the
 * fast path from a thought to a saved idea, note, task or link.
 */
export function QuickCapture() {
  const { canWrite } = useAuth();
  const { success, error: toastError } = useToast();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('idea');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [ideaName, setIdeaName] = useState('');
  const [ideaDesc, setIdeaDesc] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteCategory, setNoteCategory] = useState<MemoryCategory>('business');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [projects, setProjects] = useState<{ id: string; name: string; status?: string }[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');

  useEffect(() => {
    if (!open || projectsLoaded) return;
    api<{ projects: { id: string; name: string; status?: string; archived_at?: string | null }[] }>('/api/projects')
      .then((res) => {
        const list = (res.projects || []).filter((p) => !p.archived_at);
        setProjects(list);
        const firstActive = list.find((p) => p.status === 'active') ?? list[0];
        if (firstActive) setProjectId(firstActive.id);
        setProjectsLoaded(true);
      })
      .catch(() => setProjectsLoaded(true));
  }, [open, projectsLoaded]);

  if (!canWrite) return null;

  function reset() {
    setError(null);
    setIdeaName('');
    setIdeaDesc('');
    setNoteTitle('');
    setNoteBody('');
    setLinkTitle('');
    setLinkUrl('');
    setLinkNote('');
    setTaskTitle('');
  }

  function close() {
    if (busy) return;
    setOpen(false);
    reset();
  }

  async function save() {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      if (kind === 'idea') {
        if (ideaName.trim().length < 2) throw new Error('Give the idea a name.');
        await api('/api/ideas', {
          body: { name: ideaName.trim(), description: ideaDesc.trim() || undefined, source: 'manual' },
        });
        success('Idea saved', 'The Brain indexed it. Open it to analyze or add to a project.');
      } else if (kind === 'note') {
        if (noteTitle.trim().length < 2) throw new Error('Give the note a title.');
        if (noteBody.trim().length < 3) throw new Error('Write the note first.');
        await api('/api/memories', { body: { category: noteCategory, title: noteTitle.trim(), content: noteBody.trim() } });
        success('Note saved', 'It is now part of workspace memory.');
      } else if (kind === 'task') {
        if (!projectId) throw new Error('Create a project first, then add tasks to it.');
        if (!taskTitle.trim()) throw new Error('Write the task title.');
        await api('/api/tasks', { body: { project_id: projectId, title: taskTitle.trim(), priority: taskPriority } });
        success('Task added', 'It is on the project board now.');
      } else {
        const url = linkUrl.trim();
        if (!/^https?:\/\/\S+\.\S+/i.test(url)) throw new Error('Enter a full link that starts with http:// or https://');
        const title = linkTitle.trim() || url.replace(/^https?:\/\//, '').slice(0, 120);
        const content = linkNote.trim() ? `${url}\n\n${linkNote.trim()}` : url;
        await api('/api/memories', { body: { category: 'research', title, content } });
        success('Link saved', 'It is saved as a research note the Brain can cite.');
      }
      setOpen(false);
      reset();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Quick capture"
        title="Quick capture"
        className="fixed right-4 z-[55] inline-flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-gradient-to-b from-azure-400 to-azure-600 text-white shadow-[0_14px_36px_-10px_rgba(59,139,255,0.85)] transition hover:brightness-110 active:scale-95 lg:right-6"
        style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
      >
        <Plus size={24} />
      </button>

      <Modal
        open={open}
        onClose={close}
        title="Quick capture"
        description="Save something in one step. The Brain indexes every idea, note and link."
        icon={Plus}
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} onClick={save}>
              Save {kind}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-white/[0.07] bg-black/25 p-1">
            {KINDS.map((k) => {
              const Icon = k.icon;
              const active = kind === k.key;
              return (
                <button
                  key={k.key}
                  type="button"
                  onClick={() => {
                    setKind(k.key);
                    setError(null);
                  }}
                  className={clsx(
                    'inline-flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11.5px] font-medium transition sm:flex-row sm:gap-1.5',
                    active ? 'border border-azure-400/40 bg-azure-500/15 text-azure-100' : 'text-mist-400 hover:bg-white/[0.05] hover:text-mist-100'
                  )}
                >
                  <Icon size={14} />
                  {k.label}
                </button>
              );
            })}
          </div>

          {error ? <InfoNote tone="red">{error}</InfoNote> : null}

          {kind === 'idea' ? (
            <>
              <Field label="Idea name" htmlFor="qc-idea-name">
                <Input id="qc-idea-name" value={ideaName} onChange={(e) => setIdeaName(e.target.value)} placeholder="e.g. Tools for independent dentists" maxLength={160} autoFocus />
              </Field>
              <Field label="Description" htmlFor="qc-idea-desc" hint="Optional. What is the idea, and who is it for?">
                <Textarea id="qc-idea-desc" value={ideaDesc} onChange={(e) => setIdeaDesc(e.target.value)} placeholder="Short description…" maxLength={20000} />
              </Field>
            </>
          ) : null}

          {kind === 'note' ? (
            <>
              <Field label="Title" htmlFor="qc-note-title">
                <Input id="qc-note-title" value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Short title" maxLength={160} autoFocus />
              </Field>
              <Field label="Note" htmlFor="qc-note-body">
                <Textarea id="qc-note-body" value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder="What should the Brain remember?" maxLength={20000} />
              </Field>
              <Field label="Category" htmlFor="qc-note-cat">
                <Select id="qc-note-cat" value={noteCategory} onChange={(e) => setNoteCategory(e.target.value as MemoryCategory)}>
                  {MEMORY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {MEMORY_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          ) : null}

          {kind === 'task' ? (
            <>
              {projects.length === 0 ? (
                <InfoNote tone="amber">
                  Tasks belong to a project. Create a project first, then capture tasks here.
                </InfoNote>
              ) : (
                <Field label="Project" htmlFor="qc-task-project">
                  <Select id="qc-task-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <Field label="Task" htmlFor="qc-task-title">
                <Input id="qc-task-title" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="What needs to be done?" maxLength={200} autoFocus />
              </Field>
              <Field label="Priority" htmlFor="qc-task-priority">
                <Select id="qc-task-priority" value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as 'low' | 'medium' | 'high' | 'urgent')}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </Field>
            </>
          ) : null}

          {kind === 'link' ? (
            <>
              <Field label="Link" htmlFor="qc-link-url">
                <Input id="qc-link-url" type="url" inputMode="url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" maxLength={2000} autoFocus />
              </Field>
              <Field label="Title" htmlFor="qc-link-title" hint="Optional. We use the link text if you leave it empty.">
                <Input id="qc-link-title" value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} placeholder="What is this link about?" maxLength={160} />
              </Field>
              <Field label="Why it matters" htmlFor="qc-link-note">
                <Textarea id="qc-link-note" value={linkNote} onChange={(e) => setLinkNote(e.target.value)} placeholder="Optional note…" maxLength={4000} />
              </Field>
            </>
          ) : null}

          <p className="text-[11.5px] leading-relaxed text-mist-500">{KINDS.find((k) => k.key === kind)?.hint}</p>
        </div>
      </Modal>
    </>
  );
}

