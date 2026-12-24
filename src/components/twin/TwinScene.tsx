'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TwinLink, TwinNode, TwinNodeType } from '@/server/twin';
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
  mulberry32,
  normalize3,
  projectLabelPoint,
  useCosmosProfile,
  useTrailQueue,
  type CosmosLabelItem,
  type CosmosPointsData,
  type CosmosStar,
  type LabelBridge,
  type TrailSpec,
  type V3,
} from '@/components/cosmos/cosmosKit';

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

const TYPE_LABELS: Record<TwinNodeType, string> = {
  launch: 'Launch',
  idea: 'Ideas',
  project: 'Projects',
  task: 'Tasks',
  document: 'Documents',
  memory: 'Memories',
  agent: 'Agents',
  opportunity: 'Opportunities',
  simulation: 'Simulations',
  decision: 'Decisions',
  compliance: 'Compliance',
};

const TYPE_ORDER: TwinNodeType[] = ['launch', 'idea', 'project', 'task', 'decision', 'compliance', 'document', 'memory', 'agent', 'simulation', 'opportunity'];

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

const CORE_CENTER: V3 = [0, 0.45, 0];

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

function arcControl(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 {
  const c = a.clone().lerp(b, 0.5);
  c.multiplyScalar(0.88);
  c.y += 0.24 + a.distanceTo(b) * 0.025;
  return c;
}

// ---------------------------------------------------------------------------
// Procedural particle form: nebula clouds per real node type + a bright core
// ---------------------------------------------------------------------------

interface TwinForm {
  clouds: CosmosPointsData;
  core: CosmosPointsData;
}

const formCache = new WeakMap<Map<string, THREE.Vector3>, { high?: TwinForm; low?: TwinForm }>();

function buildTwinForm(nodes: TwinNode[], positions: Map<string, THREE.Vector3>, high: boolean): TwinForm {
  const cache = formCache.get(positions) ?? {};
  const cached = high ? cache.high : cache.low;
  if (cached) return cached;

  const groups = new Map<TwinNodeType, TwinNode[]>();
  for (const n of nodes) {
    if (!groups.has(n.type)) groups.set(n.type, []);
    groups.get(n.type)!.push(n);
  }
  const types = TYPE_ORDER.filter((t) => groups.has(t));
  const maxCount = Math.max(1, ...types.map((t) => groups.get(t)!.length));

  const totalCloud = high ? 44000 : 16500;
  const totalCore = high ? 6000 : 2400;

  const pts: Parameters<typeof buildCosmosPoints>[0] = [];
  let weightSum = 0;
  const weights = types.map((t) => {
    const w = 0.65 + 0.7 * (groups.get(t)!.length / maxCount);
    weightSum += w;
    return w;
  });

  types.forEach((type, ti) => {
    const center = CLUSTER_CENTERS[type];
    const count = Math.max(260, Math.floor((totalCloud * weights[ti]) / weightSum));
    const list = groups.get(type)!.length;
    const R = Math.min(2.15, 1.35 + Math.sqrt(list) * 0.11);
    const rand = mulberry32(9001 + ti * 977);
    const root = new THREE.Color(TWIN_TYPE_COLORS[type]);
    const off = (hashString(type) % 1000) / 97;
    for (let i = 0; i < count; i++) {
      // Flattened gaussian-ish cloud around the real cluster centre.
      const u = rand() * 2 - 1;
      const phi = rand() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const dir: V3 = [s * Math.cos(phi), u * 0.7, s * Math.sin(phi)];
      const rr = Math.pow(rand(), 1.75);
      const dist = rr * R;
      const p: V3 = [center[0] + dir[0] * dist, center[1] + dir[1] * dist, center[2] + dir[2] * dist];
      const nrm = normalize3([dir[0], dir[1] * 1.35 + 0.12, dir[2]]);
      const nz = fbm3(p[0] * 1.25 + off, p[1] * 1.25, p[2] * 1.25, 3);
      const shade = Math.min(1, Math.max(0, 0.1 + (1 - rr) * 0.62 + (nz - 0.5) * 0.72));
      pts.push({
        p,
        n: nrm,
        shade,
        seed: rand(),
        size: 0.82 + rand() * 0.62,
        glow: (1 - rr) * (1 - rr) * 0.95,
        tint: [root.r, root.g, root.b],
        tintAmt: Math.min(0.42, 0.16 + shade * 0.26),
      });
    }
  });

  // Bright core: the business itself as one luminous body of particles.
  const coreRand = mulberry32(4242);
  const corePts: Parameters<typeof buildCosmosPoints>[0] = [];
  for (let i = 0; i < totalCore; i++) {
    const u = coreRand() * 2 - 1;
    const phi = coreRand() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const d: V3 = [s * Math.cos(phi), u, s * Math.sin(phi)];
    const nz = fbm3(d[0] * 2.4 + 3.1, d[1] * 2.4, d[2] * 2.4, 4);
    const ridge = 1 - Math.abs(nz * 2 - 1);
    const r = 0.56 * (0.93 + coreRand() * 0.09 + ridge * 0.06);
    corePts.push({
      p: [CORE_CENTER[0] + d[0] * r, CORE_CENTER[1] + d[1] * r, CORE_CENTER[2] + d[2] * r],
      n: d,
      shade: Math.min(1, Math.max(0, ridge * 0.98)),
      seed: coreRand(),
      size: 0.95 + coreRand() * 0.5,
      glow: ridge * 0.35,
    });
  }

  const form: TwinForm = { clouds: buildCosmosPoints(pts), core: buildCosmosPoints(corePts) };
  if (high) cache.high = form;
  else cache.low = form;
  formCache.set(positions, cache);
  return form;
}

// ---------------------------------------------------------------------------
// Scene parts
// ---------------------------------------------------------------------------

/** Real links as faint additive curves; links touching the focused node get a brighter pass. */
function LinkCurves({
  links,
  positions,
  nodesById,
  focusId,
}: {
  links: TwinLink[];
  positions: Map<string, THREE.Vector3>;
  nodesById: Map<string, TwinNode>;
  focusId: string | null;
}) {
  const { baseGeo, activeGeo, baseCount, activeCount } = useMemo(() => {
    const segs = 10;
    const ice = new THREE.Color(0.62, 0.82, 1.0);
    const make = (active: boolean) => {
      const pos: number[] = [];
      const col: number[] = [];
      const ca = new THREE.Color();
      const cb = new THREE.Color();
      let count = 0;
      for (const l of links) {
        const touches = !!focusId && (l.source === focusId || l.target === focusId);
        if (active ? !touches : touches) continue;
        const a = positions.get(l.source);
        const b = positions.get(l.target);
        if (!a || !b) continue;
        const c = arcControl(a, b);
        const na = nodesById.get(l.source);
        const nb = nodesById.get(l.target);
        ca.set(TWIN_TYPE_COLORS[(na?.type ?? 'task') as TwinNodeType] ?? '#63a6ff').lerp(ice, 0.42);
        cb.set(TWIN_TYPE_COLORS[(nb?.type ?? 'task') as TwinNodeType] ?? '#63a6ff').lerp(ice, 0.42);
        const dim = active ? 1 : 0.6;
        let prev: THREE.Vector3 | null = null;
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const u = 1 - t;
          const p = new THREE.Vector3().addScaledVector(a, u * u).addScaledVector(c, 2 * u * t).addScaledVector(b, t * t);
          if (prev) {
            pos.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
            const fade = active ? 0.7 + t * 0.5 : 0.75;
            col.push(ca.r * dim * fade, ca.g * dim * fade, ca.b * dim * fade, cb.r * dim * fade, cb.g * dim * fade, cb.b * dim * fade);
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
  }, [links, positions, nodesById, focusId]);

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
        <lineSegments geometry={baseGeo} frustumCulled={false} renderOrder={1}>
          <lineBasicMaterial vertexColors transparent opacity={0.2} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </lineSegments>
      ) : null}
      {activeCount > 0 ? (
        <lineSegments geometry={activeGeo} frustumCulled={false} renderOrder={2}>
          <lineBasicMaterial vertexColors transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </lineSegments>
      ) : null}
    </>
  );
}

/** Sends particle streams along real links that touch the selected or hovered node. */
function LinkStreamDriver({
  links,
  positions,
  nodesById,
  focusId,
  pending,
}: {
  links: TwinLink[];
  positions: Map<string, THREE.Vector3>;
  nodesById: Map<string, TwinNode>;
  focusId: string | null;
  pending: React.MutableRefObject<TrailSpec[]>;
}) {
  const touching = useMemo(() => {
    if (!focusId) return [];
    const out: { source: string; target: string; color: string }[] = [];
    for (const l of links) {
      if (l.source !== focusId && l.target !== focusId) continue;
      const a = positions.get(l.source);
      const b = positions.get(l.target);
      if (!a || !b) continue;
      const na = nodesById.get(l.source);
      const nb = nodesById.get(l.target);
      const base = new THREE.Color(TWIN_TYPE_COLORS[(na?.type ?? 'task') as TwinNodeType] ?? '#63a6ff');
      const other = new THREE.Color(TWIN_TYPE_COLORS[(nb?.type ?? 'task') as TwinNodeType] ?? '#63a6ff');
      base.lerp(other, 0.4).lerp(new THREE.Color(0.5, 0.82, 1.0), 0.3);
      out.push({ source: l.source, target: l.target, color: `#${base.getHexString()}` });
      if (out.length >= 10) break;
    }
    return out;
  }, [links, positions, nodesById, focusId]);

  const acc = useRef(0);
  const cursor = useRef(0);

  useFrame((_, dt) => {
    if (touching.length === 0) {
      acc.current = 0;
      return;
    }
    acc.current += Math.min(0.05, dt);
    if (acc.current < 0.3) return;
    acc.current = 0;
    for (let j = 0; j < 2; j++) {
      const l = touching[cursor.current % touching.length];
      cursor.current++;
      const a = positions.get(l.source);
      const b = positions.get(l.target);
      if (!a || !b) continue;
      const c = arcControl(a, b);
      pending.current.push({
        a: [a.x, a.y, a.z],
        c: [c.x, c.y, c.z],
        b: [b.x, b.y, b.z],
        color: l.color,
        speed: 0.7,
        size: 1.05,
      });
    }
    if (pending.current.length > 24) pending.current.splice(0, pending.current.length - 24);
  });

  return null;
}

/** Smoothly raises the whole star-map's glow while a real node is focused. */
function EnergyDriver({ energyRef, target }: { energyRef: React.MutableRefObject<number>; target: number }) {
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-Math.min(0.05, dt) * 2.4);
    energyRef.current += (target - energyRef.current) * k;
  });
  return null;
}

interface AnchorSpec {
  key: string;
  anchor: V3;
  labelAt: V3;
}

function SceneContent({
  nodes,
  links,
  selectedId,
  hoveredId,
  setHoveredId,
  onSelect,
  animate,
  high,
  positions,
  nodesById,
  anchors,
  bridge,
  ghosts,
}: {
  nodes: TwinNode[];
  links: TwinLink[];
  selectedId: string | null;
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
  onSelect: (id: string | null) => void;
  animate: boolean;
  high: boolean;
  positions: Map<string, THREE.Vector3>;
  nodesById: Map<string, TwinNode>;
  anchors: AnchorSpec[];
  bridge: React.MutableRefObject<LabelBridge>;
  ghosts: CosmosStar[];
}) {
  const form = useMemo(() => buildTwinForm(nodes, positions, high), [nodes, positions, high]);
  const energy = useRef(0);
  const energyRef = energy;
  const pending = useTrailQueue();
  const tmp = useMemo(() => new THREE.Vector3(), []);

  const focusId = selectedId ?? hoveredId;
  const energyTarget = 0.04 + (selectedId ? 0.55 : hoveredId ? 0.28 : 0);

  const stars = useMemo<CosmosStar[]>(() => {
    const out: CosmosStar[] = [];
    for (const n of nodes) {
      const p = positions.get(n.id);
      if (!p) continue;
      out.push({
        key: n.id,
        pos: [p.x, p.y, p.z],
        color: TWIN_TYPE_COLORS[n.type] ?? '#93c2ff',
        glow: 0.24 + Math.min(0.42, (n.size ?? 1) * 0.055),
        size: 0.9 + Math.min(1.1, (n.size ?? 1) * 0.11),
      });
    }
    return out;
  }, [nodes, positions]);

  const glowRef = useRef<Record<string, number> | null>(null);
  glowRef.current = useMemo(() => {
    const m: Record<string, number> = {};
    for (const n of nodes) {
      if (n.id === selectedId) m[n.id] = 1.0;
      else if (n.id === hoveredId) m[n.id] = 0.62;
    }
    return m;
  }, [nodes, selectedId, hoveredId]);

  // Clear hover when the pointer leaves the canvas via a selection change.
  useEffect(() => {
    if (!hoveredId) return;
    return () => setHoveredId(null);
  }, [hoveredId, setHoveredId]);

  useFrame(({ camera, size }) => {
    const cb = bridge.current.onFrame;
    if (!cb) return;
    cb(anchors.map((a) => projectLabelPoint(camera, size, tmp, a.key, a.anchor, a.labelAt)));
  });

  const selectedPos = selectedId ? positions.get(selectedId) : undefined;
  const focusPos = selectedPos ? ([selectedPos.x, selectedPos.y, selectedPos.z] as [number, number, number]) : null;

  return (
    <>
      <color attach="background" args={['#01030a']} />
      <CosmosAtmosphere tint={[0.012, 0.036, 0.14]} />
      <EnergyDriver energyRef={energyRef} target={energyTarget} />
      <CosmosOrbit
        target={[0, 0.45, 0]}
        minDistance={5}
        maxDistance={22}
        minPolarAngle={Math.PI * 0.16}
        maxPolarAngle={Math.PI * 0.84}
        autoRotate={animate && !selectedId}
        autoRotateSpeed={0.24}
        rotateSpeed={0.42}
        zoomSpeed={0.7}
        paused={!animate}
        focus={focusPos}
        focusDistance={3.8}
      />

      {/* Nebula clouds: one per real node type, tinted with the type hue. */}
      <CosmosPoints data={form.clouds} sizeK={3.6} near={9.5} far={15.5} energyRef={energyRef} breath={0.004} />
      {/* Central particle core: the business itself. */}
      <CosmosPoints data={form.core} sizeK={4.2} near={9.5} far={15.5} energyRef={energyRef} spinRef={{ current: animate ? 0.075 : 0 }} />
      <CosmosRim radius={0.56} scale={1.18} color="#6fb0ff" intensity={0.7} energyRef={energyRef} />
      <CosmosRim radius={0.56} scale={2.1} color="#3a7dff" intensity={0.2} power={2.4} energyRef={energyRef} />

      <CosmosDust count={high ? 260 : 130} radius={7.6} height={5.4} y={0.45} colorA="#1f5fd6" colorB="#a8dcff" size={2.6} seed={451} opacity={0.85} near={9.5} far={15.5} />

      <LinkCurves links={links} positions={positions} nodesById={nodesById} focusId={focusId} />
      <LinkStreamDriver links={links} positions={positions} nodesById={nodesById} focusId={focusId} pending={pending} />
      <CosmosStreams pending={pending} maxStreams={12} trailParticles={12} depthTest={false} />

      <CosmosStars stars={stars} glowRef={glowRef} size={3.0} />
      {/* What-if ghost outline: today's real positions, so the change is easy to see. */}
      {ghosts.length > 0 ? <CosmosStars stars={ghosts} size={2.2} /> : null}

      {/* Invisible picking volumes for every real node. */}
      {nodes.map((n) => {
        const p = positions.get(n.id);
        if (!p) return null;
        const r = 0.17 + Math.min(0.12, (n.size ?? 1) * 0.02);
        return (
          <mesh
            key={n.id}
            position={[p.x, p.y, p.z]}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(n.id);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHoveredId(n.id);
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              setHoveredId(null);
              document.body.style.cursor = '';
            }}
          >
            <sphereGeometry args={[r, 10, 8]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        );
      })}

      <CosmosBloom high={high} />
    </>
  );
}

export default function TwinScene({
  nodes,
  links,
  selectedId,
  onSelect,
  reducedMotion,
  whatIf = null,
}: {
  nodes: TwinNode[];
  links: TwinLink[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  reducedMotion: boolean;
  /** Hypothetical preview: grow or shrink one real cluster around the core. Never saved. */
  whatIf?: { type: TwinNodeType; factor: number } | null;
}) {
  const animate = !reducedMotion;
  const { high, dpr } = useCosmosProfile();
  const bridge = useRef<LabelBridge>({ onFrame: null });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const basePositions = useMemo(() => clusterPositions(nodes), [nodes]);
  const positions = useMemo(() => {
    if (!whatIf || Math.abs(whatIf.factor - 1) < 0.01) return basePositions;
    const f = whatIf.factor;
    const out = new Map<string, THREE.Vector3>();
    for (const n of nodes) {
      const p = basePositions.get(n.id);
      if (!p) continue;
      if (n.type !== whatIf.type) {
        out.set(n.id, p);
        continue;
      }
      out.set(
        n.id,
        new THREE.Vector3(
          CORE_CENTER[0] + (p.x - CORE_CENTER[0]) * f,
          CORE_CENTER[1] + (p.y - CORE_CENTER[1]) * f,
          CORE_CENTER[2] + (p.z - CORE_CENTER[2]) * f
        )
      );
    }
    return out;
  }, [nodes, basePositions, whatIf]);
  const nodesById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  // Ghost stars at today's real positions for the cluster under a what-if preview.
  const ghosts = useMemo<CosmosStar[]>(() => {
    if (!whatIf || Math.abs(whatIf.factor - 1) < 0.01) return [];
    const out: CosmosStar[] = [];
    for (const n of nodes) {
      if (n.type !== whatIf.type) continue;
      const p = basePositions.get(n.id);
      if (!p) continue;
      out.push({ key: `ghost:${n.id}`, pos: [p.x, p.y, p.z], color: '#7d90ab', glow: 0.07, size: 0.7 });
    }
    return out;
  }, [nodes, basePositions, whatIf]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') document.body.style.cursor = '';
    };
  }, []);

  // Cluster titles (real types present in the data) + focused node label.
  const { items, anchors } = useMemo(() => {
    const typeItems: CosmosLabelItem[] = [];
    const anchorList: AnchorSpec[] = [];
    const counts = new Map<TwinNodeType, number>();
    for (const n of nodes) counts.set(n.type, (counts.get(n.type) ?? 0) + 1);
    for (const type of TYPE_ORDER) {
      const count = counts.get(type);
      if (!count) continue;
      const c = CLUSTER_CENTERS[type];
      const out = normalize3([c[0], c[1] - CORE_CENTER[1], c[2]]);
      const R = Math.min(2.15, 1.35 + Math.sqrt(count) * 0.11);
      const labelAt: V3 = [c[0] + out[0] * (R * 0.82 + 0.35), c[1] + out[1] * (R * 0.82 + 0.35) + 0.2, c[2] + out[2] * (R * 0.82 + 0.35)];
      typeItems.push({
        key: `c:${type}`,
        accent: TWIN_TYPE_COLORS[type],
        title: TYPE_LABELS[type].toUpperCase(),
      });
      anchorList.push({ key: `c:${type}`, anchor: c, labelAt });
    }
    const focus = selectedId ? nodesById.get(selectedId) ?? null : null;
    if (focus) {
      const p = positions.get(focus.id);
      if (p) {
        typeItems.push({
          key: `n:${focus.id}`,
          accent: TWIN_TYPE_COLORS[focus.type] ?? '#93c2ff',
          title: focus.label.length > 26 ? `${focus.label.slice(0, 25)}…` : focus.label,
          sub: `Selected · ${TYPE_LABELS[focus.type]}`,
          selected: true,
          onSelect: () => onSelect(focus.id),
        });
        anchorList.push({ key: `n:${focus.id}`, anchor: [p.x, p.y, p.z], labelAt: [p.x + 0.25, p.y + 0.62, p.z] });
      }
    }
    return { items: typeItems, anchors: anchorList };
  }, [nodes, nodesById, positions, selectedId, onSelect]);

  return (
    <div className="relative h-full w-full bg-[#01030a]">
      <Canvas
        camera={{ position: [0.4, 2.8, 11.8], fov: 42, near: 0.1, far: 90 }}
        dpr={dpr}
        frameloop={animate ? 'always' : 'demand'}
        gl={{ antialias: false, preserveDrawingBuffer: true, alpha: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
        onPointerMissed={() => onSelect(null)}
        aria-label="Interactive 3D Business Digital Twin star map"
        style={{ touchAction: 'none' }}
      >
        <SceneContent
          nodes={nodes}
          links={links}
          selectedId={selectedId}
          hoveredId={hoveredId}
          setHoveredId={setHoveredId}
          onSelect={onSelect}
          animate={animate}
          high={high}
          positions={positions}
          nodesById={nodesById}
          anchors={anchors}
          bridge={bridge}
          ghosts={ghosts}
        />
      </Canvas>
      <CosmosLabels bridge={bridge} items={items} compact />
    </div>
  );
}
