'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  buildCosmosPoints,
  CosmosAtmosphere,
  CosmosBloom,
  CosmosDust,
  CosmosLabels,
  CosmosOrbit,
  CosmosPoints,
  CosmosRim,
  CosmosStars,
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
  type CosmosStar,
  type LabelBridge,
  type LabelPoint,
  type TrailSpec,
  type V3,
} from '@/components/cosmos/cosmosKit';

export interface KnowledgeSceneDoc {
  id: string;
  name: string;
  folder?: string | null;
  status?: string;
  project_name?: string | null;
}

interface Props {
  docs: KnowledgeSceneDoc[];
  hoveredId: string | null;
  onHover: (doc: KnowledgeSceneDoc | null) => void;
  onOpen: (id: string) => void;
  reducedMotion: boolean;
}

const STATUS_COLOR: Record<string, string> = {
  ready: '#5be8c2',
  processing: '#6fb8ff',
  failed: '#ff6f80',
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ---------------------------------------------------------------------------
// Ringed archive planet: banded gas-giant particle body + dust ring
// ---------------------------------------------------------------------------

const TILT_X = 0.12;
const TILT_Z = 0.22;
const CX = Math.cos(TILT_X);
const SX = Math.sin(TILT_X);
const CZ = Math.cos(TILT_Z);
const SZ = Math.sin(TILT_Z);

function tilt(x: number, y: number, z: number): V3 {
  const y1 = y * CX - z * SX;
  const z1 = y * SX + z * CX;
  const x2 = x * CZ - y1 * SZ;
  const y2 = x * SZ + y1 * CZ;
  return [x2, y2, z1];
}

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
    const lat = Math.asin(Math.max(-1, Math.min(1, y)));
    const warp = fbm3(x * 1.35 + 2.2, y * 1.35, z * 1.35, 3);
    const bands = 0.5 + 0.5 * Math.sin(lat * 10.5 + warp * 4.4 + Math.sin(theta * 2.0) * 0.35);
    const storm = fbm3(x * 3.0 + warp * 1.4 + 1.3, y * 6.0, z * 3.0 + warp * 1.4, 4);
    const shade = clamp01(0.06 + Math.pow(bands, 1.35) * 0.58 + (storm - 0.5) * 0.5);
    const rr = radius * (1 + (shade - 0.5) * 0.035);
    pts.push({ p: [x * rr, y * rr, z * rr], n: [x, y, z], shade, seed: rand() });
  }
  return buildCosmosPoints(pts);
}

function buildRing(count: number, rMin: number, rMax: number, seed: number): CosmosPointsData {
  const rand = mulberry32(seed);
  const pts: Parameters<typeof buildCosmosPoints>[0] = [];
  for (let i = 0; i < count; i++) {
    const u = Math.sqrt(rand());
    const r = rMin + u * (rMax - rMin);
    const a = rand() * Math.PI * 2;
    const band = fbm3(u * 13 + 3.1, 0.3, 0.5, 2);
    const gap = fbm3(u * 27 + 6.7, 0.8, 0.4, 2);
    const shade = Math.max(0.03, Math.min(0.92, (band - 0.3) * 1.65 + (gap - 0.5) * 0.55 + 0.34));
    const thick = (rand() - 0.5) * (0.012 + 0.02 * (1 - u));
    const [tx, ty, tz] = tilt(Math.cos(a) * r, thick, Math.sin(a) * r);
    pts.push({ p: [tx, ty, tz], n: [0, 1, 0], shade, seed: rand(), size: 0.92 });
  }
  return buildCosmosPoints(pts);
}

// ---------------------------------------------------------------------------
// Real documents as star beacons on the archive orbits
// ---------------------------------------------------------------------------

interface DocNode {
  doc: KnowledgeSceneDoc;
  pos: V3;
  color: string;
  status: string;
  folder: string;
}

function buildDocNodes(docs: KnowledgeSceneDoc[]): { nodes: DocNode[]; folders: string[] } {
  const shown = docs.slice(0, 48);
  const folders = Array.from(new Set(shown.map((d) => d.folder || 'General'))).sort();
  const nodes: DocNode[] = shown.map((doc) => {
    const folder = doc.folder || 'General';
    const fIdx = folders.indexOf(folder);
    const inFolder = shown.filter((d) => (d.folder || 'General') === folder);
    const localIdx = inFolder.findIndex((d) => d.id === doc.id);
    const base = (fIdx / Math.max(1, folders.length)) * Math.PI * 2 - Math.PI / 2;
    const spread = inFolder.length > 1 ? 0.52 : 0;
    const offset = inFolder.length > 1 ? (localIdx / (inFolder.length - 1) - 0.5) * spread : 0;
    const angle = base + offset + ((hash(doc.id) % 100) / 100 - 0.5) * 0.07;
    const layer = fIdx % 2 === 0 ? 0 : 0.58;
    const jitter = ((hash(doc.name + doc.id) >>> 4) % 100) / 100;
    const radius = 2.1 + layer + jitter * 0.34 + (inFolder.length > 10 ? 0.16 : 0);
    const y = 0.08 + Math.sin(angle * 1.5 + fIdx * 0.9) * 0.34 + (jitter - 0.5) * 0.26;
    const status = doc.status || 'ready';
    return {
      doc,
      pos: [Math.cos(angle) * radius, y, Math.sin(angle) * radius],
      color: STATUS_COLOR[status] ?? '#9fb1c7',
      status,
      folder,
    };
  });
  return { nodes, folders };
}

function DocBeacon({
  node,
  hovered,
  onHover,
  onOpen,
}: {
  node: DocNode;
  hovered: boolean;
  onHover: (doc: KnowledgeSceneDoc | null) => void;
  onOpen: (id: string) => void;
}) {
  const [x, y, z] = node.pos;
  const arc = useMemo(() => {
    const a = new THREE.Vector3(0, 0.05, 0);
    const b = new THREE.Vector3(x, y, z);
    const c = a.clone().lerp(b, 0.5);
    c.y += 0.26 + a.distanceTo(b) * 0.04;
    // Slight outward bend so the route bows around the planet's limb.
    c.x *= 1.18;
    c.z *= 1.18;
    const pts = new THREE.BufferGeometry();
    const segs = 20;
    const arr = new Float32Array((segs + 1) * 3);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const u = 1 - t;
      arr[i * 3] = u * u * a.x + 2 * u * t * c.x + t * t * b.x;
      arr[i * 3 + 1] = u * u * a.y + 2 * u * t * c.y + t * t * b.y;
      arr[i * 3 + 2] = u * u * a.z + 2 * u * t * c.z + t * t * b.z;
    }
    pts.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return pts;
  }, [x, y, z]);
  useEffect(() => () => arc.dispose(), [arc]);

  useEffect(
    () => () => {
      if (typeof document !== 'undefined') document.body.style.cursor = '';
    },
    []
  );

  const color = useMemo(() => new THREE.Color(node.color).lerp(new THREE.Color('#bfe6ff'), 0.55), [node.color]);

  return (
    <group>
      <line>
        <primitive object={arc} attach="geometry" />
        <lineBasicMaterial
          color={color}
          transparent
          opacity={hovered ? 0.5 : node.status === 'processing' ? 0.3 : 0.14}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </line>
      {/* invisible picking volume */}
      <mesh
        position={node.pos}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(node.doc.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(node.doc);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = '';
        }}
      >
        <sphereGeometry args={[0.34, 12, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}

function DocLabelProjection({
  bridge,
  nodes,
  hoveredId,
}: {
  bridge: React.MutableRefObject<LabelBridge>;
  nodes: DocNode[];
  hoveredId: string | null;
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  return (
    <LabelProjector
      bridge={bridge}
      getPoints={() => {
        const out: LabelPoint[] = [];
        for (const n of nodes) {
          if (n.doc.id !== hoveredId) continue;
          const [x, y, z] = n.pos;
          out.push(projectLabelPoint(camera, size, tmp, n.doc.id, n.pos, [x * 1.2, y + 0.26, z * 1.2]));
        }
        return out;
      }}
    />
  );
}

/** Drives planet glow from real document state, and streams for docs being indexed. */
function ArchiveDriver({
  nodes,
  hoveredId,
  energyRef,
  pending,
}: {
  nodes: DocNode[];
  hoveredId: string | null;
  energyRef: React.MutableRefObject<number>;
  pending: React.MutableRefObject<TrailSpec[]>;
}) {
  const acc = useRef(0.4);
  const cursor = useRef(0);
  const hoverRef = useRef<string | null>(hoveredId);
  const lastHover = useRef<string | null>(hoveredId);
  hoverRef.current = hoveredId;

  useFrame((_, dt) => {
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    let processing = 0;
    for (const n of nodes) if (n.status === 'processing') processing++;
    const hovered = nodes.find((n) => n.doc.id === hoverRef.current) ?? null;
    const goal = hovered ? 0.85 : processing > 0 ? 0.5 : 0.12;
    energyRef.current = THREE.MathUtils.lerp(energyRef.current, goal, Math.min(1, dtc * 3));

    const spawn = (n: DocNode, color: string, speed: number) => {
      if (pending.current.length > 14) return;
      const [x, y, z] = n.pos;
      const l = Math.hypot(x, z) || 1;
      const a: V3 = [(x / l) * 0.62, 0.12, (z / l) * 0.62];
      const c: V3 = [(x / l) * (l * 0.62 + 0.55), y + 0.46, (z / l) * (l * 0.62 + 0.55)];
      pending.current.push({ a, c, b: [x, y, z], color, speed, size: 1.05 });
    };

    // A real hovered document gets one arrival stream.
    if (hoverRef.current && hoverRef.current !== lastHover.current) {
      lastHover.current = hoverRef.current;
      if (hovered) spawn(hovered, hovered.color, 0.72);
    } else if (!hoverRef.current) {
      lastHover.current = null;
    }

    // Documents being indexed stream real processing pulses from the archive.
    if (processing > 0) {
      acc.current += dtc;
      if (acc.current >= 0.32) {
        acc.current = 0;
        for (let k = 0; k < nodes.length; k++) {
          const idx = (cursor.current + k) % nodes.length;
          if (nodes[idx].status === 'processing') {
            cursor.current = (idx + 1) % nodes.length;
            spawn(nodes[idx], nodes[idx].color, 0.62);
            break;
          }
        }
      }
    }
  });

  return null;
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

function compactName(name: string) {
  const clean = name.trim();
  return clean.length > 20 ? `${clean.slice(0, 19)}…` : clean;
}

function SceneContent({ docs, hoveredId, onHover, onOpen, reducedMotion, bridge }: Props & { bridge: React.MutableRefObject<LabelBridge> }) {
  const profile = useCosmosProfile();
  const high = profile.high;
  const { nodes } = useMemo(() => buildDocNodes(docs), [docs]);
  const hovered = hoveredId ?? null;

  const planet = useMemo(() => buildPlanet(high ? 46000 : 16000, 0.92, 557), [high]);
  const ring = useMemo(() => buildRing(high ? 13000 : 5000, 1.38, 2.26, 883), [high]);
  const energyRef = useRef(0.12);
  const spinRef = useRef(0.032);
  const ringRef = useRef<THREE.Group>(null);
  const pending = useTrailQueue();
  const glowRef = useRef<Record<string, number> | null>({});

  const stars: CosmosStar[] = useMemo(
    () =>
      nodes.map((n) => ({
        key: n.doc.id,
        pos: n.pos,
        color: n.color,
        glow: n.status === 'processing' ? 0.72 : n.status === 'failed' ? 0.6 : 0.36,
        size: 1,
      })),
    [nodes]
  );

  // Extra brightness on the hovered star (all other real status glow comes from data).
  glowRef.current = {};
  for (const n of nodes) {
    if (n.doc.id === hovered) glowRef.current[n.doc.id] = 1.5;
    else if (n.status === 'processing') glowRef.current[n.doc.id] = 0.3;
    else if (n.status === 'failed') glowRef.current[n.doc.id] = 0.2;
  }

  useFrame((_, dt) => {
    if (ringRef.current) ringRef.current.rotation.y += Math.min(0.05, dt) * 0.024;
  });

  const hoveredNode = nodes.find((n) => n.doc.id === hovered) ?? null;
  const focusPos = hoveredNode ? hoveredNode.pos : null;
  const items: CosmosLabelItem[] = hoveredNode
    ? [
        {
          key: hoveredNode.doc.id,
          accent: hoveredNode.color,
          title: compactName(hoveredNode.doc.name),
          sub: `${hoveredNode.folder} · ${hoveredNode.status}`.slice(0, 28),
          selected: true,
          onSelect: () => onOpen(hoveredNode.doc.id),
        },
      ]
    : [];

  return (
    <>
      <color attach="background" args={['#01030a']} />
      <CosmosAtmosphere tint={[0.008, 0.04, 0.12]} />
      <CosmosOrbit
        minDistance={3.0}
        maxDistance={9.5}
        minPolarAngle={Math.PI * 0.16}
        maxPolarAngle={Math.PI * 0.8}
        autoRotate={!reducedMotion && !hovered}
        autoRotateSpeed={0.2}
        rotateSpeed={0.45}
        target={[0, 0.02, 0]}
        focus={focusPos}
        focusDistance={2.6}
      />
      <ArchiveDriver nodes={nodes} hoveredId={hovered} energyRef={energyRef} pending={pending} />
      <DocLabelProjection bridge={bridge} nodes={nodes} hoveredId={hovered} />

      {/* The archive planet: banded gas giant of stardust */}
      <group rotation={[TILT_X, 0, TILT_Z]}>
        <CosmosPoints data={planet} sizeK={2.05} breath={0.003} near={5.6} far={10.4} energyRef={energyRef} spinRef={spinRef} />
      </group>
      <CosmosRim radius={0.92} scale={1.14} color="#5ea9ff" power={3.4} intensity={0.6} energyRef={energyRef} />

      {/* Dust ring of indexed material */}
      <group ref={ringRef}>
        <CosmosPoints data={ring} sizeK={1.7} breath={0.002} near={6.0} far={11} energyRef={energyRef} />
      </group>

      {/* Real documents as star beacons with routes from the archive */}
      <CosmosStars stars={stars} glowRef={glowRef} size={1.25} />
      {nodes.map((n) => (
        <DocBeacon key={n.doc.id} node={n} hovered={hovered === n.doc.id} onHover={onHover} onOpen={onOpen} />
      ))}

      <CosmosStreams pending={pending} maxStreams={20} trailParticles={14} depthTest={false} />
      <CosmosDust count={high ? 180 : 75} radius={5.0} height={3.4} y={0} colorA="#1f5ae0" colorB="#a8dcff" size={1} seed={911} opacity={0.6} near={5.6} far={10.4} />
      <CosmosBloom high={high} />
    </>
  );
}

export default function KnowledgeScene(props: Props) {
  const profile = useCosmosProfile();
  const bridge = useRef<LabelBridge>({ onFrame: null });
  const { docs, hoveredId } = props;
  const hoveredNode = useMemo(() => {
    if (!hoveredId) return null;
    const doc = docs.find((d) => d.id === hoveredId);
    if (!doc) return null;
    return doc;
  }, [docs, hoveredId]);
  const items: CosmosLabelItem[] = useMemo(() => {
    if (!hoveredNode) return [];
    const status = hoveredNode.status || 'ready';
    const clean = hoveredNode.name.trim();
    return [
      {
        key: hoveredNode.id,
        accent: STATUS_COLOR[status] ?? '#9fb1c7',
        title: clean.length > 20 ? `${clean.slice(0, 19)}…` : clean,
        sub: `${hoveredNode.folder || 'General'} · ${status}`.slice(0, 28),
        selected: true,
        onSelect: () => props.onOpen(hoveredNode.id),
      },
    ];
  }, [hoveredNode, props]);
  return (
    <div className="relative h-full w-full bg-[#01030a]">
      <Canvas
        camera={{ position: [1.8, 1.85, 6.0], fov: 32, near: 0.05, far: 80 }}
        dpr={profile.dpr}
        gl={{ antialias: false, preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
        style={{ touchAction: 'pan-y' }}
        aria-label="Interactive 3D archive planet: a ringed particle world where each real document is a star. Drag to orbit, scroll to zoom, click a star to open the document."
        onPointerMissed={() => props.onHover(null)}
      >
        <SceneContent {...props} bridge={bridge} />
      </Canvas>
      <CosmosLabels bridge={bridge} items={items} compact={false} top={26} bottom={34} side={96} />
    </div>
  );
}
