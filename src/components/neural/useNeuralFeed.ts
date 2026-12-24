'use client';

import { useEffect, useState } from 'react';
import { derivePhase, regionForAgent, type NeuralEvent, type NeuralOp, type NeuralPhase } from '@/lib/neural';

export interface NeuralSnapshotPayload {
  cursor: number;
  server_time: string;
  halted: boolean;
  recent: NeuralEvent[];
  active_ops?: NeuralEvent[];
  active_runs: { id: string; task: string; status: string; trigger: string | null; created_at: string; started_at: string | null; agent_name: string | null; agent_key: string | null }[];
  pending_approvals: { id: string; action: string; summary: string; created_at: string }[];
}

export interface NeuralFeed {
  connected: boolean;
  loading: boolean;
  error: string | null;
  phase: NeuralPhase;
  ops: NeuralOp[];
  recent: NeuralEvent[];
  halted: boolean;
  cursor: number;
}

function parseTime(value: string | null | undefined, fallback: number): number {
  const t = value ? Date.parse(value) : NaN;
  return Number.isFinite(t) ? t : fallback;
}

function buildOpsFromSnapshot(s: NeuralSnapshotPayload, now: number): Map<string, NeuralOp> {
  const map = new Map<string, NeuralOp>();
  for (const run of s.active_runs ?? []) {
    const region = regionForAgent(run.agent_key);
    const waiting = run.status === 'waiting_approval';
    const name = run.agent_name ?? 'Agent';
    map.set(`agent:${run.id}`, {
      key: `agent:${run.id}`,
      region,
      tone: waiting ? 'approval' : 'execution',
      status: waiting ? 'waiting' : 'active',
      label: run.status === 'queued' ? `Queued: ${name}` : waiting ? `${name} waits for approval` : `${name} is working`,
      detail: (run.task ?? '').replace(/\s+/g, ' ').slice(0, 120) || null,
      agentKey: run.agent_key ?? null,
      agentName: run.agent_name ?? null,
      startedAt: parseTime(run.started_at ?? run.created_at, now),
      updatedAt: now,
    });
  }
  for (const a of s.pending_approvals ?? []) {
    map.set(`approval:${a.id}`, {
      key: `approval:${a.id}`,
      region: 'execution',
      tone: 'approval',
      status: 'waiting',
      label: `Approval needed: ${a.summary}`,
      detail: 'Waiting for your decision',
      agentKey: null,
      agentName: null,
      startedAt: parseTime(a.created_at, now),
      updatedAt: now,
    });
  }
  // In-flight feed operations (chat reasoning, tools, documents, research) survive reconnects.
  for (const ev of s.active_ops ?? []) {
    if (!ev.op_key) continue;
    const waiting = ev.status === 'waiting' || ev.tone === 'approval';
    map.set(ev.op_key, {
      key: ev.op_key,
      region: ev.region,
      tone: waiting ? 'approval' : ev.tone,
      status: waiting ? 'waiting' : 'active',
      label: ev.label,
      detail: ev.detail,
      agentKey: ev.agent_key,
      agentName: ev.actor_name,
      startedAt: parseTime(ev.created_at, now),
      updatedAt: now,
    });
  }
  return map;
}

/**
 * Connects to /api/brain/stream and rebuilds live neural state from real backend events.
 * Reconnects with the last seen id so no event is lost or duplicated. Pauses while the tab is hidden.
 */
export function useNeuralFeed(): NeuralFeed {
  const [feed, setFeed] = useState<NeuralFeed>({ connected: false, loading: true, error: null, phase: 'idle', ops: [], recent: [], halted: false, cursor: 0 });

  useEffect(() => {
    let disposed = false;
    let abort: AbortController | null = null;
    let retryTimer: number | null = null;
    let cursor: number | null = null;
    let halted = false;
    let ops = new Map<string, NeuralOp>();
    let recent: NeuralEvent[] = [];
    const seen = new Set<number>();

    const publish = (extra: Partial<NeuralFeed> = {}) => {
      if (disposed) return;
      const now = Date.now();
      for (const [key, op] of ops) {
        if (now - op.updatedAt > 30 * 60_000) ops.delete(key);
      }
      const list = [...ops.values()].sort((a, b) => a.startedAt - b.startedAt);
      const newest = recent[0] ?? null;
      setFeed({
        connected: extra.connected ?? false,
        loading: false,
        error: extra.error ?? null,
        phase: derivePhase(list, newest, halted, now),
        ops: list,
        recent: recent.slice(0, 16),
        halted,
        cursor: cursor ?? 0,
        ...extra,
      });
    };

    const applySnapshot = (s: NeuralSnapshotPayload) => {
      const now = Date.now();
      cursor = typeof s.cursor === 'number' && Number.isFinite(s.cursor) ? s.cursor : 0;
      halted = !!s.halted;
      ops = buildOpsFromSnapshot(s, now);
      recent = [...(s.recent ?? [])].sort((a, b) => b.id - a.id);
      for (const e of recent) seen.add(e.id);
    };

    const applyEvent = (ev: NeuralEvent) => {
      if (!ev || typeof ev.id !== 'number' || seen.has(ev.id)) return;
      seen.add(ev.id);
      if (seen.size > 600) {
        const ids = [...seen].sort((a, b) => a - b);
        for (let i = 0; i < ids.length - 400; i++) seen.delete(ids[i]);
      }
      cursor = Math.max(cursor ?? 0, ev.id);
      recent = [ev, ...recent].slice(0, 20);
      const now = Date.now();
      const created = parseTime(ev.created_at, now);
      if (ev.kind === 'system.halted' || ev.kind === 'system.resumed') {
        // The emergency stop cancels queued runs and auto-closes approvals; nothing from before is still active.
        halted = ev.kind === 'system.halted';
        ops.clear();
      }
      const opKey = ev.op_key;
      if (ev.status === 'started' || ev.status === 'progress' || ev.status === 'waiting') {
        if (opKey) {
          const existing = ops.get(opKey);
          const waiting = ev.status === 'waiting' || ev.tone === 'approval';
          if (!existing && ev.status === 'progress') {
            // Progress updates an op that already started; it never opens a new one.
          } else if (!existing) {
            ops.set(opKey, {
              key: opKey,
              region: ev.region,
              tone: waiting ? 'approval' : ev.tone,
              status: waiting ? 'waiting' : 'active',
              label: ev.label,
              detail: ev.detail,
              agentKey: ev.agent_key,
              agentName: ev.actor_name,
              startedAt: created,
              updatedAt: now,
            });
          } else {
            ops.set(opKey, {
              ...existing,
              label: ev.label || existing.label,
              detail: ev.detail ?? existing.detail,
              tone: waiting ? 'approval' : ev.tone,
              status: waiting ? 'waiting' : 'active',
              agentKey: ev.agent_key ?? existing.agentKey,
              agentName: ev.actor_name ?? existing.agentName,
              updatedAt: now,
            });
          }
        }
      } else if (opKey) {
        ops.delete(opKey);
      }
      // A failed agent run also closes any tool ops that belong to it.
      if (ev.status === 'failed' && ev.kind === 'agent.failed') {
        for (const [key, op] of ops) {
          if (key.startsWith('agent:') && op.agentKey === ev.agent_key && op.region === ev.region) ops.delete(key);
        }
      }
      publish({ connected: true });
    };

    const scheduleRetry = () => {
      if (disposed || retryTimer !== null) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (!disposed && !document.hidden && !abort) void connect();
      }, 1800);
    };

    const connect = async () => {
      if (disposed || document.hidden || abort) return;
      const ctrl = new AbortController();
      abort = ctrl;
      try {
        const qs = cursor !== null ? `?after=${cursor}` : '';
        const res = await fetch(`/api/brain/stream${qs}`, {
          credentials: 'same-origin',
          headers: { Accept: 'text/event-stream' },
          cache: 'no-store',
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body || !(res.headers.get('content-type') || '').includes('text/event-stream')) {
          throw new Error(res.status === 401 ? 'Session required' : 'Stream unavailable');
        }
        if (disposed) return;
        publish({ connected: true, error: null });
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!disposed && !ctrl.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let idx: number;
          while ((idx = buffer.indexOf('\n\n')) !== -1) {
            const block = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            if (!block.trim() || block.startsWith(':')) continue;
            let event = 'message';
            const dataLines: string[] = [];
            for (const raw of block.split('\n')) {
              const line = raw.replace(/\r$/, '');
              if (line.startsWith('event:')) event = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            }
            if (!dataLines.length) continue;
            let data: any;
            try {
              data = JSON.parse(dataLines.join('\n'));
            } catch {
              continue;
            }
            if (event === 'snapshot') {
              applySnapshot(data as NeuralSnapshotPayload);
              publish({ connected: true, error: null });
            } else if (event === 'neural') {
              applyEvent(data as NeuralEvent);
            }
          }
        }
        if (!disposed && !ctrl.signal.aborted) throw new Error('Stream ended');
      } catch (err) {
        if (disposed || ctrl.signal.aborted) return;
        const message = err instanceof Error ? err.message.slice(0, 80) : 'Stream unavailable';
        abort = null;
        publish({ connected: false, error: message });
        scheduleRetry();
      } finally {
        if (abort === ctrl) abort = null;
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (retryTimer !== null) {
          window.clearTimeout(retryTimer);
          retryTimer = null;
        }
        const c = abort;
        abort = null;
        c?.abort();
        publish({ connected: false });
      } else if (!abort) {
        void connect();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    const tick = window.setInterval(() => publish({ connected: !!abort && !document.hidden }), 5000);
    void connect();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(tick);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      const c = abort;
      abort = null;
      c?.abort();
    };
  }, []);

  return feed;
}
