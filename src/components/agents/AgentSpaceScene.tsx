'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { HoloBloom, HoloParticles, HoloPlatform, HoloStudio } from '@/components/three/Holo';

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
  running: '#63b8ff',
  waiting_approval: '#ffc266',
  error: '#ff6274',
  idle: '#5f7896',
  disabled: '#38475c',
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

/** Central command core: polished obsidian-metal brain with gyroscopic rings and inner light. */
function CommandCore({ halted, activeCount, waitingCount }: { halted: boolean; activeCount: number; waitingCount: number }) {
  const group = useRef<THREE.Group>(null);
  const gem = useRef<THREE.Mesh>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const ringC = useRef<THREE.Mesh>(null);
  const halo = useRef<THREE.Mesh>(null);
  const coreColor = halted ? '#ff6274' : '#65b8ff';

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const energy = halted ? 0.1 : 0.4 + activeCount * 0.22 + waitingCount * 0.08;
    if (group.current) {
      group.current.rotation.y += dt * (0.1 + activeCount * 0.045) * (halted ? 0.2 : 1);
      const target = halted ? 0.94 : 1 + Math.sin(t * 1.4) * 0.018 + activeCount * 0.008;
      group.current.scale.setScalar(THREE.MathUtils.lerp(group.current.scale.x, target, Math.min(1, dt * 3)));
    }
    if (gem.current) {
      gem.current.rotation.y -= dt * 0.24;
      gem.current.rotation.x = Math.sin(t * 0.22) * 0.2;
    }
    if (ringA.current) ringA.current.rotation.z += dt * energy * 0.8;
    if (ringB.current) {
      ringB.current.rotation.y += dt * energy * 0.55;
      ringB.current.rotation.x = 1.15 + Math.sin(t * 0.2) * 0.08;
    }
    if (ringC.current) {
      ringC.current.rotation.z -= dt * energy * 0.35;
      ringC.current.rotation.x = 0.35;
    }
    if (halo.current) {
      const mat = halo.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (halted ? 0.08 : 0.11 + activeCount * 0.022) + Math.sin(t * 2) * 0.018;
      halo.current.scale.setScalar(1 + Math.sin(t * 1.2) * 0.04);
    }
  });

  return (
    <group ref={group} position={[0, 0.08, 0]}>
      {/* faceted obsidian core */}
      <mesh>
        <icosahedronGeometry args={[0.46, 2]} />
        <meshPhysicalMaterial
          color="#0b1a2c"
          roughness={0.07}
          metalness={0.78}
          clearcoat={1}
          clearcoatRoughness={0.05}
          iridescence={0.85}
          envMapIntensity={1.8}
        />
      </mesh>
      {/* inner luminous crystal */}
      <mesh ref={gem} scale={0.24}>
        <octahedronGeometry args={[1, 1]} />
        <meshPhysicalMaterial color={coreColor} emissive={coreColor} emissiveIntensity={halted ? 2.4 : 2.2 + activeCount * 0.25} roughness={0.15} metalness={0.2} toneMapped={false} />
      </mesh>
      <mesh scale={0.72}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial color={coreColor} wireframe transparent opacity={halted ? 0.22 : 0.3} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={halo} scale={1.05}>
        <sphereGeometry args={[0.56, 24, 24]} />
        <meshBasicMaterial color={coreColor} transparent opacity={0.12} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {/* gyroscopic rings */}
      <mesh ref={ringA} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.72, 0.012, 10, 96]} />
        <meshPhysicalMaterial color="#b7c9e4" metalness={0.95} roughness={0.16} envMapIntensity={1.6} />
      </mesh>
      <mesh ref={ringB} rotation={[1.15, 0, 0.3]}>
        <torusGeometry args={[0.88, 0.007, 8, 110]} />
        <meshBasicMaterial color={halted ? '#ff6274' : '#6cc6ff'} transparent opacity={0.62} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={ringC} rotation={[0.35, 0, 0.5]}>
        <torusGeometry args={[1.02, 0.005, 8, 120]} />
        <meshBasicMaterial color="#b49aff" transparent opacity={0.44} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <pointLight color={coreColor} intensity={halted ? 2 : 5 + activeCount} distance={6} decay={2} />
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
  const bodyRef = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringOuter = useRef<THREE.Mesh>(null);
  const orbitRef = useRef<THREE.InstancedMesh>(null);
  const color = useMemo(() => new THREE.Color(agent.avatar || '#63a6ff'), [agent.avatar]);
  const statusColor = STATUS_COLOR[agent.effective_status] || '#5f708a';
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const status = halted ? 'idle' : agent.effective_status;
  const shards = useMemo(
    () => Array.from({ length: 4 }, (_, i) => ({ a: (i / 4) * Math.PI * 2, r: 0.31 + (i % 2) * 0.06, y: (i - 1.5) * 0.07, s: 0.024 + (i % 2) * 0.012 })),
    []
  );

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const g = group.current;
    if (g) g.position.y = position[1] + Math.sin(t * 0.85 + index * 1.6) * 0.045;
    if (bodyRef.current) {
      const targetScale = selected ? 1.28 : status === 'disabled' ? 0.82 : 1;
      const s = THREE.MathUtils.lerp(bodyRef.current.scale.x, targetScale, Math.min(1, dt * 7));
      bodyRef.current.scale.setScalar(s);
      bodyRef.current.rotation.y += dt * (status === 'running' ? 0.55 : 0.14);
    }
    if (ring.current) {
      ring.current.rotation.z += dt * (status === 'running' ? 1.5 : status === 'waiting_approval' ? 0.85 : 0.12);
      const mat = ring.current.material as THREE.MeshBasicMaterial;
      if (status === 'waiting_approval') mat.opacity = 0.42 + 0.44 * Math.abs(Math.sin(t * 2.8 + index));
      else if (status === 'error') mat.opacity = 0.5 + 0.35 * Math.abs(Math.sin(t * 5.5 + index));
      else mat.opacity = halted ? 0.3 : status === 'running' ? 0.95 : 0.38;
    }
    if (ringOuter.current) ringOuter.current.rotation.z -= dt * (status === 'running' ? 0.6 : 0.08);
    const orbitMesh = orbitRef.current;
    if (orbitMesh) {
      for (let k = 0; k < shards.length; k++) {
        const sh = shards[k];
        const a = sh.a + t * (status === 'running' ? 0.9 : 0.18) + index;
        dummy.position.set(Math.cos(a) * sh.r, sh.y + Math.sin(t * 1.2 + k) * 0.03, Math.sin(a) * sh.r);
        dummy.rotation.set(t * 0.6, a, 0);
        dummy.scale.setScalar(status === 'disabled' ? 0 : sh.s);
        dummy.updateMatrix();
        orbitMesh.setMatrixAt(k, dummy.matrix);
      }
      orbitMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={group} position={position}>
      {/* generous invisible hit volume */}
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
        <sphereGeometry args={[0.48, 14, 14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <group ref={bodyRef}>
        {/* glass crystal body */}
        <mesh>
          <icosahedronGeometry args={[0.2, 1]} />
          <meshPhysicalMaterial
            color={color}
            emissive={color}
            emissiveIntensity={status === 'disabled' ? 0.25 : status === 'running' ? 2.0 : status === 'error' ? 1.7 : 0.85}
            roughness={0.12}
            metalness={0.32}
            clearcoat={1}
            clearcoatRoughness={0.06}
            iridescence={0.75}
            envMapIntensity={1.6}
            transparent
            opacity={status === 'disabled' ? 0.55 : 0.96}
          />
        </mesh>
        {/* polished metal cage */}
        <mesh scale={1.38}>
          <icosahedronGeometry args={[0.2, 1]} />
          <meshStandardMaterial color="#b7c8df" wireframe transparent opacity={status === 'disabled' ? 0.1 : 0.32} metalness={0.9} roughness={0.2} />
        </mesh>
        {/* status beacon */}
        <mesh position={[0, 0.14, 0.14]}>
          <sphereGeometry args={[0.036, 12, 12]} />
          <meshBasicMaterial color={statusColor} toneMapped={false} />
        </mesh>
        <pointLight color={statusColor} intensity={status === 'running' ? 1.6 : 0.2} distance={1.3} decay={2} />
      </group>

      <instancedMesh ref={orbitRef} args={[undefined, undefined, shards.length]} frustumCulled={false}>
        <octahedronGeometry args={[1, 0]} />
        <meshPhysicalMaterial color={color} emissive={color} emissiveIntensity={1.1} roughness={0.2} metalness={0.4} />
      </instancedMesh>

      {/* status dais rings */}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.5, 0]}>
        <torusGeometry args={[0.4, 0.011, 8, 72, Math.PI * 1.45]} />
        <meshBasicMaterial color={statusColor} transparent opacity={0.55} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={ringOuter} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.5, 0]}>
        <torusGeometry args={[0.48, 0.004, 6, 72]} />
        <meshBasicMaterial color={statusColor} transparent opacity={status === 'disabled' ? 0.1 : 0.25} toneMapped={false} />
      </mesh>
      {selected ? (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.5, 0]}>
            <torusGeometry args={[0.57, 0.007, 8, 72]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.55} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.48, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.12, 0.004, 6, 36]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.7} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

/** Curved real connections from core to each agent + flowing work particles for running agents. */
function ConnectionArcs({
  agents,
  positions,
  halted,
}: {
  agents: SpaceAgent[];
  positions: [number, number, number][];
  halted: boolean;
}) {
  const curves = useMemo(
    () =>
      positions.map((p, i) => {
        const a = new THREE.Vector3(0, 0.22, 0);
        const b = new THREE.Vector3(...p);
        const c = a.clone().lerp(b, 0.48);
        c.y += 0.28 + (i % 2) * 0.12;
        return { a, c, b };
      }),
    [positions]
  );

  const beamGeo = useMemo(() => {
    const segs = 22;
    const pts: number[] = [];
    for (const cv of curves) {
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const u = 1 - t;
        const p = new THREE.Vector3().addScaledVector(cv.a, u * u).addScaledVector(cv.c, 2 * u * t).addScaledVector(cv.b, t * t);
        if (prev) pts.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [curves]);
  useEffect(() => () => beamGeo.dispose(), [beamGeo]);

  const perAgent = 6;
  const flowGeo = useMemo(() => {
    const n = Math.max(1, agents.length) * perAgent;
    const starts = new Float32Array(n * 3);
    const ctrls = new Float32Array(n * 3);
    const ends = new Float32Array(n * 3);
    const phase = new Float32Array(n);
    const active = new Float32Array(n);
    const color = new Float32Array(n * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < agents.length; i++) {
      const cv = curves[i];
      const st = halted ? 'idle' : agents[i].effective_status;
      tmp.set(st === 'running' ? '#7fd0ff' : st === 'waiting_approval' ? '#ffc266' : st === 'error' ? '#ff6274' : '#576c88');
      for (let k = 0; k < perAgent; k++) {
        const idx = i * perAgent + k;
        starts.set([cv.a.x, cv.a.y, cv.a.z], idx * 3);
        ctrls.set([cv.c.x, cv.c.y, cv.c.z], idx * 3);
        ends.set([cv.b.x, cv.b.y, cv.b.z], idx * 3);
        phase[idx] = k / perAgent + i * 0.17;
        active[idx] = st === 'running' ? 1 : st === 'waiting_approval' ? 0.45 : 0;
        color.set([tmp.r, tmp.g, tmp.b], idx * 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(starts, 3));
    g.setAttribute('aCtrl', new THREE.BufferAttribute(ctrls, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(ends, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aActive', new THREE.BufferAttribute(active, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    return g;
  }, [agents, curves, halted]);
  useEffect(() => () => flowGeo.dispose(), [flowGeo]);

  const flowMat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uPixelRatio: { value: 1 } }), []);
  useFrame((state, dt) => {
    if (flowMat.current) {
      flowMat.current.uniforms.uTime.value += dt;
      flowMat.current.uniforms.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);
    }
  });

  return (
    <>
      <lineSegments geometry={beamGeo} frustumCulled={false}>
        <lineBasicMaterial color="#7db8ff" transparent opacity={0.16} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </lineSegments>
      <points geometry={flowGeo} frustumCulled={false}>
        <shaderMaterial
          ref={flowMat}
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
            attribute float aActive;
            attribute vec3 aColor;
            varying vec3 vColor;
            varying float vLife;
            varying float vActive;
            void main() {
              float t = fract(uTime * 0.42 + aPhase);
              float u = 1.0 - t;
              vec3 p = u * u * position + 2.0 * u * t * aCtrl + t * t * aEnd;
              vec4 mv = modelViewMatrix * vec4(p, 1.0);
              gl_Position = projectionMatrix * mv;
              vLife = sin(t * 3.14159);
              vColor = aColor;
              vActive = aActive;
              gl_PointSize = (aActive > 0.5 ? 15.0 : 7.0) * uPixelRatio * (0.6 + vLife) / max(0.5, -mv.z) * 1.5;
            }
          `}
          fragmentShader={/* glsl */ `
            varying vec3 vColor;
            varying float vLife;
            varying float vActive;
            void main() {
              float d = length(gl_PointCoord - 0.5);
              if (d > 0.5) discard;
              float core = smoothstep(0.5, 0.0, d);
              vec3 col = mix(vColor, vec3(1.0), core * 0.55);
              gl_FragColor = vec4(col * 1.25, core * vLife * (0.25 + vActive * 0.85));
            }
          `}
        />
      </points>
    </>
  );
}

function SceneContent({ agents, selectedId, onSelect, halted }: Props) {
  const n = Math.max(1, agents.length);
  const positions = useMemo<[number, number, number][]>(
    () =>
      agents.map((_, i) => {
        const angle = -Math.PI / 2 + (i / n) * Math.PI * 2;
        const radius = 1.95;
        return [Math.cos(angle) * radius, i % 2 === 0 ? 0.2 : -0.1, Math.sin(angle) * radius];
      }),
    [agents, n]
  );
  const activeCount = agents.filter((a) => !halted && a.effective_status === 'running').length;
  const waitingCount = agents.filter((a) => !halted && a.effective_status === 'waiting_approval').length;

  return (
    <>
      <HoloStudio primary="#57a8ff" secondary="#9b82ff" warm="#ffbf82" />
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.075}
        target={[0, 0.02, 0]}
        minDistance={3.8}
        maxDistance={9.8}
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.6}
        autoRotate={!selectedId}
        autoRotateSpeed={0.25}
        rotateSpeed={0.62}
      />
      <CommandCore halted={halted} activeCount={activeCount} waitingCount={waitingCount} />
      <ConnectionArcs agents={agents} positions={positions} halted={halted} />
      {agents.map((a, i) => (
        <AgentNode key={a.id} agent={a} position={positions[i]} selected={selectedId === a.id} halted={halted} onSelect={onSelect} index={i} />
      ))}
      <HoloPlatform y={-1.02} radius={3.1} color="#4a9cff" opacity={0.26} />
      <HoloParticles count={260} radius={4.4} height={3.2} size={0.026} colorA="#7ec9ff" colorB="#b59bff" speed={0.18} seed={301} opacity={0.55} />
      <HoloBloom intensity={0.64} />
    </>
  );
}

/** AI Activity Space — the real agent ecosystem around the central Business Brain. */
export default function AgentSpaceScene(props: Props) {
  return (
    <Canvas
      dpr={[1, 1.7]}
      camera={{ position: [0, 1.85, 5.9], fov: 38, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ touchAction: 'none' }}
      onPointerMissed={() => props.onSelect(null)}
      aria-label="Interactive 3D agent command space"
    >
      <SceneContent {...props} />
    </Canvas>
  );
}
