'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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
  HoloSpectralShell,
  HoloStudio,
  sceneProfile,
} from '@/components/three/Holo';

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

const CORE_COLOR = '#69d8ff';

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface DocNode {
  doc: KnowledgeSceneDoc;
  pos: THREE.Vector3;
  color: string;
  angle: number;
  folderIdx: number;
  delay: number;
}

function buildNodes(docs: KnowledgeSceneDoc[]): { nodes: DocNode[]; folders: string[] } {
  const shown = docs.slice(0, 48);
  const folders = Array.from(new Set(shown.map((d) => d.folder || 'General'))).sort();
  const nodes = shown.map((doc, i) => {
    const folder = doc.folder || 'General';
    const fIdx = folders.indexOf(folder);
    const inFolder = shown.filter((d) => (d.folder || 'General') === folder);
    const localIdx = inFolder.findIndex((d) => d.id === doc.id);
    const base = (fIdx / Math.max(1, folders.length)) * Math.PI * 2 - Math.PI / 2;
    const spread = inFolder.length > 1 ? 0.52 : 0;
    const offset = inFolder.length > 1 ? (localIdx / (inFolder.length - 1) - 0.5) * spread : 0;
    const angle = base + offset + ((hash(doc.id) % 100) / 100 - 0.5) * 0.07;
    const layer = fIdx % 2 === 0 ? 0 : 0.62;
    const jitter = ((hash(doc.name + doc.id) >>> 4) % 100) / 100;
    const radius = 2.05 + layer + jitter * 0.36 + (inFolder.length > 10 ? 0.16 : 0);
    const y = 0.1 + Math.sin(angle * 1.5 + fIdx * 0.9) * 0.34 + (jitter - 0.5) * 0.28;
    return {
      doc,
      pos: new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius),
      color: STATUS_COLOR[doc.status || 'ready'] ?? '#9fb1c7',
      angle,
      folderIdx: fIdx,
      delay: i * 0.07,
    };
  });
  return { nodes, folders };
}

function ArchiveCore() {
  const root = useRef<THREE.Group>(null);
  const gem = useRef<THREE.Mesh>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const arcRef = useRef<THREE.Group>(null);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    if (root.current) {
      root.current.position.y = 0.16 + Math.sin(t * 0.55) * 0.03;
      root.current.rotation.y += dt * 0.08;
    }
    if (gem.current) {
      gem.current.rotation.y += dt * 0.3;
      gem.current.rotation.x = Math.sin(t * 0.2) * 0.2;
    }
    if (ringA.current) ringA.current.rotation.z += dt * 0.07;
    if (ringB.current) {
      ringB.current.rotation.y += dt * 0.05;
      ringB.current.rotation.x = 1.05 + Math.sin(t * 0.16) * 0.06;
    }
    if (arcRef.current) arcRef.current.rotation.y -= dt * 0.09;
  });

  return (
    <group ref={root} position={[0, 0.16, 0]}>
      <HoloFresnelShell colorA="#5fe6d6" colorB="#7ea6ff" opacity={0.42} scale={[1.18, 1.18, 1.18]} speed={0.18} />
      <HoloSpectralShell colorA="#6ff2dd" colorB="#8f9cff" colorC="#d9c8ff" opacity={0.38} scale={[1.08, 1.08, 1.08]} />
      <HoloFresnelShell colorA="#b5a0ff" colorB="#69e8d2" opacity={0.07} scale={[1.55, 1.55, 1.55]} speed={-0.09} segments={40} />
      {/* segmented optical reading arcs */}
      <group ref={arcRef}>
        <mesh rotation={[Math.PI / 2 + 0.34, 0.2, 0]}>
          <torusGeometry args={[1.3, 0.005, 6, 72, Math.PI * 0.52]} />
          <meshBasicMaterial color="#8ff6e4" transparent opacity={0.52} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh rotation={[Math.PI / 2 - 0.42, 0.9, 0.3]}>
          <torusGeometry args={[1.44, 0.004, 6, 64, Math.PI * 0.3]} />
          <meshBasicMaterial color="#b3a4ff" transparent opacity={0.36} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>
      {/* smoked optical archive sphere */}
      <mesh>
        <icosahedronGeometry args={[0.62, 4]} />
        <meshPhysicalMaterial
          color="#071e2b"
          roughness={0.05}
          metalness={0.1}
          clearcoat={1}
          clearcoatRoughness={0.03}
          transmission={0.68}
          thickness={1.5}
          ior={1.45}
          iridescence={1}
          iridescenceIOR={1.75}
          iridescenceThicknessRange={[110, 480]}
          envMapIntensity={2}
          attenuationColor="#0e6470"
          attenuationDistance={2.4}
          transparent
          opacity={0.9}
        />
      </mesh>
      <mesh scale={1.2} rotation={[0.2, 0.4, 0]}>
        <icosahedronGeometry args={[0.62, 1]} />
        <meshStandardMaterial color="#b4d7e8" wireframe transparent opacity={0.16} metalness={1} roughness={0.2} envMapIntensity={1.9} />
      </mesh>
      <mesh ref={gem} scale={0.29}>
        <octahedronGeometry args={[1, 1]} />
        <meshPhysicalMaterial color="#d6fff8" emissive={CORE_COLOR} emissiveIntensity={2.4} roughness={0.08} metalness={0.3} clearcoat={1} flatShading toneMapped={false} />
      </mesh>
      <pointLight color="#62e5d4" intensity={5} distance={6} decay={2} />
      <mesh ref={ringA} rotation={[1.25, 0.2, 0.4]}>
        <torusGeometry args={[0.93, 0.011, 10, 160]} />
        <meshPhysicalMaterial color="#d2e2f1" metalness={1} roughness={0.13} envMapIntensity={2.2} />
      </mesh>
      <mesh ref={ringB} rotation={[1.05, 0, 0.3]}>
        <torusGeometry args={[1.06, 0.005, 8, 170]} />
        <meshPhysicalMaterial color="#8faac8" metalness={1} roughness={0.2} envMapIntensity={2} />
      </mesh>
    </group>
  );
}

function DocTablet({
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
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const band = useRef<THREE.Mesh>(null);
  const base = 0.19 + (hash(node.doc.id) % 3) * 0.025;
  const delay = (hash(node.doc.id) % 100) / 100;

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') document.body.style.cursor = '';
    };
  }, []);

  useFrame((state, dt) => {
    const g = group.current;
    const t = state.clock.elapsedTime;
    if (g) {
      const target = hovered ? 1.38 : 1;
      const s = THREE.MathUtils.lerp(g.scale.x, target, Math.min(1, dt * 7));
      g.scale.setScalar(s);
      g.position.y = node.pos.y + Math.sin(t * 0.7 + delay * 6.28) * 0.035;
    }
    if (mesh.current) {
      mesh.current.rotation.y = -node.angle + Math.PI / 2 + Math.sin(t * 0.35 + delay * 5) * 0.22;
      mesh.current.rotation.z = Math.sin(t * 0.42 + delay * 4) * 0.06;
    }
    if (ring.current) {
      ring.current.rotation.z = t * 0.5;
      const mat = ring.current.material as THREE.MeshBasicMaterial;
      mat.opacity = hovered ? 0.74 : 0;
    }
    if (band.current) {
      band.current.rotation.z = -t * 0.16 + delay * 4;
    }
  });

  const face = -node.angle + Math.PI / 2;

  return (
    <group ref={group} position={[node.pos.x, node.pos.y, node.pos.z]}>
      <mesh
        ref={mesh}
        rotation={[0, face, 0]}
        scale={[base * 0.94, base * 1.32, base * 0.94]}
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
        <octahedronGeometry args={[1, 0]} />
        <meshPhysicalMaterial
          color={node.color}
          emissive={node.color}
          emissiveIntensity={hovered ? 1.1 : 0.32}
          roughness={0.05}
          metalness={0.2}
          clearcoat={1}
          clearcoatRoughness={0.03}
          iridescence={0.95}
          iridescenceIOR={1.72}
          transmission={0.46}
          thickness={0.6}
          ior={1.5}
          envMapIntensity={2.1}
          transparent
          opacity={0.9}
        />
        <mesh scale={0.36}>
          <octahedronGeometry args={[1, 0]} />
          <meshBasicMaterial color="#eafffb" toneMapped={false} />
        </mesh>
      </mesh>
      {/* machined gyroscope collar around the floating crystal */}
      <mesh ref={band} rotation={[Math.PI / 2 + 0.16, 0.12, 0]}>
        <torusGeometry args={[base * 1.08, 0.006, 6, 44]} />
        <meshPhysicalMaterial color="#d6e7f2" metalness={1} roughness={0.16} envMapIntensity={2.3} transparent opacity={0.9} />
      </mesh>
      <mesh ref={ring} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[base * 1.45, 0.007, 6, 48]} />
        <meshBasicMaterial color="#d9fff8" transparent opacity={0} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {/* generous invisible hit volume */}
      <mesh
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
        <sphereGeometry args={[base * 1.6, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function SceneContent({ docs, hoveredId, onHover, onOpen, reducedMotion }: Props) {
  const { nodes, folders } = useMemo(() => buildNodes(docs), [docs]);
  const profile = useMemo(() => sceneProfile(), []);
  const hovered = hoveredId ?? null;

  // Each folder owns a sector arc inside the document ring, so nodes map back to real folders.
  const folderArcs = useMemo(() => {
    const count = Math.max(1, folders.length);
    const sector = (Math.PI * 2) / count;
    const palette = ['#5fe6d6', '#7ea6ff', '#c7a4ff', '#ffc78f', '#8fe6ff', '#a5f2b8'];
    return folders.map((folder, i) => {
      const base = (i / count) * Math.PI * 2 - Math.PI / 2;
      const span = Math.min(sector * 0.68, 0.94);
      return { folder, start: base - span / 2, span, color: palette[i % palette.length] };
    });
  }, [folders]);

  const beamData = useMemo(() => {
    const segs = 14;
    const positions: number[] = [];
    const colors: number[] = [];
    const flowStarts: number[] = [];
    const flowCtrls: number[] = [];
    const flowEnds: number[] = [];
    const flowPhases: number[] = [];
    const flowColors: number[] = [];
    const core = new THREE.Color(CORE_COLOR);
    const col = new THREE.Color();
    nodes.forEach((node, i) => {
      const a = new THREE.Vector3(0, 0.16, 0);
      const b = node.pos;
      const c = a.clone().lerp(b, 0.5);
      c.y += 0.28 + a.distanceTo(b) * 0.035;
      col.set(node.color);
      let prev: THREE.Vector3 | null = null;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const u = 1 - t;
        const p = new THREE.Vector3().addScaledVector(a, u * u).addScaledVector(c, 2 * u * t).addScaledVector(b, t * t);
        if (prev) {
          positions.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
          const c0 = new THREE.Color().copy(core).lerp(col, Math.max(0, t - 1 / segs));
          const c1 = new THREE.Color().copy(core).lerp(col, t);
          colors.push(c0.r * 0.7, c0.g * 0.7, c0.b * 0.7, c1.r * 0.7, c1.g * 0.7, c1.b * 0.7);
        }
        prev = p;
      }
      for (let j = 0; j < 2; j++) {
        flowStarts.push(a.x, a.y, a.z);
        flowCtrls.push(c.x, c.y, c.z);
        flowEnds.push(b.x, b.y, b.z);
        flowPhases.push((i * 0.173 + j * 0.5) % 1);
        flowColors.push(col.r, col.g, col.b);
      }
    });
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const flowGeo = new THREE.BufferGeometry();
    flowGeo.setAttribute('position', new THREE.Float32BufferAttribute(flowStarts, 3));
    flowGeo.setAttribute('aCtrl', new THREE.Float32BufferAttribute(flowCtrls, 3));
    flowGeo.setAttribute('aEnd', new THREE.Float32BufferAttribute(flowEnds, 3));
    flowGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(flowPhases, 1));
    flowGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(flowColors, 3));
    return { lineGeo, flowGeo, count: nodes.length * 2 };
  }, [nodes]);

  useEffect(
    () => () => {
      beamData.lineGeo.dispose();
      beamData.flowGeo.dispose();
    },
    [beamData]
  );

  const flowMat = useRef<THREE.ShaderMaterial>(null);
  const flowUniforms = useMemo(() => ({ uTime: { value: 0 }, uPixelRatio: { value: 1 } }), []);
  useFrame((state, dt) => {
    if (flowMat.current) {
      flowMat.current.uniforms.uTime.value += dt;
      flowMat.current.uniforms.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);
    }
  });

  return (
    <>
      <fogExp2 attach="fog" args={['#03070c', 0.022]} />
      <HoloStudio primary="#4fdcc8" secondary="#7f9dff" warm="#ffc78f" />
      <HoloPointerLight color="#c4fff6" accent="#93a4ff" intensity={11} />
      <HoloLightShaft position={[0.2, 2.2, -1.8]} color="#4ddcc8" opacity={0.028} height={6.6} bottomRadius={2.9} />
      <HoloLightShaft position={[-1.8, 1.7, -2.1]} rotation={[0.16, 0.3, 0.16]} color="#7f9dff" opacity={0.017} height={6} bottomRadius={1.8} />
      <HoloParallax strength={0.04} disabled={reducedMotion}>
      <ArchiveCore />

      {/* orbital guides for the archive layers */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <torusGeometry args={[2.2, 0.004, 6, 200]} />
        <meshBasicMaterial color="#64e0cf" transparent opacity={0.3} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh rotation={[Math.PI / 2 + 0.06, 0, 0.3]} position={[0, 0.08, 0]}>
        <torusGeometry args={[2.85, 0.003, 6, 200]} />
        <meshBasicMaterial color="#7f9dff" transparent opacity={0.2} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>

      {/* folder sector arcs around the archive core — one per real folder */}
      {folderArcs.length > 0 ? (
        <group position={[0, -0.74, 0]}>
          {folderArcs.map((a) => (
            <group key={a.folder} rotation={[0, -a.start, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[1.72, 0.008, 6, 40, a.span]} />
                <meshBasicMaterial color={a.color} transparent opacity={0.62} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
                <torusGeometry args={[1.8, 0.003, 5, 28, a.span * 0.56]} />
                <meshBasicMaterial color={a.color} transparent opacity={0.28} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
              </mesh>
            </group>
          ))}
        </group>
      ) : null}

      {nodes.length > 0 ? (
        <>
          <lineSegments geometry={beamData.lineGeo} frustumCulled={false}>
            <lineBasicMaterial vertexColors transparent opacity={0.2} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </lineSegments>
          <points geometry={beamData.flowGeo} frustumCulled={false}>
            <shaderMaterial
              ref={flowMat}
              uniforms={flowUniforms}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              vertexShader={/* glsl */ `
                uniform float uTime;
                uniform float uPixelRatio;
                attribute vec3 aCtrl;
                attribute vec3 aEnd;
                attribute float aPhase;
                attribute vec3 aColor;
                varying vec3 vColor;
                varying float vLife;
                void main() {
                  float t = fract(uTime * 0.16 + aPhase);
                  float u = 1.0 - t;
                  vec3 p = u * u * position + 2.0 * u * t * aCtrl + t * t * aEnd;
                  vec4 mv = modelViewMatrix * vec4(p, 1.0);
                  gl_Position = projectionMatrix * mv;
                  vLife = sin(t * 3.14159);
                  vColor = aColor;
                  gl_PointSize = (8.0 + vLife * 6.0) * uPixelRatio / max(0.6, -mv.z) * 1.6;
                }
              `}
              fragmentShader={/* glsl */ `
                varying vec3 vColor;
                varying float vLife;
                void main() {
                  float d = length(gl_PointCoord - 0.5);
                  if (d > 0.5) discard;
                  float core = 1.0 - smoothstep(0.0, 0.5, d);
                  gl_FragColor = vec4(mix(vColor, vec3(1.0), core * 0.65) * 1.1, core * vLife);
                }
              `}
            />
          </points>
        </>
      ) : null}

      {nodes.map((node) => (
        <DocTablet key={node.doc.id} node={node} hovered={hovered === node.doc.id} onHover={onHover} onOpen={onOpen} />
      ))}
      </HoloParallax>

      <HoloFloor y={-1.18} size={44} polished glow="#3fd6c2" />
      <HoloDais y={-1.12} radius={3.5} color="#58dccb" ticks={84} />
      <HoloParticles count={profile.low ? 150 : 240} radius={4.1} height={3.1} size={0.028} colorA="#8ff2e0" colorB="#a8a4ff" speed={0.16} seed={911} opacity={0.52} />
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.065}
        rotateSpeed={0.52}
        zoomSpeed={0.5}
        minDistance={4.3}
        maxDistance={7.8}
        minPolarAngle={Math.PI * 0.24}
        maxPolarAngle={Math.PI * 0.62}
        target={[0, 0.04, 0]}
        autoRotate={!reducedMotion && !hovered}
        autoRotateSpeed={0.24}
      />
      {profile.low ? null : <HoloBloom intensity={0.56} />}
    </>
  );
}

export default function KnowledgeScene(props: Props) {
  const profile = useMemo(() => sceneProfile(), []);
  return (
    <Canvas
      dpr={profile.dpr}
      camera={{ position: [0, 1.25, 5.9], fov: 38, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
      style={{ touchAction: 'pan-y' }}
      aria-label="Interactive 3D knowledge universe; drag to orbit and click a document to open it"
      onPointerMissed={() => props.onHover(null)}
    >
      <SceneContent {...props} />
    </Canvas>
  );
}
