'use client';

import { useEffect, useState } from 'react';

/**
 * Motion preference for the 3D scenes. The OS "reduce motion" setting always
 * wins; otherwise the user can switch motion off in the app header. The choice
 * is stored in localStorage and broadcast with a window event.
 */

const KEY = 'avel.cosmos.motion';
export const MOTION_EVENT = 'avel:cosmos-motion';

export function isMotionReduced(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    return window.localStorage.getItem(KEY) === 'reduced';
  } catch {
    return false;
  }
}

export function setMotionReduced(reduced: boolean): void {
  try {
    window.localStorage.setItem(KEY, reduced ? 'reduced' : 'full');
  } catch {
    /* storage blocked: still broadcast the change for this tab */
  }
  window.dispatchEvent(new Event(MOTION_EVENT));
}

export function useMotionReduced(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const update = () => setReduced(isMotionReduced());
    update();
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onCustom = () => update();
    mq.addEventListener?.('change', update);
    window.addEventListener(MOTION_EVENT, onCustom);
    window.addEventListener('storage', onCustom);
    return () => {
      mq.removeEventListener?.('change', update);
      window.removeEventListener(MOTION_EVENT, onCustom);
      window.removeEventListener('storage', onCustom);
    };
  }, []);
  return reduced;
}
