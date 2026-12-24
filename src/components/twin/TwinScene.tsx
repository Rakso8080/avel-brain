'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { HoloParallax, HoloSpectralShell } from '@/components/three/Holo';
import type { TwinLink, TwinNode, TwinNodeType } from '@/server/twin';
import {
  HoloBloom,
  HoloDais,
  HoloFloor,
  HoloFresnelShell,
  HoloParticles,
  HoloPointerLight,
  HoloStudio,
  sceneProfile,
} from '@/components/three/Holo';

export const TWIN_TYPE_COLORS: Record<TwinNodeType, string> = {
  launch: '#f58ac6',
  idea: '#b09cff',
  project: '#5fe4b0',
  task: '#8fc8ff',
  document: '#9fb1c7',
  memory: '#72e8ff',
  agent: '#ffc078',
  opportunity: '#ff9d6c',
  simulation: '#6bb8ff',
  decision: '#ffd166',
  compliance: '#ff7080',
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
      const spread = Math.min(1.9, 0.28 + Math.sqrt(i + 1) * (list.length > 40 ? 0.12 : 0.18));
      const radius = spread * (0.55 + rand * 0.65);
      const y = 1 - ((i % Math.max(1, list.length)) / Math.max(1, list.length - 1 || 1)) * 2;
      const theta = golden * i + rand * 0.8;
      const r = Math.sqrt(Math.max(0.05, 1 - y * y * 0.75));
      out.set(
        node.id,
        new THREE.Vector3(
          center[0] + Math.cos(theta) * radius * r,
          center[1] + y * radius * 0.55,
          center[2] + Math.sin(theta) * radius * r * 0.85
        )
      );
    });
  }
  return out;
}

function arcControl(a: THREE.Vector3, b: THREE.Vector3) {
  const c = a.clone().lerp(b, 0.5);
  c.multiplyScalar(0.86);
  c.y += 0.22 + a.distanceTo(b) * 0.02;
  return c;
}

function BusinessCore({ animate }: { animate: boolean }) {
  const outer = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const wire = useRef<THREE.Mesh>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);

  useFrame((state, delta) => {
    if (!animate) return;
    const t = state.clock.elapsedTime;
    if (outer.current) outer.current.scale.setScalar(1 + Math.sin(t * 0.7) * 0.02);
    if (inner.current) {
      inner.current.rotation.y += delta * 0.3;
      inner.current.rotation.x += delta * 0.12;
    }
    if (wire.current) {
      wire.current.rotation.y += delta * 0.07;
      wire.current.rotation.x = Math.sin(t * 0.2) * 0.16;
    }
    if (ringA.current) ringA.current.rotation.z += delta * 0.07;
    if (ringB.current) {
      ringB.current.rotation.y += delta * 0.09;
      ringB.current.rotation.x = 1.05;
    }
    if (halo.current) halo.current.scale.setScalar(1 + Math.sin(t * 1.1) * 0.05);
  });

  return (
    <group position={[0, 0.4, 0]} scale={1.18}>
      {/* optical field wrapping the physical core */}
      <HoloFresnelShell colorA="#6fcfff" colorB="#b08cff" opacity={0.36} scale={[1.22, 1.22, 1.22]} position={[0, 0.05, 0]} speed={0.17} />
      <HoloSpectralShell colorA="#6ed8ff" colorB="#a78cff" colorC="#ffd9f2" opacity={0.34} scale={[1.09, 1.09, 1.09]} position={[0, 0.05, 0]} />
      <HoloFresnelShell colorA="#ff9fd0" colorB="#78cfff" opacity={0.06} scale={[1.58, 1.58, 1.58]} position={[0, 0.05, 0]} speed={-0.1} segments={40} />
      {/* optical obsidian-glass core — the whole business as one living object */}
      <mesh ref={outer}>
        <icosahedronGeometry args={[0.72, 4]} />
        <meshPhysicalMaterial
          color="#081b2e"
          roughness={0.05}
          metalness={0.12}
          clearcoat={1}
          clearcoatRoughness={0.035}
          transmission={0.64}
          thickness={1.7}
          ior={1.46}
          iridescence={1}
          iridescenceIOR={1.75}
          iridescenceThicknessRange={[120, 500]}
          envMapIntensity={2}
          attenuationColor="#145b90"
          attenuationDistance={2.6}
          transparent
          opacity={0.88}
        />
      </mesh>
      <mesh ref={wire} scale={1.48}>
        <icosahedronGeometry args={[0.72, 2]} />
        <meshStandardMaterial color="#a8cdf5" wireframe transparent opacity={0.2} metalness={1} roughness={0.2} envMapIntensity={1.8} />
      </mesh>
      <mesh ref={inner} scale={0.5}>
        <octahedronGeometry args={[1, 1]} />
        <meshPhysicalMaterial color="#c8efff" emissive="#2f8dff" emissiveIntensity={2.5} roughness={0.08} metalness={0.4} clearcoat={1} flatShading toneMapped={false} />
      </mesh>
      <mesh ref={halo} scale={1.08}>
        <sphereGeometry args={[0.6, 28, 28]} />
        <meshBasicMaterial color="#4b9dff" transparent opacity={0.07} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {/* polished orbit bands + light rings */}
      <mesh ref={ringA} rotation={[0.95, 0.2, 0]}>
        <torusGeometry args={[2.25, 0.015, 10, 180]} />
        <meshPhysicalMaterial color="#cfdcec" metalness={1} roughness={0.14} envMapIntensity={2.2} />
      </mesh>
      <mesh rotation={[0.45, 0.7, 0.25]}>
        <torusGeometry args={[1.36, 0.008, 8, 160]} />
        <meshPhysicalMaterial color="#99b6d8" metalness={1} roughness={0.2} envMapIntensity={2} />
      </mesh>
      <mesh ref={ringB} rotation={[1.05, 0, 0.3]}>
        <torusGeometry args={[2.95, 0.007, 8, 180]} />
        <meshBasicMaterial color="#76c8ff" transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <pointLight color="#5aa8ff" intensity={8} distance={8} decay={2} />
    </group>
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
  const gem = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const band = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const color = TWIN_TYPE_COLORS[node.type] ?? '#93c2ff';
  const radius = Math.max(0.07, Math.min(0.19, 0.06 + node.size * 0.07));
  const delay = (hashString(node.id) % 100) / 100;

  useEffect(() => {
    if (typeof document !== 'undefined') document.body.style.cursor = hovered ? 'pointer' : '';
    return () => {
      if (typeof document !== 'undefined') document.body.style.cursor = '';
    };
  }, [hovered]);

  useFrame((state, delta) => {
    if (!group.current) return;
    const target = selected ? 1.48 : hovered ? 1.25 : 1;
    const s = THREE.MathUtils.lerp(group.current.scale.x, target, Math.min(1, delta * 8));
    group.current.scale.setScalar(s);
    if (animate) {
      group.current.position.y = position.y + Math.sin(state.clock.elapsedTime * 0.6 + delay * 6.28) * 0.035;
    }
    if (gem.current) {
      gem.current.rotation.y += delta * (selected || hovered ? 0.55 : 0.16);
    }
    if (band.current) {
      band.current.rotation.y += delta * (selected || hovered ? 0.5 : 0.14);
    }
    if (halo.current) {
      const mat = halo.current.material as THREE.MeshBasicMaterial;
      mat.opacity = selected ? 0.22 + Math.sin(state.clock.elapsedTime * 3) * 0.05 : hovered ? 0.14 : 0.055;
    }
  });

  return (
    <group ref={group} position={[position.x, position.y, position.z]}>
      <mesh ref={gem} scale={radius}>
        <icosahedronGeometry args={[1, 0]} />
        <meshPhysicalMaterial
          color={color}
          emissive={color}
          emissiveIntensity={selected ? 2.2 : hovered ? 1.6 : 0.82}
          roughness={0.13}
          metalness={0.42}
          clearcoat={1}
          clearcoatRoughness={0.08}
          iridescence={0.7}
          envMapIntensity={1.6}
        />
        {/* internal light octahedron */}
        <mesh scale={0.44}>
          <octahedronGeometry args={[1, 0]} />
          <meshBasicMaterial color={hovered || selected ? '#ffffff' : '#dff4ff'} toneMapped={false} />
        </mesh>
      </mesh>
      {/* machined equatorial band — instrument read around the crystal */}
      <mesh ref={band} rotation={[0.42, 0.2, 0.25]}>
        <torusGeometry args={[radius * 1.24, radius * 0.055, 6, 44]} />
        <meshPhysicalMaterial color="#d3e3f4" metalness={1} roughness={0.17} envMapIntensity={2.2} />
      </mesh>
      <mesh ref={halo} scale={1.72}>
        <sphereGeometry args={[radius, 14, 14]} />
        <meshBasicMaterial color={color} transparent opacity={0.055} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <pointLight color={color} intensity={selected ? 2.2 : hovered ? 1.2 : 0.2} distance={1.5} decay={2} />
      {selected ? (
        <>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[radius * 2.15, 0.006, 8, 56]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.78} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
          <mesh rotation={[Math.PI / 2 + 0.5, 0.3, 0]}>
            <torusGeometry args={[radius * 2.65, 0.003, 6, 56]} />
            <meshBasicMaterial color={color} transparent opacity={0.5} toneMapped={false} />
          </mesh>
        </>
      ) : null}
      {/* generous hit target */}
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
        <sphereGeometry args={[radius * 2.3, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function LinkNetwork({
  links,
  positions,
  nodesById,
  selectedId,
}: {
  links: TwinLink[];
  positions: Map<string, THREE.Vector3>;
  nodesById: Map<string, TwinNode>;
  selectedId: string | null;
}) {
  const { baseGeo, activeGeo, baseCount, activeCount } = useMemo(() => {
    const segs = 10;
    const make = (active: boolean) => {
      const pos: number[] = [];
      const col: number[] = [];
      const ca = new THREE.Color();
      const cb = new THREE.Color();
      let count = 0;
      for (const l of links) {
        const touches = selectedId && (l.source === selectedId || l.target === selectedId);
        if (active ? !touches : touches) continue;
        const a = positions.get(l.source);
        const b = positions.get(l.target);
        if (!a || !b) continue;
        const c = arcControl(a, b);
        const na = nodesById.get(l.source);
        const nb = nodesById.get(l.target);
        ca.set(TWIN_TYPE_COLORS[(na?.type ?? 'task') as TwinNodeType] ?? '#63a6ff');
        cb.set(TWIN_TYPE_COLORS[(nb?.type ?? 'task') as TwinNodeType] ?? '#63a6ff');
        const dim = active ? 1 : 0.72;
        let prev: THREE.Vector3 | null = null;
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const u = 1 - t;
          const p = new THREE.Vector3().addScaledVector(a, u * u).addScaledVector(c, 2 * u * t).addScaledVector(b, t * t);
          if (prev) {
            pos.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
            col.push(ca.r * dim, ca.g * dim, ca.b * dim, cb.r * dim, cb.g * dim, cb.b * dim);
          }
          prev = p;
        }
        count++;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      return { g, count };
    };
    const base = make(false);
    const act = make(true);
    return { baseGeo: base.g, activeGeo: act.g, baseCount: base.count, activeCount: act.count };
  }, [links, positions, nodesById, selectedId]);

  useEffect(
    () => () => {
      baseGeo.dispose();
      activeGeo.dispose();
    },
    [baseGeo, activeGeo]
  );

  return (
    <>
      {baseCount > 0 ? (
        <lineSegments geometry={baseGeo} frustumCulled={false}>
          <lineBasicMaterial vertexColors transparent opacity={0.24} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </lineSegments>
      ) : null}
      {activeCount > 0 ? (
        <lineSegments geometry={activeGeo} frustumCulled={false}>
          <lineBasicMaterial vertexColors transparent opacity={0.92} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </lineSegments>
      ) : null}
      <LinkFlow links={links} positions={positions} nodesById={nodesById} selectedId={selectedId} />
    </>
  );
}

/** GPU particles travelling along the real links: the network visibly carries relationships. */
function LinkFlow({
  links,
  positions,
  nodesById,
  selectedId,
}: {
  links: TwinLink[];
  positions: Map<string, THREE.Vector3>;
  nodesById: Map<string, TwinNode>;
  selectedId: string | null;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const perLink = 2;
  const geo = useMemo(() => {
    const chosen = links.slice(0, 180);
    const n = chosen.length * perLink;
    const starts = new Float32Array(n * 3);
    const ctrls = new Float32Array(n * 3);
    const ends = new Float32Array(n * 3);
    const phases = new Float32Array(n);
    const colors = new Float32Array(n * 3);
    const tmp = new THREE.Color();
    let k = 0;
    for (const l of chosen) {
      const a = positions.get(l.source);
      const b = positions.get(l.target);
      if (!a || !b) continue;
      const c = arcControl(a, b);
      const na = nodesById.get(l.source);
      tmp.set(TWIN_TYPE_COLORS[(na?.type ?? 'task') as TwinNodeType] ?? '#63a6ff');
      const highlight = selectedId && (l.source === selectedId || l.target === selectedId);
      for (let j = 0; j < perLink; j++) {
        starts.set([a.x, a.y, a.z], k * 3);
        ctrls.set([c.x, c.y, c.z], k * 3);
        ends.set([b.x, b.y, b.z], k * 3);
        phases[k] = ((hashString(l.id) % 1000) / 1000 + j / perLink) % 1;
        colors.set([tmp.r * (highlight ? 1.25 : 0.72), tmp.g * (highlight ? 1.25 : 0.72), tmp.b * (highlight ? 1.25 : 0.72)], k * 3);
        k++;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(starts, 3));
    g.setAttribute('aCtrl', new THREE.BufferAttribute(ctrls, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(ends, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    return g;
  }, [links, positions, nodesById, selectedId]);

  useEffect(() => () => geo.dispose(), [geo]);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uPixelRatio: { value: 1 } }), []);

  useFrame((state, dt) => {
    if (mat.current) {
      mat.current.uniforms.uTime.value += dt;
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
          uniform float uPixelRatio;
          attribute vec3 aCtrl;
          attribute vec3 aEnd;
          attribute float aPhase;
          attribute vec3 aColor;
          varying vec3 vColor;
          varying float vLife;
          void main() {
            float t = fract(uTime * 0.09 + aPhase);
            float u = 1.0 - t;
            vec3 p = u * u * position + 2.0 * u * t * aCtrl + t * t * aEnd;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            vLife = sin(t * 3.14159);
            vColor = aColor;
            gl_PointSize = (11.0 + vLife * 7.0) * uPixelRatio / max(0.6, -mv.z) * 1.7;
          }
        `}
        fragmentShader={/* glsl */ `
          varying vec3 vColor;
          varying float vLife;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float core = 1.0 - smoothstep(0.0, 0.5, d);
            gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.6) * 1.15, core * vLife);
          }
        `}
      />
    </points>
  );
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
  const clusterAnchors = useMemo(() => {
    const used = new Map<TwinNodeType, [number, number, number]>();
    for (const n of nodes) if (!used.has(n.type)) used.set(n.type, CLUSTER_CENTERS[n.type]);
    return Array.from(used.entries()).map(([type, center]) => ({ type, center, color: TWIN_TYPE_COLORS[type] }));
  }, [nodes]);
  const controls = useRef<any>(null);
  const selectedPos = selectedId ? positions.get(selectedId) : null;
  const centerTarget = useMemo(() => new THREE.Vector3(0, 0.4, 0), []);

  useFrame((_state, delta) => {
    const c = controls.current;
    if (!c) return;
    const tgt = selectedPos ?? centerTarget;
    c.target.lerp(tgt, Math.min(1, delta * 2.2));
    c.update();
  });

  const profile = useMemo(() => sceneProfile(), []);

  return (
    <>
      <fogExp2 attach="fog" args={['#03070c', 0.028]} />
      <HoloStudio primary="#589fff" secondary="#b28cff" warm="#ff9bcf" />
      <HoloPointerLight color="#c2e4ff" accent="#b58cff" intensity={12} />
      <HoloParallax strength={0.028} disabled={!animate}>
        <BusinessCore animate={animate} />
        <LinkNetwork links={links} positions={positions} nodesById={nodesById} selectedId={selectedId} />
        {nodes.map((n) => {
          const p = positions.get(n.id);
          if (!p) return null;
          return <NodeMesh key={n.id} node={n} position={p} selected={selectedId === n.id} onSelect={onSelect} animate={animate} />;
        })}
      </HoloParallax>
      <HoloFloor y={-2.72} size={84} polished glow="#4f96ff" />
      <HoloDais y={-2.66} radius={8.35} color="#6aa8ff" ticks={96} thickness={0.12} />
      {/* floor map: one anchor ring per real cluster, sitting just above the dais surface (-2.60) */}
      {clusterAnchors.map(({ type, center, color }) => (
        <group key={type} position={[center[0], -2.59, center[2]]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.34, 0.365, 48]} />
            <meshBasicMaterial color={color} transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.52, 0.53, 48]} />
            <meshBasicMaterial color={color} transparent opacity={0.2} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
      <HoloParticles count={profile.low ? 190 : 320} radius={8.5} height={5.5} size={0.038} colorA="#7fc4ff" colorB="#b09aff" speed={0.12} seed={451} opacity={0.42} />
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        minDistance={3.8}
        maxDistance={20}
        target={[0, 0.4, 0]}
        autoRotate={animate && !selectedId}
        autoRotateSpeed={0.24}
        enablePan={false}
      />
      {profile.low ? null : <HoloBloom intensity={0.58} />}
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
  const profile = useMemo(() => sceneProfile(), []);
  return (
    <Canvas
      camera={{ position: [0.5, 2.7, 12.4], fov: 42, near: 0.1, far: 90 }}
      dpr={profile.dpr}
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
      onPointerMissed={() => onSelect(null)}
      aria-label="Interactive 3D Business Digital Twin"
      style={{ touchAction: 'none' }}
    >
      <SceneContent nodes={nodes} links={links} selectedId={selectedId} onSelect={(id) => onSelect(id)} animate={animate} />
    </Canvas>
  );
}
