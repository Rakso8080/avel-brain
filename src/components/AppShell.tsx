'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  Boxes,
  BrainCircuit,
  Building2,
  Check,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Command,
  FileText,
  FlaskConical,
  FolderKanban,
  Landmark,
  LayoutDashboard,
  Lightbulb,
  ListTodo,
  Lock,
  LogOut,
  Menu,
  Network,
  Plug,
  Plus,
  Radar,
  Rocket,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  SquarePlus,
  Volume2,
  VolumeX,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';
import { api, errorMessage, initials, relativeTime, useApi } from '@/lib/client';
import { ROLE_LABELS } from '@/lib/types';
import { AvelMark, Brand } from '@/components/Brand';
import { AuthProvider, useAuth, type Me } from '@/components/AuthProvider';
import { ChatPanel } from '@/components/ChatPanel';
import { Button, Field, InfoNote, Input, Modal, ToastProvider, useToast } from '@/components/ui';
import { VoiceControl } from '@/components/VoiceControl';
import { CosmosBackdrop, CosmosRouteFlight } from '@/components/cosmos/CosmosBackdrop';
import { setMotionReduced, useMotionReduced } from '@/components/cosmos/motionPref';
import { setSoundEnabled, useSoundEnabled } from '@/components/cosmos/soundPref';
import { CosmosLiveFeed, CosmosTour } from '@/components/cosmos/CosmosLive';
import { QuickCapture } from '@/components/QuickCapture';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}
interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { href: '/command', label: 'Command Center', icon: LayoutDashboard },
      { href: '/brain', label: 'AI Brain', icon: BrainCircuit },
      { href: '/twin', label: 'Business Digital Twin', icon: Boxes },
    ],
  },
  {
    label: 'Build',
    items: [
      { href: '/launch', label: 'AVEL Launch', icon: Rocket },
      { href: '/compliance', label: 'Compliance', icon: Landmark },
      { href: '/decisions', label: 'Decision Room', icon: Scale },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { href: '/ideas', label: 'Ideas', icon: Lightbulb },
      { href: '/ideas/atlas', label: 'Idea Universe', icon: Network },
      { href: '/discover', label: 'Opportunity Radar', icon: Radar },
      { href: '/knowledge', label: 'Knowledge Center', icon: BookOpen },
    ],
  },
  {
    label: 'Execution',
    items: [
      { href: '/projects', label: 'Projects', icon: FolderKanban },
      { href: '/tasks', label: 'Tasks', icon: ListTodo },
      { href: '/teams', label: 'Teams', icon: Users },
    ],
  },
  {
    label: 'Analytics',
    items: [
      { href: '/analytics', label: 'Business Analytics', icon: Activity },
      { href: '/simulations', label: 'Simulations', icon: FlaskConical },
    ],
  },
  {
    label: 'AI System',
    items: [
      { href: '/agents', label: 'Agents', icon: Bot },
      { href: '/activity', label: 'Activity', icon: Activity },
      { href: '/approvals', label: 'Approvals', icon: ShieldCheck },
    ],
  },
  {
    label: 'Settings',
    items: [
      { href: '/settings/ai', label: 'AI Connections', icon: Sparkles },
      { href: '/settings/integrations', label: 'Integrations', icon: Plug },
      { href: '/settings/permissions', label: 'Permissions', icon: Lock },
      { href: '/settings/workspace', label: 'Workspace Settings', icon: Settings },
    ],
  },
];

const ALL_NAV = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })));

const MODULE_ROUTES: [string, string][] = [
  ['/brain', 'brain'],
  ['/twin', 'twin'],
  ['/ideas/atlas', 'ideas'],
  ['/ideas', 'ideas'],
  ['/discover', 'discover'],
  ['/knowledge', 'knowledge'],
  ['/agents', 'agents'],
  ['/simulations', 'simulations'],
  ['/launch', 'launch'],
  ['/compliance', 'launch'],
  ['/decisions', 'decisions'],
  ['/analytics', 'analytics'],
  ['/activity', 'activity'],
  ['/projects', 'command'],
  ['/tasks', 'command'],
  ['/teams', 'command'],
  ['/approvals', 'agents'],
  ['/settings', 'settings'],
];

function moduleFor(pathname: string): string {
  for (const [prefix, key] of MODULE_ROUTES) {
    if (pathname === prefix || pathname.startsWith(prefix + '/')) return key;
  }
  return 'command';
}

function bestMatch(pathname: string): { item: NavItem; group: string } | null {
  let best: { item: NavItem; group: string; len: number } | null = null;
  for (const g of NAV) {
    for (const item of g.items) {
      if (pathname === item.href || pathname.startsWith(item.href + '/')) {
        if (!best || item.href.length > best.len) best = { item, group: g.label, len: item.href.length };
      }
    }
  }
  return best ? { item: best.item, group: best.group } : null;
}

// ───────────────────────────── Shell ─────────────────────────────

export function AppShell({ initial, children }: { initial: Me; children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider initial={initial}>
          <Shell>{children}</Shell>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { me, canManage } = useAuth();
  const { success, error: toastError } = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [clock, setClock] = useState<string | null>(null);
  const motionReduced = useMotionReduced();
  const soundOn = useSoundEnabled();
  const overview = useApi<any>('/api/overview');

  // Each module gets its own subtle environment light signature.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.module = moduleFor(pathname || '/command');
    return () => {
      delete root.dataset.module;
    };
  }, [pathname]);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    tick();
    const id = window.setInterval(tick, 30000);
    return () => window.clearInterval(id);
  }, []);

  // Ambient pointer light: updates CSS variables directly, throttled with rAF.
  useEffect(() => {
    const root = document.documentElement;
    let raf = 0;
    let nx = 50;
    let ny = 28;
    const move = (e: PointerEvent) => {
      nx = (e.clientX / Math.max(1, window.innerWidth)) * 100;
      ny = (e.clientY / Math.max(1, window.innerHeight)) * 100;
      if (!raf) {
        raf = requestAnimationFrame(() => {
          root.style.setProperty('--ptr-x', `${nx.toFixed(2)}%`);
          root.style.setProperty('--ptr-y', `${ny.toFixed(2)}%`);
          raf = 0;
        });
      }
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Session expiry → login
  useEffect(() => {
    const onUnauthorized = () => router.replace('/login');
    window.addEventListener('avel:unauthorized', onUnauthorized);
    return () => window.removeEventListener('avel:unauthorized', onUnauthorized);
  }, [router]);

  // After a deploy, already-loaded pages can ask for old lazy chunks that no longer exist.
  // Reload once so the tab picks up the new build.
  useEffect(() => {
    const KEY = 'avel.chunk-reload';
    let cleared = 0;
    try {
      if (sessionStorage.getItem(KEY)) {
        cleared = window.setTimeout(() => {
          try {
            sessionStorage.removeItem(KEY);
          } catch {
            /* ignore */
          }
        }, 12000);
      }
    } catch {
      /* ignore */
    }
    const reloadOnce = () => {
      try {
        if (sessionStorage.getItem(KEY)) return;
        sessionStorage.setItem(KEY, String(Date.now()));
      } catch {
        return;
      }
      window.location.reload();
    };
    const onReject = (e: PromiseRejectionEvent) => {
      const r = e.reason as { name?: string; message?: string } | string | undefined;
      const msg = typeof r === 'string' ? r : `${r?.name ?? ''} ${r?.message ?? ''}`;
      if (/ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed/i.test(msg)) reloadOnce();
    };
    const onError = (e: ErrorEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && t.tagName === 'SCRIPT') reloadOnce();
    };
    window.addEventListener('unhandledrejection', onReject);
    window.addEventListener('error', onError, true);
    return () => {
      window.removeEventListener('unhandledrejection', onReject);
      window.removeEventListener('error', onError, true);
      if (cleared) window.clearTimeout(cleared);
    };
  }, []);

  // Poll overview for live badges, halt state and AI status
  useEffect(() => {
    const id = setInterval(() => overview.refresh(), 30000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close mobile drawer on navigation
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Command palette shortcut
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pendingApprovals = overview.data?.counts?.pending_approvals ?? 0;
  const halted = !!overview.data?.halted;
  const aiConfigured = overview.data?.ai_configured;

  async function liftHalt() {
    try {
      await api('/api/agents/resume-halt', { method: 'POST' });
      success('Emergency stop lifted', 'Agents can run again.');
      overview.refresh();
    } catch (err) {
      toastError('Could not lift the stop', errorMessage(err));
    }
  }

  const current = bestMatch(pathname || '');

  return (
    <div className="relative min-h-screen">
      <div aria-hidden className="cursor-light" />
      <CosmosBackdrop />
      <ArrivalVeil />
      <CosmosRouteFlight />
      {/* Mobile sidebar backdrop */}
      <AnimatePresence>
        {mobileOpen ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-black/65 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        ) : null}
      </AnimatePresence>

      {/* Navigation rail — a floating optical instrument console */}
      <aside
        className={clsx(
          'side-console fixed bottom-0 left-0 top-0 z-[100] flex w-[248px] flex-col overflow-hidden transition-transform duration-300 lg:bottom-2 lg:left-2 lg:top-2 lg:w-[222px] lg:translate-x-0 lg:rounded-[10px]',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <span aria-hidden className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
        <span aria-hidden className="pointer-events-none absolute bottom-28 right-0 top-28 hidden w-px bg-gradient-to-b from-transparent via-[rgba(var(--env-a),0.42)] to-transparent lg:block" />
        <div className="flex items-center justify-between px-3.5 pb-2.5 pt-4">
          <Link href="/command" className="rounded-md outline-none" aria-label="AVEL BRAIN — Command Center">
            <Brand size={28} />
          </Link>
          <button onClick={() => setMobileOpen(false)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-mist-400 hover:bg-white/8 hover:text-mist-100 lg:hidden" aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>

        <WorkspaceSwitcher onNew={() => setNewWorkspaceOpen(true)} />

        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-1">
          {NAV.map((group) => (
            <div key={group.label} className="mb-2.5">
              <p className="mb-1 flex items-center gap-2 px-2 font-mono text-[8px] font-medium uppercase tracking-[0.24em] text-mist-500">
                <span className="h-[3px] w-[3px] rotate-45 bg-[rgba(var(--env-a),0.8)] shadow-[0_0_6px_rgba(var(--env-a),0.9)]" />
                {group.label}
                <span className="ml-auto h-px flex-1 bg-white/[0.05]" />
              </p>
              <div className="space-y-px">
                {group.items.map((item) => {
                  const active = current?.item.href === item.href;
                  const Icon = item.icon;
                  const badge =
                    item.href === '/approvals' ? pendingApprovals : item.href === '/agents' && halted ? '!' : 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={clsx(
                        'group relative flex min-h-[44px] items-center gap-2.5 rounded-[6px] px-2.5 py-2.5 text-[13px] font-medium tracking-[-0.005em] transition-all duration-200 lg:min-h-0 lg:px-2 lg:py-[6px] lg:text-[12px]',
                        active ? 'text-mist-50' : 'text-mist-400 hover:bg-white/[0.035] hover:text-mist-100'
                      )}
                    >
                      {active ? (
                        <motion.span
                          layoutId="nav-active"
                          className="absolute inset-0 rounded-[6px] border border-[rgba(var(--env-a),0.22)] bg-[linear-gradient(90deg,rgba(var(--env-a),0.16),rgba(var(--env-a),0.025))] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.09),0_0_24px_-16px_rgba(var(--env-a),0.8)]"
                          transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                        />
                      ) : null}
                      {active ? <span className="absolute left-0 top-1/2 z-10 h-3.5 w-[2px] -translate-y-1/2 bg-[rgb(var(--env-a))] shadow-[0_0_9px_rgba(var(--env-a),0.95)]" /> : null}
                      <Icon size={14.5} className={clsx('relative z-10 shrink-0 transition-colors', active ? 'text-[rgb(var(--env-a))]' : 'text-mist-500 group-hover:text-mist-300')} />
                      <span className="relative z-10 flex-1 truncate">{item.label}</span>
                      {badge ? (
                        <span
                          className={clsx(
                            'relative z-10 flex h-[16px] min-w-[16px] items-center justify-center rounded-[4px] px-1 text-[9.5px] font-semibold',
                            badge === '!' ? 'bg-rose-500/25 text-rose-200' : 'bg-amber-400/20 text-amber-200'
                          )}
                        >
                          {badge}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-2 border-t border-white/[0.055] p-2.5">
          {/* Motion and sound settings for phones (header toggles are desktop-only) */}
          <button
            type="button"
            onClick={() => setMotionReduced(!motionReduced)}
            aria-pressed={motionReduced}
            className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[6px] border border-white/[0.07] bg-white/[0.025] px-2.5 py-2 text-left text-[12.5px] text-mist-200 transition hover:bg-white/[0.05] lg:hidden"
          >
            <span className="inline-flex items-center gap-2">
              <span className={clsx('h-1.5 w-1.5 rounded-full', motionReduced ? 'bg-amber-300' : 'bg-cyan-300')} />
              {motionReduced ? '3D motion is off' : '3D motion is on'}
            </span>
            <span className="text-[11px] text-mist-500">{motionReduced ? 'Turn on' : 'Turn off'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundOn)}
            aria-pressed={soundOn}
            className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[6px] border border-white/[0.07] bg-white/[0.025] px-2.5 py-2 text-left text-[12.5px] text-mist-200 transition hover:bg-white/[0.05] lg:hidden"
          >
            <span className="inline-flex items-center gap-2">
              <span className={clsx('h-1.5 w-1.5 rounded-full', soundOn ? 'bg-cyan-300' : 'bg-mist-600')} />
              {soundOn ? '3D sound is on' : '3D sound is off'}
            </span>
            <span className="text-[11px] text-mist-500">{soundOn ? 'Turn off' : 'Turn on'}</span>
          </button>
          {/* AI status */}
          <div className="glass-subtle relative flex items-center gap-2.5 overflow-hidden rounded-[6px] px-2.5 py-2">
            <span aria-hidden className="absolute inset-y-0 left-0 w-px bg-[rgba(var(--env-a),0.65)]" />
            <span className="relative flex h-2 w-2 shrink-0">
              <span className={clsx('absolute inline-flex h-full w-full rounded-full opacity-60', aiConfigured ? 'animate-ping bg-emerald-400' : 'bg-amber-400')} />
              <span className={clsx('relative inline-flex h-2 w-2 rounded-full', aiConfigured ? 'bg-emerald-400' : 'bg-amber-400')} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-medium text-mist-100">{aiConfigured === false ? 'AI not connected' : 'Business Brain online'}</p>
              <p className="truncate text-[10.5px] text-mist-500">
                {aiConfigured === false ? 'Connect a provider to begin' : 'Self-hosted · your keys'}
              </p>
            </div>
            {aiConfigured === false ? (
              <Link href="/settings/ai" className="rounded-lg p-1.5 text-azure-300 transition hover:bg-white/8" aria-label="Connect AI">
                <ArrowRight size={14} />
              </Link>
            ) : null}
          </div>
          <UserMenu />
        </div>
      </aside>

      {/* Main column */}
      <div className="relative z-10 flex min-h-screen flex-col lg:pl-[234px]">
        <header
          className="app-header sticky top-0 z-[60] flex items-center gap-2 px-2.5 sm:gap-3 sm:px-5 lg:px-7"
          style={{ paddingTop: 'env(safe-area-inset-top)', height: 'calc(54px + env(safe-area-inset-top))' }}
        >
          <button onClick={() => setMobileOpen(true)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-mist-300 transition hover:bg-white/8 hover:text-mist-50 lg:hidden" aria-label="Open navigation">
            <Menu size={20} />
          </button>
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="hidden items-center gap-2 sm:inline-flex">
              <span className="signal-dot" />
              <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.2em] text-mist-500">{current?.group ?? 'Workspace'}</span>
            </span>
            {current ? <ChevronRight size={12} className="hidden text-mist-600 sm:block" /> : null}
            <span className="hidden truncate text-[13px] font-medium text-mist-100 sm:inline">{current?.item.label ?? 'AVEL BRAIN'}</span>
          </div>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <div className="mr-1 hidden items-center gap-2.5 border-r border-white/[0.07] pr-3.5 2xl:flex">
              <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-mist-500">
                <span className={clsx('h-1.5 w-1.5 rounded-full', aiConfigured === false ? 'bg-amber-400' : 'bg-emerald-400')} />
                {aiConfigured === false ? 'AI offline' : 'System live'}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-mist-300">{clock ?? '--:--'}</span>
            </div>
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden h-8 items-center gap-2 rounded-md border border-white/[0.075] bg-white/[0.03] px-2.5 text-[12px] text-mist-400 transition hover:border-[rgba(var(--env-a),0.32)] hover:bg-white/[0.055] hover:text-mist-100 md:inline-flex"
            >
              <Search size={14} />
              <span className="pr-8">Search workspace…</span>
              <span className="kbd">⌘K</span>
            </button>
            <button onClick={() => setPaletteOpen(true)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-mist-300 transition hover:bg-white/8 md:hidden" aria-label="Search">
              <Search size={19} />
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <CosmosTour />
              <CosmosLiveFeed />
            </div>
            <button
              type="button"
              onClick={() => setMotionReduced(!motionReduced)}
              aria-pressed={motionReduced}
              title={motionReduced ? 'Turn 3D motion back on' : 'Reduce motion: switch 3D scenes to their list views'}
              className={clsx(
                'hidden h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11.5px] font-medium transition sm:inline-flex',
                motionReduced
                  ? 'border-amber-300/30 bg-amber-400/10 text-amber-200'
                  : 'border-white/[0.075] bg-white/[0.03] text-mist-400 hover:border-[rgba(var(--env-a),0.32)] hover:bg-white/[0.055] hover:text-mist-100'
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: motionReduced ? '#fbbf24' : '#67e8f9' }} />
              <span className="hidden xl:inline">{motionReduced ? 'Motion off' : 'Motion on'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundOn)}
              aria-pressed={soundOn}
              aria-label={soundOn ? 'Turn 3D sound off' : 'Turn 3D sound on'}
              title={soundOn ? 'Turn 3D sound off' : 'Optional 3D sound: soft tones for real brain events (off by default)'}
              className={clsx(
                'hidden h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11.5px] font-medium transition sm:inline-flex',
                soundOn
                  ? 'border-cyan-300/30 bg-cyan-400/10 text-cyan-100'
                  : 'border-white/[0.075] bg-white/[0.03] text-mist-400 hover:border-[rgba(var(--env-a),0.32)] hover:bg-white/[0.055] hover:text-mist-100'
              )}
            >
              {soundOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span className="hidden xl:inline">{soundOn ? 'Sound on' : 'Sound off'}</span>
            </button>
            <div className="hidden sm:block">
              <VoiceControl />
            </div>
            <Button variant="primary" size="sm" icon={Sparkles} onClick={() => setAiOpen(true)} className="h-10 px-3 shadow-[0_0_24px_-10px_rgba(var(--env-a),0.7)] sm:h-8 sm:px-2.5">
              Ask Brain
            </Button>
          </div>
        </header>

        {halted ? (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-rose-400/20 bg-rose-500/[0.09] px-4 py-2 text-[12.5px] text-rose-100">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <AlertTriangle size={14} className="text-rose-300" />
              Emergency stop is active — all agent workflows are halted.
            </span>
            {overview.data?.halt_reason ? <span className="text-rose-200/70">Reason: {overview.data.halt_reason}</span> : null}
            {canManage ? (
              <button onClick={liftHalt} className="rounded-lg border border-rose-300/30 bg-rose-400/15 px-2.5 py-1 text-[11.5px] font-medium text-rose-100 transition hover:bg-rose-400/25">
                Lift emergency stop
              </button>
            ) : (
              <span className="text-rose-200/70">An administrator can lift it on the Agents page.</span>
            )}
          </div>
        ) : null}

        <main className="relative mx-auto w-full max-w-[1560px] flex-1 px-3.5 pb-28 pt-5 sm:px-5 lg:px-7 lg:py-6">
          {/* Environment arrival wash — one fast light pass per module change */}
          <motion.div
            key={`env-${pathname}`}
            aria-hidden
            className="env-arrival pointer-events-none absolute inset-x-0 top-0 z-20"
            initial={{ opacity: 0.62 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.72, ease: 'easeOut' }}
          />
          <motion.div
            key={pathname}
            className="relative"
            initial={{ opacity: 0, y: 14, scale: 0.994 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* AI drawer */}
      <AnimatePresence>
        {aiOpen ? (
          <div className="fixed inset-0 z-[130]">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/55 backdrop-blur-sm"
              onClick={() => setAiOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 36 }}
              className="glass-strong absolute inset-y-0 right-0 flex h-[100dvh] w-full flex-col border-l border-white/10 sm:w-[490px] sm:rounded-l-[10px]"
              role="complementary"
              aria-label="Business Brain assistant"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <AvelMark size={26} />
                  <div>
                    <p className="text-[13px] font-semibold text-mist-50">Business Brain</p>
                    <p className="text-[11px] text-mist-400">Ask anything about your workspace</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Link
                    href="/brain"
                    onClick={() => setAiOpen(false)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-azure-300 transition hover:bg-white/8"
                  >
                    Full view <ArrowRight size={12} />
                  </Link>
                  <button onClick={() => setAiOpen(false)} className="rounded-lg p-1.5 text-mist-400 transition hover:bg-white/8 hover:text-mist-100" aria-label="Close assistant">
                    <X size={16} />
                  </button>
                </div>
              </div>
              <ChatPanel compact showHeader={false} className="min-h-0 flex-1" />
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <QuickCapture />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onAskBrain={() => {
          setPaletteOpen(false);
          setAiOpen(true);
        }}
      />

      <NewWorkspaceModal open={newWorkspaceOpen} onClose={() => setNewWorkspaceOpen(false)} />
    </div>
  );
}

// ───────────────────────────── Cinematic arrival ─────────────────────────────

function ArrivalVeil() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (sessionStorage.getItem('avel.arrived') === '1') return;
      sessionStorage.setItem('avel.arrived', '1');
    } catch {
      return;
    }
    setShow(true);
    const t = window.setTimeout(() => setShow(false), 1400);
    return () => window.clearTimeout(t);
  }, []);
  if (!show) return null;
  return (
    <div aria-hidden className="arrival-veil">
      <span className="arrival-scan" />
      <div className="arrival-core">
        <div className="relative">
          <span className="absolute -inset-5 rounded-full bg-[rgba(var(--env-a),0.18)] blur-2xl" />
          <span className="relative block rounded-[10px] ring-1 ring-white/15">
            <AvelMark size={56} />
          </span>
        </div>
        <div className="text-center">
          <p className="font-display text-[20px] font-semibold tracking-[0.3em] text-mist-50">AVEL</p>
          <p className="mt-1 font-mono text-[9px] font-medium uppercase tracking-[0.42em] text-[rgba(var(--env-a),0.9)]">Brain</p>
        </div>
        <span className="arrival-bar" />
        <p className="font-mono text-[8px] uppercase tracking-[0.26em] text-mist-500">Initializing intelligence environment</p>
      </div>
    </div>
  );
}

// ───────────────────────────── Workspace switcher ─────────────────────────────

function WorkspaceSwitcher({ onNew }: { onNew: () => void }) {
  const { me, switchWorkspace } = useAuth();
  const { error: toastError } = useToast();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);

  async function choose(id: string) {
    if (id === me.workspace.id) {
      setOpen(false);
      return;
    }
    setSwitching(id);
    try {
      await switchWorkspace(id);
    } catch (err) {
      toastError('Could not switch workspace', errorMessage(err));
      setSwitching(null);
    }
  }

  return (
    <div className="relative px-3 pb-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.035] px-2.5 py-2 text-left transition hover:border-white/15 hover:bg-white/[0.06]"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-azure-400/25 bg-gradient-to-br from-azure-500/30 to-azure-500/5 text-[12px] font-semibold text-azure-100">
          {initials(me.workspace.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-mist-50">{me.workspace.name}</span>
          <span className="block truncate text-[10.5px] capitalize text-mist-500">{me.workspace.kind} workspace · {ROLE_LABELS[me.role]}</span>
        </span>
        <ChevronsUpDown size={13} className="shrink-0 text-mist-500" />
      </button>
      <AnimatePresence>
        {open ? (
          <>
            <button className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} aria-label="Close workspace menu" tabIndex={-1} />
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="glass-strong absolute left-3 right-3 top-full z-20 mt-1 rounded-2xl p-1.5"
              role="menu"
            >
              <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-500">Your workspaces</p>
              {me.workspaces.map((w) => (
                <button
                  key={w.id}
                  onClick={() => choose(w.id)}
                  disabled={!!switching}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] text-mist-200 transition hover:bg-white/[0.06] disabled:opacity-60"
                  role="menuitem"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-md border border-white/10 bg-white/5 text-[10px] font-semibold text-mist-200">
                    {initials(w.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{w.name}</span>
                    <span className="block text-[10.5px] capitalize text-mist-500">{ROLE_LABELS[w.role]}</span>
                  </span>
                  {w.id === me.workspace.id ? <Check size={14} className="text-azure-300" /> : switching === w.id ? <span className="text-[11px] text-mist-400">…</span> : null}
                </button>
              ))}
              <div className="my-1 h-px bg-white/[0.06]" />
              <button
                onClick={() => {
                  setOpen(false);
                  onNew();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-azure-200 transition hover:bg-azure-500/10"
                role="menuitem"
              >
                <Plus size={14} /> Create workspace
              </button>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function NewWorkspaceModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { refresh } = useAuth();
  const { error: toastError } = useToast();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'personal' | 'team'>('team');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (busy) return;
    setError(null);
    if (name.trim().length < 1) {
      setError('Give the workspace a name.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/workspaces', { body: { name: name.trim(), kind } });
      await refresh();
      onClose();
      window.location.assign('/command');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a workspace"
      description="Workspaces keep data, members, AI connections and agents separate."
      icon={Building2}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} onClick={create} icon={Plus}>
            Create workspace
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        <Field label="Workspace name" htmlFor="ws-name">
          <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Acme Studio" maxLength={120} autoFocus />
        </Field>
        <Field label="Type" hint="Personal workspaces are private to you. Team workspaces support invites, roles and shared content.">
          <div className="grid grid-cols-2 gap-2">
            {(['personal', 'team'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={clsx(
                  'rounded-xl border px-3 py-2.5 text-left text-sm transition',
                  kind === k ? 'border-azure-400/50 bg-azure-500/12 text-mist-50' : 'border-white/10 bg-white/[0.03] text-mist-300 hover:border-white/20'
                )}
              >
                <span className="font-medium capitalize">{k}</span>
                <span className="mt-0.5 block text-[11px] text-mist-400">{k === 'personal' ? 'Just for you' : 'You and your team'}</span>
              </button>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

function UserMenu() {
  const { me } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    router.replace('/login');
    router.refresh();
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.05]"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.07] text-[11px] font-semibold text-mist-100">
          {initials(me.user.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-medium text-mist-100">{me.user.name}</span>
          <span className="block truncate text-[10.5px] text-mist-500">{me.user.email}</span>
        </span>
        <LogOut size={13} className="shrink-0 text-mist-500" />
      </button>
      <AnimatePresence>
        {open ? (
          <>
            <button className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} aria-label="Close user menu" tabIndex={-1} />
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="glass-strong absolute bottom-full left-0 right-0 z-20 mb-1 rounded-2xl p-1.5"
              role="menu"
            >
              <Link href="/settings/workspace" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] text-mist-200 transition hover:bg-white/[0.06]" role="menuitem">
                <Settings size={14} /> Workspace settings
              </Link>
              <Link href="/settings/permissions" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] text-mist-200 transition hover:bg-white/[0.06]" role="menuitem">
                <Users size={14} /> Members & permissions
              </Link>
              <button onClick={logout} disabled={busy} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] text-rose-200 transition hover:bg-rose-500/10 disabled:opacity-60" role="menuitem">
                <LogOut size={14} /> {busy ? 'Signing out…' : 'Sign out'}
              </button>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ───────────────────────────── Command palette ─────────────────────────────

interface PaletteRow {
  key: string;
  label: string;
  sub?: string;
  icon: LucideIcon;
  href?: string;
  action?: () => void;
}

function CommandPalette({ open, onClose, onAskBrain }: { open: boolean; onClose: () => void; onAskBrain: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ('');
      setResults(null);
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = q.trim();
    if (term.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await api<any>(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        setResults(res);
        setActive(0);
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') setResults(null);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  const rows = useMemo<PaletteRow[]>(() => {
    const term = q.trim().toLowerCase();
    const list: PaletteRow[] = [];
    if (results) {
      for (const r of results.ideas || []) list.push({ key: `i-${r.id}`, label: r.name, sub: `Idea · ${r.category}`, icon: Lightbulb, href: `/ideas/${r.id}` });
      for (const r of results.projects || []) list.push({ key: `p-${r.id}`, label: r.name, sub: 'Project', icon: FolderKanban, href: `/projects/${r.id}` });
      for (const r of results.tasks || []) list.push({ key: `t-${r.id}`, label: r.title, sub: 'Task', icon: ListTodo, href: `/projects/${r.project_id}` });
      for (const r of results.documents || []) list.push({ key: `d-${r.id}`, label: r.name, sub: 'Document', icon: FileText, href: `/knowledge?doc=${r.id}` });
      for (const r of results.memories || []) list.push({ key: `m-${r.id}`, label: r.title, sub: `Memory · ${r.category}`, icon: BrainCircuit, href: `/brain?tab=memories&id=${r.id}` });
    }
    if (list.length === 0) {
      for (const n of ALL_NAV) {
        if (!term || n.label.toLowerCase().includes(term) || n.group.toLowerCase().includes(term)) {
          list.push({ key: `nav-${n.href}`, label: n.label, sub: n.group, icon: n.icon, href: n.href });
        }
      }
    }
    if (!term) {
      list.unshift({ key: 'qa-new-idea', label: 'Capture a new idea', sub: 'Quick action', icon: SquarePlus, href: '/ideas?new=1' });
      list.unshift({ key: 'qa-ask', label: 'Ask the Business Brain', sub: 'Quick action', icon: Sparkles, action: onAskBrain });
    }
    return list;
  }, [q, results, onAskBrain]);

  useEffect(() => setActive(0), [rows.length]);

  function go(row: PaletteRow) {
    onClose();
    if (row.action) row.action();
    else if (row.href) router.push(row.href);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[160] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Search and command palette">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-md" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: -10, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18 }}
        className="glass-strong relative z-10 w-full max-w-xl overflow-hidden rounded-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-4">
          <Search size={16} className="shrink-0 text-mist-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, rows.length - 1));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              }
              if (e.key === 'Enter' && rows[active]) {
                e.preventDefault();
                go(rows[active]);
              }
            }}
            placeholder="Search ideas, projects, documents, memories… or jump to a page"
            className="h-12 w-full bg-transparent text-[14px] text-mist-50 placeholder:text-mist-500 focus:outline-none"
          />
          <span className="kbd shrink-0">esc</span>
        </div>
        <div className="max-h-[52vh] overflow-y-auto p-2">
          {loading ? (
            <p className="px-3 py-6 text-center text-[13px] text-mist-400">Searching…</p>
          ) : rows.length === 0 ? (
            <p className="px-3 py-6 text-center text-[13px] text-mist-400">No matches for “{q.trim()}”.</p>
          ) : (
            rows.map((row, i) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.key}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(row)}
                  className={clsx(
                    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
                    i === active ? 'bg-white/[0.075] text-mist-50' : 'text-mist-200 hover:bg-white/[0.05]'
                  )}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-azure-200">
                    <Icon size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{row.label}</span>
                    {row.sub ? <span className="block truncate text-[11px] text-mist-500">{row.sub}</span> : null}
                  </span>
                  <ChevronRight size={14} className="shrink-0 text-mist-600" />
                </button>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-2 text-[11px] text-mist-500">
          <span className="inline-flex items-center gap-1.5">
            <Command size={11} /> K to open anywhere
          </span>
          <span>↑ ↓ to navigate · Enter to open</span>
        </div>
      </motion.div>
    </div>
  );
}
