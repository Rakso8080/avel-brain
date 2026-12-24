'use client';

import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertTriangle, Check, Info, Loader2, X, XCircle, type LucideIcon } from 'lucide-react';
import clsx from 'clsx';

// ───────────────────────────── Toasts ─────────────────────────────

type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}

interface ToastApi {
  toast: (kind: ToastKind, title: string, message?: string) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(1);

  const dismiss = useCallback((id: number) => setItems((prev) => prev.filter((t) => t.id !== id)), []);

  const toast = useCallback(
    (kind: ToastKind, title: string, message?: string) => {
      const id = counter.current++;
      setItems((prev) => [...prev.slice(-3), { id, kind, title, message }]);
      if (typeof window !== 'undefined') window.setTimeout(() => dismiss(id), kind === 'error' ? 8000 : 4500);
    },
    [dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      toast,
      success: (t, m) => toast('success', t, m),
      error: (t, m) => toast('error', t, m),
      info: (t, m) => toast('info', t, m),
    }),
    [toast]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div aria-live="polite" className="toast-wrap pointer-events-none fixed inset-x-0 z-[200] flex flex-col items-center gap-2 px-4 sm:bottom-auto sm:right-5 sm:top-5 sm:items-end sm:px-0">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="glass-strong pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl px-4 py-3"
            >
              <span
                className={clsx(
                  'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                  t.kind === 'success' && 'bg-emerald-400/15 text-emerald-300',
                  t.kind === 'error' && 'bg-rose-400/15 text-rose-300',
                  t.kind === 'info' && 'bg-sky-400/15 text-sky-300'
                )}
              >
                {t.kind === 'success' ? <Check size={13} /> : t.kind === 'error' ? <XCircle size={13} /> : <Info size={13} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-mist-50">{t.title}</p>
                {t.message ? <p className="mt-0.5 break-words text-xs leading-relaxed text-mist-300">{t.message}</p> : null}
              </div>
              <button onClick={() => dismiss(t.id)} className="mt-0.5 rounded-md p-1 text-mist-400 transition hover:bg-white/10 hover:text-mist-100" aria-label="Dismiss notification">
                <X size={13} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

// ───────────────────────────── Buttons ─────────────────────────────

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type BtnSize = 'sm' | 'md' | 'lg';

export function buttonClass(variant: BtnVariant = 'secondary', size: BtnSize = 'md', extra?: string): string {
  return clsx('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', size === 'lg' && 'btn-lg', extra);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: BtnSize;
  loading?: boolean;
  icon?: LucideIcon;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon: Icon, className, children, disabled, ...rest },
  ref
) {
  return (
    <button ref={ref} className={buttonClass(variant, size, className)} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 size={15} className="animate-spin" /> : Icon ? <Icon size={size === 'sm' ? 14 : 16} /> : null}
      {children}
    </button>
  );
});

export function IconButton({
  label,
  icon: Icon,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: LucideIcon }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx(
        'inline-flex h-11 w-11 items-center justify-center rounded-lg text-mist-300 transition hover:bg-white/8 hover:text-mist-50 disabled:opacity-40 sm:h-8 sm:w-8',
        className
      )}
      {...rest}
    >
      <Icon size={16} />
    </button>
  );
}

// ───────────────────────────── Surfaces ─────────────────────────────

export function Card({
  children,
  className,
  hover = false,
  sheen = false,
  padded = true,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
  sheen?: boolean;
  padded?: boolean;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    ref.current.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    ref.current.style.setProperty('--my', `${e.clientY - rect.top}px`);
  }
  return (
    <div
      ref={ref}
      onMouseMove={sheen || hover ? onMove : undefined}
      onClick={onClick}
      className={clsx('glass rounded-2xl', padded && 'p-4', (hover || onClick) && 'glass-hover', (sheen || hover) && 'sheen', onClick && 'cursor-pointer', className)}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
  dot = false,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'cyan';
  className?: string;
  dot?: boolean;
}) {
  const tones: Record<string, string> = {
    neutral: 'text-mist-200 border-white/10 bg-white/[0.045]',
    blue: 'text-azure-200 border-azure-400/25 bg-azure-500/10',
    green: 'text-emerald-300 border-emerald-400/25 bg-emerald-400/10',
    amber: 'text-amber-300 border-amber-400/25 bg-amber-400/10',
    red: 'text-rose-300 border-rose-400/25 bg-rose-400/10',
    violet: 'text-violet-300 border-violet-400/25 bg-violet-400/10',
    cyan: 'text-cyan-300 border-cyan-400/25 bg-cyan-400/10',
  };
  return (
    <span className={clsx('chip', tones[tone], className)}>
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" /> : null}
      {children}
    </span>
  );
}

export function toneForStatus(status: string): 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'cyan' {
  switch (status) {
    case 'active':
    case 'completed':
    case 'connected':
    case 'ready':
    case 'validated':
    case 'done':
    case 'building':
    case 'approved':
      return 'green';
    case 'running':
    case 'in_progress':
    case 'queued':
    case 'exploring':
    case 'processing':
      return 'blue';
    case 'waiting_approval':
    case 'pending':
    case 'untested':
    case 'paused':
    case 'parked':
    case 'blocked':
    case 'seed':
    case 'new':
    case 'promising_with_risks':
      return 'amber';
    case 'failed':
    case 'error':
    case 'stopped':
    case 'cancelled':
    case 'weak':
    case 'dismissed':
    case 'rejected':
      return 'red';
    case 'promising':
      return 'cyan';
    default:
      return 'neutral';
  }
}

// ───────────────────────────── Form controls ─────────────────────────────

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={clsx('input-base', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, rows = 4, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={clsx('input-base resize-y leading-relaxed', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={clsx('input-base', className)} {...rest}>
      {children}
    </select>
  );
});

export function Field({
  label,
  hint,
  error,
  children,
  className,
  htmlFor,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={className}>
      {label ? (
        <label className="label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {error ? <p className="mt-1.5 text-xs text-rose-300">{error}</p> : hint ? <p className="mt-1.5 text-xs leading-relaxed text-mist-400">{hint}</p> : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  size = 'md',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const w = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
  const k = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative inline-flex shrink-0 items-center rounded-full border transition-colors disabled:opacity-50',
        w,
        checked ? 'border-azure-400/50 bg-azure-500/70' : 'border-white/10 bg-white/8'
      )}
    >
      <span
        className={clsx(
          'inline-block transform rounded-full bg-white shadow transition-transform',
          k,
          checked ? (size === 'sm' ? 'translate-x-[1.05rem]' : 'translate-x-[1.35rem]') : 'translate-x-0.5'
        )}
        style={{ height: size === 'sm' ? 14 : 18, width: size === 'sm' ? 14 : 18 }}
      />
    </button>
  );
}

export function Tabs({
  tabs,
  active,
  onChange,
  className,
  size = 'md',
}: {
  tabs: { key: string; label: string; count?: number; icon?: LucideIcon }[];
  active: string;
  onChange: (key: string) => void;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div className={clsx('flex flex-wrap items-center gap-0.5 rounded-md border border-white/[0.06] bg-black/20 p-0.5', className)}>
      {tabs.map((t) => {
        const isActive = t.key === active;
        const Icon = t.icon;
        return (
          <button
            key={t.key}
            type="button"
            onClick={() => onChange(t.key)}
            className={clsx(
              'relative inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors',
              size === 'sm' ? 'px-2.5 py-2 text-[11px] sm:py-1' : 'px-3 py-2.5 text-[12.5px] sm:py-1.5',
              isActive ? 'text-mist-50' : 'text-mist-400 hover:text-mist-200'
            )}
          >
            {isActive ? (
              <motion.span
                layoutId={`tabbg-${tabs.map((x) => x.key).join('')}`}
                className="absolute inset-0 rounded-[4px] border border-white/10 bg-white/[0.075] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.07)]"
                transition={{ type: 'spring', stiffness: 480, damping: 38 }}
              />
            ) : null}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {Icon ? <Icon size={14} /> : null}
              {t.label}
              {typeof t.count === 'number' ? <span className={clsx('ml-0.5 text-[11px] tabular-nums', isActive ? 'text-azure-300' : 'text-mist-500')}>{t.count}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ───────────────────────────── Modal ─────────────────────────────

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  icon: Icon,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  icon?: LucideIcon;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!mounted) return null;
  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };
  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[150] flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 bg-black/65 backdrop-blur-md"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className={clsx(
              'glass-strong relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[10px] sm:rounded-[10px]',
              widths[size]
            )}
          >
            {title ? (
              <div className="flex items-start gap-3 border-b border-white/[0.06] px-5 py-3.5">
                {Icon ? (
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-azure-400/25 bg-azure-500/10 text-azure-300">
                    <Icon size={15} />
                  </span>
                ) : null}
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-[16px] font-semibold tracking-tight text-mist-50">{title}</h2>
                  {description ? <p className="mt-0.5 text-[12.5px] leading-relaxed text-mist-300">{description}</p> : null}
                </div>
                <IconButton label="Close" icon={X} onClick={onClose} />
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer ? <div className="safe-bottom flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.06] bg-black/20 px-5 pt-3">{footer}</div> : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}

// ───────────────────────────── Feedback & layout ─────────────────────────────

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton', className)} />;
}

export function SkeletonPage() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={clsx('animate-spin text-azure-300', className)} />;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center text-center', compact ? 'px-4 py-8' : 'px-6 py-14', className)}>
      <div className="relative mb-3.5">
        <div className="absolute inset-0 rounded-full bg-azure-500/20 blur-xl" />
        <div className="relative flex h-10 w-10 items-center justify-center rounded-[8px] border border-white/10 bg-white/[0.045] text-azure-300">
          <Icon size={19} />
        </div>
      </div>
      <h3 className="font-display text-[15px] font-semibold tracking-tight text-mist-50">{title}</h3>
      {description ? <div className="mt-1.5 max-w-md text-[13px] leading-relaxed text-mist-300">{description}</div> : null}
      {action ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card className="border-rose-400/20 bg-rose-500/[0.04]">
      <div className="flex items-start gap-3">
        <AlertTriangle size={17} className="mt-0.5 shrink-0 text-rose-300" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-rose-200">Something went wrong</p>
          <p className="mt-1 break-words text-xs leading-relaxed text-rose-200/70">{message}</p>
        </div>
        {onRetry ? (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 max-w-4xl">
        {eyebrow ? <div className="page-eyebrow">{eyebrow}</div> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-mist-300">{description}</p> : null}
        {children}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2 pb-0.5">{actions}</div> : null}
    </header>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  accent = 'blue',
  onClick,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: LucideIcon;
  accent?: 'blue' | 'cyan' | 'green' | 'violet' | 'amber';
  onClick?: () => void;
}) {
  const accents: Record<string, string> = {
    blue: 'text-azure-200 border-azure-400/25 bg-azure-500/12 shadow-[0_0_24px_-8px_rgba(104,176,255,0.7)]',
    cyan: 'text-cyan-200 border-cyan-400/25 bg-cyan-400/12 shadow-[0_0_24px_-8px_rgba(111,228,255,0.7)]',
    green: 'text-emerald-200 border-emerald-400/25 bg-emerald-400/12 shadow-[0_0_24px_-8px_rgba(91,232,194,0.7)]',
    violet: 'text-violet-200 border-violet-400/25 bg-violet-400/12 shadow-[0_0_24px_-8px_rgba(169,151,255,0.7)]',
    amber: 'text-amber-200 border-amber-400/25 bg-amber-400/12 shadow-[0_0_24px_-8px_rgba(255,190,126,0.7)]',
  };
  const line: Record<string, string> = {
    blue: 'via-azure-400',
    cyan: 'via-cyan-300',
    green: 'via-emerald-300',
    violet: 'via-violet-300',
    amber: 'via-amber-300',
  };
  return (
    <Card hover={!!onClick} sheen onClick={onClick} padded={false} className="scroll-reveal group relative overflow-hidden rounded-2xl">
      <span className={clsx('pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent to-transparent opacity-70', line[accent])} />
      <div className="relative p-4 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[9px] font-medium uppercase tracking-[0.2em] text-mist-400">{label}</p>
            <p className="mt-2.5 font-display text-[29px] font-semibold leading-none tracking-[-0.04em] text-mist-50 tabular-nums">{value}</p>
          </div>
          {Icon ? (
            <span className={clsx('flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border', accents[accent])}>
              <Icon size={15} />
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.055] px-4 py-2">
        {sub ? <div className="min-w-0 text-[11px] leading-relaxed text-mist-400">{sub}</div> : <span />}
        <span aria-hidden className="flex shrink-0 items-end gap-[2px] opacity-45">
          {[3, 5, 4, 6, 4].map((h, i) => (
            <span key={i} className="w-[2px] bg-mist-300" style={{ height: h }} />
          ))}
        </span>
      </div>
    </Card>
  );
}

export function Progress({ value, tone = 'blue', className }: { value: number; tone?: 'blue' | 'green' | 'amber' | 'red'; className?: string }) {
  const pct = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const tones = {
    blue: 'from-azure-500 to-aurora',
    green: 'from-emerald-500 to-emerald-300',
    amber: 'from-amber-500 to-amber-300',
    red: 'from-rose-500 to-rose-300',
  };
  return (
    <div className={clsx('h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]', className)}>
      <div className={clsx('h-full rounded-full bg-gradient-to-r transition-[width] duration-700', tones[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={clsx('prose-avel', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">
              {c}
            </a>
          ),
        }}
      >
        {children || ''}
      </ReactMarkdown>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="font-display text-[15px] font-semibold tracking-tight text-mist-50">{children}</h2>
      {action}
    </div>
  );
}

export function InfoNote({ children, icon: Icon = Info, tone = 'blue' }: { children: ReactNode; icon?: LucideIcon; tone?: 'blue' | 'amber' | 'green' | 'red' }) {
  const tones = {
    blue: 'border-azure-400/20 bg-azure-500/[0.06] text-azure-200',
    amber: 'border-amber-400/20 bg-amber-400/[0.06] text-amber-100',
    green: 'border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-100',
    red: 'border-rose-400/20 bg-rose-400/[0.06] text-rose-100',
  };
  const icons = { blue: 'text-azure-300', amber: 'text-amber-300', green: 'text-emerald-300', red: 'text-rose-300' };
  return (
    <div className={clsx('flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-xs leading-relaxed', tones[tone])}>
      <Icon size={15} className={clsx('mt-0.5 shrink-0', icons[tone])} />
      <div className="min-w-0 flex-1 [&_a]:underline [&_a]:underline-offset-2">{children}</div>
    </div>
  );
}
