'use client';

/**
 * Shared luminous-particle kit for the non-brain 3D scenes (Agents HQ, Knowledge,
 * Memory map, Business Twin, Ideas). It reuses the same shader language, palette,
 * atmosphere, bloom and pill labels as the neural brain so every 3D model in the
 * product reads as one visual family.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import clsx from 'clsx';
import { sceneProfile } from '@/components/three/Holo';

export type V3 = [number, number, number];

export const ICE_DEEP: V3 = [0.01, 0.04, 0.2];
export const ICE_COBALT: V3 = [0.05, 0.22, 0.85];
export const ICE_CYAN: V3 = [0.32, 0.72, 1.0];
export const ICE_WHITE: V3 = [0.9, 0.97, 1.0];

export const COSMOS_BG = '#01030a';

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Smooth 3D value noise, deterministic, for procedural planet / nebula forms. */
export function noise3(x: number, y: number, z: number): number {
  const h = (ix: number, iy: number, iz: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967295;
  };
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  let fx = x - ix;
  let fy = y - iy;
  let fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(ix, iy, iz), h(ix + 1, iy, iz), fx), l(h(ix, iy + 1, iz), h(ix + 1, iy + 1, iz), fx), fy),
    l(l(h(ix, iy, iz + 1), h(ix + 1, iy, iz + 1), fx), l(h(ix, iy + 1, iz + 1), h(ix + 1, iy + 1, iz + 1), fx), fy),
    fz
  );
}

/** Fractal noise in [0, 1]. */
export function fbm3(x: number, y: number, z: number, octaves = 4): number {
  let s = 0;
  let a = 0.5;
  let n = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise3(x, y, z);
    n += a;
    x = x * 2.03 + 1.3;
    y = y * 2.03 + 2.1;
    z = z * 2.03 + 0.7;
    a *= 0.5;
  }
  return s / n;
}

// Adaptive quality: one shared frame-rate probe. If the device stays under
// 30 fps for two 2-second windows, every scene drops to its low particle count
// and lighter bloom. It never flips back, so the scene cannot oscillate.
let adaptiveLow = false;
let fpsRaf = 0;
let fpsFrames = 0;
let fpsStart = 0;
let lowStreak = 0;
const adaptiveSubs = new Set<() => void>();

function startFpsProbe() {
  if (fpsRaf || typeof window === 'undefined') return;
  fpsStart = performance.now();
  fpsFrames = 0;
  const tick = (now: number) => {
    if (document.hidden) {
      fpsStart = now;
      fpsFrames = 0;
      fpsRaf = requestAnimationFrame(tick);
      return;
    }
    fpsFrames++;
    const elapsed = now - fpsStart;
    if (elapsed >= 2000) {
      const fps = (fpsFrames * 1000) / elapsed;
      if (fps < 30) lowStreak++;
      else if (fps > 46) lowStreak = Math.max(0, lowStreak - 1);
      if (!adaptiveLow && lowStreak >= 2) {
        adaptiveLow = true;
        adaptiveSubs.forEach((fn) => fn());
      }
      fpsStart = now;
      fpsFrames = 0;
    }
    fpsRaf = requestAnimationFrame(tick);
  };
  fpsRaf = requestAnimationFrame(tick);
}

export function useCosmosProfile() {
  const base = useMemo(() => {
    const p = sceneProfile();
    return { low: p.low, dpr: p.dpr };
  }, []);
  const [, bump] = useState(0);
  useEffect(() => {
    const cb = () => bump((n) => n + 1);
    adaptiveSubs.add(cb);
    startFpsProbe();
    return () => {
      adaptiveSubs.delete(cb);
      if (adaptiveSubs.size === 0 && fpsRaf) {
        cancelAnimationFrame(fpsRaf);
        fpsRaf = 0;
        lowStreak = 0;
      }
    };
  }, []);
  const low = base.low || adaptiveLow;
  const dpr: [number, number] = adaptiveLow ? [base.dpr[0], Math.min(base.dpr[1], 1)] : base.dpr;
  return { high: !low, low, dpr };
}

// ---------------------------------------------------------------------------
// Background: deep navy space with slow blue cloud haze
// ---------------------------------------------------------------------------

export function CosmosAtmosphere({ tint = [0.01, 0.036, 0.13] as V3 }: { tint?: V3 }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uTint: { value: new THREE.Vector3(...tint) } }), [tint]);
  useFrame((_, dt) => {
    if (mat.current) mat.current.uniforms.uTime.value += Math.min(0.05, dt);
  });
  return (
    <mesh frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[18, 48, 32]} />
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        depthTest={false}
        vertexShader={/* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={/* glsl */ `
          uniform float uTime;
          uniform vec3 uTint;
          varying vec3 vDir;
          float h3(vec3 p) {
            p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          float n3(vec3 x) {
            vec3 i = floor(x);
            vec3 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
              mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y),
              f.z
            );
          }
          float fbm3(vec3 p) {
            float s = 0.0;
            float a = 0.5;
            for (int i = 0; i < 4; i++) {
              s += a * n3(p);
              p = p * 2.03 + vec3(1.3, 2.1, 0.7);
              a *= 0.5;
            }
            return s;
          }
          void main() {
            vec3 d = normalize(vDir);
            vec3 q = d * vec3(2.3, 2.7, 2.3) + vec3(uTime * 0.010, 0.0, uTime * 0.006);
            float cloud = fbm3(q);
            float cloud2 = fbm3(q * 1.9 + 4.0);
            float haze = smoothstep(0.42, 0.9, cloud * 0.72 + cloud2 * 0.28);
            float band = exp(-pow(d.y * 1.45 + 0.16, 2.0));
            vec3 col = vec3(0.002, 0.004, 0.011);
            col += uTint * haze * (0.25 + band * 0.9);
            col += uTint * 2.4 * pow(haze * band, 1.8) * 0.55;
            // Slow aurora ribbon drifting through the upper sky.
            float wave = sin(d.x * 3.2 + uTime * 0.05) * 0.12 + sin(d.z * 2.4 - uTime * 0.04) * 0.08;
            float ribbon = exp(-pow((d.y - 0.28 + wave) * 6.0, 2.0));
            float ribbonMask = smoothstep(0.35, 0.75, cloud2);
            col += vec3(0.04, 0.18, 0.42) * ribbon * ribbonMask * 0.5;
            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// Bloom (also supplies the tone-mapping + colour output pass)
// ---------------------------------------------------------------------------

export function CosmosBloom({ high, threshold, intensity, radius }: { high: boolean; threshold?: number; intensity?: number; radius?: number }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom
        mipmapBlur
        luminanceThreshold={threshold ?? (high ? 0.55 : 0.62)}
        luminanceSmoothing={0.34}
        intensity={intensity ?? (high ? 0.82 : 0.55)}
        radius={radius ?? (high ? 0.8 : 0.66)}
      />
    </EffectComposer>
  );
}

// ---------------------------------------------------------------------------
// Luminous surface / cloud particles (same shader language as the brain)
// ---------------------------------------------------------------------------

export interface CosmosPointsData {
  count: number;
  positions: Float32Array;
  normals: Float32Array;
  shades: Float32Array;
  seeds: Float32Array;
  sizes?: Float32Array;
  glows?: Float32Array;
  tints?: Float32Array;
  tintAmts?: Float32Array;
}

/** Builds a CosmosPointsData buffer from a list of point records. */
export function buildCosmosPoints(
  points: { p: V3; n?: V3; shade: number; seed?: number; size?: number; glow?: number; tint?: V3; tintAmt?: number }[]
): CosmosPointsData {
  const count = points.length;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const shades = new Float32Array(count);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const glows = new Float32Array(count);
  const tints = new Float32Array(count * 3);
  const tintAmts = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const pt = points[i];
    positions[i * 3] = pt.p[0];
    positions[i * 3 + 1] = pt.p[1];
    positions[i * 3 + 2] = pt.p[2];
    const n = pt.n ?? normalize3(pt.p);
    normals[i * 3] = n[0];
    normals[i * 3 + 1] = n[1];
    normals[i * 3 + 2] = n[2];
    shades[i] = pt.shade;
    seeds[i] = pt.seed ?? ((i * 2654435761) >>> 0) / 4294967295;
    sizes[i] = pt.size ?? 1;
    glows[i] = pt.glow ?? 0;
    const t = pt.tint ?? [0, 0, 0];
    tints[i * 3] = t[0];
    tints[i * 3 + 1] = t[1];
    tints[i * 3 + 2] = t[2];
    tintAmts[i] = pt.tintAmt ?? 0;
  }
  return { count, positions, normals, shades, seeds, sizes, glows, tints, tintAmts };
}

export function normalize3(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * Luminous additive particles. `shades` (0..1) separates deep cobalt shadows from
 * icy-white crests, exactly like the brain's folds. Optional `glowRef` adds a live
 * global energy so real activity can brighten the whole form.
 */
export function CosmosPoints({
  data,
  sizeK = 1.22,
  breath = 0.0026,
  near = 3.4,
  far = 6.4,
  energyRef,
  errorRef,
  dimRef,
  spinRef,
  renderOrder = 2,
  thetaRef,
}: {
  data: CosmosPointsData;
  sizeK?: number;
  breath?: number;
  near?: number;
  far?: number;
  energyRef?: React.MutableRefObject<number>;
  errorRef?: React.MutableRefObject<number>;
  dimRef?: React.MutableRefObject<number>;
  spinRef?: React.MutableRefObject<number>;
  renderOrder?: number;
  /** Optional dynamic per-point glow array (length = count), read each frame. */
  thetaRef?: React.MutableRefObject<Float32Array | null>;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const group = useRef<THREE.Group>(null);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute('aNormal', new THREE.BufferAttribute(data.normals, 3));
    g.setAttribute('aShade', new THREE.BufferAttribute(data.shades, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(data.seeds, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(data.sizes ?? new Float32Array(data.count).fill(1), 1));
    g.setAttribute('aGlow', new THREE.BufferAttribute(data.glows ?? new Float32Array(data.count), 1));
    g.setAttribute('aTint', new THREE.BufferAttribute(data.tints ?? new Float32Array(data.count * 3), 3));
    g.setAttribute('aTintAmt', new THREE.BufferAttribute(data.tintAmts ?? new Float32Array(data.count), 1));
    return g;
  }, [data]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSizeK: { value: sizeK },
      uBreath: { value: breath },
      uEnergy: { value: 0 },
      uError: { value: 0 },
      uDim: { value: 1 },
      uNear: { value: near },
      uFar: { value: far },
    }),
    [sizeK, breath, near, far]
  );

  useFrame((state, dt) => {
    const m = mat.current;
    if (!m) return;
    m.uniforms.uTime.value += Math.min(0.05, dt);
    m.uniforms.uPixelRatio.value = Math.min(2, state.gl.getPixelRatio());
    m.uniforms.uEnergy.value = energyRef?.current ?? 0;
    m.uniforms.uError.value = errorRef?.current ?? 0;
    m.uniforms.uDim.value = dimRef?.current ?? 1;
    if (group.current && spinRef) group.current.rotation.y += Math.min(0.05, dt) * spinRef.current;
    if (thetaRef?.current) {
      const attr = geometry.getAttribute('aGlow') as THREE.BufferAttribute;
      (attr.array as Float32Array).set(thetaRef.current);
      attr.needsUpdate = true;
    }
  });

  return (
    <group ref={group}>
      <points geometry={geometry} frustumCulled={false} renderOrder={renderOrder}>
        <shaderMaterial
          ref={mat}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          depthTest
          blending={THREE.AdditiveBlending}
          vertexShader={/* glsl */ `
            uniform float uTime;
            uniform float uPixelRatio;
            uniform float uSizeK;
            uniform float uBreath;
            uniform float uEnergy;
            uniform float uError;
            uniform float uDim;
            uniform float uNear;
            uniform float uFar;
            attribute vec3 aNormal;
            attribute float aShade;
            attribute float aSeed;
            attribute float aSize;
            attribute float aGlow;
            attribute vec3 aTint;
            attribute float aTintAmt;
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vec3 n = normalize(aNormal);
              float breathe = sin(uTime * 0.5 + aSeed * 41.0);
              vec3 p = position + n * (breathe * uBreath * (0.4 + aShade));
              vec4 world = modelMatrix * vec4(p, 1.0);
              vec4 mv = viewMatrix * world;
              gl_Position = projectionMatrix * mv;

              vec3 viewDir = normalize(cameraPosition - world.xyz);
              float ndl = clamp(dot(n, normalize(vec3(-0.18, 0.8, 0.56))) * 0.5 + 0.5, 0.0, 1.0);
              float back = max(dot(n, normalize(vec3(-0.55, 0.05, -0.75))), 0.0);
              float fres = pow(1.0 - clamp(abs(dot(n, viewDir)), 0.0, 1.0), 2.6);
              float crest = smoothstep(0.5, 0.86, aShade);
              float sulcus = 1.0 - smoothstep(0.44, 0.66, aShade);
              float lum = 0.03 + crest * 0.72 + pow(ndl, 1.5) * 0.42 + fres * 0.42 + back * 0.05 - sulcus * 0.12;
              lum += (uEnergy + aGlow) * (0.09 + crest * 0.13 + fres * 0.07);
              float twinkle = 0.84 + 0.16 * sin(uTime * (0.6 + aSeed * 1.9) + aSeed * 83.0);
              lum *= twinkle;
              lum = max(lum, 0.0);

              vec3 deep = vec3(0.010, 0.040, 0.200);
              vec3 cobalt = vec3(0.050, 0.220, 0.850);
              vec3 cyan = vec3(0.320, 0.720, 1.000);
              vec3 ice = vec3(0.900, 0.970, 1.000);
              vec3 col = mix(deep, cobalt, smoothstep(0.06, 0.32, lum));
              col = mix(col, cyan, smoothstep(0.30, 0.60, lum));
              col = mix(col, ice, smoothstep(0.58, 0.92, lum));
              col += vec3(0.14, 0.45, 1.0) * (uEnergy * 0.26 + aGlow * 0.3);
              vec3 tinted = aTint * (0.5 + crest * 0.9) + vec3(0.14, 0.16, 0.2);
              col = mix(col, tinted, clamp(aTintAmt, 0.0, 1.0));
              col = mix(col, vec3(1.0, 0.30, 0.36), 0.6 * uError * (0.35 + crest * 0.65));
              col *= uDim;
              vColor = col;
              float depthK = mix(1.0, 0.5, smoothstep(uNear, uFar, -mv.z));
              vAlpha = clamp((0.05 + lum * lum * 0.78) * depthK, 0.0, 0.95);
              float size = (1.05 + crest * 1.05 + aGlow * 0.7 + fres * 0.5) * aSize * (0.8 + aSeed * 0.45);
              gl_PointSize = clamp(size * uPixelRatio * uSizeK * (3.2 / max(0.5, -mv.z)), 1.0, 14.0 * uPixelRatio * max(1.0, uSizeK));
            }
          `}
          fragmentShader={/* glsl */ `
            varying vec3 vColor;
            varying float vAlpha;
            void main() {
              vec2 q = gl_PointCoord - 0.5;
              float d = length(q);
              if (d > 0.5) discard;
              float core = smoothstep(0.5, 0.0, d);
              float a = pow(core, 1.7) * vAlpha;
              gl_FragColor = vec4(vColor * (0.75 + a * 0.9), a);
            }
          `}
        />
      </points>
    </group>
  );
}

/**
 * Sparse deep bokeh points around a form: the glow from within. Mirrors the
 * brain's interior core points.
 */
export function CosmosDust({
  count = 220,
  radius = 4.2,
  height = 3.0,
  y = 0,
  colorA = '#2f7dff',
  colorB = '#9fd8ff',
  size = 1,
  seed = 1,
  opacity = 0.6,
  drift = 0.012,
  near = 3.4,
  far = 6.4,
}: {
  count?: number;
  radius?: number;
  height?: number;
  y?: number;
  colorA?: string;
  colorB?: string;
  size?: number;
  seed?: number;
  opacity?: number;
  drift?: number;
  near?: number;
  far?: number;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const geometry = useMemo(() => {
    const rand = mulberry32(seed);
    const pos = new Float32Array(count * 3);
    const sd = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = y + (rand() - 0.5) * height;
      pos[i * 3 + 2] = Math.sin(a) * r;
      sd[i] = rand();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    return g;
  }, [count, radius, height, y, seed]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uColA: { value: new THREE.Color(colorA) },
      uColB: { value: new THREE.Color(colorB) },
      uSize: { value: size },
      uOpacity: { value: opacity },
      uDrift: { value: drift },
      uNear: { value: near },
      uFar: { value: far },
    }),
    [colorA, colorB, size, opacity, drift, near, far]
  );

  useFrame((state, dt) => {
    const m = mat.current;
    if (!m) return;
    m.uniforms.uTime.value += Math.min(0.05, dt);
    m.uniforms.uPixelRatio.value = Math.min(2, state.gl.getPixelRatio());
    m.uniforms.uOpacity.value = opacity;
  });

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={1}>
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          uniform float uTime;
          uniform float uPixelRatio;
          uniform vec3 uColA;
          uniform vec3 uColB;
          uniform float uSize;
          uniform float uOpacity;
          uniform float uDrift;
          uniform float uNear;
          uniform float uFar;
          attribute float aSeed;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            float drift = sin(uTime * 0.32 + aSeed * 57.0);
            vec3 p = position + vec3(drift * uDrift, cos(uTime * 0.27 + aSeed * 31.0) * uDrift * 0.85, 0.0);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float pulse = 0.65 + 0.35 * sin(uTime * (0.3 + aSeed * 0.7) + aSeed * 90.0);
            vColor = mix(uColA, uColB, clamp(0.18 + aSeed * 0.82, 0.0, 1.0));
            float depthK = mix(1.0, 0.45, smoothstep(uNear, uFar, -mv.z));
            vAlpha = (0.03 + 0.05 * aSeed) * pulse * uOpacity * depthK;
            float sz = 4.5 + aSeed * 6.5;
            gl_PointSize = clamp(sz * uSize * uPixelRatio * (3.2 / max(0.5, -mv.z)), 2.0, 40.0 * uPixelRatio);
          }
        `}
        fragmentShader={/* glsl */ `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec2 q = gl_PointCoord - 0.5;
            float d = length(q);
            if (d > 0.5) discard;
            float core = 1.0 - smoothstep(0.0, 0.5, d);
            float a = pow(core, 2.2) * vAlpha;
            gl_FragColor = vec4(vColor, a);
          }
        `}
      />
    </points>
  );
}

// ---------------------------------------------------------------------------
// Atmosphere rim around a particle body
// ---------------------------------------------------------------------------

export function CosmosRim({
  radius,
  scale = 1.1,
  color = '#5fa8ff',
  power = 3.4,
  intensity = 0.6,
  energyRef,
}: {
  radius: number;
  scale?: number;
  color?: string;
  power?: number;
  intensity?: number;
  energyRef?: React.MutableRefObject<number>;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uPower: { value: power },
      uIntensity: { value: intensity },
      uEnergy: { value: 0 },
    }),
    [color, power, intensity]
  );
  useFrame((_, dt) => {
    const m = mat.current;
    if (!m) return;
    m.uniforms.uEnergy.value += ((energyRef?.current ?? 0) - m.uniforms.uEnergy.value) * Math.min(1, dt * 2);
  });
  return (
    <mesh scale={radius * scale} renderOrder={3}>
      <sphereGeometry args={[1, 48, 32]} />
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.FrontSide}
        vertexShader={/* glsl */ `
          varying vec3 vN;
          varying vec3 vWorld;
          void main() {
            vN = normalize(mat3(modelMatrix) * normal);
            vec4 w = modelMatrix * vec4(position, 1.0);
            vWorld = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }
        `}
        fragmentShader={/* glsl */ `
          uniform vec3 uColor;
          uniform float uPower;
          uniform float uIntensity;
          uniform float uEnergy;
          varying vec3 vN;
          varying vec3 vWorld;
          void main() {
            vec3 v = normalize(cameraPosition - vWorld);
            float fres = pow(1.0 - clamp(dot(normalize(vN), v), 0.0, 1.0), uPower);
            float a = fres * uIntensity * (0.7 + uEnergy * 0.5);
            gl_FragColor = vec4(uColor * (0.8 + a * 0.6), a);
          }
        `}
      />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// Travelling particle streams along curved routes
// ---------------------------------------------------------------------------

export interface TrailSpec {
  a: V3;
  c: V3;
  b: V3;
  color: string;
  /** Full trip speed in route-lengths per second. Default 0.6. */
  speed?: number;
  /** Head particle size multiplier. Default 1. */
  size?: number;
}

interface TrailStream {
  active: boolean;
  a: THREE.Vector3;
  c: THREE.Vector3;
  b: THREE.Vector3;
  t: number;
  speed: number;
  color: THREE.Color;
  size: number;
  tag: TrailSpec;
}

/** Queue that scenes push into to start a real signal. */
export function useTrailQueue() {
  return useRef<TrailSpec[]>([]);
}

/**
 * Renders up to `maxStreams` simultaneous curved particle trails. Scenes push
 * TrailSpecs onto `pending.current`; `onArrive` is called when a stream lands.
 */
export function CosmosStreams({
  pending,
  maxStreams = 32,
  trailParticles = 14,
  depthTest = false,
  onArrive,
  onStart,
}: {
  pending: React.MutableRefObject<TrailSpec[]>;
  maxStreams?: number;
  trailParticles?: number;
  depthTest?: boolean;
  onArrive?: (spec: TrailSpec) => void;
  onStart?: (spec: TrailSpec) => void;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const arriveRef = useRef(onArrive);
  arriveRef.current = onArrive;
  const startRef = useRef(onStart);
  startRef.current = onStart;
  const total = maxStreams * trailParticles;
  const tmp = useMemo(() => new THREE.Vector3(), []);

  const streams = useMemo<TrailStream[]>(
    () =>
      Array.from({ length: maxStreams }, () => ({
        active: false,
        a: new THREE.Vector3(),
        c: new THREE.Vector3(),
        b: new THREE.Vector3(),
        t: 0,
        speed: 0.6,
        color: new THREE.Color(1, 1, 1),
        size: 1,
        tag: { a: [0, 0, 0], c: [0, 0, 0], b: [0, 0, 0], color: '#ffffff' },
      })),
    [maxStreams]
  );

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(total * 3), 3);
    pos.setUsage(THREE.DynamicDrawUsage);
    const col = new THREE.BufferAttribute(new Float32Array(total * 3), 3);
    col.setUsage(THREE.DynamicDrawUsage);
    const alpha = new THREE.BufferAttribute(new Float32Array(total), 1);
    alpha.setUsage(THREE.DynamicDrawUsage);
    const size = new THREE.BufferAttribute(new Float32Array(total), 1);
    size.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', pos);
    g.setAttribute('aColor', col);
    g.setAttribute('aAlpha', alpha);
    g.setAttribute('aSize', size);
    return g;
  }, [total]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(() => ({ uPixelRatio: { value: 1 } }), []);

  useFrame((state, dt) => {
    const m = mat.current;
    if (!m) return;
    m.uniforms.uPixelRatio.value = Math.min(2, state.gl.getPixelRatio());
    const dtc = Math.min(0.05, Math.max(0.001, dt));

    const queue = pending.current;
    while (queue.length > 0) {
      const spec = queue.shift()!;
      const slot = streams.find((s) => !s.active);
      if (!slot) break;
      slot.active = true;
      slot.a.set(...spec.a);
      slot.c.set(...spec.c);
      slot.b.set(...spec.b);
      slot.t = 0;
      slot.speed = spec.speed ?? 0.6;
      slot.size = spec.size ?? 1;
      slot.color.set(spec.color);
      slot.tag = spec;
      startRef.current?.(spec);
    }

    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = geometry.getAttribute('aColor') as THREE.BufferAttribute;
    const alphaAttr = geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
    const sizeAttr = geometry.getAttribute('aSize') as THREE.BufferAttribute;
    const pa = posAttr.array as Float32Array;
    const ca = colAttr.array as Float32Array;
    const aa = alphaAttr.array as Float32Array;
    const sa = sizeAttr.array as Float32Array;
    aa.fill(0);

    for (let s = 0; s < maxStreams; s++) {
      const st = streams[s];
      if (!st.active) continue;
      st.t += dtc * st.speed;
      const span = trailParticles * 0.016;
      if (st.t > 1 + span) {
        st.active = false;
        arriveRef.current?.(st.tag);
        continue;
      }
      for (let k = 0; k < trailParticles; k++) {
        const idx = s * trailParticles + k;
        const tk = st.t - k * 0.016;
        if (tk < 0 || tk > 1) continue;
        const u = 1 - tk;
        tmp.set(
          u * u * st.a.x + 2 * u * tk * st.c.x + tk * tk * st.b.x,
          u * u * st.a.y + 2 * u * tk * st.c.y + tk * tk * st.b.y,
          u * u * st.a.z + 2 * u * tk * st.c.z + tk * tk * st.b.z
        );
        pa[idx * 3] = tmp.x;
        pa[idx * 3 + 1] = tmp.y;
        pa[idx * 3 + 2] = tmp.z;
        const life = Math.sin(Math.PI * tk);
        const fade = 1 - k / trailParticles;
        const head = k === 0 ? 1 : 0;
        ca[idx * 3] = st.color.r + (1 - st.color.r) * head * 0.3;
        ca[idx * 3 + 1] = st.color.g + (1 - st.color.g) * head * 0.3;
        ca[idx * 3 + 2] = st.color.b + (1 - st.color.b) * head * 0.3;
        aa[idx] = Math.min(1, (0.62 + head * 0.38) * fade * (0.5 + life * 0.8));
        sa[idx] = (head ? 11.5 : 5.8 * fade + 2.2) * (0.7 + life * 0.4) * st.size;
      }
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
  });

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={4}>
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        depthTest={depthTest}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          uniform float uPixelRatio;
          attribute vec3 aColor;
          attribute float aAlpha;
          attribute float aSize;
          varying vec3 vColor;
          varying float vA;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(aSize * uPixelRatio * (3.0 / max(0.5, -mv.z)), 1.0, 26.0 * uPixelRatio);
            vColor = aColor;
            vA = aAlpha;
          }
        `}
        fragmentShader={/* glsl */ `
          varying vec3 vColor;
          varying float vA;
          void main() {
            if (vA <= 0.002) discard;
            vec2 q = gl_PointCoord - 0.5;
            float d = length(q);
            if (d > 0.5) discard;
            float core = smoothstep(0.5, 0.0, d);
            float a = pow(core, 1.9) * vA;
            gl_FragColor = vec4(vColor * (1.0 + a * 1.9), a);
          }
        `}
      />
    </points>
  );
}

// ---------------------------------------------------------------------------
// Star beacons: bright selectable nodes (agents, documents, memories, ...)
// ---------------------------------------------------------------------------

export interface CosmosStar {
  key: string;
  pos: V3;
  color: string;
  /** Base brightness 0..1. */
  glow: number;
  /** Size multiplier. */
  size?: number;
}

/** Renders additive glowing star sprites; `glowRef` maps key -> extra glow (hover/select/pulse). */
export function CosmosStars({
  stars,
  glowRef,
  size = 1,
}: {
  stars: CosmosStar[];
  glowRef?: React.MutableRefObject<Record<string, number> | null>;
  size?: number;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  // Live data reactions: a newly arrived star, or one whose state changed
  // (new colour or brighter glow), flares once. Purely from real data updates.
  const prevStars = useRef<Map<string, { glow: number; color: string }>>(new Map());
  const flareRef = useRef<Record<string, number>>({});
  useEffect(() => {
    const prev = prevStars.current;
    const next = new Map<string, { glow: number; color: string }>();
    const flare = flareRef.current;
    for (const s of stars) {
      next.set(s.key, { glow: s.glow, color: s.color });
      const old = prev.get(s.key);
      if (old) {
        if (old.color !== s.color || s.glow > old.glow + 0.03) flare[s.key] = Math.max(flare[s.key] ?? 0, 1.4);
      } else if (prev.size > 0) {
        flare[s.key] = Math.max(flare[s.key] ?? 0, 1.4);
      }
    }
    for (const k of Object.keys(flare)) if (!next.has(k)) delete flare[k];
    prevStars.current = next;
  }, [stars]);
  const geometry = useMemo(() => {
    const n = stars.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const glow = new Float32Array(n);
    const seed = new Float32Array(n);
    const c = new THREE.Color();
    stars.forEach((s, i) => {
      pos[i * 3] = s.pos[0];
      pos[i * 3 + 1] = s.pos[1];
      pos[i * 3 + 2] = s.pos[2];
      c.set(s.color);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      glow[i] = s.glow;
      seed[i] = (s.size ?? 1) * (((hashString(s.key) % 100) / 100) * 0.5 + 0.75);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, [stars]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uPixelRatio: { value: 1 }, uSize: { value: size } }), [size]);

  useFrame((state, dt) => {
    const m = mat.current;
    if (!m) return;
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    m.uniforms.uTime.value += dtc;
    m.uniforms.uPixelRatio.value = Math.min(2, state.gl.getPixelRatio());
    const map = glowRef?.current;
    const flare = flareRef.current;
    let anyFlare = false;
    for (const k of Object.keys(flare)) {
      flare[k] = Math.max(0, flare[k] - dtc * 0.8);
      if (flare[k] <= 0.001) delete flare[k];
      else anyFlare = true;
    }
    if (map || anyFlare) {
      const attr = geometry.getAttribute('aGlow') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < stars.length; i++) {
        const key = stars[i].key;
        const extra = map?.[key];
        const base = stars[i].glow;
        arr[i] = base + (extra ?? 0) + (flare[key] ?? 0);
      }
      attr.needsUpdate = true;
    }
  });

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={3}>
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          uniform float uTime;
          uniform float uPixelRatio;
          uniform float uSize;
          attribute vec3 aColor;
          attribute float aGlow;
          attribute float aSeed;
          varying vec3 vColor;
          varying float vA;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            float tw = 0.82 + 0.18 * sin(uTime * (0.9 + aSeed) + aSeed * 40.0);
            float g = aGlow * tw;
            vColor = mix(aColor, vec3(1.0), clamp(0.22 + g * 0.36, 0.0, 0.9));
            vA = clamp(0.45 + g * 0.45, 0.0, 1.0);
            float sz = (5.5 + g * 12.0) * aSeed * uSize;
            gl_PointSize = clamp(sz * uPixelRatio * (3.0 / max(0.5, -mv.z)), 2.0, 34.0 * uPixelRatio);
          }
        `}
        fragmentShader={/* glsl */ `
          varying vec3 vColor;
          varying float vA;
          void main() {
            vec2 q = gl_PointCoord - 0.5;
            float d = length(q);
            if (d > 0.5) discard;
            float core = pow(smoothstep(0.5, 0.0, d), 2.4);
            float halo = pow(smoothstep(0.5, 0.0, d), 1.1) * 0.32;
            float a = (core * 1.05 + halo) * vA;
            gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.6) * (1.0 + core * 1.6), a);
          }
        `}
      />
    </points>
  );
}

// ---------------------------------------------------------------------------
// Camera controls
// ---------------------------------------------------------------------------

export function CosmosOrbit({
  minDistance = 2.2,
  maxDistance = 8.5,
  minPolarAngle = Math.PI * 0.16,
  maxPolarAngle = Math.PI * 0.8,
  autoRotate = true,
  autoRotateSpeed = 0.22,
  rotateSpeed = 0.45,
  zoomSpeed = 0.6,
  target,
  paused = false,
  flyIn = true,
  focus = null,
  focusRef,
  focusDistance,
}: {
  minDistance?: number;
  maxDistance?: number;
  minPolarAngle?: number;
  maxPolarAngle?: number;
  autoRotate?: boolean;
  autoRotateSpeed?: number;
  rotateSpeed?: number;
  zoomSpeed?: number;
  target?: V3;
  paused?: boolean;
  /** Start a little farther out and glide to the resting view once. Default true. */
  flyIn?: boolean;
  /** World point to glide the camera toward (e.g. the selected node). */
  focus?: V3 | null;
  /** Moving world point to follow (e.g. an orbiting moon). Wins over `focus`. */
  focusRef?: React.MutableRefObject<THREE.Vector3 | null>;
  /** Ease the camera to at most this distance from the focused point. */
  focusDistance?: number;
}) {
  const controls = useRef<any>(null);
  const { camera } = useThree();
  const baseTarget = useMemo(() => new THREE.Vector3(...(target ?? [0, 0, 0])), [target]);
  const fly = useRef<{ from: THREE.Vector3; to: THREE.Vector3; t: number } | null>(null);
  const tmpA = useMemo(() => new THREE.Vector3(), []);
  const tmpB = useMemo(() => new THREE.Vector3(), []);

  // One-time camera fly-in from farther out.
  useEffect(() => {
    if (!flyIn || paused) return;
    const t0 = new THREE.Vector3(...(target ?? [0, 0, 0]));
    const off = camera.position.clone().sub(t0);
    const dist = off.length();
    if (!Number.isFinite(dist) || dist < 0.01) return;
    const k = Math.min(1.75, (maxDistance / dist) * 0.96);
    if (k <= 1.05) return;
    const to = camera.position.clone();
    camera.position.copy(t0).add(off.multiplyScalar(k));
    const c = controls.current;
    if (c) {
      c.enabled = false;
      c.update?.();
    }
    fly.current = { from: camera.position.clone(), to, t: 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c) return;
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    if (fly.current) {
      const f = fly.current;
      f.t = Math.min(1, f.t + dtc / 1.5);
      const e = 1 - Math.pow(1 - f.t, 3);
      camera.position.lerpVectors(f.from, f.to, e);
      camera.lookAt(c.target ?? baseTarget);
      if (f.t >= 1) {
        fly.current = null;
        c.enabled = true;
        c.update?.();
      }
      return;
    }
    // Glide the orbit target (and the camera with it) to the focused object.
    const moving = focusRef?.current ?? null;
    if (moving) tmpA.copy(moving);
    else if (focus) tmpA.set(focus[0], focus[1], focus[2]);
    else tmpA.copy(baseTarget);
    tmpB.copy(tmpA).sub(c.target);
    if (tmpB.lengthSq() > 1e-7) {
      const k = 1 - Math.exp(-dtc * 3.0);
      tmpB.multiplyScalar(k);
      c.target.add(tmpB);
      camera.position.add(tmpB);
    }
    if (focusDistance && (focus || moving)) {
      tmpB.copy(camera.position).sub(c.target);
      const d = tmpB.length();
      if (d > focusDistance) {
        const nd = d + (focusDistance - d) * (1 - Math.exp(-dtc * 2.2));
        camera.position.copy(c.target).add(tmpB.setLength(nd));
      }
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      rotateSpeed={rotateSpeed}
      zoomSpeed={zoomSpeed}
      minDistance={minDistance}
      maxDistance={maxDistance}
      minPolarAngle={minPolarAngle}
      maxPolarAngle={maxPolarAngle}
      target={target}
      autoRotate={autoRotate && !paused}
      autoRotateSpeed={autoRotateSpeed}
    />
  );
}

// ---------------------------------------------------------------------------
// Pill labels with leader lines, projected each frame (same style as the brain)
// ---------------------------------------------------------------------------

export interface LabelPoint {
  key: string;
  ax: number;
  ay: number;
  lx: number;
  ly: number;
  visible: boolean;
}

export interface LabelBridge {
  onFrame: ((pts: LabelPoint[]) => void) | null;
}

export interface CosmosLabelItem {
  key: string;
  /** Small accent dot + state text colour. */
  accent: string;
  title: string;
  sub?: string;
  selected?: boolean;
  onSelect?: () => void;
  /** Optional real facts shown in a holographic card when the item is selected. */
  detail?: string[];
}

/** Projects a world anchor and its label anchor to screen pixels. */
export function projectLabelPoint(
  camera: THREE.Camera,
  size: { width: number; height: number },
  tmp: THREE.Vector3,
  key: string,
  anchor: V3,
  labelAt: V3
): LabelPoint {
  tmp.set(anchor[0], anchor[1], anchor[2]).project(camera);
  const ax = (tmp.x * 0.5 + 0.5) * size.width;
  const ay = (-tmp.y * 0.5 + 0.5) * size.height;
  const visA = tmp.z < 1;
  tmp.set(labelAt[0], labelAt[1], labelAt[2]).project(camera);
  const lx = (tmp.x * 0.5 + 0.5) * size.width;
  const ly = (-tmp.y * 0.5 + 0.5) * size.height;
  return { key, ax, ay, lx, ly, visible: visA && tmp.z < 1 };
}

/** Updates the shared bridge once per frame from inside a Canvas. */
export function LabelProjector({ bridge, getPoints }: { bridge: React.MutableRefObject<LabelBridge>; getPoints: () => LabelPoint[] }) {
  const fn = useRef(getPoints);
  fn.current = getPoints;
  useFrame(() => {
    const cb = bridge.current.onFrame;
    if (cb) cb(fn.current());
  });
  return null;
}

export function CosmosLabels({
  bridge,
  items,
  compact = true,
  top,
  bottom,
  side,
}: {
  bridge: React.MutableRefObject<LabelBridge>;
  items: CosmosLabelItem[];
  compact?: boolean;
  top?: number;
  bottom?: number;
  side?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pillRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lineRefs = useRef<Record<string, SVGLineElement | null>>({});
  const dotRefs = useRef<Record<string, SVGCircleElement | null>>({});
  const keys = useMemo(() => items.map((i) => i.key).join('|'), [items]);

  useEffect(() => {
    bridge.current.onFrame = (pts) => {
      const host = hostRef.current;
      const placed: { key: string; lx: number; ly: number; opacity: string; visible: boolean; ax: number; ay: number }[] = [];
      const w = host?.clientWidth ?? 0;
      const h = host?.clientHeight ?? 0;
      const sidePad = side ?? Math.min(compact ? 64 : 72, Math.max(24, w / 2 - 8));
      const topPad = top ?? (compact ? 64 : 22);
      const bottomPad = bottom ?? (compact ? 30 : 20);
      for (const p of pts) {
        let lx = p.lx;
        let ly = p.ly;
        if (w && h) {
          lx = Math.min(Math.max(lx, sidePad), w - sidePad);
          ly = Math.min(Math.max(ly, topPad), h - bottomPad);
        }
        placed.push({ key: p.key, lx, ly, opacity: p.visible ? '1' : '0', visible: p.visible, ax: p.ax, ay: p.ay });
      }
      // Push overlapping pills apart so labels never stack on top of each other.
      if (w && h) {
        for (let pass = 0; pass < 3; pass++) {
          for (let i = 0; i < placed.length; i++) {
            for (let j = i + 1; j < placed.length; j++) {
              const a = placed[i];
              const b = placed[j];
              if (!a.visible || !b.visible) continue;
              if (Math.abs(a.lx - b.lx) > 116 || Math.abs(a.ly - b.ly) > 28) continue;
              const mid = (a.ly + b.ly) / 2;
              if (a.ly <= b.ly) {
                a.ly = mid - 15;
                b.ly = mid + 15;
              } else {
                a.ly = mid + 15;
                b.ly = mid - 15;
              }
              a.ly = Math.min(Math.max(a.ly, topPad), h - bottomPad);
              b.ly = Math.min(Math.max(b.ly, topPad), h - bottomPad);
            }
          }
        }
      }
      for (const p of placed) {
        const pill = pillRefs.current[p.key];
        const line = lineRefs.current[p.key];
        const dot = dotRefs.current[p.key];
        if (pill) {
          pill.style.opacity = p.opacity;
          pill.style.transform = `translate3d(${p.lx.toFixed(1)}px, ${p.ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
        if (line) {
          line.setAttribute('x1', p.ax.toFixed(1));
          line.setAttribute('y1', p.ay.toFixed(1));
          line.setAttribute('x2', p.lx.toFixed(1));
          line.setAttribute('y2', p.ly.toFixed(1));
          line.style.opacity = p.visible ? '1' : '0';
        }
        if (dot) {
          dot.setAttribute('cx', p.ax.toFixed(1));
          dot.setAttribute('cy', p.ay.toFixed(1));
          dot.style.opacity = p.visible ? '1' : '0';
        }
      }
    };
    return () => {
      bridge.current.onFrame = null;
    };
  }, [bridge, compact, top, bottom, side, keys]);

  return (
    <div ref={hostRef} className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
      <svg className="absolute inset-0 h-full w-full" aria-hidden>
        {items.map((it) => (
          <g key={it.key}>
            <line
              ref={(el) => {
                lineRefs.current[it.key] = el;
              }}
              stroke={it.selected ? 'rgba(190, 225, 255, 0.62)' : 'rgba(150, 198, 255, 0.34)'}
              strokeWidth={1}
              style={{ opacity: 0 }}
            />
            <circle
              ref={(el) => {
                dotRefs.current[it.key] = el;
              }}
              r={it.selected ? 2.8 : 2.2}
              fill="#e4f2ff"
              style={{ opacity: 0, filter: 'drop-shadow(0 0 4px rgba(120,190,255,0.9))' }}
            />
          </g>
        ))}
      </svg>
      {items.map((it) => (
        <button
          key={it.key}
          ref={(el) => {
            pillRefs.current[it.key] = el;
          }}
          type="button"
          onClick={() => it.onSelect?.()}
          onPointerDown={(e) => e.stopPropagation()}
          className={clsx(
            'pointer-events-auto absolute left-0 top-0 flex -translate-x-1/2 -translate-y-1/2 flex-col items-start rounded-[3px] border text-left backdrop-blur-[3px] transition-colors',
            compact ? 'px-1.5 py-[3px]' : 'px-2 py-[4px]',
            it.selected
              ? 'border-sky-200/70 bg-[#06172b]/85 shadow-[0_0_12px_rgba(90,170,255,0.28)]'
              : 'border-white/[0.13] bg-[#030b17]/65 hover:border-sky-200/40'
          )}
          style={{ opacity: 0 }}
        >
          <span className="flex items-center gap-1 font-mono text-[8px] font-medium uppercase leading-none tracking-[0.18em] text-[#e4f0ff]">
            <span className="h-[3.5px] w-[3.5px] shrink-0 rounded-full" style={{ background: it.accent, boxShadow: `0 0 5px ${it.accent}` }} />
            {it.title}
          </span>
          {it.sub ? (
            <span
              className="mt-[3px] font-mono text-[7.5px] uppercase leading-none tracking-[0.12em]"
              style={{ color: it.selected ? it.accent : '#879cb6' }}
            >
              {it.sub}
            </span>
          ) : null}
          {it.selected && it.detail && it.detail.length > 0 ? (
            <span
              className="holo-scan relative mt-1.5 flex w-[168px] max-w-[168px] flex-col gap-1 overflow-hidden rounded-[4px] border px-2 py-1.5 text-left"
              style={{
                borderColor: `${it.accent}66`,
                background: `linear-gradient(135deg, ${it.accent}1f, rgba(4, 10, 20, 0.9) 55%, ${it.accent}12)`,
                boxShadow: `0 0 18px -6px ${it.accent}99, inset 0 1px 0 rgba(255,255,255,0.12)`,
                transform: 'perspective(420px) rotateX(8deg)',
              }}
            >
              {it.detail.map((line, i) => (
                <span key={i} className="flex items-start gap-1.5 font-mono text-[7.5px] uppercase leading-[1.35] tracking-[0.1em] text-[#cfe6ff]">
                  <span className="mt-[3px] h-[3px] w-[3px] shrink-0 rotate-45" style={{ background: it.accent }} />
                  <span className="normal-case tracking-normal text-[9.5px] text-[#dcecff]">{line}</span>
                </span>
              ))}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
