'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  HoloBloom,
  HoloDais,
  HoloFloor,
  HoloParallax,
  HoloParticles,
  HoloPointerLight,
  HoloStudio,
  sceneProfile,
} from '@/components/three/Holo';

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
  seed: '#ffc766',
  exploring: '#5fc8ff',
  validated: '#5ee6b4',
  building: '#83b8ff',
  parked: '#9fb0c7',
  archived: '#64748b',
};

const CATEGORY_PALETTE = ['#69c5ff', '#6fe8df', '#b39bff', '#5fe6b4', '#ffc76a', '#ffa179', '#f59ac8', '#5fc8ff', '#93c2ff', '#c4b5fd'];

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

function V(x: number, y: number, z: number) {
  return new THREE.Vector3(x, y, z);
}

function bezier(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number): THREE.Vector3 {
  const u = 1 - t;
  return new THREE.Vector3().addScaledVector(a, u * u).addScaledVector(b, 2 * u * t).addScaledVector(c, t * t);
}

interface CatLayout {
  category: string;
  color: string;
  start: THREE.Vector3;
  ctrl: THREE.Vector3;
  end: THREE.Vector3;
  ideas: (TreeIdea & { pos: THREE.Vector3 })[];
}

function buildLayout(ideas: TreeIdea[]) {
  const cats = Array.from(new Set(ideas.map((i) => i.category || 'Uncategorized'))).sort().slice(0, 12);
  const layouts: CatLayout[] = [];
  const positions = new Map<string, THREE.Vector3>();
  cats.forEach((category, ci) => {
    const angle = (ci / Math.max(1, cats.length)) * Math.PI * 2 + 0.35;
    const reach = 1.72 + (((ci * 29) % 40) / 100) * 0.42;
    const start = V(0, 0.04, 0);
    const ctrl = V(Math.cos(angle) * reach * 0.3, 1.32, Math.sin(angle) * reach * 0.3);
    const end = V(Math.cos(angle) * reach, 1.34 + ((ci * 17) % 3) * 0.2, Math.sin(angle) * reach);
    const rand = mulberry32(hashStr(category) + 11);
    const catIdeas = ideas.filter((i) => (i.category || 'Uncategorized') === category);
    const perp = V(-Math.sin(angle), 0, Math.cos(angle));
    const out: CatLayout['ideas'] = [];
    catIdeas.forEach((idea, ii) => {
      const count = catIdeas.length;
      const t = 0.56 + ((ii + 0.5) / Math.max(1, count + 0.6)) * 0.42;
      const p = bezier(start, ctrl, end, t);
      const side = count === 1 ? (rand() - 0.5) * 0.06 : (ii - (count - 1) / 2) * 0.19 + (rand() - 0.5) * 0.05;
      const up = 0.04 + (count === 1 ? 0.02 : (ii % 2) * 0.06) + ((ii * 13) % 5) * 0.012;
      const pos = V(p.x + perp.x * side + Math.cos(angle) * ((t - 0.5) * 0.14), p.y + up, p.z + perp.z * side + Math.sin(angle) * ((t - 0.5) * 0.14));
      positions.set(idea.id, pos);
      out.push({ ...idea, pos });
    });
    layouts.push({ category, color: CATEGORY_PALETTE[ci % CATEGORY_PALETTE.length], start, ctrl, end, ideas: out });
  });
  return { layouts, positions };
}

/** Smooth organic branch rendered as a polished, lightly emissive tube. */
function Branch({ layout, dimmed }: { layout: CatLayout; dimmed: boolean }) {
  const geo = useMemo(() => {
    const curve = new THREE.QuadraticBezierCurve3(layout.start, layout.ctrl, layout.end);
    return new THREE.TubeGeometry(curve, 44, 0.026, 12, false);
  }, [layout]);
  useEffect(() => () => geo.dispose(), [geo]);
  const color = useMemo(() => new THREE.Color(layout.color), [layout.color]);
  return (
    <group>
      <mesh geometry={geo} frustumCulled={false}>
        <meshPhysicalMaterial
          color={color}
          emissive={color}
          emissiveIntensity={dimmed ? 0.08 : 0.13}
          roughness={0.12}
          metalness={0.55}
          clearcoat={1}
          clearcoatRoughness={0.05}
          iridescence={0.9}
          transparent
          opacity={dimmed ? 0.1 : 0.8}
          envMapIntensity={2.1}
        />
      </mesh>
      <mesh geometry={geo} scale={0.28} frustumCulled={false}>
        <meshBasicMaterial color={layout.color} transparent opacity={dimmed ? 0.04 : 0.11} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Twig({ from, to, color, dimmed, delay }: { from: THREE.Vector3; to: THREE.Vector3; color: string; dimmed: boolean; delay: number }) {
  const geo = useMemo(() => {
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 0.14;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    return new THREE.TubeGeometry(curve, 14, 0.009, 6, false);
  }, [from, to]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} frustumCulled={false}>
      <meshPhysicalMaterial
        color={color}
        emissive={color}
        emissiveIntensity={dimmed ? 0.06 : 0.24 + delay * 0.1}
        roughness={0.18}
        metalness={0.46}
        clearcoat={0.9}
        transparent
        opacity={dimmed ? 0.07 : 0.72}
      />
    </mesh>
  );
}

/** Rooted, organic glass trunk with a metallic inner light column. */
function Trunk({ dimmed }: { dimmed: boolean }) {
  const geos = useMemo(() => {
    const trunkCurve = new THREE.CatmullRomCurve3([V(0, -1.17, 0), V(0.012, -0.82, 0.004), V(-0.008, -0.44, 0.008), V(0.005, -0.08, 0.004), V(0, 0.14, 0)]);
    const trunk = new THREE.TubeGeometry(trunkCurve, 28, 0.118, 20, false);
    const inner = new THREE.TubeGeometry(trunkCurve, 28, 0.03, 10, false);
    const roots = Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * Math.PI * 2 + 0.5;
      const rootCurve = new THREE.CatmullRomCurve3([V(0, -1.13, 0), V(Math.cos(a) * 0.2, -1.18, Math.sin(a) * 0.2), V(Math.cos(a) * 0.48, -1.22, Math.sin(a) * 0.48)]);
      return new THREE.TubeGeometry(rootCurve, 14, 0.023, 8, false);
    });
    return { trunk, inner, roots };
  }, []);
  useEffect(
    () => () => {
      geos.trunk.dispose();
      geos.inner.dispose();
      geos.roots.forEach((g) => g.dispose());
    },
    [geos]
  );
  return (
    <group>
      <mesh geometry={geos.trunk}>
        <meshPhysicalMaterial color="#0a1d2e" roughness={0.12} metalness={0.62} clearcoat={1} clearcoatRoughness={0.05} iridescence={0.95} envMapIntensity={1.8} transparent opacity={dimmed ? 0.25 : 0.9} />
      </mesh>
      <mesh geometry={geos.inner}>
        <meshPhysicalMaterial color="#78c9f0" emissive="#3f9fe6" emissiveIntensity={dimmed ? 0.3 : 0.9} roughness={0.2} metalness={0.32} transparent opacity={dimmed ? 0.24 : 0.88} />
      </mesh>
      {geos.roots.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshPhysicalMaterial color="#14364f" emissive="#1f5f8f" emissiveIntensity={dimmed ? 0.12 : 0.32} roughness={0.24} metalness={0.66} clearcoat={0.8} envMapIntensity={1.4} transparent opacity={dimmed ? 0.1 : 0.68} />
        </mesh>
      ))}
      {/* brushed instrument collars at the branch junctions */}
      {[[-0.78, 0.131], [-0.36, 0.129], [0.06, 0.128]].map(([y, r], i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[r, 0.01, 8, 48]} />
          <meshPhysicalMaterial color="#cfdff0" metalness={1} roughness={i === 0 ? 0.34 : 0.16} envMapIntensity={2.1} transparent opacity={dimmed ? 0.3 : 0.95} />
        </mesh>
      ))}
    </group>
  );
}

function Leaf({ idea, selected, dimmed, onSelect }: { idea: TreeIdea & { pos: THREE.Vector3 }; selected: boolean; dimmed: boolean; onSelect: (id: string | null) => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const color = useMemo(() => new THREE.Color(STATUS_COLORS[idea.status] || '#63a6ff'), [idea.status]);
  const base = 0.086 + Math.min(10, idea.score ?? 4) * 0.0088;
  const delay = (hashStr(idea.id) % 100) / 100;

  useFrame((state, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = state.clock.elapsedTime;
    const target = selected ? 1.65 + Math.sin(t * 4) * 0.06 : dimmed ? 0.74 : 1;
    const s = THREE.MathUtils.lerp(mesh.scale.x, target, Math.min(1, dt * 6));
    mesh.scale.setScalar(s);
    mesh.rotation.y += dt * (selected ? 1.0 : 0.3);
    mesh.rotation.x += dt * 0.16;
    // Group already sits at idea.pos; offset only the gentle hover here.
    mesh.position.y = Math.sin(t * 1.15 + delay * 6.28) * 0.02;
    if (halo.current) {
      const mat = halo.current.material as THREE.MeshBasicMaterial;
      mat.opacity = selected ? 0.2 + Math.sin(t * 4) * 0.05 : dimmed ? 0.015 : 0.04;
    }
    if (ring.current) ring.current.rotation.z += dt * 0.8;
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
        <icosahedronGeometry args={[base, 1]} />
        <meshPhysicalMaterial
          color={color}
          emissive={color}
          emissiveIntensity={selected ? 1.8 : dimmed ? 0.18 : 0.8}
          roughness={0.1}
          metalness={0.42}
          clearcoat={1}
          clearcoatRoughness={0.05}
          iridescence={1}
          envMapIntensity={1.5}
          transparent
          opacity={dimmed ? 0.28 : 0.97}
        />
      </mesh>
      <mesh ref={halo} scale={1.5}>
        <sphereGeometry args={[base, 16, 16]} />
        <meshBasicMaterial color={color} transparent opacity={0.04} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {selected ? (
        <>
          <mesh ref={ring} scale={base * 2.6}>
            <icosahedronGeometry args={[1, 1]} />
            <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.35} toneMapped={false} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[base * 3.4, 0.004, 6, 42]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.7} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

/** Real idea-to-idea connections drawn as living, flowing arcs above the canopy. */
function IdeaLinks({ links, positions }: { links: TreeLink[]; positions: Map<string, THREE.Vector3> }) {
  const geo = useMemo(() => {
    const pts: number[] = [];
    const cols: number[] = [];
    const c1 = new THREE.Color('#7fe8ff');
    const c2 = new THREE.Color('#b7a2ff');
    const tmp = new THREE.Color();
    const segs = 16;
    for (const l of links) {
      const a = positions.get(l.source);
      const b = positions.get(l.target);
      if (!a || !b) continue;
      const mid = a.clone().lerp(b, 0.5);
      mid.y += 0.35 + a.distanceTo(b) * 0.12;
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const p = bezier(a, mid, b, t);
        if (prev) {
          pts.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
          tmp.copy(c1).lerp(c2, t);
          cols.push(tmp.r * 0.75, tmp.g * 0.75, tmp.b * 0.75, tmp.r * 0.75, tmp.g * 0.75, tmp.b * 0.75);
        }
        prev = p;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  }, [links, positions]);
  useEffect(() => () => geo.dispose(), [geo]);
  if (!geo.attributes.position) return null;
  return (
    <lineSegments geometry={geo} frustumCulled={false}>
      <lineBasicMaterial vertexColors transparent opacity={0.32} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
    </lineSegments>
  );
}

function TreeContent({ ideas, links, categoryFilter, selectedId, onSelect }: Props) {
  const { layouts, positions } = useMemo(() => buildLayout(ideas), [ideas]);
  const rootRef = useRef<THREE.Group>(null);
  const profile = useMemo(() => sceneProfile(), []);

  const twigs = useMemo(() => {
    let budget = 140;
    const out: { key: string; from: THREE.Vector3; to: THREE.Vector3; color: string; dimmed: boolean; delay: number }[] = [];
    for (const l of layouts) {
      l.ideas.forEach((idea, idx) => {
        if (budget <= 0) return;
        budget--;
        const t = 0.56 + ((idx + 0.5) / Math.max(1, l.ideas.length + 0.6)) * 0.42;
        const p = bezier(l.start, l.ctrl, l.end, t);
        out.push({ key: `twig-${idea.id}`, from: p, to: idea.pos, color: l.color, dimmed: !!categoryFilter && categoryFilter !== l.category, delay: t });
      });
    }
    return out;
  }, [layouts, categoryFilter]);

  useFrame((state) => {
    if (rootRef.current) {
      rootRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.45) * 0.022;
      rootRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.11) * 0.035;
    }
  });

  return (
    <>
      <fogExp2 attach="fog" args={['#03070c', 0.03]} />
      <HoloStudio primary="#4fe0cc" secondary="#a78cff" warm="#ffcf8f" />
      <HoloPointerLight color="#c6fff4" accent="#b79cff" intensity={11} />
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.075}
        target={[0, 0.52, 0]}
        minDistance={3.2}
        maxDistance={9.4}
        minPolarAngle={Math.PI * 0.16}
        maxPolarAngle={Math.PI * 0.56}
        autoRotate={!selectedId}
        autoRotateSpeed={0.28}
        rotateSpeed={0.62}
      />
      <HoloParallax strength={0.036} disabled={profile.low}>
      <group ref={rootRef}>
        <Trunk dimmed={!!categoryFilter} />
        {layouts.map((l) => (
          <group key={l.category}>
            <Branch layout={l} dimmed={!!categoryFilter && categoryFilter !== l.category} />
          </group>
        ))}
        {twigs.map((tw) => (
          <Twig key={tw.key} from={tw.from} to={tw.to} color={tw.color} dimmed={tw.dimmed} delay={tw.delay} />
        ))}
        <IdeaLinks links={links} positions={positions} />
        {layouts.map((l) =>
          l.ideas.map((idea) => (
            <Leaf key={idea.id} idea={idea} selected={selectedId === idea.id} dimmed={!!categoryFilter && categoryFilter !== l.category} onSelect={onSelect} />
          ))
        )}
        <pointLight position={[0, 0.9, 0.2]} color="#62e8d2" intensity={3.4} distance={5} decay={2} />
      </group>
      </HoloParallax>
      <HoloFloor y={-1.48} size={44} polished glow="#3fd6c2" />
      <HoloDais y={-1.42} radius={3.2} color="#58d6c2" ticks={84} />
      <HoloParticles count={profile.low ? 170 : 280} radius={3.6} height={3.5} size={0.03} colorA="#8ff2e0" colorB="#c0a4ff" speed={0.16} seed={811} opacity={0.42} />
      {profile.low ? null : <HoloBloom intensity={0.42} />}
    </>
  );
}

/** The Idea Tree — a living 3D tree of the workspace's real idea library. */
export default function IdeaTreeScene(props: Props) {
  const profile = useMemo(() => sceneProfile(), []);
  return (
    <Canvas
      dpr={profile.dpr}
      camera={{ position: [0, 1.72, 5.55], fov: 38, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ touchAction: 'none' }}
      onPointerMissed={() => props.onSelect(null)}
      aria-label="Interactive 3D idea tree"
    >
      <TreeContent {...props} />
    </Canvas>
  );
}
