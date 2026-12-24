import clsx from 'clsx';

/** AVEL BRAIN brand mark: a neural "A" built from connected nodes. */
export function AvelMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      className={clsx('relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22%] border border-white/20', className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <span className="absolute inset-0 bg-[linear-gradient(150deg,#1a2c47_0%,#0a1220_48%,#04060a_100%)]" />
      <span className="absolute inset-0 bg-[radial-gradient(circle_at_30%_18%,rgba(140,232,255,0.42),transparent_56%),linear-gradient(180deg,rgba(255,255,255,0.16),transparent_38%)]" />
      <span className="absolute inset-[1px] rounded-[20%] border border-white/[0.07]" />
      <svg viewBox="0 0 32 32" width={size * 0.72} height={size * 0.72} className="relative">
        <defs>
          <linearGradient id="avel-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#9cc8ff" />
            <stop offset="100%" stopColor="#7fe3ff" />
          </linearGradient>
        </defs>
        <path d="M16 4.5 L27 26 H21.8 L16 13.9 L10.2 26 H5 Z" fill="url(#avel-grad)" />
        <path d="M11.4 20.2 H20.6" stroke="#05070b" strokeWidth="2.1" strokeLinecap="round" />
        <circle cx="16" cy="4.5" r="2.4" fill="#ffffff" />
        <circle cx="5" cy="26" r="2.2" fill="#7fe3ff" />
        <circle cx="27" cy="26" r="2.2" fill="#93c2ff" />
      </svg>
    </span>
  );
}

export function Brand({ compact = false, size = 32 }: { compact?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <AvelMark size={size} />
      {compact ? null : (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[15px] font-semibold tracking-[0.16em] text-mist-50">AVEL</span>
          <span className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.34em] text-azure-300/80">Brain</span>
        </span>
      )}
    </span>
  );
}
