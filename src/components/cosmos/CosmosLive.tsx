'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Compass, Radio, Volume2, VolumeX, X } from 'lucide-react';
import clsx from 'clsx';
import { relativeTime } from '@/lib/client';

interface ActivityItem {
  id: string;
  actor_name: string | null;
  action: string;
  summary: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Tiny Web Audio cue, no audio files
// ---------------------------------------------------------------------------

let audioCtx: AudioContext | null = null;

export function playCosmosCue(): void {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  } catch {
    /* audio blocked or unavailable */
  }
}

const SOUND_KEY = 'avel.cosmos.sound';

function soundOn(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) === 'on';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Live status feed in the header: real workspace activity, newest first.
// ---------------------------------------------------------------------------

export function CosmosLiveFeed() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [fresh, setFresh] = useState(false);
  const [sound, setSound] = useState(false);
  const seen = useRef<Set<string> | null>(null);
  const flush = useRef<number | null>(null);

  useEffect(() => {
    setSound(soundOn());
    return () => {
      if (flush.current) window.clearTimeout(flush.current);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch('/api/activity?limit=8', { credentials: 'same-origin', cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const list: ActivityItem[] = Array.isArray(data.items) ? data.items : [];
        if (!alive) return;
        if (seen.current === null) {
          seen.current = new Set(list.map((i) => i.id));
        } else {
          const newcomers = list.filter((i) => !seen.current!.has(i.id));
          if (newcomers.length > 0) {
            for (const n of newcomers) seen.current!.add(n.id);
            setFresh(true);
            if (soundOn()) playCosmosCue();
            window.dispatchEvent(new CustomEvent('avel:activity', { detail: newcomers[0] }));
            if (flush.current) window.clearTimeout(flush.current);
            flush.current = window.setTimeout(() => setFresh(false), 4500);
          }
        }
        setItems(list);
      } catch {
        /* offline: next poll retries */
      }
    };
    void poll();
    const id = window.setInterval(() => {
      if (!document.hidden) void poll();
    }, 7000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    try {
      window.localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    if (next) playCosmosCue();
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Live activity${items.length ? `, ${items.length} recent events` : ''}`}
        title="Live workspace activity"
        className={clsx(
          'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[11.5px] font-medium transition',
          fresh
            ? 'border-cyan-300/45 bg-cyan-400/15 text-cyan-100'
            : 'border-white/[0.075] bg-white/[0.03] text-mist-400 hover:border-[rgba(var(--env-a),0.32)] hover:bg-white/[0.055] hover:text-mist-100'
        )}
      >
        <span className="relative flex h-2 w-2">
          {fresh ? <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-300 opacity-70" /> : null}
          <span className={clsx('relative inline-flex h-2 w-2 rounded-full', fresh ? 'bg-cyan-200' : 'bg-cyan-400/80')} />
        </span>
        <Radio size={12} className="hidden sm:block" />
        <span className="hidden xl:inline">Live</span>
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-[120] mt-2 w-[320px] overflow-hidden rounded-xl border border-white/10 bg-[#040a14]/96 shadow-2xl backdrop-blur">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-3 py-2">
            <span className="font-mono text-[9px] font-medium uppercase tracking-[0.2em] text-mist-400">Live activity</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleSound}
                aria-pressed={sound}
                title={sound ? 'Sound cues on. Click to mute.' : 'Sound cues off. Click to play a soft tone on new activity.'}
                className={clsx(
                  'inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[10px] font-medium transition',
                  sound ? 'border-cyan-300/35 bg-cyan-400/10 text-cyan-200' : 'border-white/[0.08] bg-white/[0.03] text-mist-400 hover:text-mist-100'
                )}
              >
                {sound ? <Volume2 size={11} /> : <VolumeX size={11} />}
                {sound ? 'Sound on' : 'Sound off'}
              </button>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close live activity" className="rounded p-1 text-mist-500 hover:text-mist-100">
                <X size={12} />
              </button>
            </div>
          </div>
          <div className="max-h-[320px] overflow-y-auto px-2 py-2" aria-live="polite">
            {items.length === 0 ? (
              <p className="px-2 py-4 text-center text-[11.5px] text-mist-500">No activity yet. New workspace events appear here as they happen.</p>
            ) : (
              <ul className="space-y-0.5">
                {items.map((it) => (
                  <li key={it.id} className="flex items-start gap-2 rounded-lg px-2 py-1.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-azure-300/80" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] leading-snug text-mist-100">{it.summary}</span>
                      <span className="mt-0.5 block text-[10px] text-mist-500">
                        {it.actor_name || it.action.replace(/[._]/g, ' ')} · {relativeTime(it.created_at)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="border-t border-white/[0.07] px-3 py-2 text-[10px] leading-relaxed text-mist-500">Real events from this workspace: agents, ideas, documents, approvals and tasks.</p>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Guided live tour: real numbers, real pages
// ---------------------------------------------------------------------------

interface TourCounts {
  ideas: number;
  ideas_validated: number;
  projects: number;
  projects_active: number;
  tasks_open: number;
  tasks_overdue: number;
  documents: number;
  documents_processing: number;
  memories: number;
  agents: number;
  pending_approvals: number;
  active_runs: number;
  opportunities: number;
  simulations: number;
}

interface TourStep {
  route: string;
  title: string;
  text: string;
}

export function CosmosTour() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [counts, setCounts] = useState<TourCounts | null>(null);
  const [brainStats, setBrainStats] = useState<{ memories: number; ideas: number; links: number } | null>(null);
  const [ideaGraph, setIdeaGraph] = useState<{ ideas: number; links: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      try {
        const [o, b, g] = await Promise.all([
          fetch('/api/overview', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)),
          fetch('/api/brain/map', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)),
          fetch('/api/ideas/graph', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)),
        ]);
        if (!alive) return;
        if (o?.counts) setCounts(o.counts);
        if (b?.stats) setBrainStats(b.stats);
        if (Array.isArray(g?.ideas)) setIdeaGraph({ ideas: g.ideas.length, links: Array.isArray(g.links) ? g.links.length : 0 });
      } catch {
        /* keep generic copy */
      }
    })();
    return () => {
      alive = false;
    };
  }, [open]);

  const steps = useMemo<TourStep[]>(() => {
    const c = counts;
    return [
      {
        route: '/brain',
        title: 'The Brain',
        text: c
          ? `Your Brain holds ${c.memories} ${c.memories === 1 ? 'memory' : 'memories'} and ${c.ideas} ${c.ideas === 1 ? 'idea' : 'ideas'}, with ${brainStats?.links ?? 0} real ${brainStats?.links === 1 ? 'link' : 'links'}. Every pulse here is a real workspace event.`
          : 'This is your living neural core. Every pulse here is a real workspace event.',
      },
      {
        route: '/agents',
        title: 'Agents HQ',
        text: c
          ? `${c.agents} specialist agents orbit your business planet. Right now ${c.active_runs} ${c.active_runs === 1 ? 'run is' : 'runs are'} active and ${c.pending_approvals} ${c.pending_approvals === 1 ? 'approval is' : 'approvals are'} waiting. Click a moon to inspect that agent.`
          : 'Each moon is a real agent orbiting your business planet. Click one to inspect it.',
      },
      {
        route: '/knowledge',
        title: 'Knowledge planet',
        text: c
          ? `${c.documents} ${c.documents === 1 ? 'document is' : 'documents are'} indexed in your archive planet, grouped by folder. ${c.documents_processing > 0 ? `${c.documents_processing} still processing.` : 'Nothing is stuck processing.'} Click a star to open a document.`
          : 'Each star is a real document circling your archive planet. Click one to open it.',
      },
      {
        route: '/twin',
        title: 'Business Digital Twin',
        text: c
          ? `Your twin maps ${c.projects} ${c.projects === 1 ? 'project' : 'projects'}, ${c.tasks_open} open ${c.tasks_open === 1 ? 'task' : 'tasks'}${c.tasks_overdue ? ` (${c.tasks_overdue} overdue)` : ''}, ${c.opportunities} opportunities and ${c.simulations} simulations as a nebula of real records.`
          : 'Every cloud and star here is a real workspace record and a saved link.',
      },
      {
        route: '/ideas/atlas',
        title: 'Idea Tree',
        text: c
          ? `Your idea library has ${ideaGraph?.ideas ?? c.ideas} ${(ideaGraph?.ideas ?? c.ideas) === 1 ? 'idea' : 'ideas'} and ${ideaGraph?.links ?? 0} real connections. ${c.ideas_validated} ${c.ideas_validated === 1 ? 'is' : 'are'} validated. Branches are categories; leaves are ideas.`
          : 'Branches are categories and leaves are your real ideas. Use search or click any leaf.',
      },
    ];
  }, [counts, brainStats, ideaGraph]);

  const current = steps[Math.min(step, steps.length - 1)];

  function go(next: number) {
    const clamped = Math.max(0, Math.min(steps.length - 1, next));
    setStep(clamped);
    router.push(steps[clamped].route);
  }

  function start() {
    setOpen(true);
    setStep(0);
    router.push(steps[0].route);
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        title="Start a short guided tour with real workspace numbers"
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.075] bg-white/[0.03] px-2.5 text-[11.5px] font-medium text-mist-400 transition hover:border-[rgba(var(--env-a),0.32)] hover:bg-white/[0.055] hover:text-mist-100"
      >
        <Compass size={13} className="text-cyan-300/90" />
        <span className="hidden xl:inline">Tour</span>
      </button>
      {open && current ? (
        <div className="fixed inset-x-3 bottom-4 z-[140] mx-auto max-w-xl rounded-2xl border border-white/12 bg-[#040a14]/96 p-4 shadow-[0_20px_70px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[9px] font-medium uppercase tracking-[0.22em] text-cyan-300/90">
                Guided tour · step {step + 1} of {steps.length}
              </p>
              <h3 className="mt-1 font-display text-[16px] font-semibold text-mist-50">{current.title}</h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-300">{current.text}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close tour" className="rounded-lg p-1.5 text-mist-500 transition hover:bg-white/8 hover:text-mist-100">
              <X size={15} />
            </button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button type="button" onClick={() => go(step - 1)} disabled={step === 0} className="btn btn-secondary btn-sm disabled:opacity-40">
              <ChevronLeft size={13} /> Back
            </button>
            {step < steps.length - 1 ? (
              <button type="button" onClick={() => go(step + 1)} className="btn btn-primary btn-sm">
                Next <ChevronRight size={13} />
              </button>
            ) : (
              <button type="button" onClick={() => setOpen(false)} className="btn btn-primary btn-sm">
                Finish tour
              </button>
            )}
            <div className="ml-auto flex items-center gap-1" aria-hidden>
              {steps.map((_, i) => (
                <span key={i} className={clsx('h-1.5 rounded-full transition-all', i === step ? 'w-4 bg-cyan-300' : 'w-1.5 bg-white/20')} />
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
