'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  HoloBloom,
  HoloDais,
  HoloFloor,
  HoloLightShaft,
  HoloParallax,
  HoloParticles,
  HoloPointerLight,
  HoloStudio,
  sceneProfile,
} from '@/components/three/Holo';
import { AvelCore } from '@/components/three/AvelCore';
import { CORE_MODES, type CoreMode } from '@/components/three/coreState';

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
  mode?: CoreMode;
}

const STATUS_COLOR: Record<AgentEffectiveStatus, string> = {
  running: '#63b8ff',
  waiting_approval: '#ffc266',
  error: '#ff6274',
  idle: '#5f7896',
  disabled: '#38475c',
};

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
  positions,
  halted,
  flowKey,
}: {
  positions: [number, number, number][];
  halted: boolean;
  flowKey: string;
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
    const entries = flowKey ? flowKey.split('|') : [];
    const n = Math.max(1, entries.length) * perAgent;
    const starts = new Float32Array(n * 3);
    const ctrls = new Float32Array(n * 3);
    const ends = new Float32Array(n * 3);
    const phase = new Float32Array(n);
    const active = new Float32Array(n);
    const color = new Float32Array(n * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < entries.length; i++) {
      const cv = curves[i];
      if (!cv) continue;
      const st = halted ? 'idle' : entries[i].slice(entries[i].indexOf(':') + 1);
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
  }, [flowKey, curves, halted]);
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
              gl_PointSize = (aActive > 0.2 ? 14.0 : 6.0) * uPixelRatio * (0.6 + vLife) / max(0.5, -mv.z) * 1.5;
            }
          `}
          fragmentShader={/* glsl */ `
            varying vec3 vColor;
            varying float vLife;
            varying float vActive;
            void main() {
              float d = length(gl_PointCoord - 0.5);
              if (d > 0.5) discard;
              float core = 1.0 - smoothstep(0.0, 0.5, d);
              vec3 col = mix(vColor, vec3(1.0), core * 0.55);
              gl_FragColor = vec4(col * 1.25, core * vLife * vActive * 1.1);
            }
          `}
        />
      </points>
    </>
  );
}

/** Vertical uplinks ground each pod on the deck; active pods carry a visible light column. */
function UplinkBeams({ agents, positions, halted }: { agents: SpaceAgent[]; positions: [number, number, number][]; halted: boolean }) {
  const floorY = -1.24;
  return (
    <group>
      {agents.map((a, i) => {
        const p = positions[i];
        if (!p) return null;
        const color = halted ? '#ff6274' : STATUS_COLOR[a.effective_status] ?? '#5f708a';
        const active = !halted && a.effective_status === 'running';
        const waiting = !halted && a.effective_status === 'waiting_approval';
        const h = Math.max(0.25, p[1] - 0.44 - floorY);
        return (
          <group key={a.id} position={[p[0], floorY, p[2]]}>
            <mesh position={[0, h / 2, 0]}>
              <cylinderGeometry args={[0.022, 0.115, h, 10, 1, true]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={halted ? 0.035 : active ? 0.14 : waiting ? 0.1 : 0.04}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
              <torusGeometry args={[0.15, 0.005, 6, 28]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={halted ? 0.1 : active ? 0.7 : waiting ? 0.5 : 0.16}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

function SceneContent({ agents, selectedId, onSelect, halted, mode = 'idle' }: Props) {
  // Poll refreshes create new objects; key geometry on stable ids/statuses so buffers are not rebuilt every poll.
  const idKey = agents.map((a) => a.id).join('|');
  const flowKey = agents.map((a) => `${a.id}:${a.effective_status}`).join('|');
  const positions = useMemo<[number, number, number][]>(() => {
    const ids = idKey ? idKey.split('|') : [];
    const count = Math.max(1, ids.length);
    return ids.map((_, i) => {
      const angle = -Math.PI / 2 + (i / count) * Math.PI * 2;
      const radius = 1.9 + (i % 2) * 0.46;
      return [Math.cos(angle) * radius, i % 2 === 0 ? 0.28 : -0.06, Math.sin(angle) * radius];
    });
  }, [idKey]);
  const profile = useMemo(() => sceneProfile(), []);
  const meta = CORE_MODES[mode];

  return (
    <>
      <fogExp2 attach="fog" args={['#03070c', 0.03]} />
      <HoloStudio primary="#57a8ff" secondary="#9b82ff" warm="#ffbf82" />
      <HoloPointerLight color="#c2e4ff" accent="#ffb884" intensity={10} />
      <HoloLightShaft position={[0.2, 2.3, -1.9]} color={meta.color} opacity={0.028} height={6.8} bottomRadius={3.1} />
      <HoloLightShaft position={[-1.8, 1.8, -2.2]} rotation={[0.16, 0.3, 0.16]} color={meta.accent} opacity={0.016} height={6} bottomRadius={1.9} />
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
      <HoloParallax strength={0.038} disabled={profile.low || !!selectedId}>
        <AvelCore mode={mode} low={profile.low} position={[0, 0.1, 0]} />
        <UplinkBeams agents={agents} positions={positions} halted={halted} />
        <ConnectionArcs positions={positions} halted={halted} flowKey={flowKey} />
        {agents.map((a, i) => (
          <AgentNode key={a.id} agent={a} position={positions[i]} selected={selectedId === a.id} halted={halted} onSelect={onSelect} index={i} />
        ))}
      </HoloParallax>
      <HoloFloor y={-1.3} size={50} glow={meta.color} />
      <HoloDais y={-1.24} radius={3.4} color={meta.color} ticks={84} />
      <HoloParticles count={profile.low ? 150 : 240} radius={4.6} height={3.2} size={0.026} colorA={meta.color} colorB={meta.accent} speed={0.18} seed={301} opacity={0.5} />
      {profile.low ? null : <HoloBloom intensity={0.56} />}
    </>
  );
}

/** AI Activity Space — the real agent ecosystem around the central Business Brain. */
export default function AgentSpaceScene(props: Props) {
  const profile = useMemo(() => sceneProfile(), []);
  return (
    <Canvas
      dpr={profile.dpr}
      camera={{ position: [0, 1.95, 6.15], fov: 38, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      style={{ touchAction: 'none' }}
      onPointerMissed={() => props.onSelect(null)}
      aria-label="Interactive 3D agent command space"
    >
      <SceneContent {...props} />
    </Canvas>
  );
}
