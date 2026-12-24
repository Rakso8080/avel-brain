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
  CosmosStars,
  CosmosStreams,
  fbm3,
  hashString,
  LabelProjector,
  mulberry32,
  normalize3,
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

export interface BrainMapNode {
  key: string;
  type: 'memory' | 'idea';
  id: string;
  label: string;
  category: string;
  color: string;
  visibility: string;
  importance: number;
  updated_at: string;
  created_at: string;
  score?: number | null;
  status?: string;
}
export interface BrainMapLink {
  source: string;
  target: string;
  relation: string;
}
export interface BrainPulse {
  id: string;
  targetKey: string | null;
  color?: string;
}

interface Props {
  nodes: BrainMapNode[];
  links: BrainMapLink[];
  pulse: BrainPulse | null;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

const MAX_NODE_MARKERS = 64;
const MAX_LINKS = 200;

const ARM_TINTS: V3[] = [
  [0.32, 0.72, 1.0],
  [0.56, 0.52, 1.0],
  [0.72, 0.88, 1.0],
];

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Procedural spiral galaxy: icy bulge, three cobalt arms and sparse bright stars. */
function buildGalaxy(count: number, seed: number): CosmosPointsData {
  const rand = mulberry32(seed);
  const pts: { p: V3; n?: V3; shade: number; size?: number; glow?: number; tint?: V3; tintAmt?: number }[] = [];
  const arms = 3;
  const bulgeCount = Math.floor(count * 0.19);

  // Bulge: dense, hot, icy-white core.
  for (let i = 0; i < bulgeCount; i++) {
    const r = Math.pow(rand(), 2.0) * 0.62;
    const a = rand() * Math.PI * 2;
    const y = (rand() - 0.5) * r * 1.05;
    const rad = Math.sqrt(Math.max(0, r * r - y * y));
    const p: V3 = [Math.cos(a) * rad, y * 0.75, Math.sin(a) * rad];
    const n = fbm3(p[0] * 2.6 + 3, p[1] * 2.6, p[2] * 2.6, 3);
    const shade = clamp01(0.6 + 0.42 * (1 - r / 0.62) + (n - 0.5) * 0.5 + (rand() - 0.5) * 0.12);
    const spike = rand() < 0.022;
    pts.push({
      p,
      n: normalize3([p[0], p[1] * 2.2 + 0.0001, p[2]]),
      shade,
      size: spike ? 1.8 + rand() * 0.4 : 0.8 + rand() * 0.5,
      glow: spike ? 0.8 + rand() * 0.5 : 0,
      tint: ARM_TINTS[0],
      tintAmt: 0.07,
    });
  }

  // Disk: three wound arms with noisy clumps, plus a thin field-star scatter.
  for (let i = bulgeCount; i < count; i++) {
    const field = rand() < 0.12;
    const r = 0.36 + Math.pow(rand(), 0.78) * 2.25;
    const armIdx = Math.floor(rand() * arms);
    let theta: number;
    let scatter = 0;
    if (field) {
      theta = rand() * Math.PI * 2;
    } else {
      scatter = rand() + rand() - 1;
      theta = (armIdx / arms) * Math.PI * 2 + r * 2.35 + scatter * (0.24 + 0.34 * Math.min(1, r / 1.6));
    }
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const y = (rand() - 0.5) * (0.05 + 0.26 * Math.exp(-r * 0.9)) + Math.sin(theta * 1.5) * 0.02 * r;
    const p: V3 = [x, y, z];
    const n = fbm3(x * 1.5 + 7, y * 3 + 2, z * 1.5 + 5, 4);
    const armW = field ? 0 : Math.max(0, 1 - Math.abs(scatter) / 0.62);
    const inner = Math.exp(-r * 1.05);
    let shade = 0.07 + armW * (0.42 + n * 0.5) + inner * 0.34 + (n - 0.45) * 0.28 + (rand() - 0.5) * 0.08;
    if (field) shade = 0.14 + n * 0.3 + (rand() - 0.5) * 0.06;
    const spike = rand() < 0.012;
    pts.push({
      p,
      n: normalize3([x, y * 3 + 0.0001, z]),
      shade: clamp01(shade),
      size: spike ? 1.8 + rand() * 0.6 : 0.72 + rand() * 0.55,
      glow: spike ? 0.8 + rand() * 0.5 : 0,
      tint: ARM_TINTS[armIdx % arms],
      tintAmt: field ? 0.04 : 0.13,
    });
  }

  return buildCosmosPoints(pts);
}

interface NodePlacement {
  node: BrainMapNode;
  pos: V3;
}

interface LinkCurve {
  a: V3;
  b: V3;
  c: V3;
  color: string;
}

/** Deterministic disk positions from the real node data: category sector + hash. */
function placeNodes(nodes: BrainMapNode[]): Map<string, NodePlacement> {
  const shown = nodes.slice(0, MAX_NODE_MARKERS);
  const categories = Array.from(new Set(shown.map((n) => n.category || 'general'))).sort();
  const map = new Map<string, NodePlacement>();
  for (const node of shown) {
    const cat = node.category || 'general';
    const catIdx = categories.indexOf(cat);
    const sector = (catIdx / Math.max(1, categories.length)) * Math.PI * 2;
    const h = hashString(`${node.key}:radius`);
    const h2 = hashString(`${node.key}:angle`);
    const h3 = hashString(`${node.key}:height`);
    const r = 0.78 + ((h % 1000) / 1000) * 1.72;
    const theta = sector + r * 1.9 + ((h2 % 1000) / 1000 - 0.5) * 0.42;
    const y = 0.05 + ((h3 % 1000) / 1000 - 0.5) * 0.24 + Math.exp(-r * 1.2) * 0.1;
    map.set(node.key, { node, pos: [Math.cos(theta) * r, y, Math.sin(theta) * r] });
  }
  return map;
}

function SceneContent({
  nodes,
  links,
  pulse,
  selectedKey,
  onSelect,
  profile,
  bridge,
  shown,
  placements,
  labelled,
}: Props & {
  profile: ReturnType<typeof useCosmosProfile>;
  bridge: React.MutableRefObject<LabelBridge>;
  shown: BrainMapNode[];
  placements: Map<string, NodePlacement>;
  labelled: NodePlacement[];
}) {
  const spinRef = useRef<THREE.Group>(null);
  const energyRef = useRef(0);
  const impulseRef = useRef(0);
  const pulseKeyRef = useRef<string | null>(null);
  const lastPulseId = useRef<string | null>(null);
  const queue = useTrailQueue();
  const ambientTimer = useRef(0);
  const linkCursor = useRef(0);
  const hoveredKey = useRef<string | null>(null);
  const glowRef = useRef<Record<string, number>>({});
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const { camera, size } = useThree();

  const galaxy = useMemo(() => buildGalaxy(profile.low ? 22000 : 55000, 20261224), [profile.low]);

  const stars = useMemo<CosmosStar[]>(
    () =>
      shown.flatMap((n) => {
        const pl = placements.get(n.key);
        if (!pl) return [];
        const imp = Math.min(5, Math.max(1, n.importance ?? 3));
        return [
          {
            key: n.key,
            pos: pl.pos,
            color: n.color || '#7fd0ff',
            glow: 0.36 + imp * 0.1,
            size: 0.82 + imp * 0.1,
          },
        ];
      }),
    [shown, placements]
  );

  const linkCurves = useMemo<LinkCurve[]>(() => {
    const out: LinkCurve[] = [];
    for (const l of links.slice(0, MAX_LINKS)) {
      const sa = placements.get(l.source);
      const sb = placements.get(l.target);
      if (!sa || !sb) continue;
      const a = sa.pos;
      const b = sb.pos;
      const dist = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const c: V3 = [(a[0] + b[0]) * 0.5 * 0.82, (a[1] + b[1]) * 0.5 + 0.14 + dist * 0.12, (a[2] + b[2]) * 0.5 * 0.82];
      out.push({ a, b, c, color: sb.node.color || '#7fd0ff' });
    }
    return out;
  }, [links, placements]);

  const linkGeometry = useMemo(() => {
    const segs = 12;
    const positions: number[] = [];
    const colors: number[] = [];
    const ca = new THREE.Color('#3e8dff');
    const cb = new THREE.Color();
    const tmpC = new THREE.Color();
    for (const cv of linkCurves) {
      cb.set(cv.color);
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const u = 1 - t;
        const x = u * u * cv.a[0] + 2 * u * t * cv.c[0] + t * t * cv.b[0];
        const y = u * u * cv.a[1] + 2 * u * t * cv.c[1] + t * t * cv.b[1];
        const z = u * u * cv.a[2] + 2 * u * t * cv.c[2] + t * t * cv.b[2];
        if (prev) {
          positions.push(prev.x, prev.y, prev.z, x, y, z);
          tmpC.copy(ca).lerp(cb, t);
          colors.push(tmpC.r, tmpC.g, tmpC.b, tmpC.r, tmpC.g, tmpC.b);
        }
        prev = new THREE.Vector3(x, y, z);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return g;
  }, [linkCurves]);
  useEffect(() => () => linkGeometry.dispose(), [linkGeometry]);

  // Real brain events: flash the target node and send particle streams to it.
  useEffect(() => {
    if (!pulse || pulse.id === lastPulseId.current) return;
    lastPulseId.current = pulse.id;
    impulseRef.current = 1;
    const targetKey = pulse.targetKey;
    pulseKeyRef.current = targetKey && placements.has(targetKey) ? targetKey : null;
    if (!targetKey) return;
    const pl = placements.get(targetKey);
    if (!pl) return;
    const b = pl.pos;
    const color = pulse.color || pl.node.color || '#9fe0ff';
    const dist = Math.hypot(b[0], b[1], b[2]);
    for (let k = 0; k < 2; k++) {
      const lift = 0.34 + k * 0.22 + dist * 0.1;
      const c: V3 = [b[0] * 0.5 + (k === 0 ? 0.16 : -0.16), b[1] * 0.5 + lift, b[2] * 0.5];
      const spec: TrailSpec = { a: [0, 0.03, 0], c, b, color, speed: 0.82 - k * 0.12, size: 1.15 };
      queue.current.push(spec);
    }
  }, [pulse, placements, queue]);

  useFrame((_, dt) => {
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    if (spinRef.current) spinRef.current.rotation.y += dtc * 0.05;
    impulseRef.current = Math.max(0, impulseRef.current - dtc * 0.62);
    energyRef.current = impulseRef.current * 0.42;

    const g = glowRef.current;
    for (const n of shown) g[n.key] = 0;
    if (selectedKey) g[selectedKey] = 1.45;
    if (hoveredKey.current) g[hoveredKey.current] = Math.max(g[hoveredKey.current] ?? 0, 0.8);
    if (pulseKeyRef.current && impulseRef.current > 0) {
      g[pulseKeyRef.current] = Math.max(g[pulseKeyRef.current] ?? 0, impulseRef.current * 1.9);
    }

    // Faint, slow flow along real links. Decoration of existing relations only.
    if (linkCurves.length > 0 && impulseRef.current < 0.2) {
      ambientTimer.current += dtc;
      if (ambientTimer.current > 1.1) {
        ambientTimer.current = 0;
        const cv = linkCurves[linkCursor.current % linkCurves.length];
        linkCursor.current += 1;
        queue.current.push({ a: cv.a, c: cv.c, b: cv.b, color: '#8fd4ff', speed: 0.3, size: 0.55 });
      }
    }
  });

  const getPoints = (): LabelPoint[] => {
    const group = spinRef.current;
    if (!group) return [];
    group.updateMatrixWorld();
    const pts: LabelPoint[] = [];
    for (const pl of labelled) {
      tmp.set(pl.pos[0], pl.pos[1], pl.pos[2]);
      group.localToWorld(tmp);
      const anchor: V3 = [tmp.x, tmp.y, tmp.z];
      const labelAt: V3 = [tmp.x * 1.18, tmp.y + 0.34, tmp.z * 1.18];
      pts.push(projectLabelPoint(camera, size, tmp, pl.node.key, anchor, labelAt));
    }
    return pts;
  };

  return (
    <>
      <color attach="background" args={['#01030a']} />
      <CosmosAtmosphere tint={[0.012, 0.036, 0.14]} />
      <CosmosOrbit
        target={[0, 0, 0]}
        minDistance={3.0}
        maxDistance={7.6}
        minPolarAngle={Math.PI * 0.14}
        maxPolarAngle={Math.PI * 0.74}
        autoRotate={!selectedKey}
        autoRotateSpeed={0.16}
        rotateSpeed={0.44}
        zoomSpeed={0.62}
        focus={selectedKey ? placements.get(selectedKey)?.pos ?? null : null}
        focusDistance={2.8}
      />
      <CosmosDust count={profile.low ? 110 : 220} radius={4.6} height={2.6} y={0} colorA="#1f5ae0" colorB="#a8dcff" size={1} seed={77} opacity={0.62} drift={0.014} />

      <group rotation={[0.1, 0, 0.06]} scale={0.84}>
        <group ref={spinRef}>
          <CosmosPoints data={galaxy} sizeK={1.16} breath={0.0014} near={4.2} far={7.6} energyRef={energyRef} />
          {linkGeometry.attributes.position ? (
            <lineSegments geometry={linkGeometry} frustumCulled={false} renderOrder={2}>
              <lineBasicMaterial vertexColors transparent opacity={0.17} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
            </lineSegments>
          ) : null}
          <CosmosStars stars={stars} glowRef={glowRef} size={1} />
          <CosmosStreams pending={queue} maxStreams={16} trailParticles={14} depthTest={false} />
          {shown.map((n) => {
            const pl = placements.get(n.key);
            if (!pl) return null;
            return (
              <mesh
                key={n.key}
                position={pl.pos}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(selectedKey === n.key ? null : n.key);
                }}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  hoveredKey.current = n.key;
                  document.body.style.cursor = 'pointer';
                }}
                onPointerOut={() => {
                  if (hoveredKey.current === n.key) {
                    hoveredKey.current = null;
                    document.body.style.cursor = 'auto';
                  }
                }}
              >
                <sphereGeometry args={[0.13, 10, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
            );
          })}
        </group>
      </group>

      <LabelProjector bridge={bridge} getPoints={getPoints} />
      <CosmosBloom high={profile.high} />
    </>
  );
}

export default function DreamingBrainScene(props: Props) {
  const profile = useCosmosProfile();
  const bridge = useRef<LabelBridge>({ onFrame: null });
  const { nodes, selectedKey, onSelect } = props;

  const shown = useMemo(() => nodes.slice(0, MAX_NODE_MARKERS), [nodes]);
  const placements = useMemo(() => placeNodes(shown), [shown]);

  const labelled = useMemo(() => {
    const picked: NodePlacement[] = [];
    const seen = new Set<string>();
    if (selectedKey) {
      const pl = placements.get(selectedKey);
      if (pl) {
        picked.push(pl);
        seen.add(selectedKey);
      }
    }
    const top = shown
      .filter((n) => !seen.has(n.key))
      .sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0))
      .slice(0, selectedKey ? 2 : 3);
    for (const n of top) {
      const pl = placements.get(n.key);
      if (pl) picked.push(pl);
    }
    return picked;
  }, [shown, placements, selectedKey]);

  const labelItems = useMemo<CosmosLabelItem[]>(
    () =>
      labelled.map((pl) => {
        const n = pl.node;
        const long = n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label;
        return {
          key: n.key,
          accent: n.color || '#7fd0ff',
          title: long,
          sub: n.type === 'idea' ? 'Idea' : n.category || 'Memory',
          selected: selectedKey === n.key,
          onSelect: () => onSelect(selectedKey === n.key ? null : n.key),
        };
      }),
    [labelled, selectedKey, onSelect]
  );

  return (
    <div className="relative h-full w-full bg-[#01030a]">
      <Canvas
        dpr={profile.dpr}
        camera={{ position: [3.3, 1.9, 3.6], fov: 32, near: 0.05, far: 80 }}
        gl={{
          antialias: false, preserveDrawingBuffer: true,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        style={{ touchAction: 'none' }}
        onPointerMissed={() => props.onSelect(null)}
        aria-label="Interactive 3D galaxy map of your memories and ideas. Drag to orbit, click a star to select it."
      >
        <SceneContent {...props} profile={profile} bridge={bridge} shown={shown} placements={placements} labelled={labelled} />
      </Canvas>
      <CosmosLabels bridge={bridge} items={labelItems} compact />
    </div>
  );
}
