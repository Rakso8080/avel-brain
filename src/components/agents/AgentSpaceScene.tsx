'use client';

import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

export type AgentEffectiveStatus = 'running' | 'waiting_approval' | 'error' | 'idle' | 'disabled';

export interface SpaceAgent {
  id: string;
  key: string;
  name: string;
  role_title: string;
  avatar: string;
  autonomy: number;
  enabled: boolean;
  effective_status: AgentEffectiveStatus;
  last_status: string | null;
  last_task: string | null;
  active_runs: number;
}

interface Props {
  agents: SpaceAgent[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  halted: boolean;
}

const STATUS_COLOR: Record<AgentEffectiveStatus, string> = {
  running: '#63a6ff',
  waiting_approval: '#fbbf24',
  error: '#ff5d6c',
  idle: '#5f708a',
  disabled: '#3a475c',
};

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

function Core({ halted, activeCount }: { halted: boolean; activeCount: number }) {
  const group = useRef<THREE.Group>(null);
  const cubeRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const orbit = useMemo(() => {
    const rand = mulberry32(31337);
    return Array.from({ length: 46 }, (_, i) => ({ a: rand() * 6.28, r: 0.62 + rand() * 0.34, y: (rand() - 0.5) * 0.5, s: 0.022 + rand() * 0.035, speed: 0.25 + rand() * 0.5, phase: rand() * 6.28 }));
  }, []);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    if (group.current) {
      group.current.rotation.y += dt * (halted ? 0.05 : 0.22 + activeCount * 0.06);
      group.current.rotation.x = Math.sin(t * 0.3) * 0.15;
      const target = halted ? 0.92 : 1 + Math.sin(t * 1.6) * 0.02 + activeCount * 0.012;
      group.current.scale.setScalar(THREE.MathUtils.lerp(group.current.scale.x, target, Math.min(1, dt * 3)));
    }
    const mesh = cubeRef.current;
    if (mesh) {
      for (let i = 0; i < orbit.length; i++) {
        const o = orbit[i];
        const a = o.a + t * o.speed * (halted ? 0.15 : 1);
        dummy.position.set(Math.cos(a) * o.r, o.y + Math.sin(t + o.phase) * 0.06, Math.sin(a) * o.r);
        dummy.rotation.set(t * 0.6, a, 0);
        dummy.scale.setScalar(o.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  const coreColor = halted ? '#ff5d6c' : '#63a6ff';

  return (
    <group>
      <group ref={group}>
        <mesh>
          <icosahedronGeometry args={[0.42, 1]} />
          <meshBasicMaterial color={coreColor} wireframe transparent opacity={0.85} toneMapped={false} />
        </mesh>
        <mesh>
          <icosahedronGeometry args={[0.26, 0]} />
          <meshBasicMaterial color={halted ? '#7a1f2b' : '#2f6fe0'} transparent opacity={0.9} toneMapped={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.62, 24, 24]} />
          <meshBasicMaterial color={coreColor} transparent opacity={0.06} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>
      <instancedMesh ref={cubeRef} args={[undefined, undefined, orbit.length]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={halted ? '#ff8f9a' : '#a9d2ff'} transparent opacity={0.75} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

function AgentNode({
  agent,
  position,
  selected,
  halted,
  onSelect,
  index,
}: {
  agent: SpaceAgent;
  position: [number, number, number];
  selected: boolean;
  halted: boolean;
  onSelect: (id: string | null) => void;
  index: number;
}) {
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const shuttles = useRef<THREE.InstancedMesh>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const color = useMemo(() => new THREE.Color(agent.avatar || '#63a6ff'), [agent.avatar]);
  const statusColor = STATUS_COLOR[agent.effective_status] || '#5f708a';
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const status = halted ? 'idle' : agent.effective_status;

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (g) {
      g.position.y = position[1] + Math.sin(t * 0.9 + index * 1.7) * 0.05;
    }
    if (bodyRef.current) {
      const targetScale = selected ? 1.22 : status === 'disabled' ? 0.82 : 1;
      const s = THREE.MathUtils.lerp(bodyRef.current.scale.x, targetScale, Math.min(1, dt * 6));
      bodyRef.current.scale.setScalar(s);
      bodyRef.current.rotation.y += dt * (status === 'running' ? 0.9 : 0.25);
    }
    if (ring.current) {
      ring.current.rotation.z += dt * (status === 'running' ? 1.6 : status === 'waiting_approval' ? 0.9 : 0.15);
      const mat = ring.current.material as THREE.MeshBasicMaterial;
      if (status === 'waiting_approval') mat.opacity = 0.45 + 0.45 * Math.abs(Math.sin(t * 3 + index));
      else if (status === 'error') mat.opacity = 0.6 + 0.3 * Math.abs(Math.sin(t * 6 + index));
      else mat.opacity = halted ? 0.35 : status === 'running' ? 0.95 : 0.4;
    }
    // Energy shuttles along the beam from the core to active agents
    const sh = shuttles.current;
    if (sh) {
      for (let k = 0; k < 3; k++) {
        if (status === 'running') {
          const tt = (t * 0.75 + k / 3 + index * 0.17) % 1;
          const x = position[0] * tt;
          const y = position[1] * tt + Math.sin(tt * Math.PI) * 0.15;
          const z = position[2] * tt;
          dummy.position.set(x, y, z);
          dummy.scale.setScalar(0.035 + (1 - tt) * 0.025);
        } else {
          dummy.position.set(0, 0, 0);
          dummy.scale.setScalar(0);
        }
        dummy.updateMatrix();
        sh.setMatrixAt(k, dummy.matrix);
      }
      sh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={group} position={position}>
      {/* Hit target */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect(selected ? null : agent.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <sphereGeometry args={[0.46, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group ref={bodyRef}>
        <mesh>
          <octahedronGeometry args={[0.19, 0]} />
          <meshBasicMaterial color={color} toneMapped={false} transparent opacity={status === 'disabled' ? 0.35 : 0.96} />
        </mesh>
        <mesh>
          <icosahedronGeometry args={[0.29, 0]} />
          <meshBasicMaterial color={color} wireframe transparent opacity={status === 'idle' || status === 'disabled' ? 0.2 : 0.5} toneMapped={false} />
        </mesh>
        <mesh position={[0.3, 0.14, 0.1]} rotation={[0.4, 0.4, 0]}>
          <boxGeometry args={[0.075, 0.075, 0.075]} />
          <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.9} />
        </mesh>
        <mesh position={[-0.26, -0.16, -0.08]} rotation={[0.8, 0.2, 0.5]}>
          <boxGeometry args={[0.055, 0.055, 0.055]} />
          <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.75} />
        </mesh>
      </group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.38, 0]}>
        <torusGeometry args={[0.36, 0.014, 8, 48]} />
        <meshBasicMaterial color={statusColor} transparent opacity={0.5} toneMapped={false} />
      </mesh>
      {selected ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.38, 0]}>
          <torusGeometry args={[0.46, 0.008, 8, 48]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.45} toneMapped={false} />
        </mesh>
      ) : null}
      <instancedMesh ref={shuttles} args={[undefined, undefined, 3]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#bfe0ff" toneMapped={false} transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

function Floor() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const dots = useMemo(() => {
    const arr: { a: number; r: number; s: number }[] = [];
    for (let i = 0; i < 120; i++) {
      const r = i < 48 ? 1.5 : i < 96 ? 2.6 : 3.5;
      arr.push({ a: (i / 120) * Math.PI * 6, r, s: 0.02 + (i % 3) * 0.01 });
    }
    return arr;
  }, []);
  useMemo(() => {
    // no-op placeholder to keep memo order stable
  }, []);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    if ((mesh.userData.init as boolean) !== true) {
      dots.forEach((d, i) => {
        dummy.position.set(Math.cos(d.a) * d.r, -1.25, Math.sin(d.a) * d.r);
        dummy.scale.setScalar(d.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.init = true;
    }
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, dots.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color="#34578f" transparent opacity={0.45} toneMapped={false} />
    </instancedMesh>
  );
}

function BeamLines({ positions }: { positions: [number, number, number][] }) {
  const arr = useMemo(() => {
    const out: number[] = [];
    for (const p of positions) out.push(0, 0, 0, p[0], p[1], p[2]);
    return new Float32Array(out);
  }, [positions]);
  return (
    <lineSegments key={`agents-beams-${positions.length}`}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[arr, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color="#5b8fd9" transparent opacity={0.22} toneMapped={false} />
    </lineSegments>
  );
}

function SpaceContent({ agents, selectedId, onSelect, halted }: Props) {
  const n = Math.max(1, agents.length);
  const positions = useMemo<[number, number, number][]>(
    () =>
      agents.map((_, i) => {
        const angle = -Math.PI / 2 + (i / n) * Math.PI * 2;
        const radius = 2.35;
        return [Math.cos(angle) * radius, i % 2 === 0 ? 0.22 : -0.08, Math.sin(angle) * radius];
      }),
    [agents, n]
  );
  const activeCount = agents.filter((a) => !halted && a.effective_status === 'running').length;

  return (
    <>
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        target={[0, 0, 0]}
        minDistance={3.8}
        maxDistance={10.5}
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.6}
        autoRotate
        autoRotateSpeed={0.32}
        rotateSpeed={0.65}
      />
      <Core halted={halted} activeCount={activeCount} />
      <BeamLines positions={positions} />
      {agents.map((a, i) => (
        <AgentNode key={a.id} agent={a} position={positions[i]} selected={selectedId === a.id} halted={halted} onSelect={onSelect} index={i} />
      ))}
      <Floor />
    </>
  );
}

/** AI Activity Space — the real agent ecosystem around the central Business Brain. */
export default function AgentSpaceScene(props: Props) {
  return (
    <Canvas
      dpr={[1, 1.7]}
      camera={{ position: [0, 2.2, 6.2], fov: 42, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ touchAction: 'none' }}
      onPointerMissed={() => props.onSelect(null)}
    >
      <SpaceContent {...props} />
    </Canvas>
  );
}
