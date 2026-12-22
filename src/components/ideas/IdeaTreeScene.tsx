'use client';

import { useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

export interface TreeIdea {
  id: string;
  name: string;
  category: string;
  status: string;
  score: number | null;
}
export interface TreeLink {
  id: string;
  source: string;
  target: string;
  relation: string;
}

interface Props {
  ideas: TreeIdea[];
  links: TreeLink[];
  categoryFilter: string | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

export const STATUS_COLORS: Record<string, string> = {
  seed: '#fbbf24',
  exploring: '#38bdf8',
  validated: '#34d399',
  building: '#63a6ff',
  parked: '#94a3b8',
  archived: '#64748b',
};

const CATEGORY_PALETTE = ['#63a6ff', '#7fe3ff', '#a78bfa', '#34d399', '#fbbf24', '#fb923c', '#f472b6', '#38bdf8', '#93c2ff', '#c4b5fd'];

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

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function bezier(a: Vec3, b: Vec3, c: Vec3, t: number): Vec3 {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * b.x + t * t * c.x,
    y: u * u * a.y + 2 * u * t * b.y + t * t * c.y,
    z: u * u * a.z + 2 * u * t * b.z + t * t * c.z,
  };
}

interface CatLayout {
  category: string;
  color: string;
  start: Vec3;
  ctrl: Vec3;
  end: Vec3;
  cubes: { pos: Vec3; size: number; phase: number }[];
  ideas: (TreeIdea & { pos: Vec3 })[];
}

function buildLayout(ideas: TreeIdea[]) {
  const cats = Array.from(new Set(ideas.map((i) => i.category || 'Uncategorized'))).sort().slice(0, 12);
  const layouts: CatLayout[] = [];
  const positions = new Map<string, Vec3>();
  cats.forEach((category, ci) => {
    const angle = (ci / Math.max(1, cats.length)) * Math.PI * 2 + 0.35;
    const reach = 1.85 + ((ci * 29) % 40) / 100 * 0.45;
    const start: Vec3 = { x: 0, y: 0.05, z: 0 };
    const ctrl: Vec3 = { x: Math.cos(angle) * reach * 0.45, y: 1.05, z: Math.sin(angle) * reach * 0.45 };
    const end: Vec3 = { x: Math.cos(angle) * reach, y: 1.35 + ((ci * 17) % 3) * 0.2, z: Math.sin(angle) * reach };
    const rand = mulberry32(hashStr(category) + 11);
    const cubes: CatLayout['cubes'] = [];
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const p = bezier(start, ctrl, end, t);
      const spread = 0.03 + t * 0.05;
      cubes.push({
        pos: { x: p.x + (rand() - 0.5) * spread * 2, y: p.y + (rand() - 0.5) * spread, z: p.z + (rand() - 0.5) * spread * 2 },
        size: 0.2 - t * 0.12 + rand() * 0.03,
        phase: rand() * 6.28,
      });
    }
    const catIdeas = ideas.filter((i) => (i.category || 'Uncategorized') === category);
    const perp: Vec3 = { x: -Math.sin(angle), y: 0, z: Math.cos(angle) };
    const out: CatLayout['ideas'] = [];
    catIdeas.forEach((idea, ii) => {
      const t = 0.42 + (ii + 0.5) / Math.max(1, catIdeas.length + 0.6) * 0.62;
      const p = bezier(start, ctrl, end, t);
      const side = ((ii % 3) - 1) * 0.2 + (rand() - 0.5) * 0.08;
      const up = ((ii % 2) * 0.16 + 0.06) + ((ii * 13) % 5) * 0.03;
      const pos: Vec3 = {
        x: p.x + perp.x * side + Math.cos(angle) * (t * 0.16),
        y: p.y + up,
        z: p.z + perp.z * side + Math.sin(angle) * (t * 0.16),
      };
      positions.set(idea.id, pos);
      out.push({ ...idea, pos });
    });
    layouts.push({ category, color: CATEGORY_PALETTE[ci % CATEGORY_PALETTE.length], start, ctrl, end, cubes, ideas: out });
  });
  return { layouts, positions };
}

function Branch({ layout, dimmed }: { layout: CatLayout; dimmed: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(layout.color), [layout.color]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    layout.cubes.forEach((c, i) => {
      dummy.position.set(c.pos.x, c.pos.y, c.pos.z);
      dummy.rotation.set(c.phase, c.phase * 0.6, c.phase * 0.3);
      dummy.scale.setScalar(c.size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [layout, dummy]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, layout.cubes.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color={color} transparent opacity={dimmed ? 0.14 : 0.78} toneMapped={false} />
    </instancedMesh>
  );
}

function Trunk({ dimmed }: { dimmed: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const cubes = useMemo(() => {
    const rand = mulberry32(4242);
    const arr: { x: number; y: number; z: number; s: number; phase: number }[] = [];
    for (let i = 0; i < 48; i++) {
      const t = i / 47;
      const y = -1.05 + t * 1.15;
      const radius = 0.34 - t * 0.2;
      const a = rand() * Math.PI * 2;
      arr.push({ x: Math.cos(a) * radius * (0.5 + rand() * 0.6), y, z: Math.sin(a) * radius * (0.5 + rand() * 0.6), s: 0.17 - t * 0.07 + rand() * 0.03, phase: rand() * 6.28 });
    }
    return arr;
  }, []);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    cubes.forEach((c, i) => {
      dummy.position.set(c.x, c.y, c.z);
      dummy.rotation.set(c.phase, c.phase * 0.5, 0);
      dummy.scale.setScalar(c.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [cubes, dummy]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, cubes.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#9cc8ff" transparent opacity={dimmed ? 0.28 : 0.9} toneMapped={false} />
    </instancedMesh>
  );
}

function Ground() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const dots = useMemo(() => {
    const arr: { x: number; z: number; s: number; phase: number }[] = [];
    for (let i = 0; i < 140; i++) {
      const ring = i < 60 ? 1.3 : i < 110 ? 2.2 : 3.0;
      const a = (i / 140) * Math.PI * 2 * 3 + i * 0.7;
      arr.push({ x: Math.cos(a) * ring, z: Math.sin(a) * ring, s: 0.028 + (i % 4) * 0.01, phase: a });
    }
    return arr;
  }, []);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    dots.forEach((d, i) => {
      dummy.position.set(d.x, -1.12, d.z);
      dummy.scale.setScalar(d.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [dots, dummy]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, dots.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#3b6fb8" transparent opacity={0.45} toneMapped={false} />
    </instancedMesh>
  );
}

function Spores() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const spores = useMemo(() => {
    const rand = mulberry32(991);
    return Array.from({ length: 70 }, () => ({ a: rand() * 6.28, r: 0.7 + rand() * 2.5, base: -1 + rand() * 2.2, speed: 0.06 + rand() * 0.12, s: 0.012 + rand() * 0.022, phase: rand() * 6.28 }));
  }, []);

  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < spores.length; i++) {
      const s = spores[i];
      const y = ((s.base + t * s.speed + 1.3) % 2.6) - 1.3;
      dummy.position.set(Math.cos(s.a + t * 0.05) * s.r, y + 0.2, Math.sin(s.a + t * 0.05) * s.r);
      dummy.scale.setScalar(s.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, spores.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#a9d2ff" transparent opacity={0.5} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  );
}

function Leaf({ idea, selected, dimmed, onSelect }: { idea: TreeIdea & { pos: Vec3 }; selected: boolean; dimmed: boolean; onSelect: (id: string | null) => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const color = useMemo(() => new THREE.Color(STATUS_COLORS[idea.status] || '#63a6ff'), [idea.status]);
  const base = 0.075 + Math.min(10, idea.score ?? 4) * 0.008;

  useFrame((state, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const target = selected ? 1.8 + Math.sin(state.clock.elapsedTime * 4) * 0.08 : dimmed ? 0.72 : 1;
    const s = THREE.MathUtils.lerp(mesh.scale.x, target, Math.min(1, dt * 6));
    mesh.scale.setScalar(s);
    mesh.rotation.y += dt * (selected ? 1.2 : 0.35);
    mesh.rotation.x += dt * 0.2;
    mesh.position.y = idea.pos.y + Math.sin(state.clock.elapsedTime * 1.2 + hashStr(idea.id) % 10) * 0.015;
  });

  return (
    <group position={[idea.pos.x, idea.pos.y, idea.pos.z]}>
      <mesh
        ref={ref}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(selected ? null : idea.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={[base, base, base]} />
        <meshBasicMaterial color={color} transparent opacity={dimmed ? 0.16 : 0.98} toneMapped={false} />
      </mesh>
      {selected ? (
        <mesh scale={base * 3.2}>
          <boxGeometry args={[1, 1, 1]} />
          <meshBasicMaterial color={color} wireframe transparent opacity={0.35} toneMapped={false} />
        </mesh>
      ) : null}
    </group>
  );
}

function TreeContent({ ideas, links, categoryFilter, selectedId, onSelect }: Props) {
  const { layouts, positions } = useMemo(() => buildLayout(ideas), [ideas]);

  const linkPositions = useMemo(() => {
    const out: number[] = [];
    for (const l of links) {
      const a = positions.get(l.source);
      const b = positions.get(l.target);
      if (a && b) out.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    return new Float32Array(out);
  }, [links, positions]);

  const rootRef = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (rootRef.current) rootRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.5) * 0.025;
  });

  return (
    <>
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        target={[0, 0.35, 0]}
        minDistance={3.2}
        maxDistance={10}
        minPolarAngle={Math.PI * 0.15}
        maxPolarAngle={Math.PI * 0.52}
        autoRotate
        autoRotateSpeed={0.42}
        rotateSpeed={0.65}
      />
      <group ref={rootRef}>
        <Trunk dimmed={!!categoryFilter} />
        {layouts.map((l) => (
          <Branch key={l.category} layout={l} dimmed={!!categoryFilter && categoryFilter !== l.category} />
        ))}
        {linkPositions.length > 0 ? (
          <lineSegments key={`tree-links-${linkPositions.length}`}>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[linkPositions, 3]} />
            </bufferGeometry>
            <lineBasicMaterial color="#7fe3ff" transparent opacity={0.3} toneMapped={false} />
          </lineSegments>
        ) : null}
        {layouts.map((l) =>
          l.ideas.map((idea) => (
            <Leaf key={idea.id} idea={idea} selected={selectedId === idea.id} dimmed={!!categoryFilter && categoryFilter !== l.category} onSelect={onSelect} />
          ))
        )}
        <Ground />
        <Spores />
      </group>
    </>
  );
}

/** The Idea Tree — a pixelated 3D tree of the workspace's real idea library. */
export default function IdeaTreeScene(props: Props) {
  return (
    <Canvas
      dpr={[1, 1.7]}
      camera={{ position: [0, 1.9, 5.9], fov: 42, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ touchAction: 'none' }}
      onPointerMissed={() => props.onSelect(null)}
    >
      <TreeContent {...props} />
    </Canvas>
  );
}
