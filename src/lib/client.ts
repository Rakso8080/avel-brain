'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiClientError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function api<T = any>(
  path: string,
  opts: { method?: string; body?: unknown; formData?: FormData; signal?: AbortSignal } = {}
): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined || opts.formData ? 'POST' : 'GET');
  const headers: Record<string, string> = {};
  const init: RequestInit = { method, headers, credentials: 'same-origin', signal: opts.signal };
  if (opts.formData) init.body = opts.formData;
  else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiClientError(0, 'Cannot reach the AVEL BRAIN server. Check that it is running and try again.', 'network_error');
  }
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined' && !path.startsWith('/api/auth/')) {
      // Session expired: let the shell redirect.
      window.dispatchEvent(new CustomEvent('avel:unauthorized'));
    }
    throw new ApiClientError(res.status, data?.error || `The request failed (HTTP ${res.status}).`, data?.code, data?.details);
  }
  return data as T;
}

export interface UseApiResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorObj: ApiClientError | null;
  refresh: () => void;
  setData: (updater: T | ((prev: T | null) => T | null)) => void;
}

/** Small data-fetching hook with loading/error state and manual refresh. */
export function useApi<T = any>(path: string | null): UseApiResult<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const [error, setError] = useState<string | null>(null);
  const [errorObj, setErrorObj] = useState<ApiClientError | null>(null);
  const [tick, setTick] = useState(0);
  const pathRef = useRef(path);
  pathRef.current = path;

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    let alive = true;
    setLoading(true);
    api<T>(path, { signal: ctrl.signal })
      .then((res) => {
        if (!alive) return;
        setDataState(res);
        setError(null);
        setErrorObj(null);
      })
      .catch((err) => {
        if (!alive || (err as Error)?.name === 'AbortError') return;
        const e = err instanceof ApiClientError ? err : new ApiClientError(0, (err as Error)?.message || 'Request failed');
        setError(e.message);
        setErrorObj(e);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [path, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((updater: T | ((prev: T | null) => T | null)) => {
    setDataState((prev) => (typeof updater === 'function' ? (updater as (p: T | null) => T | null)(prev) : updater));
  }, []);

  return { data, loading, error, errorObj, refresh, setData };
}

export function useInterval(callback: () => void, ms: number | null): void {
  const saved = useRef(callback);
  saved.current = callback;
  useEffect(() => {
    if (ms == null) return;
    const id = setInterval(() => saved.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.details && typeof err.details === 'object') {
      const first = Object.values(err.details as Record<string, string>)[0];
      if (first) return `${err.message} ${first}`;
    }
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}

// ─────────────────────────── Formatting helpers ───────────────────────────

export function formatNumber(n: number | null | undefined, compact = false): string {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return '—';
  try {
    return new Intl.NumberFormat(undefined, compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}).format(v);
  } catch {
    return String(v);
  }
}

export function formatMoney(n: number | null | undefined, currency = 'USD', compact = false): string {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : 'USD',
      notation: compact ? 'compact' : 'standard',
      maximumFractionDigits: compact ? 1 : Math.abs(v) >= 1000 ? 0 : 2,
      minimumFractionDigits: 0,
    }).format(v);
  } catch {
    return `${currency} ${formatNumber(v)}`;
  }
}

export function formatPercent(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return `${Number(n).toFixed(digits)}%`;
}

export function formatDate(iso: string | null | undefined, opts: { timeZone?: string; withTime?: boolean; short?: boolean } = {}): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    if (opts.short) {
      return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: opts.timeZone || undefined }).format(d);
    }
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...(opts.withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
      timeZone: opts.timeZone || undefined,
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return '—';
  const diff = Date.now() - d;
  const abs = Math.abs(diff);
  const sec = Math.round(abs / 1000);
  if (sec < 45) return diff >= 0 ? 'just now' : 'in a moment';
  const min = Math.round(sec / 60);
  if (min < 60) return diff >= 0 ? `${min}m ago` : `in ${min}m`;
  const hr = Math.round(min / 60);
  if (hr < 24) return diff >= 0 ? `${hr}h ago` : `in ${hr}h`;
  const day = Math.round(hr / 24);
  if (day < 30) return diff >= 0 ? `${day}d ago` : `in ${day}d`;
  return formatDate(iso);
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function truncate(text: string | null | undefined, max = 120): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

export function statusColor(status: string): string {
  switch (status) {
    case 'active':
    case 'completed':
    case 'connected':
    case 'ready':
    case 'validated':
    case 'building':
    case 'saved':
    case 'done':
      return 'text-emerald-300 bg-emerald-400/10 border-emerald-400/25';
    case 'running':
    case 'in_progress':
    case 'queued':
    case 'exploring':
    case 'processing':
      return 'text-sky-300 bg-sky-400/10 border-sky-400/25';
    case 'waiting_approval':
    case 'pending':
    case 'untested':
    case 'paused':
    case 'parked':
    case 'blocked':
    case 'seed':
    case 'new':
      return 'text-amber-300 bg-amber-400/10 border-amber-400/25';
    case 'failed':
    case 'error':
    case 'stopped':
    case 'cancelled':
    case 'weak':
    case 'dismissed':
      return 'text-rose-300 bg-rose-400/10 border-rose-400/25';
    default:
      return 'text-mist-300 bg-white/5 border-white/10';
  }
}

export function statusLabel(status: string): string {
  return status
    .split('_')
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');
}
