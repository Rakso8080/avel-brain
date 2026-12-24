'use client';

import { useRef, useState } from 'react';
import { AlertTriangle, Download, RefreshCw, Upload } from 'lucide-react';
import { api, errorMessage } from '@/lib/client';
import { Button, Card, Field, InfoNote, Select, useToast } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';

/** Workspace data tools: scheduled reports, retention, backup/restore, CSV import/export, error log. */
export function DataTools({ canManage, isAdmin }: { canManage: boolean; isAdmin: boolean }) {
  const { me, refresh } = useAuth();
  const { success, error: toastError } = useToast();
  const wsSettings = ((me.workspace as any).settings ?? {}) as Record<string, any>;
  const [scheduleReports, setScheduleReports] = useState(wsSettings.schedule_reports !== false);
  const [weeklyDigest, setWeeklyDigest] = useState(wsSettings.weekly_digest_email !== false);
  const [backupEnabled, setBackupEnabled] = useState(wsSettings.backup_enabled !== false);
  const [retention, setRetention] = useState(String(wsSettings.retention_days ?? ''));
  const [serverBackups, setServerBackups] = useState<any[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [errorLog, setErrorLog] = useState<any[] | null>(null);
  const ideasInput = useRef<HTMLInputElement>(null);
  const memoriesInput = useRef<HTMLInputElement>(null);
  const restoreInput = useRef<HTMLInputElement>(null);

  async function saveAutomation() {
    if (busy) return;
    setBusy('settings');
    try {
      await api('/api/workspace', {
        method: 'PATCH',
        body: {
          schedule_reports: scheduleReports,
          weekly_digest_email: weeklyDigest,
          backup_enabled: backupEnabled,
          retention_days: retention === '' ? null : Number(retention),
        },
      });
      await refresh();
      success('Data settings saved', 'Scheduled reports and retention now follow these settings.');
    } catch (err) {
      toastError('Could not save data settings', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function importCsv(kind: 'ideas' | 'memories', file: File | undefined) {
    if (!file || busy) return;
    setBusy(kind);
    setImportErrors([]);
    try {
      const text = await file.text();
      const res = await api<{ imported: number; skipped: number; errors: string[] }>('/api/import', { body: { kind, csv: text } });
      if (res.imported > 0) success('Import finished', `${res.imported} ${kind} imported${res.skipped ? `, ${res.skipped} skipped` : ''}.`);
      else toastError('Nothing was imported', 'Check the CSV headers and rows.');
      setImportErrors(res.errors || []);
    } catch (err) {
      toastError('Import failed', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function restoreBackup(file: File | undefined) {
    if (!file || busy) return;
    if (!window.confirm('Restore replaces ideas, projects, tasks, milestones, memories, comments and decisions in this workspace with the rows from this file. Continue?')) return;
    setBusy('restore');
    try {
      const data = JSON.parse(await file.text());
      const res = await api<{ restored: number }>('/api/backup', { body: { confirm: 'RESTORE', data } });
      success('Backup restored', `${res.restored} rows restored. Reloading…`);
      window.setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      toastError('Restore failed', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function loadBackups() {
    if (busy) return;
    setBusy('backup-list');
    try {
      const res = await api<{ backups: any[] }>('/api/backups');
      setServerBackups(res.backups || []);
    } catch (err) {
      toastError('Could not load server backups', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function runBackup() {
    if (busy) return;
    setBusy('backup-run');
    try {
      const res = await api<{ backup: { file: string; bytes: number; rows: number }; backups: any[] }>('/api/backups', { method: 'POST' });
      setServerBackups(res.backups || []);
      success('Server backup saved', `${res.backup.file} · ${res.backup.rows} rows · ${Math.max(1, Math.round(res.backup.bytes / 1024))} KB`);
    } catch (err) {
      toastError('Backup failed', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function loadErrors() {
    if (busy) return;
    setBusy('errors');
    try {
      const res = await api<{ errors: any[] }>('/api/errors');
      setErrorLog(res.errors || []);
    } catch (err) {
      toastError('Could not load errors', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Card className="rounded-2xl">
        <h2 className="font-display text-[15px] font-semibold text-mist-50">Scheduled reports and data retention</h2>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-mist-400">
          The Brain writes a daily briefing, a weekly idea review and a monthly business summary by itself when an AI provider is connected. Retention deletes old activity signals and error records automatically.
        </p>
        <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
          <label className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-azure-500"
              checked={scheduleReports}
              disabled={!canManage || busy !== null}
              onChange={(e) => setScheduleReports(e.target.checked)}
            />
            <span>
              <span className="block text-[12.5px] font-medium text-mist-100">Run scheduled reports</span>
              <span className="mt-0.5 block text-[11.5px] leading-relaxed text-mist-500">Daily, weekly and monthly reports generate without a click.</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-azure-500"
              checked={weeklyDigest}
              disabled={!canManage || busy !== null}
              onChange={(e) => setWeeklyDigest(e.target.checked)}
            />
            <span>
              <span className="block text-[12.5px] font-medium text-mist-100">Email the weekly digest</span>
              <span className="mt-0.5 block text-[11.5px] leading-relaxed text-mist-500">When SMTP is set up, owners get the weekly idea review by email.</span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-azure-500"
              checked={backupEnabled}
              disabled={!canManage || busy !== null}
              onChange={(e) => setBackupEnabled(e.target.checked)}
            />
            <span>
              <span className="block text-[12.5px] font-medium text-mist-100">Automatic server backups</span>
              <span className="mt-0.5 block text-[11.5px] leading-relaxed text-mist-500">One gzip JSON snapshot per day in DATA_DIR/backups. The newest 14 are kept.</span>
            </span>
          </label>
          <Field label="Data retention" hint="Applies to neural activity and error logs.">
            <Select value={retention} onChange={(e) => setRetention(e.target.value)} disabled={!canManage || busy !== null}>
              <option value="">Use default (3 days for activity)</option>
              <option value="30">Delete logs older than 30 days</option>
              <option value="90">Delete logs older than 90 days</option>
              <option value="365">Delete logs older than 365 days</option>
              <option value="3650">Keep logs for 10 years</option>
            </Select>
          </Field>
        </div>
        {canManage ? (
          <div className="mt-3.5">
            <Button variant="primary" size="sm" loading={busy === 'settings'} onClick={saveAutomation}>
              Save data settings
            </Button>
          </div>
        ) : (
          <p className="mt-3 text-[11.5px] text-mist-500">Only owners and administrators can change these settings.</p>
        )}
      </Card>

      <Card className="rounded-2xl">
        <h2 className="font-display text-[15px] font-semibold text-mist-50">Backup, restore and CSV</h2>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-mist-400">
          Download a JSON backup of ideas, projects, tasks, milestones, memories, comments and decisions. Restore replaces those items in this workspace with the backup rows. CSV export covers ideas, projects, tasks, memories and the audit log; CSV import accepts ideas or memories.
        </p>
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {isAdmin ? (
            <a href="/api/backup" className="btn btn-secondary btn-sm" download>
              <Download size={14} /> Download backup (JSON)
            </a>
          ) : null}
          {isAdmin ? (
            <>
              <input ref={restoreInput} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void restoreBackup(e.target.files?.[0]); e.target.value = ''; }} />
              <Button variant="secondary" size="sm" icon={Upload} loading={busy === 'restore'} disabled={!isAdmin} onClick={() => restoreInput.current?.click()}>
                Restore from backup
              </Button>
            </>
          ) : null}
          <a href="/api/export?type=ideas" className="btn btn-secondary btn-sm" download>
            <Download size={14} /> Ideas CSV
          </a>
          <a href="/api/export?type=projects" className="btn btn-secondary btn-sm" download>
            <Download size={14} /> Projects CSV
          </a>
          <a href="/api/export?type=tasks" className="btn btn-secondary btn-sm" download>
            <Download size={14} /> Tasks CSV
          </a>
          {isAdmin ? (
            <a href="/api/export?type=activity" className="btn btn-secondary btn-sm" download>
              <Download size={14} /> Audit log CSV
            </a>
          ) : null}
        </div>
        {isAdmin ? (
          <div className="mt-3 border-t border-white/[0.06] pt-3">
            <p className="text-[12px] font-medium text-mist-200">Server backups (saved on this installation)</p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-mist-500">
              The background worker saves one snapshot per day when automatic backups are on. Snapshots hold workspace rows, not uploaded files. Copy DATA_DIR/backups to your own storage for off-server copies.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" icon={RefreshCw} loading={busy === 'backup-run'} disabled={busy !== null && busy !== 'backup-run'} onClick={runBackup}>
                Run server backup now
              </Button>
              <Button variant="ghost" size="sm" loading={busy === 'backup-list'} onClick={loadBackups}>
                Load server backups
              </Button>
              {wsSettings.last_backup_at ? (
                <span className="text-[11.5px] text-mist-500">Last: {new Date(String(wsSettings.last_backup_at)).toLocaleString()}</span>
              ) : null}
            </div>
            {serverBackups ? (
              serverBackups.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-mist-500">No server backups yet.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {serverBackups.slice(0, 8).map((b) => (
                    <li key={b.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-3 py-2 text-[11.5px] text-mist-300">
                      <span className="min-w-0 truncate font-mono text-mist-200">{b.name}</span>
                      <span className="shrink-0 text-mist-500">{Math.max(1, Math.round(Number(b.size) / 1024))} KB · {new Date(b.modified_at).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
          <input ref={ideasInput} type="file" accept="text/csv,.csv" className="hidden" onChange={(e) => { void importCsv('ideas', e.target.files?.[0]); e.target.value = ''; }} />
          <Button variant="secondary" size="sm" icon={Upload} loading={busy === 'ideas'} onClick={() => ideasInput.current?.click()}>
            Import ideas CSV
          </Button>
          <input ref={memoriesInput} type="file" accept="text/csv,.csv" className="hidden" onChange={(e) => { void importCsv('memories', e.target.files?.[0]); e.target.value = ''; }} />
          <Button variant="secondary" size="sm" icon={Upload} loading={busy === 'memories'} onClick={() => memoriesInput.current?.click()}>
            Import memories CSV
          </Button>
          <span className="text-[11.5px] text-mist-500">Ideas CSV headers: name, description, category, status, visibility, problem, solution.</span>
        </div>
        {importErrors.length ? (
          <div className="mt-3">
            <InfoNote tone="amber" icon={AlertTriangle}>
              <span className="block font-medium">Some rows were skipped</span>
              <span className="mt-1 block whitespace-pre-line text-[11.5px]">{importErrors.join('\n')}</span>
            </InfoNote>
          </div>
        ) : null}
      </Card>

      {isAdmin ? (
        <Card className="rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[15px] font-semibold text-mist-50">Application errors</h2>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-mist-400">Browser, 3D scene and server errors from this workspace, newest first.</p>
            </div>
            <Button variant="secondary" size="sm" icon={RefreshCw} loading={busy === 'errors'} onClick={loadErrors}>
              Load errors
            </Button>
          </div>
          {errorLog ? (
            errorLog.length === 0 ? (
              <p className="mt-3 text-[12px] text-mist-500">No errors recorded.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {errorLog.slice(0, 25).map((e) => (
                  <li key={e.id} className="rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-mist-500">
                      <span className="rounded-full border border-white/10 px-1.5 py-px uppercase">{e.source}</span>
                      <span>{new Date(e.created_at).toLocaleString()}</span>
                      {e.user_name ? <span>· {e.user_name}</span> : null}
                      {e.url ? <span className="font-mono">· {e.url}</span> : null}
                    </div>
                    <p className="mt-1 break-words text-[12.5px] text-rose-200">{e.message}</p>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <p className="mt-3 text-[12px] text-mist-500">Load the log to see recent errors.</p>
          )}
        </Card>
      ) : null}
    </>
  );
}
