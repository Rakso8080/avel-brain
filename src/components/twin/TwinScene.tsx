'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { TwinLink, TwinNode, TwinNodeType } from '@/server/twin';

export const TWIN_TYPE_COLORS: Record<TwinNodeType, string> = {
  launch: '#f472b6',
  idea: '#a78bfa',
  project: '#34d399',
  task: '#93c2ff',
  document: '#94a3b8',
  memory: '#7fe3ff',
  agent: '#ffb454',
  opportunity: '#fb923c',
  simulation: '#63a6ff',
  decision: '#fbbf24',
  compliance: '#ff5d6c',
};

const CLUSTER_CENTERS: Record<TwinNodeType, [number, number, number]> = {
  launch: [-1.8, 2.0, 1.4],
  idea: [-3.8, 0.8, 0.2],
  project: [0, 1.2, -0.6],
  task: [-0.2, -1.8, 1.4],
  document: [3.4, 1.0, 0.2],
  memory: [-3.4, -1.4, -1.2],
  agent: [3.5, -1.1, 1.2],
  opportunity: [4.0, 2.3, -0.8],
  simulation: [-0.4, 2.9, 0.2],
  decision: [1.2, 0.1, 2.6],
  compliance: [2.0, 2.2, 2.2],
};

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clusterPositions(nodes: TwinNode[]): Map<string, THREE.Vector3> {
  const groups = new Map<TwinNodeType, TwinNode[]>();
  for (const n of nodes) {
    if (!groups.has(n.type)) groups.set(n.type, []);
    groups.get(n.type)!.push(n);
  }
  const out = new Map<string, THREE.Vector3>();
  for (const [type, list] of groups) {
    const center = CLUSTER_CENTERS[type];
    const golden = Math.PI * (3 - Math.sqrt(5));
    list.forEach((node, i) => {
      const rand = (hashString(node.id) % 1000) / 1000;
      const spread = Math.min(1.9, 0.26 + Math.sqrt(i + 1) * (list.length > 40 ? 0.12 : 0.18));
      const radius = spread * (0.55 + rand * 0.65);
      const y = 1 - ((i % Math.max(1, list.length)) / Math.max(1, list.length - 1 || 1)) * 2;
      const theta = golden * i + rand * 0.8;
      const r = Math.sqrt(Math.max(0.05, 1 - y * y * 0.75));
      out.set(node.id, new THREE.Vector3(center[0] + Math.cos(theta) * radius * r, center[1] + y * radius * 0.55, center[2] + Math.sin(theta) * radius * r * 0.85));
    });
  }
  return out;
}

function BusinessCore({ animate }: { animate: boolean }) {
  const outer = useRef<THREE.Mesh>(null);
  const wire = useRef<THREE.Mesh>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const particles = useRef<THREE.Points>(null);

  const dustGeo = useMemo(() => {
    const count = 220;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963;
      const r = 0.55 + Math.sqrt(i / count) * 1.15;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.sin(a * 1.7) * 0.45 + (i % 5) * 0.08;
      pos[i * 3 + 2] = Math.sin(a) * r * 0.85;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useFrame((state, delta) => {
    if (!animate) return;
    const t = state.clock.elapsedTime;
    if (outer.current) outer.current.scale.setScalar(1 + Math.sin(t * 0.7) * 0.025);
    if (wire.current) {
      wire.current.rotation.y += delta * 0.08;
      wire.current.rotation.x = Math.sin(t * 0.2) * 0.18;
    }
    if (ringA.current) ringA.current.rotation.z += delta * 0.06;
    if (ringB.current) {
      ringB.current.rotation.y += delta * 0.09;
      ringB.current.rotation.x = 1.05;
    }
    if (particles.current) particles.current.rotation.y -= delta * 0.1;
  });

  return (
    <group position={[0, 0.4, 0]}>
      {/* Translucent core representing the whole business */}
      <mesh ref={outer}>
        <icosahedronGeometry args={[0.62, 4]} />
        <meshPhysicalMaterial color="#0f2a52" emissive="#2470f0" emissiveIntensity={0.45} roughness={0.18} metalness={0.35} clearcoat={1} clearcoatRoughness={0.12} transparent opacity={0.82} />
      </mesh>
      <mesh scale={0.82}>
        <icosahedronGeometry args={[0.62, 3]} />
        <meshBasicMaterial color="#9fd0ff" transparent opacity={0.22} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={wire} scale={1.45}>
        <icosahedronGeometry args={[0.62, 2]} />
        <meshBasicMaterial color="#63a6ff" wireframe transparent opacity={0.16} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={ringA} rotation={[0.95, 0.2, 0]}>
        <torusGeometry args={[2.1, 0.008, 8, 160]} />
        <meshBasicMaterial color="#63a6ff" transparent opacity={0.3} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={ringB} rotation={[1.05, 0, 0.3]}>
        <torusGeometry args={[2.8, 0.006, 8, 160]} />
        <meshBasicMaterial color="#7fe3ff" transparent opacity={0.18} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <points ref={particles} geometry={dustGeo}>
        <pointsMaterial color="#9cc8ff" size={0.022} transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} sizeAttenuation />
      </points>
    </group>
  );
}

function StarDust({ animate }: { animate: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const geo = useMemo(() => {
    let seed = 1234567;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const count = 520;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 26;
      pos[i * 3 + 1] = (rand() - 0.5) * 15;
      pos[i * 3 + 2] = (rand() - 0.5) * 22;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  useFrame((_s, delta) => {
    if (animate && ref.current) ref.current.rotation.y += delta * 0.006;
  });
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial color="#8bb8ff" size={0.028} transparent opacity={0.36} blending={THREE.AdditiveBlending} depthWrite={false} sizeAttenuation />
    </points>
  );
}

function NodeMesh({
  node,
  position,
  selected,
  onSelect,
  animate,
}: {
  node: TwinNode;
  position: THREE.Vector3;
  selected: boolean;
  onSelect: (id: string) => void;
  animate: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const color = TWIN_TYPE_COLORS[node.type] ?? '#93c2ff';
  const radius = Math.max(0.075, Math.min(0.2, 0.065 + node.size * 0.075));

  useEffect(() => {
    if (typeof document !== 'undefined') document.body.style.cursor = hovered ? 'pointer' : '';
    return () => {
      if (typeof document !== 'undefined') document.body.style.cursor = '';
    };
  }, [hovered]);

  useFrame((state, delta) => {
    if (!group.current) return;
    const target = selected ? 1.38 : hovered ? 1.22 : 1;
    const s = THREE.MathUtils.lerp(group.current.scale.x, target, Math.min(1, delta * 8));
    group.current.scale.setScalar(s);
    if (animate) {
      group.current.position.y = position.y + Math.sin(state.clock.elapsedTime * 0.6 + (hashString(node.id) % 10)) * 0.025;
    }
    if (halo.current) {
      const mat = halo.current.material as THREE.MeshBasicMaterial;
      mat.opacity = selected ? 0.16 + Math.sin(state.clock.elapsedTime * 3) * 0.04 : hovered ? 0.13 : 0.07;
    }
  });

  return (
    <group ref={group} position={[position.x, position.y, position.z]}>
      <mesh>
        <sphereGeometry args={[radius, 24, 24]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={selected ? 1.5 : hovered ? 1.2 : 0.7} roughness={0.22} metalness={0.45} />
      </mesh>
      <mesh ref={halo} scale={1.85}>
        <sphereGeometry args={[radius, 16, 16]} />
        <meshBasicMaterial color={color} transparent opacity={0.07} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {selected ? (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[radius * 1.9, 0.008, 8, 48]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.75} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      ) : null}
      {/* Invisible larger hit target for easy selection */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[radius * 2.2, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function LinkLines({
  links,
  positions,
  nodesById,
  selectedId,
  base,
}: {
  links: TwinLink[];
  positions: Map<string, THREE.Vector3>;
  nodesById: Map<string, TwinNode>;
  selectedId: string | null;
  base: boolean;
}) {
  const object = useMemo(() => {
    const pts: number[] = [];
    const cols: number[] = [];
    const aColor = new THREE.Color();
    const bColor = new THREE.Color();
    for (const l of links) {
      if (base && selectedId && (l.source === selectedId || l.target === selectedId)) continue;
      if (!base && selectedId && l.source !== selectedId && l.target !== selectedId) continue;
      const a = positions.get(l.source);
      const b = positions.get(l.target);
      if (!a || !b) continue;
      pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      const na = nodesById.get(l.source);
      const nb = nodesById.get(l.target);
      aColor.set(TWIN_TYPE_COLORS[(na?.type ?? 'task') as TwinNodeType] ?? '#63a6ff');
      bColor.set(TWIN_TYPE_COLORS[(nb?.type ?? 'task') as TwinNodeType] ?? '#63a6ff');
      const dim = base ? 0.34 : 0.95;
      cols.push(aColor.r * dim, aColor.g * dim, aColor.b * dim, bColor.r * dim, bColor.g * dim, bColor.b * dim);
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: base ? 0.42 : 0.86, blending: THREE.AdditiveBlending, depthWrite: false });
    return new THREE.LineSegments(geom, mat);
  }, [links, positions, nodesById, selectedId, base]);

  useEffect(() => {
    return () => {
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    };
  }, [object]);

  return <primitive object={object} />;
}

function SceneContent({
  nodes,
  links,
  selectedId,
  onSelect,
  animate,
}: {
  nodes: TwinNode[];
  links: TwinLink[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  animate: boolean;
}) {
  const positions = useMemo(() => clusterPositions(nodes), [nodes]);
  const nodesById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  return (
    <>
      <color attach="background" args={['#05070b']} />
      <fogExp2 attach="fog" args={['#05070b', 0.036]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 9, 7]} intensity={2.1} color="#dcecff" />
      <pointLight position={[-7, 3, 4]} intensity={35} distance={16} color="#3b8bff" />
      <pointLight position={[6, -4, -5]} intensity={26} distance={16} color="#7fe3ff" />
      <BusinessCore animate={animate} />
      <StarDust animate={animate} />
      <LinkLines links={links} positions={positions} nodesById={nodesById} selectedId={selectedId} base />
      {selectedId ? <LinkLines links={links} positions={positions} nodesById={nodesById} selectedId={selectedId} base={false} /> : null}
      {nodes.map((n) => {
        const p = positions.get(n.id);
        if (!p) return null;
        return <NodeMesh key={n.id} node={n} position={p} selected={selectedId === n.id} onSelect={onSelect} animate={animate} />;
      })}
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.07}
        minDistance={3.8}
        maxDistance={20}
        target={[0, 0.4, 0]}
        autoRotate={animate && !selectedId}
        autoRotateSpeed={0.32}
        enablePan={false}
      />
    </>
  );
}

export default function TwinScene({
  nodes,
  links,
  selectedId,
  onSelect,
  reducedMotion,
}: {
  nodes: TwinNode[];
  links: TwinLink[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  reducedMotion: boolean;
}) {
  const animate = !reducedMotion;
  return (
    <Canvas
      camera={{ position: [0.5, 2.3, 11.5], fov: 44, near: 0.1, far: 90 }}
      dpr={[1, 2]}
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      onPointerMissed={() => onSelect(null)}
      aria-label="Interactive 3D Business Digital Twin"
    >
      <SceneContent nodes={nodes} links={links} selectedId={selectedId} onSelect={(id) => onSelect(id)} animate={animate} />
    </Canvas>
  );
}
