/**
 * Geometry helpers for the neural brain signals.
 *
 * The brain surface itself comes from the anatomical asset in brainSurface.ts.
 * These helpers only build the curved pathways that real signals travel along.
 */

export type Quality = 'high' | 'low';

export type V3 = [number, number, number];

/** Where an input signal enters the brain (in front of the frontal pole). */
export const OUTSIDE_POINT: V3 = [0.0, 0.18, 1.62];

/** Where completed output signals leave the brain (above the top). */
export const OUTSIDE_OUT: V3 = [0.12, 1.36, 0.62];

export interface Curve {
  a: V3;
  c: V3;
  b: V3;
}

/** Curved pathway between two points; bows through the deep core like a real tract. */
export function signalCurve(a: V3, b: V3, seed: number): Curve {
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const mz = (a[2] + b[2]) / 2;
  const bowX = Math.sin(seed * 12.9898) * 0.16;
  const bowY = Math.cos(seed * 78.233) * 0.13;
  const bowZ = Math.sin(seed * 37.719) * 0.16;
  return {
    a,
    b,
    // Pull the control point toward the brain core so paths run inside white matter.
    c: [mx * 0.68 + bowX, my * 0.68 + 0.03 + bowY, mz * 0.68 + bowZ],
  };
}

/** Point on a quadratic curve at t (0..1). */
export function curvePoint(curve: Curve, t: number, out: V3): V3 {
  const u = 1 - t;
  out[0] = u * u * curve.a[0] + 2 * u * t * curve.c[0] + t * t * curve.b[0];
  out[1] = u * u * curve.a[1] + 2 * u * t * curve.c[1] + t * t * curve.b[1];
  out[2] = u * u * curve.a[2] + 2 * u * t * curve.c[2] + t * t * curve.b[2];
  return out;
}

/** A point just beside a region anchor, used to start or end a signal at the region. */
export function approachPoint(center: V3, toward: V3, distance = 0.06): V3 {
  const dx = toward[0] - center[0];
  const dy = toward[1] - center[1];
  const dz = toward[2] - center[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  return [center[0] + (dx / len) * distance, center[1] + (dy / len) * distance, center[2] + (dz / len) * distance];
}
