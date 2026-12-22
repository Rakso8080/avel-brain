'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ListTodo, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/client';
import { PRIORITIES, TASK_STATUSES, TASK_STATUS_LABELS, type Priority, type TaskStatus } from '@/lib/types';
import { Button, Field, InfoNote, Input, Modal, Select, Textarea, useToast } from '@/components/ui';

export interface TaskLike {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  priority: string;
  assignee_id: string | null;
  due_date: string | null;
  project_id: string;
  project_name?: string;
  assignee_name?: string | null;
}

interface Props {
  open: boolean;
  task: TaskLike | null;
  projects: { id: string; name: string }[];
  members: { user_id: string; name: string }[];
  defaultProjectId?: string;
  canWrite: boolean;
  onClose: () => void;
  onSaved: (task: any) => void;
  onDeleted?: (id: string) => void;
}

export function TaskModal({ open, task, projects, members, defaultProjectId, canWrite, onClose, onSaved, onDeleted }: Props) {
  const { success, error: toastError } = useToast();
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<Priority>('medium');
  const [assignee, setAssignee] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (task) {
      setProjectId(task.project_id);
      setTitle(task.title);
      setDescription(task.description || '');
      setStatus((task.status as TaskStatus) || 'todo');
      setPriority((task.priority as Priority) || 'medium');
      setAssignee(task.assignee_id || '');
      setDueDate(task.due_date || '');
    } else {
      setProjectId(defaultProjectId || projects[0]?.id || '');
      setTitle('');
      setDescription('');
      setStatus('todo');
      setPriority('medium');
      setAssignee('');
      setDueDate('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task?.id]);

  async function save() {
    if (busy) return;
    setError(null);
    if (title.trim().length < 1) return setError('Give the task a title.');
    if (!task && !projectId) return setError('Choose a project for this task.');
    setBusy(true);
    try {
      if (task) {
        const res = await api<any>(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          body: {
            title: title.trim(),
            description,
            status,
            priority,
            assignee_id: assignee || null,
            due_date: dueDate || null,
          },
        });
        success('Task updated');
        onSaved(res.task);
      } else {
        const res = await api<any>('/api/tasks', {
          body: {
            project_id: projectId,
            title: title.trim(),
            description,
            status,
            priority,
            assignee_id: assignee || null,
            due_date: dueDate || null,
          },
        });
        success('Task created');
        onSaved(res.task);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!task || busy) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    try {
      await api(`/api/tasks/${task.id}`, { method: 'DELETE' });
      success('Task deleted');
      onDeleted?.(task.id);
      onClose();
    } catch (err) {
      toastError('Could not delete task', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? 'Edit task' : 'New task'}
      description={task ? `In ${task.project_name || 'project'}` : 'Add a concrete next step to a project.'}
      icon={ListTodo}
      footer={
        <>
          {task && canWrite && onDeleted ? (
            <Button variant={confirmDelete ? 'danger' : 'ghost'} size="sm" icon={Trash2} loading={busy && confirmDelete} onClick={remove} className={confirmDelete ? 'sm:mr-auto' : 'text-rose-300 sm:mr-auto'}>
              {confirmDelete ? 'Confirm delete' : 'Delete'}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {canWrite ? (
            <Button variant="primary" icon={CheckCircle2} loading={busy} onClick={save}>
              {task ? 'Save task' : 'Create task'}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        {!task ? (
          <Field label="Project">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {projects.length === 0 ? <option value="">No projects yet</option> : null}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Interview five potential customers" maxLength={200} autoFocus disabled={!canWrite} />
        </Field>
        <Field label="Description (optional)">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="What exactly needs to be done?" maxLength={8000} disabled={!canWrite} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)} disabled={!canWrite}>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {TASK_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} disabled={!canWrite}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Assignee">
            <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} disabled={!canWrite}>
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Due date">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} disabled={!canWrite} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
