'use client';

import { useEffect, useState } from 'react';

/**
 * Optional sound for the 3D scenes. Off by default. The user turns it on in the
 * header or the phone menu; the choice is stored in localStorage and broadcast
 * with a window event. Sounds are soft WebAudio tones made on the device.
 */

const KEY = 'avel.cosmos.sound';
export const SOUND_EVENT = 'avel:cosmos-sound';

export type BrainSoundKind = 'signal' | 'done' | 'waiting' | 'error';

export function isSoundEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function setSoundEnabled(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* storage blocked: still broadcast the change for this tab */
  }
  window.dispatchEvent(new Event(SOUND_EVENT));
  if (!on) stopAll();
  else playBrainTone('done');
}

export function useSoundEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const update = () => setEnabled(isSoundEnabled());
    update();
    window.addEventListener(SOUND_EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(SOUND_EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return enabled;
}

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!ctx) ctx = new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

const TONES: Record<BrainSoundKind, { notes: number[]; dur: number; gain: number; type: OscillatorType }> = {
  signal: { notes: [520, 660], dur: 0.16, gain: 0.035, type: 'sine' },
  done: { notes: [523.25, 659.25, 783.99], dur: 0.28, gain: 0.045, type: 'sine' },
  waiting: { notes: [392, 466.16], dur: 0.24, gain: 0.04, type: 'triangle' },
  error: { notes: [311.13, 233.08], dur: 0.22, gain: 0.04, type: 'triangle' },
};

/** Play one short soft tone. Safe to call anywhere; does nothing without WebAudio. */
export function playBrainTone(kind: BrainSoundKind): void {
  const ac = audio();
  if (!ac) return;
  const spec = TONES[kind];
  const start = ac.currentTime + 0.01;
  spec.notes.forEach((freq, i) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const t0 = start + i * spec.dur * 0.42;
    osc.type = spec.type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(spec.gain, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + spec.dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + spec.dur + 0.03);
  });
}

function stopAll(): void {
  if (ctx && ctx.state !== 'closed') {
    try {
      void ctx.close();
    } catch {
      /* ignore */
    }
  }
  ctx = null;
}
