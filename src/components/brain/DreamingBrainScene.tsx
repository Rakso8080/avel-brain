'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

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

/** Deterministic 3D position for a node, inside the brain ellipsoid. */
function nodePosition(index: number, total: number): [number, number, number] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (index / Math.max(1, total - 1)) * 2;
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = golden * index;
  const r = 0.58 + ((index * 37) % 100) / 100 * 0.36;
  return [Math.cos(theta) * radius * r * 1.12, y * r * 0.8, Math.sin(theta) * radius * r * 0.95];
}

interface ShellPoint {
  pos: [number, number, number];
  size: number;
  color: [number, number, number];
  phase: number;
}

function buildShell(): ShellPoint[] {
  const rand = mulberry32(20261222);
  const pts: ShellPoint[] = [];
  const deep = new THREE.Color('#1c54c4');
  const mid = new THREE.Color('#5f9bff');
  const light = new THREE.Color('#cfe4ff');
  const white = new THREE.Color('#ffffff');
  const tmp = new THREE.Color();

  const pushPoint = (x: number, y: number, z: number, sizeBase: number) => {
    const t = rand();
    if (t < 0.1) tmp.copy(white);
    else if (t < 0.5) tmp.copy(mid).lerp(light, rand());
    else tmp.copy(deep).lerp(mid, rand());
    const bright = 0.55 + rand() * 0.5;
    // Rare brighter accent pixels
    const accented = rand() > 0.94;
    pts.push({
      pos: [x, y, z],
      size: (rand() > 0.9 ? sizeBase * 1.55 : sizeBase) * (accented ? 1.3 : 1),
      color: [tmp.r * bright, tmp.g * bright, tmp.b * bright],
      phase: rand() * Math.PI * 2,
    });
  };

  // Cerebrum (two hemispheres with a longitudinal fissure)
  for (let i = 0; i < 2300; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 0.86 + rand() * 0.14;
    let x = 1.14 * r * Math.sin(phi) * Math.cos(theta);
    const y = 0.82 * r * Math.cos(phi) + 0.05;
    const z = 0.96 * r * Math.sin(phi) * Math.sin(theta);
    if (Math.abs(x) < 0.075) x = Math.sign(x || 1) * (0.075 + rand() * 0.05);
    // Slight frontal narrowing
    const frontal = z > 0 ? 1 - z * 0.12 : 1;
    pushPoint(x * frontal, y, z, 0.038);
  }
  // Cerebellum (lower back)
  for (let i = 0; i < 420; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 0.82 + rand() * 0.18;
    pushPoint(0.62 * r * Math.sin(phi) * Math.cos(theta), -0.5 + 0.3 * r * Math.cos(phi), -0.66 + 0.36 * r * Math.sin(phi) * Math.sin(theta), 0.032);
  }
  // Brainstem
  for (let i = 0; i < 150; i++) {
    const a = rand() * Math.PI * 2;
    const rr = 0.1 + rand() * 0.07;
    pushPoint(Math.cos(a) * rr, -0.62 - rand() * 0.36, -0.14 + Math.sin(a) * rr, 0.03);
  }
  return pts;
}

function BrainShell({ impulseRef }: { impulseRef: React.MutableRefObject<number> }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const pts = useMemo(() => buildShell(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const color = new THREE.Color();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      dummy.position.set(p.pos[0], p.pos[1], p.pos[2]);
      dummy.rotation.set(p.phase, p.phase * 0.7, 0);
      dummy.scale.setScalar(p.size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.setRGB(p.color[0], p.color[1], p.color[2]);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [pts, dummy]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (mesh) {
      // Gentle breathing of the whole brain
      const breathe = 1 + Math.sin(state.clock.elapsedTime * 0.9) * 0.008;
      mesh.scale.setScalar(breathe);
      // Sparkle: rotate slowly
      mesh.rotation.y = Math.sin(state.clock.elapsedTime * 0.1) * 0.08;
    }
    if (matRef.current) {
      const k = 1 + Math.min(1.4, impulseRef.current) * 1.1;
      matRef.current.color.setScalar(k);
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, pts.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial ref={matRef} vertexColors toneMapped={false} transparent opacity={0.92} />
    </instancedMesh>
  );
}

function DustField() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dust = useMemo(() => {
    const rand = mulberry32(777);
    const arr: { a: number; r: number; y: number; s: number; speed: number; phase: number }[] = [];
    for (let i = 0; i < 130; i++) {
      arr.push({ a: rand() * Math.PI * 2, r: 1.7 + rand() * 1.8, y: (rand() - 0.5) * 2.2, s: 0.012 + rand() * 0.02, speed: 0.02 + rand() * 0.05, phase: rand() * 6.28 });
    }
    return arr;
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i];
      const a = d.a + t * d.speed;
      dummy.position.set(Math.cos(a) * d.r, d.y + Math.sin(t * 0.4 + d.phase) * 0.12, Math.sin(a) * d.r * 0.8);
      dummy.scale.setScalar(d.s * (0.7 + 0.5 * Math.sin(t + d.phase)));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, dust.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#9cc8ff" transparent opacity={0.35} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  );
}

function EventStreams({ pulse, nodePositions }: { pulse: BrainPulse | null; nodePositions: Map<string, [number, number, number]> }) {
  const COUNT = 56;
  const ref = useRef<THREE.InstancedMesh>(null);
  const streams = useRef<{ start: number; from: THREE.Vector3; to: THREE.Vector3; dur: number; spin: number; size: number }[] | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lastId = useRef<string | null>(null);
  const impulseRef = useRef(0);

  useEffect(() => {
    if (!pulse || pulse.id === lastId.current) return;
    lastId.current = pulse.id;
    const now = performance.now() / 1000;
    const target = pulse.targetKey && nodePositions.get(pulse.targetKey) ? new THREE.Vector3(...nodePositions.get(pulse.targetKey)!) : new THREE.Vector3(0, 0.05, 0);
    const rand = mulberry32(pulse.id.split('').reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7));
    const arr: { start: number; from: THREE.Vector3; to: THREE.Vector3; dur: number; spin: number; size: number }[] = [];
    for (let i = 0; i < COUNT; i++) {
      const a = rand() * Math.PI * 2;
      const elev = (rand() - 0.5) * 1.6;
      const dist = 3.6 + rand() * 1.8;
      const from = new THREE.Vector3(Math.cos(a) * dist, Math.sin(elev) * dist * 0.6, Math.sin(a) * dist);
      const jitter = new THREE.Vector3((rand() - 0.5) * 0.5, (rand() - 0.5) * 0.45, (rand() - 0.5) * 0.5);
      const to = target.clone().add(jitter);
      arr.push({ start: now + rand() * 0.35, from, to, dur: 1.1 + rand() * 0.7, spin: (rand() - 0.5) * 2.4, size: 0.03 + rand() * 0.045 });
    }
    streams.current = arr;
    impulseRef.current = 1;
  }, [pulse, nodePositions]);

  useFrame((state, dt) => {
    impulseRef.current = Math.max(0, impulseRef.current - dt * 0.9);
    // Fade the additive material via the group's parent pulse callback through userData
    const mesh = ref.current;
    if (!mesh) return;
    const now = performance.now() / 1000;
    const arr = streams.current;
    for (let i = 0; i < COUNT; i++) {
      const s = arr?.[i];
      if (!s || now < s.start) {
        dummy.scale.setScalar(0);
        dummy.position.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const t = (now - s.start) / s.dur;
      if (t >= 1) {
        dummy.scale.setScalar(0);
        dummy.position.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const e = t * t * (3 - 2 * t);
      const control = s.from.clone().lerp(s.to, 0.5).add(new THREE.Vector3(0, 0.8, 0));
      const p = new THREE.Vector3().copy(s.from).multiplyScalar((1 - e) * (1 - e)).addScaledVector(control, 2 * (1 - e) * e).addScaledVector(s.to, e * e);
      const swirl = Math.sin(t * Math.PI);
      dummy.position.set(p.x + Math.cos(t * 8 + s.spin) * 0.08 * swirl, p.y + Math.sin(t * 8 + s.spin) * 0.08 * swirl, p.z);
      const size = s.size * (1 - t * 0.55);
      dummy.rotation.set(t * 3, t * 2, 0);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, COUNT]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#bfe0ff" toneMapped={false} transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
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
  const ref = useRef<THREE.Mesh>(null);
  const baseSize = 0.06 + Math.min(4, node.importance ?? 3) * 0.011;
  const color = useMemo(() => new THREE.Color(node.color || '#63a6ff'), [node.color]);

  useFrame((state, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const target = selected ? 1.75 + Math.sin(state.clock.elapsedTime * 4) * 0.08 : 1;
    const s = THREE.MathUtils.lerp(mesh.scale.x, target, Math.min(1, dt * 7));
    mesh.scale.setScalar(s);
    mesh.rotation.y += dt * (selected ? 1.1 : 0.3);
    mesh.rotation.x += dt * 0.15;
  });

  return (
    <group position={position}>
      <mesh
        ref={ref}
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
        <boxGeometry args={[baseSize, baseSize, baseSize]} />
        <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.98} />
      </mesh>
      {selected ? (
        <mesh scale={baseSize * 3.4}>
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color={color} wireframe transparent opacity={0.3} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

function SceneContent({ nodes, links, pulse, selectedKey, onSelect }: Props) {
  const impulseRef = useRef(0);
  const { camera } = useThree();
  const shown = useMemo(() => nodes.slice(0, MAX_NODE_MARKERS), [nodes]);

  const nodePositions = useMemo(() => {
    const map = new Map<string, [number, number, number]>();
    shown.forEach((n, i) => map.set(n.key, nodePosition(i, shown.length)));
    return map;
  }, [shown]);

  // Trigger brain illumination when a new pulse arrives
  const lastPulse = useRef<string | null>(null);
  useEffect(() => {
    if (pulse && pulse.id !== lastPulse.current) {
      lastPulse.current = pulse.id;
      impulseRef.current = 1;
    }
  }, [pulse]);

  const linkPositions = useMemo(() => {
    const out: number[] = [];
    for (const l of links) {
      const a = nodePositions.get(l.source);
      const b = nodePositions.get(l.target);
      if (a && b) out.push(...a, ...b);
    }
    return new Float32Array(out);
  }, [links, nodePositions]);

  useFrame((state, dt) => {
    impulseRef.current = Math.max(0, impulseRef.current - dt * 1.1);
    // Slow camera float for depth
    const t = state.clock.elapsedTime;
    camera.position.y += Math.sin(t * 0.22) * 0.0006;
  });

  return (
    <>
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.65}
        zoomSpeed={0.7}
        minDistance={2.4}
        maxDistance={7.2}
        minPolarAngle={Math.PI * 0.2}
        maxPolarAngle={Math.PI * 0.8}
        autoRotate
        autoRotateSpeed={0.4}
      />
      <group rotation={[0.1, 0, -0.05]}>
        <BrainShell impulseRef={impulseRef} />
        {linkPositions.length > 0 ? (
          <lineSegments key={`links-${linkPositions.length}-${shown.length}`}>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[linkPositions, 3]} />
            </bufferGeometry>
            <lineBasicMaterial color="#7fb8ff" transparent opacity={0.28} toneMapped={false} />
          </lineSegments>
        ) : null}
        {shown.map((n) => {
          const pos = nodePositions.get(n.key)!;
          return <NodeMarker key={n.key} node={n} position={pos} selected={selectedKey === n.key} onSelect={onSelect} />;
        })}
        <EventStreams pulse={pulse} nodePositions={nodePositions} />
        <DustField />
      </group>
    </>
  );
}

/**
 * The Dreaming Brain — a pixelated particle brain visualising real workspace memory.
 * Every node is a real memory or idea; every pulse is a real brain_event.
 */
export default function DreamingBrainScene(props: Props) {
  return (
    <Canvas
      dpr={[1, 1.7]}
      camera={{ position: [0, 0.25, 4.25], fov: 40, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ touchAction: 'none' }}
      onPointerMissed={() => props.onSelect(null)}
    >
      <SceneContent {...props} />
    </Canvas>
  );
}
