'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CORE_MODES, type CoreMode } from '@/components/three/coreState';
import {
  buildCosmosPoints,
  CosmosAtmosphere,
  CosmosBloom,
  CosmosDust,
  CosmosLabels,
  CosmosOrbit,
  CosmosPoints,
  CosmosRim,
  CosmosStreams,
  fbm3,
  hashString,
  LabelProjector,
  mulberry32,
  projectLabelPoint,
  useCosmosProfile,
  useTrailQueue,
  type CosmosLabelItem,
  type CosmosPointsData,
  type LabelBridge,
  type LabelPoint,
  type TrailSpec,
  type V3,
} from '@/components/cosmos/cosmosKit';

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
  mode: CoreMode;
}

const STATUS_COLOR: Record<AgentEffectiveStatus, string> = {
  running: '#63b8ff',
  waiting_approval: '#ffc266',
  error: '#ff6274',
  idle: '#5f7896',
  disabled: '#38475c',
};

const STATUS_LABEL: Record<AgentEffectiveStatus, string> = {
  running: 'Working',
  waiting_approval: 'Awaiting approval',
  error: 'Error',
  idle: 'Idle',
  disabled: 'Disabled',
};

const PLANET_RADIUS = 1.0;
const ORBIT_TILT_X = 0.1;
const ORBIT_TILT_Z = 0.26;
const CX = Math.cos(ORBIT_TILT_X);
const SX = Math.sin(ORBIT_TILT_X);
const CZ = Math.cos(ORBIT_TILT_Z);
const SZ = Math.sin(ORBIT_TILT_Z);

/** Applies the shared planetary tilt so rings, orbits and streams share one plane. */
function tilt(x: number, y: number, z: number): V3 {
  const y1 = y * CX - z * SX;
  const z1 = y * SX + z * CX;
  const x2 = x * CZ - y1 * SZ;
  const y2 = x * SZ + y1 * CZ;
  return [x2, y2, z1];
}

function orbitRadius(index: number) {
  return 1.95 + (index % 2) * 0.44;
}

function orbitInclination(index: number) {
  return ((index % 3) - 1) * 0.24;
}

function orbitPoint(theta: number, r: number, inc: number): V3 {
  const x = Math.cos(theta) * r;
  const y = Math.sin(theta) * r * Math.sin(inc);
  const z = Math.sin(theta) * r * Math.cos(inc);
  return tilt(x, y, z);
}

// ---------------------------------------------------------------------------
// Procedural particle bodies
// ---------------------------------------------------------------------------

/** A planet of stardust: ridged fbm terrain, icy crests, cobalt seas. */
function buildPlanet(count: number, radius: number, seed: number): CosmosPointsData {
  const rand = mulberry32(seed);
  const pts: Parameters<typeof buildCosmosPoints>[0] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const x = Math.cos(theta) * rad;
    const z = Math.sin(theta) * rad;
    const warp = fbm3(x * 1.4 + seed, y * 1.4, z * 1.4, 3);
    const cont = fbm3(x * 2.4 + warp * 1.6 + 3.1, y * 2.4, z * 2.4 + warp * 1.6, 4);
    const ridge = 1 - Math.abs(cont * 2 - 1);
    const h = Math.max(0, Math.min(1, cont * 0.55 + ridge * 0.45));
    const crest = Math.pow(h, 1.45);
    const rr = radius * (1 + (h - 0.5) * 0.055);
    pts.push({
      p: [x * rr, y * rr, z * rr],
      n: [x, y, z],
      shade: Math.min(1, 0.05 + crest * 0.98),
      seed: rand(),
    });
  }
  return buildCosmosPoints(pts);
}

/** Equatorial dust ring with gaps and banding. */
function buildRing(count: number, rMin: number, rMax: number, seed: number): CosmosPointsData {
  const rand = mulberry32(seed);
  const pts: Parameters<typeof buildCosmosPoints>[0] = [];
  for (let i = 0; i < count; i++) {
    const u = Math.sqrt(rand());
    const r = rMin + u * (rMax - rMin);
    const a = rand() * Math.PI * 2;
    const band = fbm3(u * 13 + 1.7, 0.4, 0.2, 2);
    const gap = fbm3(u * 26 + 5.1, 0.7, 0.9, 2);
    const shade = Math.max(0.03, Math.min(0.92, (band - 0.3) * 1.7 + (gap - 0.5) * 0.5 + 0.32));
    const thick = (rand() - 0.5) * (0.012 + 0.022 * (1 - u));
    const [tx, ty, tz] = tilt(Math.cos(a) * r, thick, Math.sin(a) * r);
    pts.push({ p: [tx, ty, tz], n: [0, 1, 0], shade, seed: rand(), size: 0.92 });
  }
  return buildCosmosPoints(pts);
}

/** Small moon of stardust tinted with the agent's avatar colour. */
function buildMoon(count: number, radius: number, seed: number, tint: THREE.Color): CosmosPointsData {
  const rand = mulberry32(seed);
  const pts: Parameters<typeof buildCosmosPoints>[0] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i + seed * 0.001;
    const x = Math.cos(theta) * rad;
    const z = Math.sin(theta) * rad;
    const n = fbm3(x * 1.8 + seed, y * 1.8, z * 1.8, 3);
    const ridge = 1 - Math.abs(n * 2 - 1);
    const h = Math.max(0, Math.min(1, n * 0.55 + ridge * 0.45));
    const rr = radius * (1 + (h - 0.5) * 0.12);
    pts.push({
      p: [x * rr, y * rr, z * rr],
      n: [x, y, z],
      shade: Math.min(1, 0.12 + Math.pow(h, 1.4) * 0.9),
      seed: rand(),
      tint: [tint.r, tint.g, tint.b],
      tintAmt: 0.5,
    });
  }
  return buildCosmosPoints(pts);
}

// ---------------------------------------------------------------------------
// One orbiting agent moon + its orbit line
// ---------------------------------------------------------------------------

function OrbitLine({ radius, inc, opacity }: { radius: number; inc: number; opacity: number }) {
  const geometry = useMemo(() => {
    const segs = 128;
    const arr = new Float32Array((segs + 1) * 3);
    for (let i = 0; i <= segs; i++) {
      const p = orbitPoint((i / segs) * Math.PI * 2, radius, inc);
      arr[i * 3] = p[0];
      arr[i * 3 + 1] = p[1];
      arr[i * 3 + 2] = p[2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }, [radius, inc]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <line>
      <primitive object={geometry} attach="geometry" />
      <lineBasicMaterial color="#7fb8ff" transparent opacity={opacity} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
    </line>
  );
}

function AgentMoon({
  agent,
  index,
  selected,
  halted,
  pending,
  moonPositions,
  onSelect,
  high,
}: {
  agent: SpaceAgent;
  index: number;
  selected: boolean;
  halted: boolean;
  pending: React.MutableRefObject<TrailSpec[]>;
  moonPositions: React.MutableRefObject<THREE.Vector3[]>;
  onSelect: (id: string | null) => void;
  high: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const energyRef = useRef(0);
  const beaconRef = useRef<THREE.Mesh>(null);
  const beaconMat = useRef<THREE.MeshBasicMaterial>(null);
  const trailRef = useRef<V3 | null>(null);
  const trailAcc = useRef(0);
  const status = halted ? 'idle' : agent.effective_status;
  const statusColor = STATUS_COLOR[status];
  const radius = 0.19 + (index % 3) * 0.018;
  const orbitR = orbitRadius(index);
  const inc = orbitInclination(index);
  const omegaBase = 0.055;
  const theta = useRef(index * 2.399963 + 0.6);
  const acc = useRef(0.35 + (index % 5) * 0.17);

  const data = useMemo(() => {
    const tint = new THREE.Color(agent.avatar || '#63a6ff');
    return buildMoon(high ? 420 : 150, radius, 101 + (hashString(agent.id) % 997), tint);
  }, [agent.id, agent.avatar, high, radius]);

  useFrame((state, dt) => {
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    const t = state.clock.elapsedTime;
    const omega = status === 'running' ? 0.19 : status === 'waiting_approval' ? 0.05 : status === 'error' ? 0.03 : omegaBase;
    theta.current += dtc * omega;
    const p = orbitPoint(theta.current, orbitR, inc);
    if (group.current) {
      group.current.position.set(p[0], p[1], p[2]);
      const targetScale = selected ? 1.22 : status === 'disabled' ? 0.72 : 1;
      const s = THREE.MathUtils.lerp(group.current.scale.x, targetScale, Math.min(1, dtc * 7));
      group.current.scale.setScalar(s);
    }
    // Approval beacon: a pulsing amber light around a moon that waits for a decision.
    if (beaconRef.current && beaconMat.current) {
      const active = status === 'waiting_approval' || status === 'error' || status === 'running';
      beaconRef.current.visible = active;
      if (active) {
        const speed = status === 'waiting_approval' ? 4.6 : status === 'error' ? 3.4 : 2.2;
        const pulse = 0.5 + 0.5 * Math.sin(t * speed + index);
        beaconMat.current.color.set(statusColor);
        beaconMat.current.opacity = status === 'running' ? 0.16 + pulse * 0.14 : 0.3 + pulse * 0.4;
        beaconRef.current.scale.setScalar(1 + pulse * (status === 'waiting_approval' ? 0.9 : 0.45));
      }
    }
    // Running moons drag a short comet trail to show speed of real work.
    if (status === 'running' && !halted) {
      trailAcc.current += dtc;
      if (trailAcc.current >= 0.1 && pending.current.length < 22) {
        trailAcc.current = 0;
        const prev = trailRef.current;
        if (prev) {
          const mid: V3 = [(prev[0] + p[0]) / 2, (prev[1] + p[1]) / 2 + 0.04, (prev[2] + p[2]) / 2];
          pending.current.push({ a: prev, c: mid, b: [p[0], p[1], p[2]], color: '#8fd8ff', speed: 1.5, size: 0.72 });
        }
      }
      trailRef.current = [p[0], p[1], p[2]];
    } else {
      trailRef.current = null;
    }
    const pos = moonPositions.current[index];
    if (pos) pos.set(p[0], p[1], p[2]);
    else moonPositions.current[index] = new THREE.Vector3(p[0], p[1], p[2]);

    const energyGoal =
      status === 'running' ? 1.05 : status === 'waiting_approval' ? 0.62 : status === 'error' ? 0.9 : status === 'disabled' ? 0.02 : 0.12;
    const goal = energyGoal + (selected ? 0.55 : 0);
    energyRef.current = THREE.MathUtils.lerp(energyRef.current, goal, Math.min(1, dtc * 4));

    // Real work sends particle streams from the planet to the working moon.
    if (status === 'running' || status === 'waiting_approval' || status === 'error') {
      acc.current += dtc;
      const period = status === 'running' ? 0.5 : status === 'waiting_approval' ? 1.05 : 1.35;
      if (acc.current >= period && pending.current.length < 16) {
        acc.current = 0;
        const dir = normalize(p);
        const a: V3 = [dir[0] * PLANET_RADIUS * 1.03, dir[1] * PLANET_RADIUS * 1.03, dir[2] * PLANET_RADIUS * 1.03];
        const side = normalize([-dir[2], 0.9, dir[0]]);
        const c: V3 = [dir[0] * orbitR * 0.55 + side[0] * 0.42, dir[1] * orbitR * 0.55 + side[1] * 0.42, dir[2] * orbitR * 0.55 + side[2] * 0.42];
        pending.current.push({
          a,
          c,
          b: [p[0], p[1], p[2]],
          color: status === 'running' ? '#7fd0ff' : status === 'waiting_approval' ? '#ffc266' : '#ff6b7a',
          speed: status === 'running' ? 0.8 : 0.52,
          size: 1.05,
        });
      }
    }
  });

  const orbitOpacity = halted ? 0.06 : selected ? 0.5 : status === 'running' ? 0.3 : status === 'waiting_approval' ? 0.22 : 0.13;

  return (
    <>
      <OrbitLine radius={orbitR} inc={inc} opacity={orbitOpacity} />
      <group ref={group}>
        <CosmosPoints data={data} sizeK={2.35} breath={0.006} near={5.6} far={10.5} energyRef={energyRef} />
        {/* status beacon */}
        <mesh>
          <sphereGeometry args={[0.034, 12, 12]} />
          <meshBasicMaterial color={statusColor} toneMapped={false} />
        </mesh>
        {/* pulsing halo for running, approval and error states */}
        <mesh ref={beaconRef} visible={false}>
          <sphereGeometry args={[0.105, 16, 12]} />
          <meshBasicMaterial ref={beaconMat} color={statusColor} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </mesh>
        {/* invisible picking volume */}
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
          <sphereGeometry args={[0.34, 12, 10]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      </group>
    </>
  );
}

function normalize(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * Keeps the planet glow in step with the real agent state (running, waiting,
 * error, halt) so the scene only energises for real work.
 */
function ActivityDriver({
  agents,
  halted,
  energyRef,
  errorRef,
}: {
  agents: SpaceAgent[];
  halted: boolean;
  energyRef: React.MutableRefObject<number>;
  errorRef: React.MutableRefObject<number>;
}) {
  const counts = useRef({ running: 0, waiting: 0, error: 0 });
  counts.current = {
    running: agents.filter((a) => a.effective_status === 'running').length,
    waiting: agents.filter((a) => a.effective_status === 'waiting_approval').length,
    error: agents.filter((a) => a.effective_status === 'error').length,
  };
  useFrame((_, dt) => {
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    const c = counts.current;
    const goal = halted ? 0 : Math.min(1.35, 0.12 + c.running * 0.34 + c.waiting * 0.2 + c.error * 0.12);
    energyRef.current = THREE.MathUtils.lerp(energyRef.current, goal, Math.min(1, dtc * 2.4));
    const errGoal = halted ? 0.7 : c.error > 0 ? 0.55 : 0;
    errorRef.current = THREE.MathUtils.lerp(errorRef.current, errGoal, Math.min(1, dtc * 3));
  });
  return null;
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

function shortName(name: string) {
  const clean = name.trim();
  return clean.length > 17 ? `${clean.slice(0, 16)}…` : clean;
}

function MoonLabelProjection({
  bridge,
  agents,
  moonPositions,
}: {
  bridge: React.MutableRefObject<LabelBridge>;
  agents: SpaceAgent[];
  moonPositions: React.MutableRefObject<THREE.Vector3[]>;
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  return (
    <LabelProjector
      bridge={bridge}
      getPoints={() => {
        const out: LabelPoint[] = [];
        for (let i = 0; i < agents.length; i++) {
          const pos = moonPositions.current[i];
          if (!pos) continue;
          const l = Math.hypot(pos.x, pos.y, pos.z) || 1;
          const dx = pos.x / l;
          const dy = pos.y / l;
          const dz = pos.z / l;
          out.push(
            projectLabelPoint(camera, size, tmp, agents[i].id, [pos.x, pos.y, pos.z], [pos.x + dx * 0.42, pos.y + dy * 0.42, pos.z + dz * 0.42])
          );
        }
        return out;
      }}
    />
  );
}

function SceneContent({ agents, selectedId, onSelect, halted, mode, bridge }: Props & { bridge: React.MutableRefObject<LabelBridge> }) {
  const profile = useCosmosProfile();
  const high = profile.high;
  const energyRef = useRef(0.15);
  const errorRef = useRef(0);
  const pending = useTrailQueue();
  const moonPositions = useRef<THREE.Vector3[]>([]);
  const spinRef = useRef(0.045);
  const ringRef = useRef<THREE.Group>(null);
  const focusRef = useRef<THREE.Vector3 | null>(null);

  const planet = useMemo(() => buildPlanet(high ? 52000 : 18000, PLANET_RADIUS, 771), [high]);
  const ring = useMemo(() => buildRing(high ? 9500 : 3600, 1.42, 2.32, 419), [high]);
  const meta = CORE_MODES[mode];

  useFrame((_, dt) => {
    if (ringRef.current) ringRef.current.rotation.y += Math.min(0.05, dt) * 0.03;
    // Camera follows the selected agent's moving moon.
    const idx = selectedId ? agents.findIndex((a) => a.id === selectedId) : -1;
    focusRef.current = idx >= 0 ? moonPositions.current[idx] ?? null : null;
  });

  return (
    <>
      <color attach="background" args={['#01030a']} />
      <CosmosAtmosphere />
      <CosmosOrbit
        minDistance={3.6}
        maxDistance={10}
        minPolarAngle={Math.PI * 0.16}
        maxPolarAngle={Math.PI * 0.8}
        autoRotate={!selectedId}
        autoRotateSpeed={0.2}
        rotateSpeed={0.45}
        target={[0, 0, 0]}
        focusRef={focusRef}
        focusDistance={2.9}
      />
      <ActivityDriver agents={agents} halted={halted} energyRef={energyRef} errorRef={errorRef} />
      <MoonLabelProjection bridge={bridge} agents={agents} moonPositions={moonPositions} />

      {/* The luminous planet: the business at the centre of the agent system */}
      <group rotation={[ORBIT_TILT_X, 0, ORBIT_TILT_Z]}>
        <CosmosPoints data={planet} sizeK={2.15} breath={0.0035} near={5.8} far={10.5} energyRef={energyRef} errorRef={errorRef} spinRef={spinRef} />
      </group>
      <CosmosRim radius={PLANET_RADIUS} scale={1.13} color={meta.color === '#ff6274' ? '#7fa8ff' : '#5fa8ff'} power={3.4} intensity={0.62} energyRef={energyRef} />

      {/* Equatorial dust ring */}
      <group ref={ringRef}>
        <CosmosPoints data={ring} sizeK={1.7} breath={0.002} near={6.0} far={11} energyRef={energyRef} errorRef={errorRef} />
      </group>

      {/* One orbiting particle moon per real agent */}
      {agents.map((a, i) => (
        <AgentMoon
          key={a.id}
          agent={a}
          index={i}
          selected={selectedId === a.id}
          halted={halted}
          pending={pending}
          moonPositions={moonPositions}
          onSelect={onSelect}
          high={high}
        />
      ))}

      <CosmosStreams pending={pending} maxStreams={30} trailParticles={14} depthTest={false} />
      <CosmosDust count={high ? 190 : 80} radius={5.2} height={3.6} y={0} colorA="#1f5ae0" colorB="#a8dcff" size={1} seed={301} opacity={0.62} near={5.6} far={10.5} />
      <CosmosBloom high={high} />
    </>
  );
}

/** AI Activity Space — the real agent ecosystem orbiting the central Business Brain planet. */
export default function AgentSpaceScene(props: Props) {
  const profile = useCosmosProfile();
  const bridge = useRef<LabelBridge>({ onFrame: null });
  const halted = props.halted;
  const items: CosmosLabelItem[] = useMemo(
    () =>
      props.agents.map((a) => ({
        key: a.id,
        accent: halted ? '#879cb6' : STATUS_COLOR[a.effective_status],
        title: shortName(a.name),
        sub: halted ? 'Halted' : STATUS_LABEL[a.effective_status],
        selected: props.selectedId === a.id,
        onSelect: () => props.onSelect(props.selectedId === a.id ? null : a.id),
      })),
    [props.agents, props.selectedId, props.onSelect, halted]
  );
  return (
    <div className="relative h-full w-full bg-[#01030a]">
      <Canvas
        camera={{ position: [3.0, 2.3, 5.4], fov: 34, near: 0.05, far: 80 }}
        dpr={profile.dpr}
        gl={{ antialias: false, preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
        style={{ touchAction: 'none' }}
        onPointerMissed={() => props.onSelect(null)}
        aria-label="Interactive 3D agent system: a particle planet orbited by a moon for each real agent. Drag to orbit, scroll to zoom, click a moon or label to inspect the agent."
      >
        <SceneContent {...props} bridge={bridge} />
      </Canvas>
      <CosmosLabels bridge={bridge} items={items} compact={false} top={62} bottom={36} side={86} />
    </div>
  );
}
