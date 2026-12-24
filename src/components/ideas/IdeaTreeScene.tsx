'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  buildCosmosPoints,
  COSMOS_BG,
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
  mulberry32,
  projectLabelPoint,
  useCosmosProfile,
  useTrailQueue,
  type CosmosLabelItem as LabelItem,
  type CosmosPointsData,
  type CosmosStar,
  type LabelBridge,
  type LabelPoint,
  type TrailSpec,
  type V3,
} from '@/components/cosmos/cosmosKit';

export interface TreeIdea {
  id: string;
  name: string;
  category: string;
  status: string;
  score: number | null;
}
export interface TreeLink {
  id: string;
  source: string;
  target: string;
  relation: string;
}

interface Props {
  ideas: TreeIdea[];
  links: TreeLink[];
  categoryFilter: string | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Colour leaves by workflow status (default) or by real idea score. */
  colorMode?: 'status' | 'score';
}

export const STATUS_COLORS: Record<string, string> = {
  seed: '#ffc766',
  exploring: '#5fc8ff',
  validated: '#5ee6b4',
  building: '#83b8ff',
  parked: '#9fb0c7',
  archived: '#64748b',
};

const CATEGORY_PALETTE = ['#69c5ff', '#6fe8df', '#b39bff', '#5fe6b4', '#ffc76a', '#ffa179', '#f59ac8', '#5fc8ff', '#93c2ff', '#c4b5fd'];

function V(x: number, y: number, z: number) {
  return new THREE.Vector3(x, y, z);
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function bezier(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number, out: THREE.Vector3): THREE.Vector3 {
  const u = 1 - t;
  return out
    .copy(a)
    .multiplyScalar(u * u)
    .addScaledVector(b, 2 * u * t)
    .addScaledVector(c, t * t);
}

interface CatLayout {
  category: string;
  color: string;
  start: THREE.Vector3;
  ctrl: THREE.Vector3;
  end: THREE.Vector3;
  ideas: (TreeIdea & { pos: THREE.Vector3 })[];
}

interface TwigSpec {
  key: string;
  from: THREE.Vector3;
  to: THREE.Vector3;
  color: string;
  category: string;
}

/** Same category/branch/idea layout as before: real categories spread around the trunk, ideas at branch twigs. */
function buildLayout(ideas: TreeIdea[]) {
  const cats = Array.from(new Set(ideas.map((i) => i.category || 'Uncategorized'))).sort().slice(0, 12);
  const layouts: CatLayout[] = [];
  const positions = new Map<string, THREE.Vector3>();
  const twigs: TwigSpec[] = [];
  const tmp = new THREE.Vector3();
  cats.forEach((category, ci) => {
    const angle = (ci / Math.max(1, cats.length)) * Math.PI * 2 + 0.35;
    const reach = 1.72 + (((ci * 29) % 40) / 100) * 0.42;
    const start = V(0, 0.04, 0);
    const ctrl = V(Math.cos(angle) * reach * 0.3, 1.32, Math.sin(angle) * reach * 0.3);
    const end = V(Math.cos(angle) * reach, 1.34 + ((ci * 17) % 3) * 0.2, Math.sin(angle) * reach);
    const rand = mulberry32(hashString(category) + 11);
    const catIdeas = ideas.filter((i) => (i.category || 'Uncategorized') === category);
    const perp = V(-Math.sin(angle), 0, Math.cos(angle));
    const out: CatLayout['ideas'] = [];
    catIdeas.forEach((idea, ii) => {
      const count = catIdeas.length;
      const t = 0.56 + ((ii + 0.5) / Math.max(1, count + 0.6)) * 0.42;
      const p = bezier(start, ctrl, end, t, tmp).clone();
      const side = count === 1 ? (rand() - 0.5) * 0.06 : (ii - (count - 1) / 2) * 0.19 + (rand() - 0.5) * 0.05;
      const up = 0.04 + (count === 1 ? 0.02 : (ii % 2) * 0.06) + ((ii * 13) % 5) * 0.012;
      const pos = V(p.x + perp.x * side + Math.cos(angle) * ((t - 0.5) * 0.14), p.y + up, p.z + perp.z * side + Math.sin(angle) * ((t - 0.5) * 0.14));
      positions.set(idea.id, pos);
      out.push({ ...idea, pos });
      twigs.push({ key: `twig-${idea.id}`, from: p, to: pos, color: CATEGORY_PALETTE[ci % CATEGORY_PALETTE.length], category });
    });
    layouts.push({ category, color: CATEGORY_PALETTE[ci % CATEGORY_PALETTE.length], start, ctrl, end, ideas: out });
  });
  return { layouts, positions, twigs };
}

// ---------------------------------------------------------------------------
// Particle sculpture: trunk, category branches, idea twigs and a stardust crown
// ---------------------------------------------------------------------------

const TRUNK_POINTS = [V(0, -1.62, 0), V(0.055, -1.18, 0.02), V(-0.045, -0.72, -0.02), V(0.035, -0.3, 0.02), V(0, 0.08, 0)];

function buildTreePoints(layouts: CatLayout[], twigs: TwigSpec[], total: number, filter: string | null): CosmosPointsData {
  const rand = mulberry32(hashString(filter ?? 'all-tree') + 7719);
  const records: Parameters<typeof buildCosmosPoints>[0] = [];
  const trunkCurve = new THREE.CatmullRomCurve3(TRUNK_POINTS);
  const p = new THREE.Vector3();
  const base = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const dimOf = (category: string) => (filter && filter !== category ? 0.42 : 1);

  // 1. Trunk: twisting column of ice-white particles with cobalt edges.
  const nTrunk = Math.round(total * 0.12);
  for (let i = 0; i < nTrunk; i++) {
    const t = Math.pow(rand(), 0.8);
    trunkCurve.getPoint(t, p);
    const r0 = 0.135 * (1 - t * 0.62) + 0.024 + 0.075 * Math.exp(-t * 10);
    const a = rand() * Math.PI * 2;
    const f = fbm3(Math.cos(a) * 2.2 + t * 2.6, Math.sin(a) * 2.2, t * 7.0);
    const rr = r0 * Math.sqrt(rand()) * (0.66 + 0.62 * f);
    const nx = Math.cos(a);
    const nz = Math.sin(a);
    p.x += nx * rr;
    p.z += nz * rr;
    const shade = clamp01((1 - rr / (r0 * 1.15)) * 0.72 + 0.22 * f + 0.1);
    const n = new THREE.Vector3(nx, (rand() - 0.3) * 0.8, nz).normalize();
    records.push({
      p: [p.x, p.y, p.z],
      n: [n.x, n.y, n.z],
      shade,
      seed: rand(),
      size: 0.82 + 0.32 * rand(),
      tint: [0.16, 0.42, 1.0],
      tintAmt: 0.16,
    });
  }

  // 2. Category branches: curved limbs of particles that tint toward the category colour.
  if (layouts.length > 0) {
    const nBranch = Math.round(total * 0.34);
    const per = Math.floor(nBranch / layouts.length);
    for (let li = 0; li < layouts.length; li++) {
      const l = layouts[li];
      const dim = dimOf(l.category);
      const count = li === layouts.length - 1 ? nBranch - per * li : per;
      const col = new THREE.Color(l.color);
      for (let i = 0; i < count; i++) {
        const t = rand();
        bezier(l.start, l.ctrl, l.end, t, p);
        tangent
          .copy(l.ctrl)
          .sub(l.start)
          .multiplyScalar(2 * (1 - t))
          .addScaledVector(p.clone().copy(l.end).sub(l.ctrl), 2 * t)
          .normalize();
        u.crossVectors(tangent, up);
        if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
        u.normalize();
        v.crossVectors(tangent, u).normalize();
        const rb = (0.086 * Math.pow(1 - t, 0.9) + 0.015) * (0.84 + 0.38 * Math.exp(-t * 3));
        const a = rand() * Math.PI * 2;
        const f = fbm3(p.x * 2.4 + t * 2.0, p.y * 2.4, p.z * 2.4);
        const rr = rb * Math.sqrt(rand()) * (0.66 + 0.6 * f);
        const ox = u.x * Math.cos(a) + v.x * Math.sin(a);
        const oy = u.y * Math.cos(a) + v.y * Math.sin(a);
        const oz = u.z * Math.cos(a) + v.z * Math.sin(a);
        const shade = clamp01((1 - rr / (rb * 1.22)) * 0.72 + 0.26 * f + 0.08) * dim;
        records.push({
          p: [p.x + ox * rr, p.y + oy * rr, p.z + oz * rr],
          n: [ox, oy, oz],
          shade,
          seed: rand(),
          size: (0.8 + 0.34 * rand()) * (dim < 1 ? 0.78 : 1),
          tint: [col.r, col.g, col.b],
          tintAmt: dim < 1 ? 0.06 : 0.36,
        });
      }
    }
  }

  // 3. Twigs: thin bright spines from each branch to its real idea.
  if (twigs.length > 0) {
    const nTwig = Math.round(total * 0.12);
    const perTwig = Math.max(5, Math.round(nTwig / twigs.length));
    for (const tw of twigs) {
      const dim = dimOf(tw.category);
      const col = new THREE.Color(tw.color);
      for (let i = 0; i < perTwig; i++) {
        const t = rand();
        base.copy(tw.from).lerp(tw.to, t);
        const dx = rand() * 2 - 1;
        const dy = rand() * 2 - 1;
        const dz = rand() * 2 - 1;
        const dl = Math.hypot(dx, dy, dz) || 1;
        const r = (0.012 + 0.03 * rand()) * dl;
        const shade = (0.72 + 0.28 * rand()) * dim;
        records.push({
          p: [base.x + (dx / dl) * r, base.y + (dy / dl) * r, base.z + (dz / dl) * r],
          n: [dx / dl, dy / dl, dz / dl],
          shade,
          seed: rand(),
          size: (0.82 + 0.3 * rand()) * (dim < 1 ? 0.78 : 1),
          tint: [col.r, col.g, col.b],
          tintAmt: dim < 1 ? 0.06 : 0.34,
        });
      }
    }
  }

  // 4. Stardust crown: airy leaves around branch tips and idea nodes.
  if (layouts.length > 0) {
    const used = records.length;
    const nCrown = Math.max(0, total - used);
    for (let i = 0; i < nCrown; i++) {
      const l = layouts[Math.floor(rand() * layouts.length)];
      const dim = dimOf(l.category);
      const col = new THREE.Color(l.color);
      let crownAmt = dim < 1 ? 0.04 : 0.28;
      if (l.ideas.length > 0 && rand() < 0.45) {
        const idea = l.ideas[Math.floor(rand() * l.ideas.length)];
        base.copy(idea.pos);
        // Leaves that grow with the business: gold for validated and building ideas.
        if (idea.status === 'validated' || idea.status === 'building') {
          col.set('#ffd166');
          crownAmt = dim < 1 ? 0.06 : 0.58;
        } else if (idea.status === 'parked') {
          col.set('#63758f');
          crownAmt = dim < 1 ? 0.03 : 0.14;
        } else if (idea.status === 'archived') {
          col.set('#4b5b72');
          crownAmt = dim < 1 ? 0.02 : 0.08;
        }
      } else {
        const t = 0.55 + rand() * 0.55;
        bezier(l.start, l.ctrl, l.end, t, base);
      }
      // random point in a sphere around the twig / idea
      let dx = rand() * 2 - 1;
      let dy = rand() * 2 - 1;
      let dz = rand() * 2 - 1;
      const dl = Math.hypot(dx, dy, dz);
      if (dl < 0.15 || dl > 1) {
        dx = 0.6;
        dy = 0.5;
        dz = 0.62;
      }
      const nl = Math.hypot(dx, dy, dz) || 1;
      const nx = dx / nl;
      const ny = dy / nl;
      const nz = dz / nl;
      const r = 0.09 + 0.4 * Math.pow(rand(), 1.35);
      const px = base.x + nx * r;
      const py = base.y + ny * r;
      const pz = base.z + nz * r;
      const f = fbm3(px * 1.55 + 3.1, py * 1.55, pz * 1.55);
      let shade = clamp01((f - 0.3) * 1.85);
      if (rand() < 0.07) shade = 0.86 + 0.14 * rand();
      records.push({
        p: [px, py, pz],
        n: [nx, ny, nz],
        shade: shade * dim,
        seed: rand(),
        size: (0.6 + 0.62 * Math.pow(rand(), 2)) * (dim < 1 ? 0.75 : 1),
        tint: [col.r, col.g, col.b],
        tintAmt: crownAmt,
      });
    }
  }

  return buildCosmosPoints(records);
}

// ---------------------------------------------------------------------------
// Real links: faint additive arcs + travelling particle streams
// ---------------------------------------------------------------------------

interface LinkCurve {
  id: string;
  source: string;
  target: string;
  a: V3;
  c: V3;
  b: V3;
  dim: boolean;
  color: string;
}

function buildLinkCurves(links: TreeLink[], positions: Map<string, THREE.Vector3>, layouts: CatLayout[], filter: string | null) {
  const catOf = new Map<string, string>();
  for (const l of layouts) for (const i of l.ideas) catOf.set(i.id, l.category);
  const curves: LinkCurve[] = [];
  const segs = 16;
  const pts: number[] = [];
  const cols: number[] = [];
  const c1 = new THREE.Color('#7fe8ff');
  const c2 = new THREE.Color('#b7a2ff');
  const tmpC = new THREE.Color();
  const p = new THREE.Vector3();
  const prev = new THREE.Vector3();
  for (const link of links) {
    const a = positions.get(link.source);
    const b = positions.get(link.target);
    if (!a || !b) continue;
    const mid = a.clone().lerp(b, 0.5);
    mid.y += 0.35 + a.distanceTo(b) * 0.12;
    const c = mid.clone().multiplyScalar(2).addScaledVector(a, -0.5).addScaledVector(b, -0.5);
    const dimA = !!filter && catOf.get(link.source) !== filter;
    const dimB = !!filter && catOf.get(link.target) !== filter;
    curves.push({
      id: link.id,
      source: link.source,
      target: link.target,
      a: [a.x, a.y, a.z],
      c: [c.x, c.y, c.z],
      b: [b.x, b.y, b.z],
      dim: dimA || dimB,
      color: curves.length % 2 === 0 ? '#8fe6ff' : '#b7a2ff',
    });
    if (dimA || dimB) continue;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      bezier(a, c, b, t, p);
      if (i > 0) {
        pts.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        tmpC.copy(c1).lerp(c2, t);
        cols.push(tmpC.r * 0.72, tmpC.g * 0.72, tmpC.b * 0.72, tmpC.r * 0.72, tmpC.g * 0.72, tmpC.b * 0.72);
      }
      prev.copy(p);
    }
  }
  let geo: THREE.BufferGeometry | null = null;
  if (pts.length > 0) {
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  }
  return { curves, geo };
}

function LinkLines({ geo }: { geo: THREE.BufferGeometry | null }) {
  useEffect(() => () => geo?.dispose(), [geo]);
  if (!geo) return null;
  return (
    <lineSegments geometry={geo} frustumCulled={false} renderOrder={4}>
      <lineBasicMaterial vertexColors transparent opacity={0.3} blending={THREE.AdditiveBlending} depthWrite={false} depthTest={false} toneMapped={false} />
    </lineSegments>
  );
}

// ---------------------------------------------------------------------------
// Label projection
// ---------------------------------------------------------------------------

interface LabelTarget {
  key: string;
  anchor: V3;
  labelAt: V3;
}

function TreeLabelProjector({ bridge, targets }: { bridge: React.MutableRefObject<LabelBridge>; targets: LabelTarget[] }) {
  const { camera, size } = useThree();
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const ref = useRef(targets);
  ref.current = targets;
  useFrame(() => {
    const cb = bridge.current.onFrame;
    if (!cb) return;
    const pts: LabelPoint[] = ref.current.map((t) => projectLabelPoint(camera, size, tmp, t.key, t.anchor, t.labelAt));
    cb(pts);
  });
  return null;
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

function TreeContent({
  ideas,
  links,
  categoryFilter,
  colorMode,
  selectedId,
  onSelect,
  hoveredId,
  setHoveredId,
  high,
  bridge,
  labelTargets,
}: Props & {
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
  high: boolean;
  bridge: React.MutableRefObject<LabelBridge>;
  labelTargets: LabelTarget[];
}) {
  const { layouts, positions, twigs } = useMemo(() => buildLayout(ideas), [ideas]);
  const rootRef = useRef<THREE.Group>(null);
  const energyRef = useRef(0.18);

  // Particle sculpture follows real categories and the active filter (dimmed branches).
  const data = useMemo(() => buildTreePoints(layouts, twigs, high ? 45000 : 18000, categoryFilter), [layouts, twigs, high, categoryFilter]);

  const { curves: linkCurves, geo: linkGeo } = useMemo(() => buildLinkCurves(links, positions, layouts, categoryFilter), [links, positions, layouts, categoryFilter]);
  const linkGeoRef = useRef(linkGeo);
  linkGeoRef.current = linkGeo;
  useEffect(() => () => linkGeoRef.current?.dispose(), [linkGeoRef]);

  // Real idea stars.
  const dimSet = useMemo(() => new Set(layouts.filter((l) => categoryFilter && l.category !== categoryFilter).map((l) => l.category)), [layouts, categoryFilter]);
  const stars = useMemo<CosmosStar[]>(() => {
    const out: CosmosStar[] = [];
    for (const l of layouts) {
      const dimmed = dimSet.has(l.category);
      for (const idea of l.ideas) {
        const scoreK = idea.score != null ? Math.min(10, Math.max(0, idea.score)) / 10 : 0.35;
        const hasScore = idea.score != null;
        const statusK = idea.status === 'validated' ? 0.22 : idea.status === 'archived' ? -0.22 : idea.status === 'parked' ? -0.08 : 0.1;
        let color = STATUS_COLORS[idea.status] || l.color || '#63a6ff';
        let glow = Math.max(0.2, Math.min(1.0, 0.4 + scoreK * 0.38 + statusK));
        let size = 1;
        if (colorMode === 'score') {
          // Cool ice ramp for real scores; unscored ideas stay calm cobalt.
          color = !hasScore ? '#4b7bff' : scoreK >= 0.75 ? '#b9efff' : scoreK >= 0.5 ? '#7cc8ff' : '#4b8fff';
          glow = !hasScore ? 0.18 : 0.26 + scoreK * 0.62;
          size = !hasScore ? 0.9 : 0.85 + scoreK * 0.5;
        }
        if (colorMode === 'status') {
          // Gold leaves for ideas that grow the business; parked ideas fade back.
          if (idea.status === 'validated' || idea.status === 'building') {
            color = '#ffd166';
            glow = Math.min(1.15, glow + 0.24);
            size = 1.14;
          } else if (idea.status === 'parked') {
            glow *= 0.5;
            size = 0.84;
          } else if (idea.status === 'archived') {
            glow *= 0.42;
            size = 0.78;
          }
        }
        if (dimmed) glow = 0.08;
        out.push({ key: idea.id, pos: [idea.pos.x, idea.pos.y, idea.pos.z], color, glow, size });
      }
    }
    return out;
  }, [layouts, dimSet, colorMode]);

  // Selected / hovered / filtered extra glow per star.
  const glowRef = useRef<Record<string, number> | null>({});
  const glowBaseRef = useRef<Record<string, number>>({});
  const growthRef = useRef(0.15);
  const glowMap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const l of layouts) {
      for (const idea of l.ideas) {
        if (idea.id === selectedId) m[idea.id] = 1.35;
        else if (idea.id === hoveredId) m[idea.id] = dimSet.has(l.category) ? 0.5 : 0.95;
        else m[idea.id] = dimSet.has(l.category) ? 0.0 : 0.14;
      }
    }
    return m;
  }, [layouts, selectedId, hoveredId, dimSet]);
  glowBaseRef.current = glowMap;
  // New or changed ideas grow in instead of popping in at full size.
  useEffect(() => {
    growthRef.current = 0.12;
  }, [ideas]);
  energyRef.current = selectedId ? 0.55 : hoveredId ? 0.4 : 0.18;

  // Travelling particle streams along real links.
  const pending = useTrailQueue();
  const acc = useRef(0);
  useFrame((state, dt) => {
    const dtc = Math.min(0.05, Math.max(0.001, dt));
    growthRef.current = Math.min(1, growthRef.current + dtc * 0.55);
    const grow = 0.15 + 0.85 * growthRef.current;
    const baseGlow = glowBaseRef.current;
    const outGlow = glowRef.current ?? (glowRef.current = {});
    for (const k of Object.keys(baseGlow)) outGlow[k] = baseGlow[k] * grow;
    energyRef.current = selectedId ? 0.55 : hoveredId ? 0.4 : 0.18;
    if (rootRef.current) {
      const t = state.clock.elapsedTime;
      rootRef.current.position.y = Math.sin(t * 0.45) * 0.022;
      rootRef.current.rotation.y = Math.sin(t * 0.11) * 0.035;
    }
    if (linkCurves.length === 0) return;
    acc.current += Math.min(0.05, dt);
    const interval = selectedId ? 0.45 : 0.9;
    if (acc.current < interval) return;
    acc.current = 0;
    if (pending.current.length > 16) return;
    // Prefer links attached to the selected idea, otherwise the freshest random link.
    let pool = linkCurves.filter((c) => !dimSet.has(catOfSource(c, layouts)));
    if (selectedId) {
      const mine = pool.filter((c) => c.source === selectedId || c.target === selectedId);
      if (mine.length > 0) pool = mine;
    }
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const spec: TrailSpec = {
      a: pick.a,
      c: pick.c,
      b: pick.b,
      color: pick.color,
      speed: 0.5 + Math.random() * 0.2,
      size: 0.8,
    };
    if (Math.random() < 0.5) {
      spec.a = pick.b;
      spec.b = pick.a;
    }
    pending.current.push(spec);
  });

  const selectedPos = selectedId ? positions.get(selectedId) : undefined;
  const focusPos = selectedPos ? ([selectedPos.x, selectedPos.y, selectedPos.z] as [number, number, number]) : null;

  return (
    <>
      <color attach="background" args={[COSMOS_BG]} />
      <CosmosAtmosphere />
      <CosmosOrbit
        target={[0, 0.1, 0]}
        minDistance={3.8}
        maxDistance={13}
        minPolarAngle={Math.PI * 0.16}
        maxPolarAngle={Math.PI * 0.6}
        autoRotate={!selectedId}
        autoRotateSpeed={0.26}
        rotateSpeed={0.5}
        focus={focusPos}
        focusDistance={3.6}
      />
      <group ref={rootRef}>
        <CosmosPoints data={data} energyRef={energyRef} sizeK={2.5} near={5.6} far={10.4} breath={0.0022} />
        <CosmosStars stars={stars} glowRef={glowRef} size={2.3} />
        <LinkLines geo={linkGeo} />
        <CosmosStreams pending={pending} maxStreams={28} trailParticles={14} depthTest={false} />
        {stars.map((s) => {
          return (
            <mesh
              key={s.key}
              position={s.pos}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(selectedId === s.key ? null : s.key);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredId(s.key);
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                if (hoveredId === s.key) setHoveredId(null);
                document.body.style.cursor = 'auto';
              }}
            >
              <sphereGeometry args={[0.17, 10, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </mesh>
          );
        })}
        <CosmosDust
          count={high ? 220 : 90}
          radius={3.4}
          height={0.55}
          y={-1.58}
          colorA="#1f5fd0"
          colorB="#8fd6ff"
          size={2.0}
          seed={811}
          opacity={0.7}
          drift={0.02}
          near={5.6}
          far={10.4}
        />
      </group>
      <TreeLabelProjector bridge={bridge} targets={labelTargets} />
      <CosmosBloom high={high} />
    </>
  );
}

/** Category of the branch that owns an idea, for filter-aware stream spawning. */
function catOfSource(curve: LinkCurve, layouts: CatLayout[]): string {
  for (const l of layouts) {
    for (const i of l.ideas) {
      if (i.id === curve.source || i.id === curve.target) return l.category;
    }
  }
  return '';
}

/** The Idea Tree — a living particle sculpture of the workspace's real idea library. */
export default function IdeaTreeScene(props: Props) {
  const profile = useCosmosProfile();
  const bridge = useRef<LabelBridge>({ onFrame: null });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const { layouts } = useMemo(() => buildLayout(props.ideas), [props.ideas]);
  const allIdeas = useMemo(() => layouts.flatMap((l) => l.ideas), [layouts]);

  const selected = allIdeas.find((i) => i.id === props.selectedId) ?? null;
  const hovered = !props.selectedId || props.selectedId !== hoveredId ? allIdeas.find((i) => i.id === hoveredId) ?? null : null;

  const labelIdeas = useMemo(() => {
    const out: (TreeIdea & { pos: THREE.Vector3 })[] = [];
    if (selected) out.push(selected);
    if (hovered && hovered.id !== selected?.id) out.push(hovered);
    return out;
  }, [selected, hovered]);

  const labelItems = useMemo<LabelItem[]>(
    () =>
      labelIdeas.map((idea) => ({
        key: idea.id,
        accent: idea.status === 'validated' || idea.status === 'building' ? '#ffd166' : STATUS_COLORS[idea.status] || '#63a6ff',
        title: idea.name.length > 26 ? `${idea.name.slice(0, 25)}…` : idea.name,
        sub: idea.status,
        selected: idea.id === props.selectedId,
        detail:
          idea.id === props.selectedId
            ? [
                `${idea.category || 'Uncategorized'} · ${idea.status}`,
                idea.score != null ? `Score ${idea.score.toFixed(1)} / 10` : 'No score yet',
              ]
            : undefined,
        onSelect: () => props.onSelect(props.selectedId === idea.id ? null : idea.id),
      })),
    [labelIdeas, props]
  );

  const labelTargets = useMemo<LabelTarget[]>(
    () =>
      labelIdeas.map((idea) => {
        const sx = idea.pos.x >= 0 ? 1 : -1;
        const sz = idea.pos.z >= 0 ? 1 : -1;
        return {
          key: idea.id,
          anchor: [idea.pos.x, idea.pos.y, idea.pos.z] as V3,
          labelAt: [idea.pos.x * 1.18 + sx * 0.16, idea.pos.y + 0.38, idea.pos.z * 1.18 + sz * 0.06] as V3,
        };
      }),
    [labelIdeas]
  );

  return (
    <div className="relative h-full w-full" style={{ background: COSMOS_BG }}>
      <Canvas
        dpr={profile.dpr}
        camera={{ position: [0, 1.0, 8.6], fov: 33, near: 0.05, far: 80 }}
        gl={{
          antialias: false, preserveDrawingBuffer: true,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        style={{ touchAction: 'none' }}
        onPointerMissed={() => {
          setHoveredId(null);
          props.onSelect(null);
        }}
        aria-label="Interactive 3D particle idea tree"
      >
        <TreeContent
          {...props}
          hoveredId={hoveredId}
          setHoveredId={setHoveredId}
          high={profile.high}
          bridge={bridge}
          labelTargets={labelTargets}
        />
      </Canvas>
      <CosmosLabels bridge={bridge} items={labelItems} compact />
    </div>
  );
}
