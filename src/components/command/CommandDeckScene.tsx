'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { HoloBloom, HoloPlatform, HoloStudio } from '@/components/three/Holo';
import type { OrbitCounts } from './WorkspaceOrbit';

const COLORS = {
  ideas: '#b49cff',
  projects: '#6fd4ff',
  knowledge: '#58e6c0',
  agents: '#ffbd80',
} as const;

function Core({ counts }: { counts: OrbitCounts }) {
  const root = useRef<THREE.Group>(null);
  const ringGroup = useRef<THREE.Group>(null);
  const shell = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const orbit = useMemo(
    () => [
      { key: 'ideas' as const, r: 1.28, tilt: 0.42, rot: 0.2 },
      { key: 'projects' as const, r: 1.55, tilt: -0.5, rot: 1.4 },
      { key: 'knowledge' as const, r: 1.82, tilt: 0.22, rot: 2.6 },
      { key: 'agents' as const, r: 2.1, tilt: -0.18, rot: 3.7 },
    ],
    []
  );

  const sat = useMemo(() => {
    const out: { key: keyof typeof COLORS; pos: [number, number, number]; idx: number }[] = [];
    orbit.forEach((o, oi) => {
      const n = Math.min(14, counts[o.key]);
      for (let i = 0; i < n; i++) {
        const a = (i / Math.max(1, n)) * Math.PI * 2 + oi * 0.8;
        out.push({
          key: o.key,
          idx: i,
          pos: [Math.cos(a) * o.r, Math.sin(a) * Math.sin(o.tilt) * o.r * 0.5, Math.sin(a) * Math.cos(o.tilt) * o.r],
        });
      }
    });
    return out;
  }, [counts, orbit]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const shardRefs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const colors = useMemo(() => Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, new THREE.Color(v)])) as Record<keyof typeof COLORS, THREE.Color>, []);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    if (root.current) {
      root.current.rotation.y += dt * 0.07;
      root.current.rotation.x = Math.sin(t * 0.22) * 0.07;
    }
    if (shell.current) shell.current.rotation.y -= dt * 0.12;
    if (inner.current) {
      inner.current.rotation.y += dt * 0.34;
      inner.current.rotation.x += dt * 0.1;
    }
    if (ringGroup.current) ringGroup.current.rotation.y -= dt * 0.05;
    for (const o of orbit) {
      const mesh = shardRefs.current[o.key];
      if (!mesh) continue;
      let n = 0;
      for (const s of sat) {
        if (s.key !== o.key) continue;
        const spin = t * 0.18 * (1 + counts.running * 0.08);
        const angle = o.rot + (n / Math.max(1, Math.min(14, counts[o.key]))) * Math.PI * 2 + spin;
        const r = o.r + Math.sin(t * 0.8 + n * 1.7) * 0.03;
        dummy.position.set(Math.cos(angle) * r, Math.sin(angle) * Math.sin(o.tilt) * r * 0.5 + Math.sin(t + n) * 0.03, Math.sin(angle) * Math.cos(o.tilt) * r);
        dummy.rotation.set(t * 0.4 + n, angle, 0);
        const scl = 0.052 + (s.idx % 3) * 0.011;
        dummy.scale.setScalar(scl);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        n++;
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={root} position={[0, 0.05, 0]}>
      {/* outer optical shell */}
      <mesh ref={shell}>
        <icosahedronGeometry args={[0.86, 5]} />
        <meshPhysicalMaterial
          color="#0b2238"
          roughness={0.06}
          metalness={0.15}
          clearcoat={1}
          clearcoatRoughness={0.04}
          iridescence={0.9}
          iridescenceIOR={1.6}
          transmission={0.72}
          thickness={1.4}
          ior={1.45}
          transparent
          opacity={0.92}
          envMapIntensity={1.5}
        />
      </mesh>
      {/* inner luminous crystal */}
      <mesh ref={inner} scale={0.44}>
        <octahedronGeometry args={[1, 1]} />
        <meshPhysicalMaterial color="#7fd4ff" emissive="#2b8cff" emissiveIntensity={1.6} roughness={0.12} metalness={0.5} flatShading envMapIntensity={1.2} />
      </mesh>
      <mesh scale={0.62}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshBasicMaterial color="#4fa8ff" transparent opacity={0.08} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {/* etched retinal rings */}
      <group ref={ringGroup}>
        {orbit.map((o, i) => (
          <mesh key={o.key} rotation={[Math.PI / 2 + o.tilt, 0, o.rot]}>
            <torusGeometry args={[o.r, 0.007, 6, 160]} />
            <meshBasicMaterial color={COLORS[o.key]} transparent opacity={0.42} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[2.38, 0.004, 6, 180]} />
          <meshBasicMaterial color="#d6ecff" transparent opacity={0.2} toneMapped={false} />
        </mesh>
      </group>
      {(Object.keys(COLORS) as (keyof typeof COLORS)[]).map((key) => {
        const n = Math.min(14, counts[key]);
        if (n === 0) return null;
        return (
          <instancedMesh
            key={key}
            ref={(inst) => {
              shardRefs.current[key] = inst;
            }}
            args={[undefined, undefined, n]}
            frustumCulled={false}
          >
            <octahedronGeometry args={[1, 0]} />
            <meshPhysicalMaterial
              color={colors[key]}
              emissive={colors[key]}
              emissiveIntensity={1.3}
              roughness={0.14}
              metalness={0.4}
              clearcoat={1}
              envMapIntensity={1.3}
            />
          </instancedMesh>
        );
      })}
    </group>
  );
}

function Scene({ counts, onReady }: { counts: OrbitCounts; onReady?: () => void }) {
  useEffect(() => {
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <HoloStudio primary="#4ea6ff" secondary="#9b7dff" warm="#ffbf82" />
      <Core counts={counts} />
      <HoloPlatform y={-1.45} radius={3.5} color="#69bdff" opacity={0.5} />
      <OrbitControls
        enablePan={false}
        enableZoom={false}
        enableDamping
        dampingFactor={0.06}
        rotateSpeed={0.5}
        minPolarAngle={Math.PI * 0.28}
        maxPolarAngle={Math.PI * 0.7}
        autoRotate
        autoRotateSpeed={0.36}
      />
      <HoloBloom intensity={0.62} />
    </>
  );
}

export default function CommandDeckScene({ counts, onReady }: { counts: OrbitCounts; onReady?: () => void }) {
  return (
    <Canvas
      dpr={[1, 1.65]}
      camera={{ position: [0, 0.55, 6.2], fov: 36, near: 0.1, far: 40 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ touchAction: 'pan-y' }}
      aria-label="Interactive holographic workspace core; drag to rotate"
    >
      <Scene counts={counts} onReady={onReady} />
    </Canvas>
  );
}
