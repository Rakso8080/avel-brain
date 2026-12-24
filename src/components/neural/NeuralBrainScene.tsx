'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import clsx from 'clsx';
import { sceneProfile } from '@/components/three/Holo';
import {
  REGIONS,
  REGION_BY_KEY,
  signalRoute,
  toneColor,
  type NeuralEvent,
  type NeuralOp,
  type NeuralPhase,
  type RegionKey,
  type SignalEnd,
} from '@/lib/neural';
import {
  approachPoint,
  curvePoint,
  OUTSIDE_OUT,
  OUTSIDE_POINT,
  signalCurve,
  type Curve,
  type Quality,
  type V3,
} from './brainModel';
import { loadBrainSurface, subsample, type BrainSurface } from './brainSurface';
import { regionSummary } from './feedHelpers';
import { onAnswerSpark } from './answerSpark';

export type BrainMood = 'calm' | 'focused' | 'waiting' | 'error' | 'done';
export type BrainView = 'surface' | 'heat' | 'flow';
export interface ReplayCue {
  nonce: number;
  region: RegionKey;
  tone: string;
}

export const MOOD_STYLE: Record<BrainMood, { color: string; k: number }> = {
  calm: { color: '#4f7fd8', k: 0.16 },
  focused: { color: '#7fb6ff', k: 0.55 },
  waiting: { color: '#ffc266', k: 0.78 },
  error: { color: '#ff6b7a', k: 0.85 },
  done: { color: '#6ff0c2', k: 0.72 },
};

export interface NeuralSceneProps {
  ops: NeuralOp[];
  recent: NeuralEvent[];
  phase: NeuralPhase;
  selected: RegionKey | null;
  onSelect?: (key: RegionKey | null) => void;
  focus: RegionKey | null;
  quality: Quality;
  inspect?: boolean;
  showLabels?: boolean;
  paused?: boolean;
  autoRotate?: boolean;
  onReady?: () => void;
  /** Called when the brain asset or WebGL cannot start, so the host can show the 2D fallback. */
  onFail?: () => void;
  /** Colour mood driven by the real agent/feed state. */
  mood?: BrainMood;
  /** X-ray view: surface (default), heat map or flow map. */
  view?: BrainView;
  /** One-shot camera moment on a big task completion. Increment to trigger. */
  moment?: number;
  /** One-shot replay pulse for the progress timeline. */
  replay?: ReplayCue | null;
}

interface FxState {
  energy: Float32Array;
  pulse: Float32Array;
  error: number;
}

type FxRef = React.MutableRefObject<FxState>;

interface Anchor {
  idx: number;
  pos: V3;
  inv: number; // 1 / (2 * sigma^2)
}

/** One expanding touch ripple in brain model space. `born` is a performance time in seconds. */
export interface BrainRipple {
  pos: [number, number, number];
  born: number;
}

const MAX_RIPPLES = 4;
const RIPPLE_LIFE = 2.2;

/** All anatomical anchors with their region index and falloff radius. */
const ANCHORS: Anchor[] = REGIONS.flatMap((r) =>
  r.centers.map((c) => ({ idx: r.index, pos: c, inv: 1 / (2 * r.sigma * r.sigma) }))
);

const MAX_STREAMS = 40;
const TRAIL_PARTICLES = 16;
const STREAM_POINTS = MAX_STREAMS * TRAIL_PARTICLES;

interface LabelPoint {
  key: RegionKey;
  ax: number;
  ay: number;
  lx: number;
  ly: number;
  visible: boolean;
}

interface LabelBridge {
  onFrame: ((pts: LabelPoint[]) => void) | null;
}

const DEFAULT_CAM = new THREE.Vector3(3.5, 0.48, 1.5);
const DEFAULT_TARGET = new THREE.Vector3(0, -0.1, 0);

/** Updates the shared real-activity state once per frame. */
function CoreDynamics({
  fx,
  opsRef,
  phaseRef,
}: {
  fx: FxRef;
  opsRef: React.MutableRefObject<NeuralOp[]>;
  phaseRef: React.MutableRefObject<NeuralPhase>;
}) {
  const target = useRef(new Float32Array(8));
  useFrame((_, dt) => {
    const f = fx.current;
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    const phase = phaseRef.current;
    const halted = phase === 'halted';
    const tgt = target.current;
    tgt.fill(0);
    for (const op of opsRef.current) {
      const idx = REGION_BY_KEY[op.region]?.index;
      if (idx === undefined) continue;
      tgt[idx] += op.status === 'waiting' ? 0.55 : op.tone === 'reasoning' ? 1.05 : 0.9;
    }
    const k = 1 - Math.exp(-dtc * 2.4);
    for (let i = 0; i < 8; i++) {
      const goal = halted ? 0 : Math.min(1.55, tgt[i]);
      f.energy[i] = f.energy[i] + (goal - f.energy[i]) * k;
      f.pulse[i] = Math.max(0, f.pulse[i] - dtc * 0.78);
    }
    const errGoal = phase === 'error' ? 1 : halted ? 0.7 : 0;
    f.error = f.error + (errGoal - f.error) * (1 - Math.exp(-dtc * 3.2));
  });
  return null;
}

// ---------------------------------------------------------------------------
// Brain surface particles
// ---------------------------------------------------------------------------

const weightsCache = new WeakMap<Float32Array, { idx: Float32Array; w: Float32Array }>();

function computeWeights(positions: Float32Array, count: number, single: boolean) {
  const cached = weightsCache.get(positions);
  if (cached) return cached;
  const slots = single ? 1 : 3;
  const idx = new Float32Array(count * 3);
  const w = new Float32Array(count * 3);
  const bw = [0, 0, 0];
  const bi = [-1, -1, -1];
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    bw[0] = bw[1] = bw[2] = 0;
    bi[0] = bi[1] = bi[2] = -1;
    for (let a = 0; a < ANCHORS.length; a++) {
      const an = ANCHORS[a];
      const dx = x - an.pos[0];
      const dy = y - an.pos[1];
      const dz = z - an.pos[2];
      const weight = Math.exp(-(dx * dx + dy * dy + dz * dz) * an.inv);
      if (weight <= 0.004) continue;
      for (let s = 0; s < slots; s++) {
        if (weight > bw[s]) {
          for (let t = slots - 1; t > s; t--) {
            bw[t] = bw[t - 1];
            bi[t] = bi[t - 1];
          }
          bw[s] = weight;
          bi[s] = an.idx;
          break;
        }
      }
    }
    for (let s = 0; s < 3; s++) {
      idx[i * 3 + s] = s < slots && bi[s] >= 0 ? bi[s] : 0;
      w[i * 3 + s] = s < slots && bi[s] >= 0 ? bw[s] : 0;
    }
  }
  const result = { idx, w };
  weightsCache.set(positions, result);
  return result;
}

const ENERGY_AT = /* glsl */ `
  float engAt(int i) {
    if (i == 0) return uEnergy[0];
    if (i == 1) return uEnergy[1];
    if (i == 2) return uEnergy[2];
    if (i == 3) return uEnergy[3];
    if (i == 4) return uEnergy[4];
    if (i == 5) return uEnergy[5];
    if (i == 6) return uEnergy[6];
    return uEnergy[7];
  }
`;

function BrainPoints({
  surface,
  fx,
  selected,
  ripples,
  mood,
  view,
}: {
  surface: BrainSurface;
  fx: FxRef;
  selected: RegionKey | null;
  ripples: React.MutableRefObject<BrainRipple[]>;
  mood: BrainMood;
  view: BrainView;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const moodRef = useRef(mood);
  moodRef.current = mood;
  const viewRef = useRef(view);
  viewRef.current = view;
  const moodColor = useMemo(() => new THREE.Color(), []);

  const geometry = useMemo(() => {
    const { idx, w } = computeWeights(surface.positions, surface.count, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(surface.positions, 3));
    g.setAttribute('aNormal', new THREE.BufferAttribute(surface.normals, 3));
    g.setAttribute('aFold', new THREE.BufferAttribute(surface.folds, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(surface.seeds, 1));
    g.setAttribute('aIdx', new THREE.BufferAttribute(idx, 3));
    g.setAttribute('aW', new THREE.BufferAttribute(w, 3));
    return g;
  }, [surface]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uEnergy: { value: new Float32Array(8) },
      uSelect: { value: 8 },
      uError: { value: 0 },
      uSizeK: { value: 1.22 },
      uMood: { value: new THREE.Color('#4f7fd8') },
      uMoodK: { value: 0.2 },
      uView: { value: 0 },
      uRipples: { value: [new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1), new THREE.Vector4(0, 0, 0, -1)] },
    }),
    []
  );

  useFrame((state, dt) => {
    const m = mat.current;
    if (!m) return;
    const f = fx.current;
    m.uniforms.uTime.value += Math.min(0.05, dt);
    m.uniforms.uPixelRatio.value = Math.min(2, state.gl.getPixelRatio());
    m.uniforms.uError.value = f.error;
    m.uniforms.uSelect.value = selected ? REGION_BY_KEY[selected].index : 8;
    const en = m.uniforms.uEnergy.value as Float32Array;
    for (let i = 0; i < 8; i++) en[i] = Math.min(2, f.energy[i] + f.pulse[i] * 1.0);
    const now = performance.now() / 1000;
    const arr = m.uniforms.uRipples.value as THREE.Vector4[];
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const r = ripples.current[i];
      if (!r) {
        arr[i].set(0, 0, 0, -1);
        continue;
      }
      arr[i].set(r.pos[0], r.pos[1], r.pos[2], now - r.born);
    }
    const ms = MOOD_STYLE[moodRef.current];
    moodColor.set(ms.color);
    (m.uniforms.uMood.value as THREE.Color).lerp(moodColor, 0.06);
    m.uniforms.uMoodK.value += (ms.k - m.uniforms.uMoodK.value) * 0.05;
    m.uniforms.uView.value = viewRef.current === 'heat' ? 1 : viewRef.current === 'flow' ? 2 : 0;
  });

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={2}>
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
          uniform float uEnergy[8];
          uniform float uSelect;
          uniform float uError;
          uniform float uSizeK;
          uniform vec3 uMood;
          uniform float uMoodK;
          uniform float uView;
          uniform vec4 uRipples[4];
          attribute vec3 aNormal;
          attribute float aFold;
          attribute float aSeed;
          attribute vec3 aIdx;
          attribute vec3 aW;
          varying vec3 vColor;
          varying float vAlpha;
          ${ENERGY_AT}
          void main() {
            int i0 = int(floor(aIdx.x + 0.5));
            int i1 = int(floor(aIdx.y + 0.5));
            int i2 = int(floor(aIdx.z + 0.5));
            float glow = aW.x * engAt(i0) + aW.y * engAt(i1) + aW.z * engAt(i2);
            glow = min(glow, 1.8);
            float selW =
              aW.x * step(abs(aIdx.x - uSelect), 0.5) +
              aW.y * step(abs(aIdx.y - uSelect), 0.5) +
              aW.z * step(abs(aIdx.z - uSelect), 0.5);

            // Touch ripples: a soft wave of light travels across the surface.
            float rip = 0.0;
            for (int i = 0; i < 4; i++) {
              vec4 r = uRipples[i];
              if (r.w >= 0.0 && r.w < 2.2) {
                vec3 dd = position - r.xyz;
                float dist = length(vec3(dd.x, dd.y * 1.15, dd.z));
                float radius = r.w * 1.25;
                float band = exp(-pow((dist - radius) / 0.17, 2.0));
                rip += band * (1.0 - r.w / 2.2);
              }
            }
            glow = min(glow + rip * 0.85, 2.3);

            vec3 n = normalize(aNormal);
            float breathe = sin(uTime * (0.5 + 0.35 * uMoodK) + aSeed * 41.0);
            vec3 p = position + n * (breathe * 0.0026 * (0.4 + aFold));
            vec4 world = modelMatrix * vec4(p, 1.0);
            vec4 mv = viewMatrix * world;
            gl_Position = projectionMatrix * mv;

            vec3 viewDir = normalize(cameraPosition - world.xyz);
            float ndl = clamp(dot(n, normalize(vec3(-0.18, 0.8, 0.56))) * 0.5 + 0.5, 0.0, 1.0);
            float back = max(dot(n, normalize(vec3(-0.55, 0.05, -0.75))), 0.0);
            float fres = pow(1.0 - clamp(abs(dot(n, viewDir)), 0.0, 1.0), 2.6);
            float crest = smoothstep(0.5, 0.86, aFold);
            float sulcus = 1.0 - smoothstep(0.44, 0.66, aFold);
            float lum = 0.03 + crest * 0.72 + pow(ndl, 1.5) * 0.42 + fres * 0.42 + back * 0.05 - sulcus * 0.12;
            lum += glow * (0.07 + crest * 0.11 + fres * 0.06) + selW * 0.28;
            lum += rip * 0.55;
            float twinkle = 0.84 + 0.16 * sin(uTime * (0.6 + aSeed * 1.9) * (1.0 + 0.35 * uMoodK) + aSeed * 83.0);
            lum *= twinkle;
            lum = max(lum, 0.0);

            vec3 deep = vec3(0.010, 0.040, 0.200);
            vec3 cobalt = vec3(0.050, 0.220, 0.850);
            vec3 cyan = vec3(0.320, 0.720, 1.000);
            vec3 ice = vec3(0.900, 0.970, 1.000);
            vec3 col = mix(deep, cobalt, smoothstep(0.06, 0.32, lum));
            col = mix(col, cyan, smoothstep(0.30, 0.60, lum));
            col = mix(col, ice, smoothstep(0.58, 0.92, lum));
            col += vec3(0.14, 0.45, 1.0) * glow * 0.26 + vec3(0.22, 0.62, 1.0) * selW * 0.24;
            col = mix(col, vec3(1.0, 0.30, 0.36), 0.6 * uError * (0.35 + crest * 0.65));

            // Mood: the whole brain shifts colour with the real agent state.
            col = mix(col, uMood * (0.45 + 0.55 * lum), 0.42 * uMoodK * (0.35 + 0.65 * min(1.0, lum + glow * 0.4)));
            col += uMood * (glow * 0.12 + rip * 0.2) * uMoodK;

            float depthK = mix(1.0, 0.5, smoothstep(3.0, 4.8, -mv.z));
            float baseAlpha = clamp((0.05 + lum * lum * 0.78) * depthK, 0.0, 0.95);

            // X-ray views: 1 = heat map, 2 = flow map.
            float heatK = smoothstep(0.5, 0.9, uView) * (1.0 - smoothstep(1.5, 1.9, uView));
            float flowK = smoothstep(1.5, 1.9, uView);
            vec3 heatCol = mix(vec3(0.02, 0.07, 0.30), vec3(0.08, 0.62, 1.0), smoothstep(0.0, 0.8, glow));
            heatCol = mix(heatCol, vec3(1.0, 0.70, 0.25), smoothstep(0.55, 1.15, glow));
            heatCol = mix(heatCol, vec3(1.0, 0.98, 0.92), smoothstep(1.1, 1.7, glow));
            heatCol += vec3(0.25, 0.20, 0.05) * selW;
            heatCol += vec3(1.0, 0.85, 0.5) * rip * 0.7;
            col = mix(col, heatCol, heatK);
            col = mix(col, col * 0.34 + vec3(0.05, 0.16, 0.42) * crest * 0.28, flowK);
            float heatAlpha = clamp(0.05 + glow * 0.5 + rip * 0.4 + selW * 0.3 + crest * 0.06, 0.0, 0.95);
            float flowAlpha = clamp(baseAlpha * 0.42, 0.0, 0.95);
            vAlpha = mix(mix(baseAlpha, heatAlpha, heatK), flowAlpha, flowK);

            vColor = col;
            float size = (1.05 + crest * 1.05 + glow * 0.42 + selW * 0.5 + fres * 0.5) * (0.8 + aSeed * 0.45);
            size *= 1.0 + flowK * 0.0 + heatK * 0.15;
            gl_PointSize = clamp(size * uPixelRatio * uSizeK * (3.2 / max(0.5, -mv.z)), 1.0, 14.0 * uPixelRatio);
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
  );
}

/** Sparse deep points inside the brain volume: the light glowing from within. */
function CorePoints({ surface, fx, mood, view }: { surface: BrainSurface; fx: FxRef; mood: BrainMood; view: BrainView }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const moodRef = useRef(mood);
  moodRef.current = mood;
  const viewRef = useRef(view);
  viewRef.current = view;

  const geometry = useMemo(() => {
    const { idx, w } = computeWeights(surface.corePositions, surface.coreCount, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(surface.corePositions, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(surface.coreSeeds, 1));
    g.setAttribute('aIdx', new THREE.BufferAttribute(idx, 3));
    g.setAttribute('aW', new THREE.BufferAttribute(w, 3));
    return g;
  }, [surface]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uEnergy: { value: new Float32Array(8) },
      uError: { value: 0 },
      uMood: { value: new THREE.Color('#4f7fd8') },
      uMoodK: { value: 0.2 },
      uView: { value: 0 },
    }),
    []
  );
  const moodColor = useMemo(() => new THREE.Color(), []);

  useFrame((state, dt) => {
    const m = mat.current;
    if (!m) return;
    const f = fx.current;
    m.uniforms.uTime.value += Math.min(0.05, dt);
    m.uniforms.uPixelRatio.value = Math.min(2, state.gl.getPixelRatio());
    m.uniforms.uError.value = f.error;
    const en = m.uniforms.uEnergy.value as Float32Array;
    for (let i = 0; i < 8; i++) en[i] = Math.min(2, f.energy[i] + f.pulse[i] * 1.0);
    const ms = MOOD_STYLE[moodRef.current];
    moodColor.set(ms.color);
    (m.uniforms.uMood.value as THREE.Color).lerp(moodColor, 0.06);
    m.uniforms.uMoodK.value += (ms.k - m.uniforms.uMoodK.value) * 0.05;
    m.uniforms.uView.value = viewRef.current === 'heat' ? 1 : viewRef.current === 'flow' ? 2 : 0;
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
          uniform float uEnergy[8];
          uniform float uError;
          uniform vec3 uMood;
          uniform float uMoodK;
          uniform float uView;
          attribute float aSeed;
          attribute vec3 aIdx;
          attribute vec3 aW;
          varying vec3 vColor;
          varying float vAlpha;
          ${ENERGY_AT}
          void main() {
            int i0 = int(floor(aIdx.x + 0.5));
            float glow = min(aW.x * engAt(i0), 1.6);
            float drift = sin(uTime * (0.32 + 0.2 * uMoodK) + aSeed * 57.0);
            vec3 p = position + vec3(drift * 0.012, cos(uTime * 0.27 + aSeed * 31.0) * 0.010, 0.0);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float pulse = 0.65 + 0.35 * sin(uTime * (0.3 + aSeed * 0.7) + aSeed * 90.0);
            vColor = mix(vec3(0.012, 0.050, 0.260), vec3(0.080, 0.300, 0.950), clamp(glow * 0.8 + 0.18, 0.0, 1.0));
            vColor += vec3(0.55, 0.80, 1.0) * glow * 0.35;
            vColor = mix(vColor, vec3(1.0, 0.28, 0.34), 0.5 * uError);
            vColor = mix(vColor, uMood, 0.4 * uMoodK * (0.3 + glow * 0.7));
            float flowK = smoothstep(1.5, 1.9, uView);
            vColor = mix(vColor, vColor * 0.45, flowK);
            vAlpha = (0.020 + 0.024 * aSeed + glow * 0.032) * pulse * (1.0 - 0.55 * flowK);
            float size = (4.5 + aSeed * 6.5 + glow * 2.6) * (1.0 - 0.35 * flowK);
            gl_PointSize = clamp(size * uPixelRatio * (3.2 / max(0.5, -mv.z)), 2.0, 40.0 * uPixelRatio);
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

/** Deep navy space with slow blue cloud haze behind the brain. */
function Atmosphere() {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  useFrame((_, dt) => {
    if (mat.current) mat.current.uniforms.uTime.value += Math.min(0.05, dt);
  });
  return (
    <mesh frustumCulled={false} renderOrder={-10} scale={[1, 1, 1]}>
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
            col += vec3(0.010, 0.036, 0.130) * haze * (0.25 + band * 0.9);
            col += vec3(0.032, 0.100, 0.280) * pow(haze * band, 1.8) * 0.55;
            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// Signal streams
// ---------------------------------------------------------------------------

interface SignalSpawn {
  from: SignalEnd;
  to: SignalEnd;
  tone: string;
}

interface TrailStream {
  active: boolean;
  curve: Curve;
  t: number;
  speed: number;
  color: THREE.Color;
  dest: number;
}

const WHITE_ICE = new THREE.Color(0.78, 0.9, 1.0);
const SIGNAL_CYAN = new THREE.Color(0.08, 0.6, 1.0);

function SignalTrails({ fx, pending, flow }: { fx: FxRef; pending: React.MutableRefObject<SignalSpawn[]>; flow: boolean }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const point: V3 = useMemo(() => [0, 0, 0], []);
  const streams = useMemo<TrailStream[]>(
    () =>
      Array.from({ length: MAX_STREAMS }, () => ({
        active: false,
        curve: signalCurve([0, 0, 0], [0, 0, 0], 0),
        t: 0,
        speed: 1,
        color: new THREE.Color(1, 1, 1),
        dest: -1,
      })),
    []
  );

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(STREAM_POINTS * 3), 3);
    pos.setUsage(THREE.DynamicDrawUsage);
    const col = new THREE.BufferAttribute(new Float32Array(STREAM_POINTS * 3), 3);
    col.setUsage(THREE.DynamicDrawUsage);
    const alpha = new THREE.BufferAttribute(new Float32Array(STREAM_POINTS), 1);
    alpha.setUsage(THREE.DynamicDrawUsage);
    const size = new THREE.BufferAttribute(new Float32Array(STREAM_POINTS), 1);
    size.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', pos);
    g.setAttribute('aColor', col);
    g.setAttribute('aAlpha', alpha);
    g.setAttribute('aSize', size);
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const uniforms = useMemo(() => ({ uPixelRatio: { value: 1 }, uFlow: { value: 0 } }), []);

  useFrame((state, dt) => {
    const m = mat.current;
    if (!m) return;
    m.uniforms.uPixelRatio.value = Math.min(2, state.gl.getPixelRatio());
    m.uniforms.uFlow.value += ((flowRef.current ? 1 : 0) - m.uniforms.uFlow.value) * 0.08;
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    const f = fx.current;

    // Start real signals for queued backend events.
    const queue = pending.current;
    for (let q = 0; q < queue.length; q++) {
      const spawn = queue[q];
      queue.splice(q, 1);
      q--;
      if (spawn.from === spawn.to) continue;
      const slot = streams.find((s) => !s.active);
      if (!slot) continue;
      const pick = (key: RegionKey) => {
        const cs = REGION_BY_KEY[key].centers;
        return cs.length > 1 && Math.random() > 0.5 ? cs[1] : cs[0];
      };
      const fromCenter = spawn.from === 'outside' ? null : pick(spawn.from);
      const toCenter = spawn.to === 'outside' ? null : pick(spawn.to);
      const a: V3 = fromCenter ? approachPoint(fromCenter, toCenter ?? OUTSIDE_POINT, 0.05) : OUTSIDE_POINT;
      const b: V3 =
        spawn.to === 'outside'
          ? OUTSIDE_OUT
          : toCenter
            ? approachPoint(toCenter, fromCenter ?? OUTSIDE_POINT, 0.05)
            : OUTSIDE_OUT;
      slot.active = true;
      slot.curve = signalCurve(a, b, Math.random() * 1000);
      slot.t = 0;
      slot.speed = 0.52 + Math.random() * 0.24;
      slot.color.set(toneColor(spawn.tone));
      if (spawn.tone === 'error' || spawn.tone === 'approval') slot.color.lerp(WHITE_ICE, 0.05);
      else slot.color.lerp(SIGNAL_CYAN, 0.25).lerp(WHITE_ICE, 0.08);
      slot.dest = spawn.to === 'outside' ? -1 : REGION_BY_KEY[spawn.to].index;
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

    for (let s = 0; s < MAX_STREAMS; s++) {
      const st = streams[s];
      if (!st.active) continue;
      st.t += dtc * st.speed;
      const span = TRAIL_PARTICLES * 0.016;
      if (st.t > 1 + span) {
        st.active = false;
        if (st.dest >= 0) f.pulse[st.dest] = Math.min(1.5, f.pulse[st.dest] + 0.55);
        continue;
      }
      if (st.t >= 1 && st.dest >= 0) {
        f.pulse[st.dest] = Math.min(1.5, f.pulse[st.dest] + 0.55);
        st.dest = -1;
      }
      for (let k = 0; k < TRAIL_PARTICLES; k++) {
        const idx = s * TRAIL_PARTICLES + k;
        const tk = st.t - k * 0.016;
        if (tk < 0 || tk > 1) continue;
        curvePoint(st.curve, tk, point);
        pa[idx * 3] = point[0];
        pa[idx * 3 + 1] = point[1];
        pa[idx * 3 + 2] = point[2];
        const life = Math.sin(Math.PI * tk);
        const fade = 1 - k / TRAIL_PARTICLES;
        const head = k === 0 ? 1 : 0;
        const bright = (0.45 + life * 0.6) * fade * fade;
        ca[idx * 3] = st.color.r + (1 - st.color.r) * head * 0.3;
        ca[idx * 3 + 1] = st.color.g + (1 - st.color.g) * head * 0.3;
        ca[idx * 3 + 2] = st.color.b + (1 - st.color.b) * head * 0.3;
        aa[idx] = Math.min(1, (0.62 + head * 0.38) * fade * (0.5 + life * 0.8));
        sa[idx] = (head ? 11.5 : 5.8 * fade + 2.2) * (0.7 + life * 0.4);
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
        depthTest={false}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          uniform float uPixelRatio;
          uniform float uFlow;
          attribute vec3 aColor;
          attribute float aAlpha;
          attribute float aSize;
          varying vec3 vColor;
          varying float vA;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(aSize * (1.0 + uFlow * 0.8) * uPixelRatio * (3.0 / max(0.5, -mv.z)), 1.0, 26.0 * uPixelRatio);
            vColor = aColor;
            vA = min(1.0, aAlpha * (1.0 + uFlow * 0.45));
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
// Touch ripples: tap or drag sends a ring of light across the brain
// ---------------------------------------------------------------------------

function BrainRipples({ ripples }: { ripples: React.MutableRefObject<BrainRipple[]> }) {
  const { camera, gl } = useThree();
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);
  const matRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  useEffect(() => {
    const dom = gl.domElement;
    const ndc = new THREE.Vector2();
    const ray = new THREE.Raycaster();
    const n = new THREE.Vector3();
    const hit = new THREE.Vector3();
    let dragging = false;
    let last = 0;
    const spawn = (e: PointerEvent) => {
      const now = performance.now() / 1000;
      if (now - last < 0.16) return;
      last = now;
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      camera.getWorldDirection(n);
      n.negate();
      const denom = ray.ray.direction.dot(n);
      if (Math.abs(denom) < 1e-4) return;
      const t = -ray.ray.origin.dot(n) / denom;
      if (!Number.isFinite(t) || t <= 0) return;
      ray.ray.at(t, hit);
      if (hit.length() > 1.35) hit.setLength(1.35);
      const list = ripples.current;
      list.unshift({ pos: [hit.x, hit.y, hit.z], born: now });
      if (list.length > MAX_RIPPLES) list.length = MAX_RIPPLES;
    };
    const onDown = (e: PointerEvent) => {
      dragging = true;
      spawn(e);
    };
    const onMove = (e: PointerEvent) => {
      if (dragging) spawn(e);
    };
    const onUp = () => {
      dragging = false;
    };
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [camera, gl, ripples]);

  useFrame(({ camera: cam }) => {
    const now = performance.now() / 1000;
    const list = ripples.current;
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const mesh = ringRefs.current[i];
      const mat = matRefs.current[i];
      if (!mesh || !mat) continue;
      const r = list[i];
      if (!r) {
        mesh.visible = false;
        continue;
      }
      const age = now - r.born;
      if (age > RIPPLE_LIFE) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(r.pos[0], r.pos[1], r.pos[2]);
      const k = age / RIPPLE_LIFE;
      mesh.scale.setScalar(0.16 + k * 0.95);
      mesh.quaternion.copy(cam.quaternion);
      mat.opacity = (1 - k) * (1 - k) * 0.6;
    }
  });

  return (
    <group>
      {Array.from({ length: MAX_RIPPLES }).map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            ringRefs.current[i] = el;
          }}
          visible={false}
        >
          <ringGeometry args={[0.86, 1, 56]} />
          <meshBasicMaterial
            ref={(m) => {
              matRefs.current[i] = m;
            }}
            color="#9fd8ff"
            transparent
            opacity={0}
            depthWrite={false}
            depthTest={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

function CameraRig({
  focus,
  inspect,
  autoRotate,
  paused,
  moment = 0,
}: {
  focus: RegionKey | null;
  inspect: boolean;
  autoRotate: boolean;
  paused: boolean;
  moment?: number;
}) {
  const controls = useRef<any>(null);
  const { camera } = useThree();
  const goalPos = useRef(DEFAULT_CAM.clone());
  const goalTarget = useRef(DEFAULT_TARGET.clone());
  const moving = useRef(false);
  // One-shot camera moment on a big task completion: a short dolly in and back.
  const momentT = useRef(0);
  const lastMoment = useRef(moment);
  useEffect(() => {
    if (moment !== lastMoment.current) {
      lastMoment.current = moment;
      if (moment > 0) momentT.current = 1;
    }
  }, [moment]);

  useEffect(() => {
    if (focus) {
      const c = REGION_BY_KEY[focus].centers[0];
      // Glide toward the region while keeping the whole brain in view.
      goalTarget.current.set(
        c[0] * 0.5 + DEFAULT_TARGET.x * 0.5,
        c[1] * 0.45 + DEFAULT_TARGET.y * 0.55,
        c[2] * 0.5 + DEFAULT_TARGET.z * 0.5
      );
      const dir = new THREE.Vector3(c[0] * 0.8 + 0.95, 0.16 + c[1] * 0.25, c[2] * 0.7 + 0.9).normalize();
      const dist = inspect ? 3.4 : 3.5;
      goalPos.current.copy(goalTarget.current).addScaledVector(dir, dist);
    } else {
      goalTarget.current.copy(DEFAULT_TARGET);
      goalPos.current.copy(DEFAULT_CAM).multiplyScalar(inspect ? 1.04 : 1);
    }
    moving.current = true;
  }, [focus, inspect]);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c) return;
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    if (moving.current) {
      const k = 1 - Math.exp(-dtc * 3.0);
      camera.position.lerp(goalPos.current, k);
      c.target.lerp(goalTarget.current, k);
      if (camera.position.distanceTo(goalPos.current) < 0.015 && c.target.distanceTo(goalTarget.current) < 0.015) {
        moving.current = false;
      }
      c.update();
    }
    if (momentT.current > 0) {
      momentT.current = Math.max(0, momentT.current - dtc / 1.8);
      const k = Math.sin(Math.PI * (1 - momentT.current));
      if (k > 0.001) {
        const offset = camera.position.clone().sub(c.target);
        const dolly = 1 - 0.14 * k;
        offset.multiplyScalar(dolly);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.085 * k);
        camera.position.copy(c.target).add(offset);
        c.update();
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
      rotateSpeed={inspect ? 0.55 : 0.42}
      zoomSpeed={0.65}
      minDistance={1.4}
      maxDistance={inspect ? 6.5 : 5.8}
      minPolarAngle={Math.PI * 0.16}
      maxPolarAngle={Math.PI * 0.8}
      autoRotate={autoRotate && !focus && !paused}
      autoRotateSpeed={0.22}
      onStart={() => {
        moving.current = false;
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Labels overlay
// ---------------------------------------------------------------------------

function LabelsOverlay({
  ops,
  selected,
  onSelect,
  bridge,
  compact,
}: {
  ops: NeuralOp[];
  selected: RegionKey | null;
  onSelect?: (key: RegionKey | null) => void;
  bridge: React.MutableRefObject<LabelBridge>;
  compact: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pillRefs = useRef<Partial<Record<RegionKey, HTMLButtonElement | null>>>({});
  const lineRefs = useRef<Partial<Record<RegionKey, SVGLineElement | null>>>({});
  const dotRefs = useRef<Partial<Record<RegionKey, SVGCircleElement | null>>>({});

  useEffect(() => {
    bridge.current.onFrame = (pts) => {
      const host = hostRef.current;
      const w = host?.clientWidth ?? 0;
      const h = host?.clientHeight ?? 0;
      for (const p of pts) {
        const pill = pillRefs.current[p.key];
        const line = lineRefs.current[p.key];
        const dot = dotRefs.current[p.key];
        const opacity = p.visible ? '1' : '0';
        let lx = p.lx;
        let ly = p.ly;
        if (w && h) {
          const side = Math.min(compact ? 64 : 72, Math.max(24, w / 2 - 8));
          const top = compact ? 64 : 22;
          const bottom = compact ? 30 : 20;
          lx = Math.min(Math.max(lx, side), w - side);
          ly = Math.min(Math.max(ly, top), h - bottom);
        }
        if (pill) {
          pill.style.opacity = opacity;
          pill.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
        if (line) {
          line.setAttribute('x1', p.ax.toFixed(1));
          line.setAttribute('y1', p.ay.toFixed(1));
          line.setAttribute('x2', lx.toFixed(1));
          line.setAttribute('y2', ly.toFixed(1));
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
  }, [bridge, compact]);

  return (
    <div ref={hostRef} className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
      <svg className="absolute inset-0 h-full w-full" aria-hidden>
        {REGIONS.map((r) => (
          <g key={r.key}>
            <line
              ref={(el) => {
                lineRefs.current[r.key] = el;
              }}
              stroke="rgba(150, 198, 255, 0.34)"
              strokeWidth={1}
              style={{ opacity: 0 }}
            />
            <circle
              ref={(el) => {
                dotRefs.current[r.key] = el;
              }}
              r={2.2}
              fill="#e4f2ff"
              style={{ opacity: 0, filter: 'drop-shadow(0 0 4px rgba(120,190,255,0.9))' }}
            />
          </g>
        ))}
      </svg>
      {REGIONS.map((r) => {
        const sum = regionSummary(r.key, ops);
        const active = sum.state !== 'standby';
        const isSelected = selected === r.key;
        return (
          <button
            key={r.key}
            ref={(el) => {
              pillRefs.current[r.key] = el;
            }}
            type="button"
            onClick={() => onSelect?.(r.key)}
            onPointerDown={(e) => e.stopPropagation()}
            className={clsx(
              'pointer-events-auto absolute left-0 top-0 flex -translate-x-1/2 -translate-y-1/2 flex-col items-start rounded-[3px] border text-left backdrop-blur-[3px] transition-colors',
              compact ? 'px-1.5 py-[3px]' : 'px-2 py-[4px]',
              isSelected
                ? 'border-sky-200/70 bg-[#06172b]/85 shadow-[0_0_12px_rgba(90,170,255,0.28)]'
                : 'border-white/[0.13] bg-[#030b17]/65 hover:border-sky-200/40'
            )}
            style={{ opacity: 0 }}
          >
            <span className="flex items-center gap-1 font-mono text-[8px] font-medium uppercase leading-none tracking-[0.18em] text-[#e4f0ff]">
              <span
                className="h-[3.5px] w-[3.5px] shrink-0 rounded-full"
                style={{ background: r.color, boxShadow: `0 0 5px ${r.color}` }}
              />
              {r.number} {r.short}
            </span>
            {!compact ? (
              <span
                className="mt-[3px] font-mono text-[7.5px] uppercase leading-none tracking-[0.12em]"
                style={{ color: active || isSelected ? r.color : '#879cb6' }}
              >
                {sum.state === 'standby' ? (isSelected ? 'Selected · standby' : 'Standby') : sum.state === 'waiting' ? 'Awaiting approval' : sum.label}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

function SceneContent({
  ops,
  recent,
  phase,
  selected,
  onSelect,
  focus,
  quality,
  inspect = false,
  paused = false,
  autoRotate = true,
  onReady,
  surface,
  bridge,
  mood = 'calm',
  view = 'surface',
  moment = 0,
  replay = null,
}: NeuralSceneProps & { surface: BrainSurface; bridge: React.MutableRefObject<LabelBridge> }) {
  const high = quality === 'high';
  useEffect(() => {
    onReady?.();
  }, [onReady]);

  const fx: FxRef = useRef<FxState>({ energy: new Float32Array(8), pulse: new Float32Array(8), error: 0 });
  const opsRef = useRef(ops);
  opsRef.current = ops;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const pending = useRef<SignalSpawn[]>([]);
  const seenInit = useRef(false);
  const seen = useRef<Set<number>>(new Set());
  const tmpVec = useMemo(() => new THREE.Vector3(), []);
  const ripples = useRef<BrainRipple[]>([]);

  // A finished chat answer sends a spark from the region that produced it.
  useEffect(
    () =>
      onAnswerSpark((spark) => {
        const key: RegionKey = !spark.ok ? 'output' : spark.sources > 0 ? 'research' : spark.tools > 0 ? 'reasoning' : 'output';
        const idx = REGION_BY_KEY[key].index;
        fx.current.pulse[idx] = Math.min(1.6, fx.current.pulse[idx] + 1.1);
        pending.current.push({ from: 'input', to: key, tone: 'reasoning' });
        pending.current.push({ from: key, to: 'outside', tone: 'output' });
      }),
    []
  );

  // Replay timeline: one real past event pulses its region again.
  const lastReplay = useRef(0);
  useEffect(() => {
    if (!replay || replay.nonce === lastReplay.current) return;
    lastReplay.current = replay.nonce;
    const idx = REGION_BY_KEY[replay.region]?.index;
    if (idx === undefined) return;
    fx.current.pulse[idx] = Math.min(1.8, fx.current.pulse[idx] + 1.4);
    pending.current.push({ from: replay.region, to: 'outside', tone: replay.tone });
    pending.current.push({ from: 'input', to: replay.region, tone: 'research' });
  }, [replay]);

  // Turn real backend events into travelling signals and region pulses.
  useEffect(() => {
    const set = seen.current;
    if (!seenInit.current) {
      seenInit.current = true;
      for (const e of recent) set.add(e.id);
      const newest = recent[0];
      if (newest) {
        const idx = REGION_BY_KEY[newest.region]?.index;
        if (idx !== undefined) fx.current.pulse[idx] = 0.7;
      }
      return;
    }
    const fresh = recent.filter((e) => !set.has(e.id)).sort((a, b) => a.id - b.id);
    for (const ev of fresh) {
      set.add(ev.id);
      if (set.size > 600) {
        const ids = [...set].sort((a, b) => a - b);
        for (let i = 0; i < ids.length - 320; i++) set.delete(ids[i]);
      }
      const idx = REGION_BY_KEY[ev.region]?.index;
      if (idx !== undefined) fx.current.pulse[idx] = Math.min(1.3, fx.current.pulse[idx] + 0.8);
      const route = signalRoute(ev);
      if (route) pending.current.push({ from: route.from, to: route.to, tone: ev.tone });
    }
    if (pending.current.length > 40) pending.current.splice(0, pending.current.length - 40);
  }, [recent]);

  useFrame(({ camera, size }) => {
    const cb = bridge.current.onFrame;
    if (!cb) return;
    const pts: LabelPoint[] = [];
    for (const r of REGIONS) {
      const a = r.centers[0];
      tmpVec.set(a[0], a[1], a[2]).project(camera);
      const ax = (tmpVec.x * 0.5 + 0.5) * size.width;
      const ay = (-tmpVec.y * 0.5 + 0.5) * size.height;
      const visA = tmpVec.z < 1;
      tmpVec.set(r.labelAt[0], r.labelAt[1], r.labelAt[2]).project(camera);
      const lx = (tmpVec.x * 0.5 + 0.5) * size.width;
      const ly = (-tmpVec.y * 0.5 + 0.5) * size.height;
      pts.push({ key: r.key, ax, ay, lx, ly, visible: visA && tmpVec.z < 1 });
    }
    cb(pts);
  });

  return (
    <>
      <color attach="background" args={['#01030a']} />
      <Atmosphere />
      <CameraRig focus={focus} inspect={inspect} autoRotate={autoRotate} paused={paused} moment={moment} />
      <CoreDynamics fx={fx} opsRef={opsRef} phaseRef={phaseRef} />
      <BrainRipples ripples={ripples} />
      <group>
        <CorePoints surface={surface} fx={fx} mood={mood} view={view} />
        <BrainPoints surface={surface} fx={fx} selected={selected} ripples={ripples} mood={mood} view={view} />
        {REGIONS.map((r) =>
          r.centers.map((c, side) => (
            <mesh
              key={`${r.key}:${side}`}
              position={c}
              onClick={(e) => {
                e.stopPropagation();
                onSelect?.(selected === r.key ? null : r.key);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <sphereGeometry args={[0.13, 10, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </mesh>
          ))
        )}
        <SignalTrails fx={fx} pending={pending} flow={view === 'flow'} />
      </group>
      {/* The composer also supplies the tone-mapping + colour-space output pass, so every device sees the same palette. */}
      <EffectComposer multisampling={0} enableNormalPass={false}>
        <Bloom
          mipmapBlur
          luminanceThreshold={high ? 0.55 : 0.62}
          luminanceSmoothing={0.34}
          intensity={high ? 0.82 : 0.55}
          radius={high ? 0.8 : 0.66}
        />
      </EffectComposer>
    </>
  );
}

export default function NeuralBrainScene(props: NeuralSceneProps) {
  const profile = useMemo(() => sceneProfile(), []);
  const [surface, setSurface] = useState<BrainSurface | null>(null);
  const [failed, setFailed] = useState(false);
  const bridge = useRef<LabelBridge>({ onFrame: null });

  useEffect(() => {
    let alive = true;
    loadBrainSurface()
      .then((s) => {
        if (alive) setSurface(s);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const onFail = props.onFail;
  const onReady = props.onReady;
  useEffect(() => {
    if (!failed) return;
    // Let the host switch to the live 2D fallback; without a host handler, show a plain note.
    if (onFail) onFail();
    else onReady?.();
  }, [failed, onFail, onReady]);

  const shown = useMemo(() => {
    if (!surface) return null;
    return props.quality === 'low' ? subsample(surface, 3) : surface;
  }, [surface, props.quality]);

  if (failed) {
    if (onFail) return null;
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#01030a]">
        <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist-500">3D neural core is not available right now</p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-[#01030a]">
      <Canvas
        camera={{ position: [DEFAULT_CAM.x, DEFAULT_CAM.y, DEFAULT_CAM.z], fov: 30, near: 0.05, far: 80 }}
        dpr={profile.dpr}
        frameloop={props.paused ? 'never' : 'always'}
        gl={{
          antialias: false,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        style={{ touchAction: 'none' }}
        onPointerMissed={() => props.onSelect?.(null)}
        aria-label={`Live neural brain of AVEL BRAIN. Current state: ${props.phase}. Drag to rotate, click a region to inspect it.`}
      >
        {shown ? <SceneContent {...props} surface={shown} bridge={bridge} /> : null}
      </Canvas>
      {shown && props.showLabels !== false ? (
        <LabelsOverlay ops={props.ops} selected={props.selected} onSelect={props.onSelect} bridge={bridge} compact={!props.inspect} />
      ) : null}
    </div>
  );
}
