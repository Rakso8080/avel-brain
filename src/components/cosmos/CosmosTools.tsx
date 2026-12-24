'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, Link2, Search, X } from 'lucide-react';
import clsx from 'clsx';

export interface CosmosToolItem {
  key: string;
  label: string;
  sub?: string;
}

/**
 * Small toolbar inside a 3D scene frame:
 *  - search: type a name, pick a real object; the host selects it and the camera flies there
 *  - share: copies a link with the selected object in the URL (?sel=key)
 *  - snapshot: saves the current scene frame as a PNG image
 */
export function CosmosViewTools({
  items,
  onPick,
  selection,
  className,
}: {
  items: CosmosToolItem[];
  onPick: (key: string) => void;
  selection: string | null;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const saveTimer = useRef<number | null>(null);

  // Keep the selected object in the URL so the view can be shared.
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (selection) url.searchParams.set('sel', selection);
      else if (url.searchParams.has('sel')) url.searchParams.delete('sel');
      else return;
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      /* ignore */
    }
  }, [selection]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    },
    []
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? items.filter((i) => `${i.label} ${i.sub ?? ''}`.toLowerCase().includes(q)) : items;
    return list.slice(0, 7);
  }, [items, query]);

  function pick(key: string) {
    onPick(key);
    setOpen(false);
    setQuery('');
  }

  async function share() {
    try {
      const url = new URL(window.location.href);
      if (selection) url.searchParams.set('sel', selection);
      const text = url.toString();
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopied(true);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  }

  function snapshot() {
    try {
      const frame = rootRef.current?.closest('.scene-frame') ?? rootRef.current?.parentElement;
      const canvases = frame ? Array.from(frame.querySelectorAll('canvas')) : [];
      const canvas = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0] as HTMLCanvasElement | undefined;
      if (!canvas) return;
      const save = (blob: Blob | null) => {
        if (!blob) return;
        const a = document.createElement('a');
        const url = URL.createObjectURL(blob);
        a.href = url;
        a.download = `avel-brain-scene-${new Date().toISOString().slice(0, 10)}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        setSaved(true);
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => setSaved(false), 1600);
      };
      if (canvas.toBlob) canvas.toBlob(save, 'image/png');
      else {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = 'avel-brain-scene.png';
        a.click();
      }
    } catch {
      /* canvas blocked */
    }
  }

  return (
    <div
      ref={rootRef}
      className={clsx('z-30 flex flex-col items-start gap-2', className ?? 'absolute bottom-3 left-3')}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {open ? (
        <div className="w-[250px] overflow-hidden rounded-xl border border-white/10 bg-[#040a14]/95 shadow-2xl backdrop-blur">
          <div className="flex items-center gap-2 border-b border-white/[0.07] px-2.5 py-2">
            <Search size={12} className="shrink-0 text-cyan-300/90" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false);
                if (e.key === 'Enter' && results[0]) pick(results[0].key);
              }}
              placeholder="Find in this scene…"
              aria-label="Search objects in this scene"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-mist-100 outline-none placeholder:text-mist-500"
            />
            <button type="button" onClick={() => setOpen(false)} aria-label="Close scene search" className="rounded p-1 text-mist-500 hover:text-mist-100">
              <X size={12} />
            </button>
          </div>
          <div className="max-h-[190px] overflow-y-auto p-1">
            {results.length === 0 ? (
              <p className="px-2 py-3 text-center text-[11px] text-mist-500">No match in this scene.</p>
            ) : (
              results.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => pick(r.key)}
                  className={clsx(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.07]',
                    selection === r.key && 'bg-azure-500/15'
                  )}
                >
                  <span className="min-w-0 truncate text-[11.5px] text-mist-100">{r.label}</span>
                  {r.sub ? <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.1em] text-mist-500">{r.sub}</span> : null}
                </button>
              ))
            )}
          </div>
          <p className="border-t border-white/[0.07] px-2.5 py-1.5 text-[10px] text-mist-500">Pick a result and the camera moves to it.</p>
        </div>
      ) : null}
      <div className="flex items-center gap-0.5 rounded-md border border-white/[0.08] bg-[#040910]/75 p-0.5 backdrop-blur">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Search this scene"
          aria-expanded={open}
          title="Search this scene"
          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-mist-400 transition hover:bg-white/8 hover:text-mist-100"
        >
          <Search size={13} />
        </button>
        <button
          type="button"
          onClick={share}
          aria-label="Copy a link to this view"
          title={copied ? 'Link copied' : selection ? 'Copy link to this selected view' : 'Copy link to this view'}
          className={clsx(
            'inline-flex h-7 w-7 items-center justify-center rounded-[4px] transition hover:bg-white/8 hover:text-mist-100',
            copied ? 'text-cyan-200' : 'text-mist-400'
          )}
        >
          {copied ? <Check size={13} /> : <Link2 size={13} />}
        </button>
        <button
          type="button"
          onClick={snapshot}
          aria-label="Save this scene as an image"
          title={saved ? 'Image saved' : 'Save this scene as an image'}
          className={clsx(
            'inline-flex h-7 w-7 items-center justify-center rounded-[4px] transition hover:bg-white/8 hover:text-mist-100',
            saved ? 'text-cyan-200' : 'text-mist-400'
          )}
        >
          {saved ? <Check size={13} /> : <Camera size={13} />}
        </button>
      </div>
    </div>
  );
}
