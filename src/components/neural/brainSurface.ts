/**
 * Loads the anatomical particle surface built by scripts/build-brain-surface.ts.
 * The binary stores quantised positions, normals, fold depth and a random seed
 * for every surface point, plus sparse interior core points.
 */

export interface BrainSurface {
  positions: Float32Array;
  normals: Float32Array;
  folds: Float32Array;
  seeds: Float32Array;
  count: number;
  corePositions: Float32Array;
  coreSeeds: Float32Array;
  coreCount: number;
}

const ASSET_URL = '/neural/brain.bin';

function parse(buffer: ArrayBuffer): BrainSurface {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (buffer.byteLength < 20 || magic !== 'AVBR' || view.getUint32(4, true) !== 1) throw new Error('Unsupported brain asset');
  const count = view.getUint32(8, true);
  const coreCount = view.getUint32(12, true);
  const scale = view.getFloat32(16, true);
  if (count < 1000 || count > 400_000 || coreCount > 50_000 || !(scale > 0)) throw new Error('Corrupt brain asset');
  const expected = 20 + count * 11 + coreCount * 7;
  if (buffer.byteLength < expected) throw new Error('Truncated brain asset');
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const folds = new Float32Array(count);
  const seeds = new Float32Array(count);
  const corePositions = new Float32Array(coreCount * 3);
  const coreSeeds = new Float32Array(coreCount);

  let off = 20;
  for (let i = 0; i < count; i++) {
    positions[i * 3] = view.getInt16(off, true) / scale;
    positions[i * 3 + 1] = view.getInt16(off + 2, true) / scale;
    positions[i * 3 + 2] = view.getInt16(off + 4, true) / scale;
    off += 6;
  }
  for (let i = 0; i < count; i++) {
    normals[i * 3] = view.getInt8(off) / 127;
    normals[i * 3 + 1] = view.getInt8(off + 1) / 127;
    normals[i * 3 + 2] = view.getInt8(off + 2) / 127;
    off += 3;
  }
  for (let i = 0; i < count; i++) folds[i] = view.getUint8(off++) / 255;
  for (let i = 0; i < count; i++) seeds[i] = view.getUint8(off++) / 255;
  for (let i = 0; i < coreCount; i++) {
    corePositions[i * 3] = view.getInt16(off, true) / scale;
    corePositions[i * 3 + 1] = view.getInt16(off + 2, true) / scale;
    corePositions[i * 3 + 2] = view.getInt16(off + 4, true) / scale;
    off += 6;
    coreSeeds[i] = view.getUint8(off++) / 255;
  }
  return { positions, normals, folds, seeds, count, corePositions, coreSeeds, coreCount };
}

let cache: Promise<BrainSurface> | null = null;

export function loadBrainSurface(): Promise<BrainSurface> {
  if (!cache) {
    cache = fetch(ASSET_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Brain asset ${res.status}`);
        return res.arrayBuffer();
      })
      .then(parse)
      .catch((err) => {
        cache = null;
        throw err;
      });
  }
  return cache;
}

/** Keeps every Nth point for low-power devices. */
export function subsample(surface: BrainSurface, stride: number): BrainSurface {
  if (stride <= 1) return surface;
  const count = Math.ceil(surface.count / stride);
  const coreCount = Math.ceil(surface.coreCount / stride);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const folds = new Float32Array(count);
  const seeds = new Float32Array(count);
  const corePositions = new Float32Array(coreCount * 3);
  const coreSeeds = new Float32Array(coreCount);
  for (let i = 0; i < count; i++) {
    const src = i * stride;
    positions[i * 3] = surface.positions[src * 3];
    positions[i * 3 + 1] = surface.positions[src * 3 + 1];
    positions[i * 3 + 2] = surface.positions[src * 3 + 2];
    normals[i * 3] = surface.normals[src * 3];
    normals[i * 3 + 1] = surface.normals[src * 3 + 1];
    normals[i * 3 + 2] = surface.normals[src * 3 + 2];
    folds[i] = surface.folds[src];
    seeds[i] = surface.seeds[src];
  }
  for (let i = 0; i < coreCount; i++) {
    const src = i * stride;
    corePositions[i * 3] = surface.corePositions[src * 3];
    corePositions[i * 3 + 1] = surface.corePositions[src * 3 + 1];
    corePositions[i * 3 + 2] = surface.corePositions[src * 3 + 2];
    coreSeeds[i] = surface.coreSeeds[src];
  }
  return { positions, normals, folds, seeds, count, corePositions, coreSeeds, coreCount };
}
