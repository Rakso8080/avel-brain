'use client';

import type { ComponentType, ReactNode } from 'react';
import clsx from 'clsx';
import { X } from 'lucide-react';

export interface CosmosPanelAction {
  key: string;
  label: string;
  icon?: ComponentType<{ size?: number | string; className?: string }>;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  title?: string;
  busy?: boolean;
}

export interface CosmosPanelNotice {
  tone: 'ok' | 'error';
  text: string;
}

/**
 * Side action panel shown inside a 3D scene frame when one object is selected.
 * It carries the real actions for that object (run, stop, open, approve, ...)
 * so every scene is also a place to work.
 */
export function CosmosActionPanel({
  eyebrow,
  title,
  subtitle,
  accent = '#7fd0ff',
  onClose,
  actions = [],
  notice = null,
  children,
  className,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  accent?: string;
  onClose: () => void;
  actions?: CosmosPanelAction[];
  notice?: CosmosPanelNotice | null;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <aside
      aria-label={`${eyebrow}: ${title}`}
      className={clsx(
        'absolute right-3 top-14 z-30 flex max-h-[calc(100%-6.5rem)] w-[286px] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border border-white/10 bg-[#040a14]/92 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md',
        className
      )}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-2 border-b border-white/[0.07] px-3.5 py-3">
        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: accent, boxShadow: `0 0 8px ${accent}` }} />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[8.5px] font-medium uppercase tracking-[0.2em] text-mist-500">{eyebrow}</p>
          <p className="mt-1 line-clamp-2 font-display text-[14px] font-semibold leading-snug text-mist-50">{title}</p>
          {subtitle ? <p className="mt-0.5 truncate text-[11px] text-mist-400">{subtitle}</p> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close action panel"
          className="rounded-md p-1 text-mist-500 transition hover:bg-white/8 hover:text-mist-100"
        >
          <X size={13} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
        {children}
        {notice ? (
          <p
            role="status"
            className={clsx(
              'mt-2.5 rounded-lg border px-2.5 py-1.5 text-[11px] leading-relaxed',
              notice.tone === 'error' ? 'border-rose-400/25 bg-rose-400/10 text-rose-200' : 'border-cyan-300/25 bg-cyan-400/10 text-cyan-100'
            )}
          >
            {notice.text}
          </p>
        ) : null}
        {actions.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {actions.map((a) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.key}
                  type="button"
                  onClick={a.onClick}
                  disabled={a.disabled || a.busy}
                  title={a.title}
                  className={clsx(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition disabled:cursor-not-allowed disabled:opacity-45',
                    a.variant === 'primary'
                      ? 'border-azure-400/45 bg-azure-500/25 text-mist-50 hover:bg-azure-500/35'
                      : a.variant === 'danger'
                        ? 'border-rose-400/35 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                        : 'border-white/[0.1] bg-white/[0.04] text-mist-200 hover:border-white/25 hover:text-mist-50'
                  )}
                >
                  {Icon ? <Icon size={12} /> : null}
                  {a.busy ? 'Working…' : a.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
