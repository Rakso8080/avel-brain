'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  HoloBloom,
  HoloDais,
  HoloFloor,
  HoloFresnelShell,
  HoloLightShaft,
  HoloParallax,
  HoloParticles,
  HoloPointerLight,
  HoloStudio,
  sceneProfile,
} from '@/components/three/Holo';

export interface BrainMapNode {
  key: string;
  type: 'memory' | 'idea';
  id: string;
  label: string;
  category: string;
  color: string;
  visibility: string;
  importance: number;
  updated_at: string;
  created_at: string;
  score?: number | null;
  status?: string;
}
export interface BrainMapLink {
  source: string;
  target: string;
  relation: string;
}
export interface BrainPulse {
  id: string;
  targetKey: string | null;
  color?: string;
}

interface Props {
  nodes: BrainMapNode[];
  links: BrainMapLink[];
  pulse: BrainPulse | null;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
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

const MAX_NODE_MARKERS = 64;

function organShape(x: number, y: number, z: number): [number, number, number] {
  // cerebrum ellipsoid with a slight frontal taper and longitudinal fissure
  const frontal = z > 0 ? 1 - z * 0.1 : 1;
  let px = x * 1.28 * frontal;
  if (Math.abs(px) < 0.068) px = Math.sign(px || 1) * (0.068 + Math.abs(y) * 0.025);
  return [px, y * 0.84 + 0.05, z * 1.0];
}

/** Deterministic 3D position for a real node, on the brain surface. */
function nodePosition(index: number, total: number): [number, number, number] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (index / Math.max(1, total - 1)) * 2;
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = golden * index;
  const r = 1.05 + ((index * 37) % 100) / 100 * 0.1;
  const [px, py, pz] = organShape(Math.cos(theta) * radius * r, y * r, Math.sin(theta) * radius * r * 0.92);
  return [px, py, pz];
}

interface CloudPoint {
  pos: [number, number, number];
  phase: number;
  size: number;
  warm: boolean;
}

function buildBrainCloud(): CloudPoint[] {
  const rand = mulberry32(20261222);
  const pts: CloudPoint[] = [];
  const push = (x: number, y: number, z: number, sizeBase: number) => {
    const [px, py, pz] = organShape(x, y, z);
    pts.push({ pos: [px, py, pz], phase: rand() * Math.PI * 2, size: (0.7 + rand() * 0.9) * sizeBase, warm: rand() > 0.86 });
  };

  // Cerebrum — sparser shell so the membrane and real node markers read clearly
  for (let i = 0; i < 1450; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 0.95 + rand() * 0.1;
    push(Math.sin(phi) * Math.cos(theta) * r, Math.cos(phi) * r, Math.sin(phi) * Math.sin(theta) * r, 1);
  }
  // Cerebellum (lower back)
  for (let i = 0; i < 280; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 0.82 + rand() * 0.18;
    push(0.66 * r * Math.sin(phi) * Math.cos(theta), -0.62 + 0.28 * r * Math.cos(phi), -0.72 + 0.34 * r * Math.sin(phi) * Math.sin(theta), 0.92);
  }
  // Brainstem
  for (let i = 0; i < 130; i++) {
    const a = rand() * Math.PI * 2;
    const rr = 0.075 + rand() * 0.055;
    push(Math.cos(a) * rr, -0.68 - rand() * 0.38, -0.14 + Math.sin(a) * rr, 0.82);
  }
  // Sparse bright sparks along the cortical rim
  for (let i = 0; i < 42; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 0.985 + rand() * 0.035;
    push(Math.sin(phi) * Math.cos(theta) * r, Math.cos(phi) * r, Math.sin(phi) * Math.sin(theta) * r, 2.15);
  }
  return pts;
}

/**
 * Organic cortical veil. A displaced ellipsoid with a fissure and animated gyri,
 * shaded as a thin translucent tissue: grazing-angle Fresnel rim, fold-crest
 * scatter, slow film interference and a soft sheen travelling across the surface.
 */
function CorticalMembrane({ impulseRef, low }: { impulseRef: React.MutableRefObject<number>; low: boolean }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uOpacity: { value: 0.9 },
      uColorA: { value: new THREE.Color('#3aa8ff') },
      uColorB: { value: new THREE.Color('#9088ff') },
      uColorC: { value: new THREE.Color('#68f2d8') },
    }),
    []
  );
  useFrame((_, dt) => {
    if (!mat.current) return;
    mat.current.uniforms.uTime.value += dt;
    mat.current.uniforms.uPulse.value = impulseRef.current;
  });
  return (
    <group>
      <mesh renderOrder={3} frustumCulled={false}>
        <sphereGeometry args={[1, low ? 56 : 120, low ? 40 : 84]} />
        <shaderMaterial
          ref={mat}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={/* glsl */ `
            uniform float uTime;
            uniform float uPulse;
            varying vec3 vNormalW;
            varying vec3 vViewDir;
            varying vec3 vLocal;
            varying float vFold;
            varying float vPulse;
            vec3 organ(vec3 p) {
              float frontal = p.z > 0.0 ? 1.0 - p.z * 0.1 : 1.0;
              float px = p.x * 1.22 * frontal;
              if (abs(px) < 0.068) px = sign(px + 0.0001) * (0.068 + abs(p.y) * 0.022);
              return vec3(px, p.y * 0.8 + 0.05, p.z * 0.95);
            }
            void main() {
              vec3 q = organ(position);
              vec3 d = normalize(q - organ(vec3(0.0)) + vec3(0.0001));
              float t = uTime;
              float n1 = sin(q.x * 10.0 + sin(q.y * 8.0 + t * 0.2) * 1.6 + q.z * 6.0);
              float n2 = sin(q.y * 15.0 + q.z * 11.0 - t * 0.15);
              float n3 = sin(q.z * 19.0 + q.x * 7.0 + 1.7);
              float fold = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
              float crest = smoothstep(-0.35, 0.9, fold);
              q += d * (0.006 + crest * 0.06) * (1.0 + uPulse * 0.35);
              vLocal = q;
              vFold = fold;
              vPulse = uPulse;
              vec4 world = modelMatrix * vec4(q, 1.0);
              vNormalW = normalize(mat3(modelMatrix) * normal);
              vViewDir = normalize(cameraPosition - world.xyz);
              gl_Position = projectionMatrix * viewMatrix * world;
            }
          `}
          fragmentShader={/* glsl */ `
            uniform float uTime;
            uniform float uOpacity;
            uniform vec3 uColorA;
            uniform vec3 uColorB;
            uniform vec3 uColorC;
            varying vec3 vNormalW;
            varying vec3 vViewDir;
            varying vec3 vLocal;
            varying float vFold;
            varying float vPulse;
            void main() {
              float ndv = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
              float fres = pow(1.0 - ndv, 2.6);
              float crest = smoothstep(0.05, 0.85, vFold);
              float phase = vFold * 2.4 + vLocal.y * 2.2 + fres * 3.2 + uTime * 0.16;
              float film = 0.5 + 0.5 * sin(phase);
              vec3 col = mix(uColorA, uColorB, smoothstep(-0.3, 0.8, vFold));
              col = mix(col, uColorC, smoothstep(0.45, 1.0, crest) * 0.5);
              float sheen = pow(max(0.0, sin(vLocal.x * 4.1 - vLocal.y * 3.3 + uTime * 0.28)), 14.0) * 0.3;
              float alpha = (fres * 0.38 + crest * 0.1 + film * 0.025 + sheen + 0.006) * uOpacity * (1.0 + vPulse * 0.5);
              gl_FragColor = vec4(col * (0.58 + fres * 1.3 + crest * 0.32 + film * 0.12), clamp(alpha, 0.0, 1.0));
            }
          `}
        />
      </mesh>
      {/* cerebellum lobe — smoked glass behind the sparks */}
      <mesh position={[0.68, -0.6, -0.72]} scale={[0.56, 0.26, 0.34]} renderOrder={2}>
        <sphereGeometry args={[1, 36, 24]} />
        <meshPhysicalMaterial
          color="#0a1d31"
          roughness={0.1}
          metalness={0.08}
          transmission={0.6}
          thickness={1.2}
          ior={1.4}
          clearcoat={1}
          transparent
          opacity={0.34}
          envMapIntensity={1.7}
          attenuationColor="#155c8f"
          attenuationDistance={2.2}
        />
      </mesh>
    </group>
  );
}

function CorticalCloud({ impulseRef }: { impulseRef: React.MutableRefObject<number> }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const group = useRef<THREE.Group>(null);
  const pts = useMemo(() => buildBrainCloud(), []);

  const geo = useMemo(() => {
    const n = pts.length;
    const positions = new Float32Array(n * 3);
    const phases = new Float32Array(n);
    const sizes = new Float32Array(n);
    const tint = new Float32Array(n);
    pts.forEach((p, i) => {
      positions[i * 3] = p.pos[0];
      positions[i * 3 + 1] = p.pos[1];
      positions[i * 3 + 2] = p.pos[2];
      phases[i] = p.phase;
      sizes[i] = p.size;
      tint[i] = p.warm ? 1 : 0;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
    return g;
  }, [pts]);

  useEffect(() => () => geo.dispose(), [geo]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uPixelRatio: { value: 1 },
    }),
    []
  );

  useFrame((state, dt) => {
    if (mat.current) {
      mat.current.uniforms.uTime.value += dt;
      mat.current.uniforms.uPulse.value = impulseRef.current;
      mat.current.uniforms.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);
    }
    if (group.current) {
      const t = state.clock.elapsedTime;
      group.current.scale.setScalar(1 + Math.sin(t * 0.8) * 0.008 + impulseRef.current * 0.018);
      group.current.rotation.y = Math.sin(t * 0.12) * 0.08;
      group.current.rotation.z = Math.sin(t * 0.17) * 0.025;
    }
  });

  return (
    <group ref={group}>
      <points geometry={geo} frustumCulled={false}>
        <shaderMaterial
          ref={mat}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={/* glsl */ `
            uniform float uTime;
            uniform float uPulse;
            uniform float uPixelRatio;
            attribute float aPhase;
            attribute float aSize;
            attribute float aTint;
            varying float vGlow;
            varying float vWarm;
            varying float vPulse;

            float fold(vec3 p) {
              float a = sin(p.x * 11.0 + sin(p.y * 7.0) * 1.5 + uTime * 0.18);
              float b = sin(p.y * 14.0 + p.z * 9.0 - uTime * 0.12);
              float c = sin(p.z * 17.0 + p.x * 8.0 + aPhase);
              return (a + b * 0.6 + c * 0.35) / 2.0;
            }

            void main() {
              vec3 p = position;
              float ridge = fold(p);
              p += normalize(position + vec3(0.0001)) * ridge * 0.042;
              // travelling thought wave front across the cortex
              float wave = sin(p.x * 3.0 + p.y * 2.2 - uTime * 0.85 + aPhase * 0.25);
              p += normalize(position + vec3(0.0001)) * smoothstep(0.75, 1.0, wave) * 0.032;
              p *= 1.0 + sin(uTime * 0.8) * 0.006 + uPulse * 0.014;
              vec4 mv = modelViewMatrix * vec4(p, 1.0);
              gl_Position = projectionMatrix * mv;
              float twinkle = 0.55 + 0.45 * sin(uTime * 1.7 + aPhase * 4.0);
              float surge = smoothstep(0.45, 1.0, wave) * (0.35 + uPulse * 1.8);
              vGlow = 0.42 + twinkle * 0.5 + surge;
              vWarm = aTint;
              vPulse = uPulse;
              gl_PointSize = (9.0 + aSize * 6.2) * uPixelRatio * (1.0 + surge * 0.5) / max(0.6, -mv.z);
            }
          `}
          fragmentShader={/* glsl */ `
            varying float vGlow;
            varying float vWarm;
            varying float vPulse;
            void main() {
              vec2 c = gl_PointCoord - 0.5;
              float d = length(c);
              if (d > 0.5) discard;
              float core = 1.0 - smoothstep(0.0, 0.5, d);
              float halo = pow(core, 2.2);
              vec3 cool = vec3(0.32, 0.74, 1.0);
              vec3 ice = vec3(0.78, 0.95, 1.0);
              vec3 violet = vec3(0.62, 0.55, 1.0);
              vec3 mint = vec3(0.42, 1.0, 0.86);
              vec3 col = mix(cool, ice, smoothstep(0.35, 1.0, core));
              col = mix(col, vWarm > 0.5 ? mint : violet, halo * 0.42);
              col += vec3(0.4, 0.75, 1.0) * vPulse * 0.7;
              gl_FragColor = vec4(col * (0.72 + halo * 0.85), (core * 0.36 + halo * 0.2) * min(1.05, vGlow));
            }
          `}
        />
      </points>
    </group>
  );
}

/** Point-cloud on a real link, curved through the cortex volume with GPU-computed position. */
function SynapticFlow({ linkCurves, impulseRef }: { linkCurves: { a: THREE.Vector3; c: THREE.Vector3; b: THREE.Vector3 }[]; impulseRef: React.MutableRefObject<number> }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const perLink = 3;
  const geo = useMemo(() => {
    const n = Math.min(linkCurves.length, 140);
    const starts = new Float32Array(n * perLink * 3);
    const ctrls = new Float32Array(n * perLink * 3);
    const ends = new Float32Array(n * perLink * 3);
    const phases = new Float32Array(n * perLink);
    const speeds = new Float32Array(n * perLink);
    const rand = mulberry32(88);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const curve = linkCurves[i];
      for (let j = 0; j < perLink; j++) {
        starts.set([curve.a.x, curve.a.y, curve.a.z], k * 3);
        ctrls.set([curve.c.x, curve.c.y, curve.c.z], k * 3);
        ends.set([curve.b.x, curve.b.y, curve.b.z], k * 3);
        phases[k] = rand();
        speeds[k] = 0.11 + rand() * 0.16;
        k++;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(starts, 3));
    g.setAttribute('aCtrl', new THREE.BufferAttribute(ctrls, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(ends, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    return g;
  }, [linkCurves]);

  useEffect(() => () => geo.dispose(), [geo]);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uPulse: { value: 0 }, uPixelRatio: { value: 1 } }), []);

  useFrame((state, dt) => {
    if (mat.current) {
      mat.current.uniforms.uTime.value += dt;
      mat.current.uniforms.uPulse.value = impulseRef.current;
      mat.current.uniforms.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);
    }
  });

  return (
    <points geometry={geo} frustumCulled={false}>
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          uniform float uTime;
          uniform float uPulse;
          uniform float uPixelRatio;
          attribute vec3 aCtrl;
          attribute vec3 aEnd;
          attribute float aPhase;
          attribute float aSpeed;
          varying float vLife;
          void main() {
            float t = fract(uTime * aSpeed * (1.0 + uPulse * 1.6) + aPhase);
            float u = 1.0 - t;
            vec3 p = u * u * position + 2.0 * u * t * aCtrl + t * t * aEnd;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            vLife = sin(t * 3.14159);
            gl_PointSize = (7.0 + vLife * 9.0 + uPulse * 5.0) * uPixelRatio / max(0.5, -mv.z) * 1.6;
          }
        `}
        fragmentShader={/* glsl */ `
          varying float vLife;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float core = 1.0 - smoothstep(0.0, 0.5, d);
            vec3 col = mix(vec3(0.4, 0.72, 1.0), vec3(0.84, 0.98, 1.0), core);
            gl_FragColor = vec4(col * 1.15, core * vLife);
          }
        `}
      />
    </points>
  );
}

function HaloRings({ pulseRef }: { pulseRef: React.MutableRefObject<number> }) {
  const a = useRef<THREE.Mesh>(null);
  const b = useRef<THREE.Mesh>(null);
  const scan = useRef<THREE.Mesh>(null);
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    if (a.current) {
      a.current.rotation.z += dt * 0.05;
      a.current.rotation.x = Math.PI / 2 + 0.32 + Math.sin(t * 0.16) * 0.04;
    }
    if (b.current) {
      b.current.rotation.z -= dt * 0.04;
      b.current.rotation.y = t * 0.06;
    }
    if (scan.current) {
      scan.current.position.y = Math.sin(t * 0.38) * 0.78 + 0.05;
      scan.current.rotation.z += dt * 0.3;
    }
  });
  return (
    <group>
      <mesh ref={a} rotation={[Math.PI / 2 + 0.32, 0, 0]}>
        <torusGeometry args={[1.78, 0.005, 6, 180]} />
        <meshBasicMaterial color="#68c8ff" transparent opacity={0.2} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={b} rotation={[1.2, 0.3, 0.5]}>
        <torusGeometry args={[2.04, 0.004, 6, 180]} />
        <meshBasicMaterial color="#b39aff" transparent opacity={0.18} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={scan} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.38, 0.004, 6, 140]} />
        <meshBasicMaterial color="#b6f4ff" transparent opacity={0.15} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {/* machined meridian arcs for a physical instrument frame */}
      <mesh rotation={[1.2, 0.25, 0.45]}>
        <torusGeometry args={[1.92, 0.0055, 10, 190, Math.PI * 1.45]} />
        <meshPhysicalMaterial color="#5f7fa3" metalness={1} roughness={0.34} envMapIntensity={0.85} />
      </mesh>
      <mesh rotation={[1.38, -0.3, -0.62]}>
        <torusGeometry args={[2.16, 0.004, 8, 190, Math.PI * 1.1]} />
        <meshPhysicalMaterial color="#4d6888" metalness={1} roughness={0.38} envMapIntensity={0.75} />
      </mesh>
    </group>
  );
}

function NodeMarker({
  node,
  position,
  selected,
  onSelect,
}: {
  node: BrainMapNode;
  position: [number, number, number];
  selected: boolean;
  onSelect: (key: string | null) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const gem = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const baseSize = 0.036 + Math.min(5, node.importance ?? 3) * 0.0065;
  const color = useMemo(() => new THREE.Color(node.color || '#63a6ff'), [node.color]);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (g) {
      const target = selected ? 1.85 : 1;
      const s = THREE.MathUtils.lerp(g.scale.x, target, Math.min(1, dt * 7));
      g.scale.setScalar(s);
    }
    if (gem.current) {
      gem.current.rotation.y += dt * (selected ? 1.1 : 0.32);
      gem.current.rotation.x += dt * 0.16;
    }
    if (halo.current) {
      const mat = halo.current.material as THREE.MeshBasicMaterial;
      mat.opacity = selected ? 0.4 + Math.sin(t * 5) * 0.1 : 0.16;
    }
    if (ring.current) {
      ring.current.rotation.z += dt * 0.7;
      ring.current.rotation.x = Math.PI / 2 + 0.2;
    }
  });

  return (
    <group ref={group} position={position}>
      <mesh
        ref={gem}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(selected ? null : node.key);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <icosahedronGeometry args={[baseSize, 1]} />
        <meshPhysicalMaterial
          color={color}
          emissive={color}
          emissiveIntensity={selected ? 2.2 : 1.05}
          roughness={0.12}
          metalness={0.35}
          clearcoat={1}
          clearcoatRoughness={0.08}
          iridescence={0.8}
          envMapIntensity={1.5}
        />
      </mesh>
      <mesh ref={halo} scale={2.6}>
        <sphereGeometry args={[baseSize, 12, 12]} />
        <meshBasicMaterial color={color} transparent opacity={0.18} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {selected ? (
        <>
          <mesh ref={ring}>
            <torusGeometry args={[baseSize * 3.6, 0.004, 6, 48]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.8} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[baseSize * 4.6, 0.003, 6, 48]} />
            <meshBasicMaterial color={color} transparent opacity={0.5} toneMapped={false} />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

function SceneContent({ nodes, links, pulse, selectedKey, onSelect }: Props) {
  const impulseRef = useRef(0);
  const profile = useMemo(() => sceneProfile(), []);
  const { camera } = useThree();
  const shown = useMemo(() => nodes.slice(0, MAX_NODE_MARKERS), [nodes]);

  const nodePositions = useMemo(() => {
    const map = new Map<string, [number, number, number]>();
    shown.forEach((n, i) => map.set(n.key, nodePosition(i, shown.length)));
    return map;
  }, [shown]);

  const linkCurves = useMemo(() => {
    const out: { a: THREE.Vector3; c: THREE.Vector3; b: THREE.Vector3 }[] = [];
    for (const l of links) {
      const a = nodePositions.get(l.source);
      const b = nodePositions.get(l.target);
      if (!a || !b) continue;
      const va = new THREE.Vector3(...a);
      const vb = new THREE.Vector3(...b);
      const mid = va.clone().lerp(vb, 0.5);
      // bow toward the centre for neural depth
      mid.multiplyScalar(0.56);
      mid.y += 0.08;
      out.push({ a: va, c: mid, b: vb });
    }
    return out;
  }, [links, nodePositions]);

  const linkGeometry = useMemo(() => {
    const segs = 14;
    const positions: number[] = [];
    const colors: number[] = [];
    const ca = new THREE.Color('#3e8dff');
    const cb = new THREE.Color('#9e86ff');
    const tmp = new THREE.Color();
    for (const curve of linkCurves) {
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const u = 1 - t;
        const p = new THREE.Vector3()
          .addScaledVector(curve.a, u * u)
          .addScaledVector(curve.c, 2 * u * t)
          .addScaledVector(curve.b, t * t);
        if (prev) {
          positions.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
          tmp.copy(ca).lerp(cb, t);
          colors.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);
        }
        prev = p;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return g;
  }, [linkCurves]);

  useEffect(() => () => linkGeometry.dispose(), [linkGeometry]);

  const lastPulse = useRef<string | null>(null);
  useEffect(() => {
    if (pulse && pulse.id !== lastPulse.current) {
      lastPulse.current = pulse.id;
      impulseRef.current = 1;
    }
  }, [pulse]);

  const targetPos = useMemo(() => {
    if (!pulse?.targetKey) return null;
    return nodePositions.get(pulse.targetKey) ?? null;
  }, [pulse, nodePositions]);

  useFrame((state, dt) => {
    impulseRef.current = Math.max(0, impulseRef.current - dt * 0.55);
    const t = state.clock.elapsedTime;
    camera.position.y += Math.sin(t * 0.2) * 0.00045;
  });

  return (
    <>
      <fogExp2 attach="fog" args={['#03070c', 0.026]} />
      <HoloStudio primary="#4ecbff" secondary="#9b7dff" warm="#5ff0cd" />
      <HoloPointerLight color="#c4efff" accent="#9c86ff" intensity={11} />
      <HoloLightShaft position={[0.3, 2.2, -1.9]} rotation={[0.08, 0, 0.04]} color="#4cc3ff" opacity={0.028} height={6.8} bottomRadius={2.7} />
      <HoloLightShaft position={[-1.6, 1.6, -2.2]} rotation={[0.15, 0.3, 0.18]} color="#8a84ff" opacity={0.018} height={6} bottomRadius={1.7} />
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.07}
        rotateSpeed={0.62}
        zoomSpeed={0.7}
        minDistance={2.9}
        maxDistance={7.4}
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.78}
        autoRotate={!selectedKey}
        autoRotateSpeed={0.32}
      />
      <HoloParallax strength={0.05} disabled={profile.low}>
      <group rotation={[0.08, 0, -0.03]} position={[0, 0.04, 0]}>
        {/* optical field around the cortical cloud */}
        <HoloFresnelShell colorA="#62d8ff" colorB="#8f9cff" opacity={0.3} scale={[1.38, 1.05, 1.23]} position={[0, 0.03, 0]} speed={0.16} />
        <HoloFresnelShell colorA="#9ceeff" colorB="#6dffd8" opacity={0.07} scale={[1.54, 1.16, 1.36]} position={[0, 0.03, 0]} speed={-0.09} segments={40} />
        {/* refractive inner volume */}
        <mesh scale={[0.86, 0.68, 0.78]} position={[0, 0.03, 0]}>
          <sphereGeometry args={[1, 56, 56]} />
          <meshPhysicalMaterial
            color="#0a1d31"
            roughness={0.08}
            metalness={0.08}
            transmission={0.78}
            thickness={1.9}
            ior={1.4}
            clearcoat={1}
            clearcoatRoughness={0.04}
            iridescence={0.95}
            iridescenceIOR={1.7}
            transparent
            opacity={0.22}
            envMapIntensity={1.8}
            attenuationColor="#155c8f"
            attenuationDistance={2.6}
          />
        </mesh>
        <mesh scale={[0.18, 0.13, 0.15]} position={[0, 0.03, 0]}>
          <icosahedronGeometry args={[1, 2]} />
          <meshPhysicalMaterial color="#c9efff" emissive="#2f88ff" emissiveIntensity={2.1} roughness={0.1} metalness={0.42} clearcoat={1} toneMapped={false} />
        </mesh>
        <pointLight position={[0, 0.08, 0.25]} color="#64c8ff" intensity={4.4} distance={5.5} decay={2} />
        <mesh scale={0.82}>
          <sphereGeometry args={[1, 24, 24]} />
          <meshBasicMaterial color="#3f9dff" transparent opacity={0.05} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <CorticalMembrane impulseRef={impulseRef} low={profile.low} />
        <CorticalCloud impulseRef={impulseRef} />
        {linkGeometry.attributes.position ? (
          <lineSegments geometry={linkGeometry} frustumCulled={false}>
            <lineBasicMaterial vertexColors transparent opacity={0.24} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </lineSegments>
        ) : null}
        <SynapticFlow linkCurves={linkCurves} impulseRef={impulseRef} />
        <HaloRings pulseRef={impulseRef} />
        {shown.map((n) => (
          <NodeMarker key={n.key} node={n} position={nodePositions.get(n.key)!} selected={selectedKey === n.key} onSelect={onSelect} />
        ))}
        {targetPos && impulseRef.current > 0.02 ? <PulseRipple position={targetPos} impulseRef={impulseRef} /> : null}
      </group>
      </HoloParallax>
      <HoloFloor y={-1.56} size={52} polished glow="#3f8cff" />
      <HoloDais y={-1.5} radius={3.32} color="#58c8ff" ticks={84} />
      <HoloParticles count={profile.low ? 130 : 220} radius={4.4} height={3.1} size={0.028} colorA="#7fdcff" colorB="#b09aff" speed={0.2} seed={77} opacity={0.58} />
      {profile.low ? null : <HoloBloom intensity={0.56} />}
    </>
  );
}

function PulseRipple({ position, impulseRef }: { position: [number, number, number]; impulseRef: React.MutableRefObject<number> }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!ref.current) return;
    const k = 1 + (1 - impulseRef.current) * 3.2;
    ref.current.scale.setScalar(k);
    (ref.current.material as THREE.MeshBasicMaterial).opacity = 0.55 * impulseRef.current;
  });
  return (
    <mesh ref={ref} position={position} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[0.11, 0.006, 6, 48]} />
      <meshBasicMaterial color="#c8f6ff" transparent opacity={0.5} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
    </mesh>
  );
}

export default function DreamingBrainScene(props: Props) {
  const profile = useMemo(() => sceneProfile(), []);
  return (
    <Canvas
      dpr={profile.dpr}
      camera={{ position: [0, 0.2, 4.7], fov: 38, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ touchAction: 'none' }}
      onPointerMissed={() => props.onSelect(null)}
      aria-label="Interactive 3D neural map of your workspace"
    >
      <SceneContent {...props} />
    </Canvas>
  );
}
