'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mic, Square, X } from 'lucide-react';
import clsx from 'clsx';

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
};

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const NAV_INTENTS: { pattern: RegExp; href: string; say: string }[] = [
  { pattern: /\b(new )?launch\b|business creation|start a business|from idea to/i, href: '/launch', say: 'Opening AVEL Launch.' },
  { pattern: /complian|legal requirement|unresolved legal|legal dashboard/i, href: '/compliance', say: 'Opening the Compliance Dashboard.' },
  { pattern: /decision room|\bdecisions?\b/i, href: '/decisions', say: 'Opening the Decision Room.' },
  { pattern: /digital twin|\btwin\b/i, href: '/twin', say: 'Opening the Business Digital Twin.' },
  { pattern: /simulat/i, href: '/simulations', say: 'Opening the Simulator.' },
  { pattern: /opportunity radar|opportunit|\bdiscover\b|\bresearch\b/i, href: '/discover', say: 'Opening the Opportunity Radar.' },
  { pattern: /knowledge/i, href: '/knowledge', say: 'Opening the Knowledge Center.' },
  { pattern: /command center|\bdashboard\b|\bhome\b/i, href: '/command', say: 'Opening the Command Center.' },
  { pattern: /\bideas?\b|idea (tree|universe)/i, href: '/ideas', say: 'Opening Ideas.' },
  { pattern: /\bprojects?\b/i, href: '/projects', say: 'Opening Projects.' },
  { pattern: /\btasks?\b/i, href: '/tasks', say: 'Opening Tasks.' },
  { pattern: /\bagents?\b|agent h q|agent headquarters/i, href: '/agents', say: 'Opening Agents.' },
  { pattern: /\bactivity\b|\blog\b/i, href: '/activity', say: 'Opening Activity.' },
  { pattern: /analytics/i, href: '/analytics', say: 'Opening Business Analytics.' },
];

function routeForTranscript(text: string): { href: string; say: string; isCommand: boolean } {
  const clean = text.trim();
  for (const intent of NAV_INTENTS) {
    if (intent.pattern.test(clean)) return { href: intent.href, say: intent.say, isCommand: true };
  }
  // Everything else becomes a real Business Brain question, with the transcript in the query string.
  return { href: `/brain?q=${encodeURIComponent(clean)}`, say: 'Asking the Business Brain.', isCommand: false };
}

export function VoiceControl() {
  const router = useRouter();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [outputSupported, setOutputSupported] = useState(false);
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [starting, setStarting] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const startTimerRef = useRef<number | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const finalRef = useRef('');
  const handledRef = useRef(false);

  const clearStartTimer = useCallback(() => {
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    setSupported(!!getRecognitionCtor());
    setOutputSupported(typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined');
    return () => {
      if (startTimerRef.current !== null) window.clearTimeout(startTimerRef.current);
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const speak = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = document.documentElement.lang || 'en-US';
      u.rate = 1;
      window.speechSynthesis.speak(u);
    } catch {
      /* voice output is optional; navigation still happens */
    }
  }, []);

  const handleTranscript = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const route = routeForTranscript(clean);
      setTranscript(clean);
      setMessage(`${route.isCommand ? 'Command' : 'Question'} recognised · ${route.say}`);
      speak(route.say);
      router.push(route.href);
      window.setTimeout(() => {
        setOpen(false);
        setListening(false);
        setStarting(false);
        setInterim('');
      }, 650);
    },
    [router, speak]
  );

  function startListening() {
    setMessage(null);
    setTranscript('');
    setInterim('');
    finalRef.current = '';
    handledRef.current = false;
    clearStartTimer();
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setSupported(false);
      setMessage('This browser does not support the Web Speech API for speech recognition. Use a current Chromium-based browser (Chrome or Edge) or type in Ask Brain.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = document.documentElement.lang || 'en-US';
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        clearStartTimer();
        setStarting(false);
        setListening(true);
        setMessage(null);
      };
      rec.onresult = (event: any) => {
        let finalText = '';
        let interimText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const t = String(result[0]?.transcript ?? '');
          if (result.isFinal) finalText += t;
          else interimText += t;
        }
        if (interimText) setInterim(interimText);
        if (finalText) {
          finalRef.current = `${finalRef.current} ${finalText}`.trim();
          setTranscript(finalRef.current);
          setInterim('');
          if (!handledRef.current) {
            handledRef.current = true;
            handleTranscript(finalRef.current);
          }
        }
      };
      rec.onerror = (event: any) => {
        clearStartTimer();
        const code = String(event?.error ?? 'unknown');
        if (code === 'not-allowed' || code === 'service-not-allowed') setMessage('Microphone access was blocked. Allow microphone access for this site and try again.');
        else if (code === 'no-speech') setMessage('No speech was detected. Try again and speak clearly.');
        else if (code === 'network') setMessage('Speech recognition needs a network connection from the browser. Check your connection and try again.');
        else if (code === 'aborted') setMessage('Listening stopped.');
        else setMessage(`Speech recognition error: ${code}. You can type your question in Ask Brain instead.`);
        setStarting(false);
        setListening(false);
      };
      rec.onend = () => {
        clearStartTimer();
        setStarting(false);
        setListening(false);
        if (finalRef.current && !handledRef.current) {
          handledRef.current = true;
          handleTranscript(finalRef.current);
        }
      };
      recRef.current = rec;
      setStarting(true);
      // Start after the popover paints, so a slow browser permission prompt never blocks the UI.
      window.setTimeout(() => {
        try {
          rec.start();
        } catch (err) {
          clearStartTimer();
          setStarting(false);
          setListening(false);
          setMessage(err instanceof Error ? `Could not start speech recognition: ${err.message}` : 'Could not start speech recognition in this browser.');
        }
      }, 0);
      startTimerRef.current = window.setTimeout(() => {
        startTimerRef.current = null;
        if (finalRef.current || handledRef.current) return;
        setStarting(false);
        setListening(false);
        setMessage('Speech recognition did not start. Check microphone permission for this site, then try again or type in Ask Brain.');
        try {
          rec.abort();
        } catch {
          /* ignore */
        }
      }, 15000);
    } catch (err) {
      clearStartTimer();
      setMessage(err instanceof Error ? `Could not start speech recognition: ${err.message}` : 'Could not start speech recognition in this browser.');
      setStarting(false);
      setListening(false);
    }
  }

  function stopListening() {
    clearStartTimer();
    try {
      recRef.current?.stop();
    } catch {
      /* ignore */
    }
    setStarting(false);
    setListening(false);
  }

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      clearStartTimer();
      setStarting(false);
      setListening(false);
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, clearStartTimer]);

  const statusText = supported === null ? '' : supported ? 'Voice commands use your browser speech recognition and voice synthesis.' : 'Speech recognition is not available in this browser.';

  return (
    <div className="relative">
      <button
        type="button"
        ref={buttonRef}
        onClick={() => {
          if (open && (listening || starting)) {
            stopListening();
            setOpen(false);
          } else if (open) {
            setOpen(false);
          } else {
            setOpen(true);
            startListening();
          }
        }}
        className={clsx(
          'relative inline-flex h-9 w-9 items-center justify-center rounded-xl border transition',
          listening || starting
            ? 'border-rose-400/45 bg-rose-500/15 text-rose-200'
            : 'border-white/[0.07] bg-white/[0.03] text-mist-300 hover:border-white/15 hover:bg-white/[0.06] hover:text-mist-100'
        )}
        aria-label={listening || starting ? 'Stop voice command' : 'Voice command'}
        aria-expanded={open}
        title="Voice command"
      >
        {listening || starting ? <Square size={13} className="fill-current" /> : <Mic size={16} />}
        {listening || starting ? <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-rose-400" /> : null}
      </button>

      {open ? (
        <div
          className="glass-strong absolute right-0 top-11 z-[120] w-[min(88vw,340px)] rounded-2xl border border-white/10 p-3.5 shadow-lift"
          role="dialog"
          aria-label="Voice command"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[12.5px] font-semibold text-mist-50">Voice Command Center</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-mist-400">{statusText}</p>
            </div>
            <button
              type="button"
              ref={closeRef}
              onClick={() => {
                if (listening || starting) stopListening();
                setOpen(false);
                buttonRef.current?.focus();
              }}
              className="rounded-md p-1 text-mist-400 hover:bg-white/10 hover:text-mist-100"
              aria-label="Close voice command"
            >
              <X size={13} />
            </button>
          </div>

          <div className="mt-3 rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5" aria-live="polite">
            {listening ? (
              <p className="flex items-center gap-2 text-[12px] text-rose-200">
                <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" /> Listening… speak now
              </p>
            ) : starting ? (
              <p className="flex items-center gap-2 text-[12px] text-amber-200">
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" /> Starting microphone… allow microphone access if your browser asks
              </p>
            ) : (
              <p className="text-[12px] text-mist-400">{supported ? 'Microphone is idle. Select the mic to speak again.' : 'Use the mic in a supported browser.'}</p>
            )}
            {interim ? <p className="mt-1.5 text-[13px] italic text-mist-300">“{interim}”</p> : null}
            {transcript ? <p className="mt-1.5 text-[13px] font-medium text-mist-50">“{transcript}”</p> : null}
            {message ? <p className="mt-2 text-[11.5px] leading-relaxed text-amber-200">{message}</p> : null}
          </div>

          <p className="mt-2.5 text-[11px] leading-relaxed text-mist-500">
            Try: “Open AVEL Launch”, “Find unresolved legal requirements”, “Open the Decision Room”, “How is my business doing?”, or “Check the launch roadmap”.
          </p>
          {supported === false ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                router.push('/brain');
              }}
              className="btn btn-secondary btn-sm mt-3 w-full"
            >
              Ask Brain by typing instead
            </button>
          ) : null}
          {outputSupported ? null : <p className="mt-2 text-[10.5px] text-mist-500">Voice output is not supported in this browser; spoken confirmations will be skipped.</p>}
        </div>
      ) : null}
    </div>
  );
}
