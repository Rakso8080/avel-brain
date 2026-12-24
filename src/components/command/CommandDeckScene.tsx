'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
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
import { AvelCore } from '@/components/three/AvelCore';
import { CORE_MODES, type CoreMode } from '@/components/three/coreState';
import type { OrbitCounts } from './WorkspaceOrbit';

const COLORS = {
  ideas: '#b49cff',
  projects: '#6fd4ff',
  knowledge: '#58e6c0',
  agents: '#ffbd80',
} as const;

const ORBIT_DEFS = [
  { key: 'ideas' as const, r: 1.52, tilt: 0.42, rot: 0.2, speed: 0.18 },
  { key: 'projects' as const, r: 1.82, tilt: -0.5, rot: 1.4, speed: 0.14 },
  { key: 'knowledge' as const, r: 2.12, tilt: 0.24, rot: 2.6, speed: 0.11 },
  { key: 'agents' as const, r: 2.42, tilt: -0.2, rot: 3.7, speed: 0.085 },
];

function Core({ counts, mode, low }: { counts: OrbitCounts; mode: CoreMode; low: boolean }) {
  const root = useRef<THREE.Group>(null);
  const filRef = useRef<THREE.Group>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const meta = CORE_MODES[mode];

  const sat = useMemo(() => {
    const out: { key: keyof typeof COLORS; idx: number; phase: number }[] = [];
    ORBIT_DEFS.forEach((o, oi) => {
      const n = Math.min(16, counts[o.key]);
      for (let i = 0; i < n; i++) {
        out.push({ key: o.key, idx: i, phase: o.rot + (i / Math.max(1, n)) * Math.PI * 2 + oi * 0.8 });
      }
    });
    return out;
  }, [counts]);

  const shardRefs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const glowRefs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const colors = useMemo(
    () => Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, new THREE.Color(v)])) as Record<keyof typeof COLORS, THREE.Color>,
    []
  );

  // Thin optical filaments connect the signature core to the category orbits.
  const filaments = useMemo(() => {
    const curves: THREE.TubeGeometry[] = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      const start = new THREE.Vector3(Math.cos(a) * 0.62, Math.sin(a * 1.7) * 0.34, Math.sin(a) * 0.62);
      const ctrl = new THREE.Vector3(Math.cos(a + 0.7) * 1.35, Math.sin(a * 2.1 + 0.8) * 0.85, Math.sin(a + 0.3) * 1.35);
      const end = new THREE.Vector3(Math.cos(a + 1.25) * 1.62, Math.sin(a * 0.8 + 1.1) * 0.62, Math.sin(a + 1.25) * 1.62);
      const curve = new THREE.QuadraticBezierCurve3(start, ctrl, end);
      curves.push(new THREE.TubeGeometry(curve, 28, 0.0055, 5, false));
    }
    return curves;
  }, []);
  useEffect(() => () => filaments.forEach((g) => g.dispose()), [filaments]);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const work = Math.min(2.4, counts.running * 0.25);
    if (root.current) {
      root.current.rotation.y += dt * (0.04 + work * 0.012);
      root.current.rotation.x = Math.sin(t * 0.17) * 0.04;
      root.current.position.y = 0.05 + Math.sin(t * 0.4) * 0.02;
    }
    if (filRef.current) filRef.current.rotation.y += dt * 0.045;

    for (const o of ORBIT_DEFS) {
      const mesh = shardRefs.current[o.key];
      if (!mesh) continue;
      let n = 0;
      for (const s of sat) {
        if (s.key !== o.key) continue;
        const angle = s.phase + t * o.speed * (1 + counts.running * 0.06);
        const r = o.r + Math.sin(t * 0.7 + s.idx * 1.7) * 0.025;
        dummy.position.set(
          Math.cos(angle) * r,
          Math.sin(angle) * Math.sin(o.tilt) * r * 0.46 + Math.sin(t * 0.9 + s.idx) * 0.03,
          Math.sin(angle) * Math.cos(o.tilt) * r
        );
        dummy.rotation.set(t * 0.4 + s.idx, angle, 0.4);
        const scl = 0.048 + (s.idx % 3) * 0.013;
        dummy.scale.setScalar(scl);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        const glow = glowRefs.current[o.key];
        if (glow) {
          dummy.scale.setScalar(scl * 2.05);
          dummy.updateMatrix();
          glow.setMatrixAt(n, dummy.matrix);
        }
        n++;
      }
      mesh.instanceMatrix.needsUpdate = true;
      const glowMesh = glowRefs.current[o.key];
      if (glowMesh) glowMesh.instanceMatrix.needsUpdate = true;
    }
  });

  const total = counts.ideas + counts.projects + counts.knowledge + counts.agents;

  return (
    <group ref={root} position={[0, 0.05, 0]}>
      <AvelCore mode={mode} low={low} />

      {/* optical filaments into the orbit plane */}
      <group ref={filRef}>
        {filaments.map((geo, i) => (
          <mesh key={i} geometry={geo}>
            <meshBasicMaterial
              color={i % 2 === 0 ? meta.color : meta.accent}
              transparent
              opacity={0.3}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      {/* real-data category orbits */}
      <group>
        {ORBIT_DEFS.map((o) => {
          const active = counts[o.key] > 0;
          return (
            <group key={o.key} rotation={[Math.PI / 2 + o.tilt, 0, o.rot]}>
              <mesh>
                <torusGeometry args={[o.r, 0.0045, 6, 220]} />
                <meshBasicMaterial
                  color={active ? COLORS[o.key] : '#5c6f86'}
                  transparent
                  opacity={active ? 0.46 : 0.16}
                  toneMapped={false}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
              {/* machined rail under the light ring */}
              <mesh rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[o.r - 0.045, 0.0025, 5, 200]} />
                <meshBasicMaterial color="#b6d6ff" transparent opacity={0.12} toneMapped={false} />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* outer machined meridian */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <torusGeometry args={[2.64, 0.006, 8, 200]} />
        <meshPhysicalMaterial color="#8ea9c9" metalness={1} roughness={0.24} envMapIntensity={1.6} transparent opacity={0.55} />
      </mesh>

      {/* real category satellites as faceted light crystals */}
      {(Object.keys(COLORS) as (keyof typeof COLORS)[]).map((key) => {
        const n = Math.min(16, counts[key]);
        if (n === 0) return null;
        return (
          <group key={key}>
            <instancedMesh
              ref={(inst) => {
                shardRefs.current[key] = inst;
              }}
              args={[undefined, undefined, n]}
              frustumCulled={false}
            >
              <icosahedronGeometry args={[1, 0]} />
              <meshPhysicalMaterial
                color={colors[key]}
                emissive={colors[key]}
                emissiveIntensity={1.55}
                roughness={0.1}
                metalness={0.42}
                clearcoat={1}
                clearcoatRoughness={0.05}
                iridescence={0.8}
                envMapIntensity={1.8}
              />
            </instancedMesh>
            <instancedMesh
              ref={(inst) => {
                glowRefs.current[key] = inst;
              }}
              args={[undefined, undefined, n]}
              frustumCulled={false}
            >
              <octahedronGeometry args={[1, 0]} />
              <meshBasicMaterial color={colors[key]} transparent opacity={0.11} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
            </instancedMesh>
          </group>
        );
      })}

      {/* Total-intensity halo: widens as the workspace grows */}
      <HoloFresnelShell
        colorA={meta.color}
        colorB={meta.accent}
        opacity={0.14 + Math.min(0.16, total * 0.004)}
        scale={[2.7, 0.7, 2.7]}
        speed={0.08}
        segments={36}
      />
    </group>
  );
}

function Scene({ counts, mode, onReady }: { counts: OrbitCounts; mode: CoreMode; onReady?: () => void }) {
  const profile = useMemo(() => sceneProfile(), []);
  const meta = CORE_MODES[mode];
  useEffect(() => {
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <fogExp2 attach="fog" args={['#03070d', 0.024]} />
      <HoloStudio primary="#4ea6ff" secondary="#9b7dff" warm="#ffbf82" />
      <HoloPointerLight color="#bfe4ff" accent="#8a8cff" intensity={10} />
      <HoloLightShaft position={[0.4, 2.4, -1.9]} rotation={[0.1, 0.2, -0.08]} color={meta.color} opacity={0.03} height={7} bottomRadius={2.9} />
      <HoloLightShaft position={[-1.9, 1.8, -2.5]} rotation={[0.2, 0.4, 0.22]} color={meta.accent} opacity={0.016} height={6} bottomRadius={1.8} />
      <HoloParallax strength={0.045} disabled={profile.low}>
        <Core counts={counts} mode={mode} low={profile.low} />
      </HoloParallax>
      <HoloFloor y={-1.76} size={52} glow={meta.color} />
      <HoloDais y={-1.7} radius={3.42} color={meta.color} ticks={84} />
      <HoloParticles
        count={Math.min(profile.particles, 280)}
        radius={4.6}
        height={3.4}
        size={0.03}
        colorA={meta.color}
        colorB={meta.accent}
        speed={0.18}
        seed={11}
        opacity={0.56}
      />
      <OrbitControls
        enablePan={false}
        enableZoom={false}
        enableDamping
        dampingFactor={0.055}
        rotateSpeed={0.46}
        minPolarAngle={Math.PI * 0.26}
        maxPolarAngle={Math.PI * 0.68}
        autoRotate
        autoRotateSpeed={0.22}
      />
      {profile.low ? null : <HoloBloom intensity={0.52} />}
    </>
  );
}

export default function CommandDeckScene({
  counts,
  mode = 'idle',
  onReady,
}: {
  counts: OrbitCounts;
  mode?: CoreMode;
  onReady?: () => void;
}) {
  const profile = useMemo(() => sceneProfile(), []);
  const meta = CORE_MODES[mode];
  return (
    <Canvas
      dpr={profile.dpr}
      camera={{ position: [0, 0.62, 6.75], fov: 34, near: 0.1, far: 50 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
      style={{ touchAction: 'pan-y' }}
      aria-label={`Interactive holographic workspace core. Current state: ${meta.label}. ${meta.detail} Drag to rotate.`}
    >
      <Scene counts={counts} mode={mode} onReady={onReady} />
    </Canvas>
  );
}
