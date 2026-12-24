/**
 * Builds the particle surface for the AVEL BRAIN neural core.
 *
 * Generates an anatomical human brain as a signed distance field (two cerebral
 * hemispheres, frontal / parietal / occipital / temporal lobes, cerebellum,
 * brainstem, longitudinal and Sylvian fissures, gyri and sulci), projects a
 * dense set of surface samples onto it and writes a compact binary asset to
 * public/neural/brain.bin.
 *
 * Run: npx tsx scripts/build-brain-surface.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

type V3 = [number, number, number];

const SPACING = 0.0058; // target distance between surface points (world units)
const ATTEMPTS = 620_000;
const CORE_COUNT = 5200;
const POS_SCALE = 8000; // Int16 quantisation, range ±4.09

// ---------------------------------------------------------------------------
// Deterministic noise
// ---------------------------------------------------------------------------

function hash3(ix: number, iy: number, iz: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const u = fade(fx);
  const v = fade(fy);
  const w = fade(fz);
  const c000 = hash3(ix, iy, iz);
  const c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz);
  const c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1);
  const c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1);
  const c111 = hash3(ix + 1, iy + 1, iz + 1);
  const x00 = c000 + (c100 - c000) * u;
  const x10 = c010 + (c110 - c010) * u;
  const x01 = c001 + (c101 - c001) * u;
  const x11 = c011 + (c111 - c011) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}

function fbm(x: number, y: number, z: number, octaves: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * f + i * 13.7, y * f - i * 7.3, z * f + i * 5.1);
    norm += amp;
    amp *= 0.5;
    f *= 2.07;
  }
  return sum / norm;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Anatomy
// ---------------------------------------------------------------------------

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(a: number, b: number, x: number): number {
  return clamp01((x - a) / (b - a));
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

function ell(p: V3, c: V3, r: V3): number {
  const px = (p[0] - c[0]) / r[0];
  const py = (p[1] - c[1]) / r[1];
  const pz = (p[2] - c[2]) / r[2];
  const k0 = Math.hypot(px, py, pz);
  const k1 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
  return (k0 * (k0 - 1)) / Math.max(k1, 1e-6);
}

function capsule(p: V3, a: V3, b: V3, r: number): number {
  const pax = p[0] - a[0];
  const pay = p[1] - a[1];
  const paz = p[2] - a[2];
  const bax = b[0] - a[0];
  const bay = b[1] - a[1];
  const baz = b[2] - a[2];
  const h = clamp01((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz));
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

interface Lobe {
  c: V3;
  r: V3;
}

/** Outer envelope pieces that seed surface sampling (one set per hemisphere). */
function seedPieces(): Lobe[] {
  const pieces: Lobe[] = [];
  for (const s of [-1, 1]) {
    pieces.push({ c: [s * 0.29, 0.08, 0.42], r: [0.30, 0.40, 0.44] }); // frontal
    pieces.push({ c: [s * 0.32, 0.22, -0.10], r: [0.33, 0.42, 0.46] }); // parietal
    pieces.push({ c: [s * 0.28, 0.02, -0.48], r: [0.28, 0.36, 0.36] }); // occipital
    pieces.push({ c: [s * 0.375, -0.2, 0.04], r: [0.235, 0.225, 0.43] }); // temporal
    pieces.push({ c: [s * 0.33, 0.07, 0.10], r: [0.31, 0.44, 0.60] }); // central mass
    pieces.push({ c: [s * 0.19, -0.37, -0.55], r: [0.23, 0.16, 0.23] }); // cerebellum
  }
  return pieces;
}

/**
 * Gyri / sulci field: returns 1 on a fold crest and 0 in the depth of a sulcus.
 * Two warped ridged noise layers: fine cortical folds and broader lobular ones.
 */
function foldHeight(p: V3): number {
  // Strong domain warp gives the winding, worm-like gyri of a real cortex.
  const qx = p[0] * 2.3;
  const qy = p[1] * 2.3;
  const qz = p[2] * 2.3;
  const wx = p[0] + 0.16 * noise3(qx + 1.7, qy, qz) + 0.05 * noise3(qx * 2.1 - 4.2, qy * 2.1, qz * 2.1);
  const wy = p[1] + 0.16 * noise3(qx, qy + 5.1, qz) + 0.05 * noise3(qx * 2.1, qy * 2.1 + 2.9, qz * 2.1);
  const wz = p[2] + 0.16 * noise3(qx, qy, qz + 9.4) + 0.05 * noise3(qx * 2.1, qy * 2.1, qz * 2.1 - 6.3);
  const fine = fbm(wx * 8.2, wy * 8.2, wz * 8.2, 3);
  const ridge = 1 - Math.min(1, Math.abs(fine) * 1.9);
  const major = fbm(wx * 3.9 + 11.2, wy * 3.9 - 3.4, wz * 3.9 + 7.1, 2);
  const lobe = 1 - Math.min(1, Math.abs(major) * 1.7);
  return clamp01(Math.pow(ridge, 0.7) * 0.58 + Math.pow(lobe, 0.8) * 0.42);
}

const FOLD_AMP = 0.095;

function brainSdf(p: V3): number {
  // Cerebral hemispheres.
  let dc = 1e9;
  for (const s of [-1, 1]) {
    let h = ell(p, [s * 0.29, 0.08, 0.42], [0.30, 0.40, 0.44]);
    h = smin(h, ell(p, [s * 0.32, 0.22, -0.10], [0.33, 0.42, 0.46]), 0.10);
    h = smin(h, ell(p, [s * 0.28, 0.02, -0.48], [0.28, 0.36, 0.36]), 0.10);
    h = smin(h, ell(p, [s * 0.375, -0.2, 0.04], [0.235, 0.225, 0.43]), 0.11);
    h = smin(h, ell(p, [s * 0.33, 0.07, 0.10], [0.31, 0.44, 0.60]), 0.12);
    dc = Math.min(dc, h);
  }
  // Cortical folds.
  const fold = foldHeight(p);
  let d = dc - FOLD_AMP * (fold - 0.5);

  // Cerebellum with fine horizontal folia.
  let cb = smin(
    ell(p, [0.19, -0.37, -0.55], [0.23, 0.16, 0.23]),
    ell(p, [-0.19, -0.37, -0.55], [0.23, 0.16, 0.23]),
    0.04
  );
  cb -= 0.010 * Math.sin((p[1] + 0.03 * noise3(p[0] * 6, p[1] * 6, p[2] * 6)) * 58.0);
  d = smin(d, cb, 0.06);

  // Brainstem.
  const stem = capsule(p, [0, -0.36, -0.36], [0, -0.93, -0.22], 0.095);
  d = smin(d, stem, 0.08);

  // Longitudinal fissure between hemispheres.
  d = smax(d, -ell(p, [0, 0.42, -0.02], [0.034, 0.30, 0.80]), 0.035);

  // Sylvian fissure on both lateral sides: curved groove, low at the front and rising toward the back.
  for (const s of [-1, 1]) {
    const zr = p[2] - 0.05;
    const wobble = 0.012 * noise3(p[0] * 3.1 + s * 2.0, p[1] * 3.1, p[2] * 3.1);
    const q: V3 = [p[0], p[1] + 0.055 + 0.15 * zr - 0.022 * Math.sin(zr * 4.2) + wobble, p[2]];
    d = smax(d, -ell(q, [s * 0.62, 0.0, 0.04], [0.105, 0.04, 0.36]), 0.055);
  }
  return d;
}

function grad(p: V3): V3 {
  const e = 0.0024;
  const a = brainSdf([p[0] + e, p[1] - e, p[2] - e]);
  const b = brainSdf([p[0] - e, p[1] - e, p[2] + e]);
  const c = brainSdf([p[0] - e, p[1] + e, p[2] - e]);
  const d = brainSdf([p[0] + e, p[1] + e, p[2] + e]);
  const k = 1 / (4 * e);
  return [(a - b - c + d) * k, (-a - b + c + d) * k, (-a + b - c + d) * k];
}

/** Project a point onto the zero level set of the brain SDF. */
function project(p: V3): { p: V3; ok: boolean } {
  const q: V3 = [p[0], p[1], p[2]];
  for (let i = 0; i < 14; i++) {
    const d = brainSdf(q);
    if (Math.abs(d) < 0.0006) return { p: q, ok: true };
    const g = grad(q);
    const len2 = g[0] * g[0] + g[1] * g[1] + g[2] * g[2];
    if (len2 < 1e-8) return { p: q, ok: false };
    let step = (d / len2) * 0.82;
    const len = Math.hypot(g[0] * step, g[1] * step, g[2] * step);
    if (len > 0.06) step *= 0.06 / len;
    q[0] -= g[0] * step;
    q[1] -= g[1] * step;
    q[2] -= g[2] * step;
  }
  return { p: q, ok: Math.abs(brainSdf(q)) < 0.004 };
}

function ellipsoidArea(r: V3): number {
  const p = 1.6;
  const a = Math.pow(r[0] * r[1], p);
  const b = Math.pow(r[0] * r[2], p);
  const c = Math.pow(r[1] * r[2], p);
  return 4 * Math.PI * Math.pow((a + b + c) / 3, 1 / p);
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

const t0 = Date.now();
const rand = mulberry32(20261224);

const pieces = seedPieces();
const areas = pieces.map((s) => ellipsoidArea(s.r));
const areaSum = areas.reduce((a, b) => a + b, 0);

const cell = SPACING;
const grid = new Map<number, number[]>();
const keep: V3[] = [];

function gridKey(ix: number, iy: number, iz: number): number {
  return (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) | 0;
}

function farEnough(q: V3): boolean {
  const ix = Math.floor(q[0] / cell);
  const iy = Math.floor(q[1] / cell);
  const iz = Math.floor(q[2] / cell);
  const min2 = (SPACING * 0.82) * (SPACING * 0.82);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(gridKey(ix + dx, iy + dy, iz + dz));
        if (!list) continue;
        for (const idx of list) {
          const o = keep[idx];
          const ddx = o[0] - q[0];
          const ddy = o[1] - q[1];
          const ddz = o[2] - q[2];
          if (ddx * ddx + ddy * ddy + ddz * ddz < min2) return false;
        }
      }
    }
  }
  return true;
}

function insert(q: V3): void {
  const idx = keep.length;
  keep.push(q);
  const key = gridKey(Math.floor(q[0] / cell), Math.floor(q[1] / cell), Math.floor(q[2] / cell));
  const list = grid.get(key);
  if (list) list.push(idx);
  else grid.set(key, [idx]);
}

for (let pi = 0; pi < pieces.length; pi++) {
  const piece = pieces[pi];
  const attempts = Math.round((ATTEMPTS * areas[pi]) / areaSum);
  for (let i = 0; i < attempts; i++) {
    // Uniform direction on the unit sphere.
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dir: V3 = [Math.cos(theta) * s, u, Math.sin(theta) * s];
    const seedP: V3 = [
      piece.c[0] + dir[0] * piece.r[0],
      piece.c[1] + dir[1] * piece.r[1],
      piece.c[2] + dir[2] * piece.r[2],
    ];
    const res = project(seedP);
    if (!res.ok) continue;
    if (Math.abs(res.p[0]) > 0.95 || res.p[1] > 0.82 || res.p[1] < -1.05 || Math.abs(res.p[2]) > 1.05) continue;
    if (!farEnough(res.p)) continue;
    insert(res.p);
    if (keep.length >= 200_000) break;
  }
  if (keep.length >= 200_000) break;
}

process.stdout.write(`surface points: ${keep.length} (${((Date.now() - t0) / 1000).toFixed(1)}s)\n`);

// Core points: sparse deep-blue interior points for volumetric depth.
const core: V3[] = [];
let coreTries = 0;
while (core.length < CORE_COUNT && coreTries < 120_000) {
  coreTries++;
  const q: V3 = [(rand() * 2 - 1) * 0.62, -0.45 + rand() * 0.98, -0.74 + rand() * 1.58];
  const d = brainSdf(q);
  if (d < -0.07 && d > -0.42) core.push(q);
}
process.stdout.write(`core points: ${core.length}\n`);

// Quantise and write.
const surfaceBytes = keep.length * 11;
const coreBytes = core.length * 7;
const buf = new ArrayBuffer(20 + surfaceBytes + coreBytes);
const view = new DataView(buf);
const bytes = new Uint8Array(buf);
bytes.set([0x41, 0x56, 0x42, 0x52], 0); // 'AVBR'
view.setUint32(4, 1, true);
view.setUint32(8, keep.length, true);
view.setUint32(12, core.length, true);
view.setFloat32(16, POS_SCALE, true);

let off = 20;
for (let i = 0; i < keep.length; i++) {
  const q = keep[i];
  view.setInt16(off, Math.max(-32767, Math.min(32767, Math.round(q[0] * POS_SCALE))), true);
  view.setInt16(off + 2, Math.max(-32767, Math.min(32767, Math.round(q[1] * POS_SCALE))), true);
  view.setInt16(off + 4, Math.max(-32767, Math.min(32767, Math.round(q[2] * POS_SCALE))), true);
  off += 6;
}
for (let i = 0; i < keep.length; i++) {
  const g = grad(keep[i]);
  const len = Math.hypot(g[0], g[1], g[2]) || 1;
  for (let k = 0; k < 3; k++) {
    view.setInt8(off + k, Math.max(-127, Math.min(127, Math.round((g[k] / len) * 127))));
  }
  off += 3;
}
for (let i = 0; i < keep.length; i++) {
  const f = foldHeight(keep[i]);
  view.setUint8(off++, Math.round(clamp01(f) * 255));
}
for (let i = 0; i < keep.length; i++) {
  view.setUint8(off++, Math.floor(rand() * 256));
}
for (let i = 0; i < core.length; i++) {
  const q = core[i];
  view.setInt16(off, Math.round(q[0] * POS_SCALE), true);
  view.setInt16(off + 2, Math.round(q[1] * POS_SCALE), true);
  view.setInt16(off + 4, Math.round(q[2] * POS_SCALE), true);
  off += 6;
  view.setUint8(off++, Math.floor(rand() * 256));
}

const out = resolve(process.cwd(), 'public/neural/brain.bin');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(buf));
process.stdout.write(`wrote ${out} (${(buf.byteLength / 1024).toFixed(0)} KB) in ${((Date.now() - t0) / 1000).toFixed(1)}s\n`);
