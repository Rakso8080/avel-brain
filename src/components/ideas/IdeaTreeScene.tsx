'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { HoloBloom, HoloParticles, HoloPlatform, HoloStudio } from '@/components/three/Holo';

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
      const t = 0.56 + ((ii + 0.5) / Math.max(1, catIdeas.length + 0.6)) * 0.42;
      const p = bezier(start, ctrl, end, t);
      const side = ((ii % 3) - 1) * 0.17 + (rand() - 0.5) * 0.07;
      const up = 0.035 + (ii % 2) * 0.075 + ((ii * 13) % 5) * 0.02;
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
    return new THREE.TubeGeometry(curve, 32, 0.026, 7, false);
  }, [layout]);
  useEffect(() => () => geo.dispose(), [geo]);
  const color = useMemo(() => new THREE.Color(layout.color), [layout.color]);
  return (
    <mesh geometry={geo} frustumCulled={false}>
      <meshPhysicalMaterial
        color={color}
        emissive={color}
        emissiveIntensity={dimmed ? 0.16 : 0.4}
        roughness={0.2}
        metalness={0.5}
        clearcoat={1}
        clearcoatRoughness={0.12}
        transparent
        opacity={dimmed ? 0.16 : 0.88}
        envMapIntensity={1.2}
      />
    </mesh>
  );
}

function Twig({ from, to, color, dimmed, delay }: { from: THREE.Vector3; to: THREE.Vector3; color: string; dimmed: boolean; delay: number }) {
  const geo = useMemo(() => {
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 0.14;
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    return new THREE.TubeGeometry(curve, 12, 0.011, 5, false);
  }, [from, to]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} frustumCulled={false}>
      <meshPhysicalMaterial
        color={color}
        emissive={color}
        emissiveIntensity={dimmed ? 0.12 : 0.62 + delay * 0.22}
        roughness={0.26}
        metalness={0.32}
        clearcoat={0.7}
        transparent
        opacity={dimmed ? 0.1 : 0.72}
      />
    </mesh>
  );
}

/** Rooted, organic glass trunk with a metallic inner light column. */
function Trunk({ dimmed }: { dimmed: boolean }) {
  const geos = useMemo(() => {
    const trunkCurve = new THREE.CatmullRomCurve3([V(0, -1.18, 0), V(0.04, -0.78, 0.03), V(-0.03, -0.4, -0.02), V(0.02, -0.05, 0.02), V(0, 0.12, 0)]);
    const trunk = new THREE.TubeGeometry(trunkCurve, 24, 0.105, 10, false);
    const inner = new THREE.TubeGeometry(trunkCurve, 24, 0.036, 8, false);
    const roots = Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * Math.PI * 2 + 0.5;
      const rootCurve = new THREE.CatmullRomCurve3([V(0, -1.12, 0), V(Math.cos(a) * 0.28, -1.16, Math.sin(a) * 0.28), V(Math.cos(a) * 0.58, -1.19, Math.sin(a) * 0.58)]);
      return new THREE.TubeGeometry(rootCurve, 12, 0.044, 6, false);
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
        <meshPhysicalMaterial color="#0c2233" roughness={0.18} metalness={0.5} clearcoat={1} iridescence={0.7} envMapIntensity={1.4} transparent opacity={dimmed ? 0.35 : 0.94} />
      </mesh>
      <mesh geometry={geos.inner}>
        <meshPhysicalMaterial color="#8fe4ff" emissive="#4cb8ff" emissiveIntensity={dimmed ? 0.5 : 1.7} roughness={0.2} metalness={0.2} transparent opacity={dimmed ? 0.3 : 0.92} />
      </mesh>
      {geos.roots.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshPhysicalMaterial color="#7fd4ff" emissive="#3f9dff" emissiveIntensity={0.7} roughness={0.3} metalness={0.5} transparent opacity={dimmed ? 0.16 : 0.7} />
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
  const base = 0.078 + Math.min(10, idea.score ?? 4) * 0.0085;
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
      mat.opacity = selected ? 0.3 + Math.sin(t * 4) * 0.06 : dimmed ? 0.03 : 0.09;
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
          emissiveIntensity={selected ? 2.3 : dimmed ? 0.25 : 1.25}
          roughness={0.12}
          metalness={0.32}
          clearcoat={1}
          clearcoatRoughness={0.06}
          iridescence={0.85}
          envMapIntensity={1.5}
          transparent
          opacity={dimmed ? 0.28 : 0.97}
        />
      </mesh>
      <mesh ref={halo} scale={1.65}>
        <sphereGeometry args={[base, 12, 12]} />
        <meshBasicMaterial color={color} transparent opacity={0.1} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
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
      <HoloStudio primary="#4fe0cc" secondary="#a78cff" warm="#ffcf8f" />
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.075}
        target={[0, 0.64, 0]}
        minDistance={3.8}
        maxDistance={11}
        minPolarAngle={Math.PI * 0.16}
        maxPolarAngle={Math.PI * 0.55}
        autoRotate={!selectedId}
        autoRotateSpeed={0.28}
        rotateSpeed={0.62}
      />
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
        <HoloPlatform y={-1.2} radius={2.6} color="#58d6c2" opacity={0.17} />
        <HoloParticles count={240} radius={3.8} height={3.4} size={0.03} colorA="#8ff2e0" colorB="#c0a4ff" speed={0.16} seed={811} opacity={0.6} />
      </group>
      <HoloBloom intensity={0.66} />
    </>
  );
}

/** The Idea Tree — a living 3D tree of the workspace's real idea library. */
export default function IdeaTreeScene(props: Props) {
  return (
    <Canvas
      dpr={[1, 1.7]}
      camera={{ position: [0, 2.05, 6.6], fov: 40, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ touchAction: 'none' }}
      onPointerMissed={() => props.onSelect(null)}
      aria-label="Interactive 3D idea tree"
    >
      <TreeContent {...props} />
    </Canvas>
  );
}
