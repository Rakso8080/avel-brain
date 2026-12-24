'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HoloFresnelShell, HoloSpectralShell } from './Holo';
import { CORE_MODES, type CoreMode } from './coreState';

/**
 * AVEL Intelligence Core — the signature object of the product.
 *
 * Layers: a white-hot faceted crystal seed, a smoked transmission-glass body,
 * two chiral woven ribbons (titanium + iridescent glass), machined gimbal
 * rings, segmented state arcs, and live data streams on two orbital planes.
 *
 * Everything is driven by a real CoreMode. When the mode changes, the crystal,
 * light, streams and floor tint settle to the new palette and a shock ring
 * expands once to mark the event. In idle the core stays calm and slow.
 */
export function AvelCore({
  mode = 'idle',
  low = false,
  position = [0, 0, 0] as [number, number, number],
  scale = 1,
}: {
  mode?: CoreMode;
  low?: boolean;
  position?: [number, number, number];
  scale?: number;
}) {
  const root = useRef<THREE.Group>(null);
  const shell = useRef<THREE.Mesh>(null);
  const gem = useRef<THREE.Mesh>(null);
  const gemMat = useRef<THREE.MeshPhysicalMaterial>(null);
  const ribbonsA = useRef<THREE.Group>(null);
  const ribbonB = useRef<THREE.Mesh>(null);
  const arcRef = useRef<THREE.Group>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const streamMat = useRef<THREE.ShaderMaterial>(null);
  const shockRef = useRef<THREE.Mesh>(null);
  const shockMat = useRef<THREE.MeshBasicMaterial>(null);

  const meta = CORE_MODES[mode];
  const colors = useRef({ color: new THREE.Color(meta.color), accent: new THREE.Color(meta.accent) });
  const targets = useMemo(() => ({ color: new THREE.Color(), accent: new THREE.Color() }), []);
  const energy = useRef(meta.energy);
  const speed = useRef(meta.speed);
  const lastMode = useRef<CoreMode>(mode);
  const pulse = useRef(0);

  useEffect(() => {
    if (lastMode.current !== mode) {
      lastMode.current = mode;
      pulse.current = 1;
    }
  }, [mode]);

  // Faceted crystal seed: an icosahedron sculpted into a lens-like shard.
  const seedGeo = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(0.34, 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = v.clone().normalize();
      const facet = 1 + 0.055 * Math.sin(n.x * 9.1 + n.y * 7.3) * Math.cos(n.z * 8.2 + 1.3);
      v.copy(n).multiplyScalar(0.34 * facet);
      v.y *= 1.36;
      v.x *= 0.93;
      v.z *= 0.93;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }, []);

  // Chiral woven ribbons wrapped around the glass body.
  const ribbonGeos = useMemo(() => {
    const segs = low ? 92 : 150;
    const build = (phase: number, turns: number, radius: number, width: number) => {
      const positions: number[] = [];
      const indices: number[] = [];
      const n = new THREE.Vector3();
      const c = new THREE.Vector3();
      const prev = new THREE.Vector3();
      const next = new THREE.Vector3();
      const tangent = new THREE.Vector3();
      const side = new THREE.Vector3();
      const pointAt = (t: number, out: THREE.Vector3) => {
        const az = phase + t * Math.PI * 2 * turns;
        const polar = 0.28 + t * (Math.PI - 0.56);
        const r = radius * (1 + 0.045 * Math.sin(t * Math.PI * 5 + phase));
        out.set(Math.sin(polar) * Math.cos(az), Math.cos(polar), Math.sin(polar) * Math.sin(az)).multiplyScalar(r);
      };
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        pointAt(t, c);
        pointAt(Math.max(0, t - 0.004), prev);
        pointAt(Math.min(1, t + 0.004), next);
        tangent.copy(next).sub(prev).normalize();
        n.copy(c).normalize();
        side.crossVectors(n, tangent).normalize();
        const w = width * Math.pow(Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, t))), 0.55) + width * 0.14;
        positions.push(c.x + side.x * w, c.y + side.y * w, c.z + side.z * w);
        positions.push(c.x - side.x * w, c.y - side.y * w, c.z - side.z * w);
        if (i < segs) {
          const a = i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    };
    return {
      base: build(0, 1.12, 0.86, 0.046),
      mirror: build(Math.PI * 0.92, 1.04, 0.9, 0.052),
    };
  }, [low]);

  // Live data streams on two inclined orbital planes.
  const stream = useMemo(() => {
    const count = low ? 64 : 132;
    const angles = new Float32Array(count);
    const radii = new Float32Array(count);
    const lanes = new Float32Array(count);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const zero = new Float32Array(count * 3);
    let s = 0x5eedc0de >>> 0;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      angles[i] = rand() * Math.PI * 2;
      radii[i] = 0.92 + rand() * 0.42;
      lanes[i] = i % 2;
      phases[i] = rand();
      sizes[i] = 0.45 + rand() * 1.25;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(zero, 3));
    g.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
    g.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    g.setAttribute('aLane', new THREE.BufferAttribute(lanes, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    return g;
  }, [low]);

  useEffect(() => () => seedGeo.dispose(), [seedGeo]);
  useEffect(
    () => () => {
      ribbonGeos.base.dispose();
      ribbonGeos.mirror.dispose();
    },
    [ribbonGeos]
  );
  useEffect(() => () => stream.dispose(), [stream]);

  const streamUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uEnergy: { value: meta.energy },
      uColor: { value: new THREE.Color(meta.color) },
      uAccent: { value: new THREE.Color(meta.accent) },
    }),
    // Only seed once; useFrame smoothly updates these values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const meta = CORE_MODES[mode];
    targets.color.set(meta.color);
    targets.accent.set(meta.accent);
    const k = Math.min(1, dt * 2.4);
    colors.current.color.lerp(targets.color, k);
    colors.current.accent.lerp(targets.accent, k);
    energy.current = THREE.MathUtils.lerp(energy.current, meta.energy, k);
    speed.current = THREE.MathUtils.lerp(speed.current, meta.speed, k);
    pulse.current = Math.max(0, pulse.current - dt * 1.05);
    const pw = pulse.current;
    const sp = speed.current;

    if (root.current) {
      root.current.rotation.y += dt * 0.045 * (0.5 + sp);
      root.current.rotation.x = Math.sin(t * 0.16) * 0.035;
      root.current.position.y = position[1] + Math.sin(t * 0.42) * 0.02 + pw * 0.012;
      root.current.scale.setScalar((1 + Math.sin(t * 1.1) * 0.007 + pw * 0.03) * scale);
    }
    if (shell.current) {
      shell.current.rotation.y -= dt * (0.035 + energy.current * 0.03);
      shell.current.rotation.z = Math.sin(t * 0.1) * 0.06;
    }
    if (gem.current) {
      gem.current.rotation.y += dt * (0.22 + sp * 0.35);
      gem.current.rotation.x = Math.sin(t * 0.23) * 0.14;
      gem.current.position.y = Math.sin(t * 0.7) * 0.012;
    }
    if (gemMat.current) {
      gemMat.current.emissive.copy(colors.current.color);
      gemMat.current.emissiveIntensity = 1.5 + energy.current * 1.05 + pw * 1.3 + Math.sin(t * 1.6) * 0.08;
    }
    if (ribbonsA.current) {
      ribbonsA.current.rotation.y += dt * (0.08 + sp * 0.14);
      ribbonsA.current.rotation.z = Math.sin(t * 0.14) * 0.08;
    }
    if (ribbonB.current) {
      ribbonB.current.rotation.y = Math.PI + t * (0.09 + sp * 0.12);
    }
    if (arcRef.current) {
      arcRef.current.rotation.y -= dt * (0.06 + sp * 0.22);
      arcRef.current.rotation.x = Math.sin(t * 0.18) * 0.07;
    }
    if (ringB.current) {
      ringB.current.rotation.x = 1.02 + Math.sin(t * 0.16) * 0.06;
      ringB.current.rotation.y = 0.3 + Math.cos(t * 0.13) * 0.08;
    }
    if (lightRef.current) {
      lightRef.current.color.copy(colors.current.color);
      lightRef.current.intensity = (4.2 + energy.current * 6.5 + pw * 3) * (low ? 0.8 : 1);
    }
    if (streamMat.current) {
      streamMat.current.uniforms.uTime.value += dt;
      streamMat.current.uniforms.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);
      streamMat.current.uniforms.uEnergy.value = energy.current;
      (streamMat.current.uniforms.uColor.value as THREE.Color).copy(colors.current.color);
      (streamMat.current.uniforms.uAccent.value as THREE.Color).copy(colors.current.accent);
    }
    if (shockRef.current && shockMat.current) {
      shockRef.current.scale.setScalar(1 + (1 - pw) * 0.72);
      shockMat.current.opacity = pw * 0.55;
      shockMat.current.color.copy(colors.current.color);
    }
  });

  return (
    <group ref={root} position={position} scale={scale}>
      <HoloFresnelShell
        colorA={meta.color}
        colorB={meta.accent}
        opacity={0.42}
        scale={[1.4, 1.4, 1.4]}
        speed={0.18}
        segments={low ? 28 : 40}
      />
      {low ? null : (
        <HoloSpectralShell
          colorA={meta.color}
          colorB={meta.accent}
          colorC="#b8fff0"
          opacity={0.3}
          scale={[1.18, 1.18, 1.18]}
          speed={0.24}
          segments={36}
        />
      )}

      {/* smoked optical body with real transmission */}
      <mesh ref={shell}>
        <sphereGeometry args={[0.84, low ? 32 : 56, low ? 24 : 40]} />
        <meshPhysicalMaterial
          color="#051525"
          roughness={0.045}
          metalness={0.1}
          clearcoat={1}
          clearcoatRoughness={0.025}
          transmission={0.7}
          thickness={1.7}
          ior={1.47}
          iridescence={1}
          iridescenceIOR={1.82}
          iridescenceThicknessRange={[120, 520]}
          envMapIntensity={2.25}
          attenuationColor="#0d547f"
          attenuationDistance={2.5}
          transparent
          opacity={0.84}
        />
      </mesh>

      {/* white-hot crystal seed */}
      <mesh ref={gem} geometry={seedGeo}>
        <meshPhysicalMaterial
          ref={gemMat}
          color="#d9efff"
          emissive={meta.color}
          emissiveIntensity={1.9}
          roughness={0.055}
          metalness={0.28}
          clearcoat={1}
          clearcoatRoughness={0.03}
          iridescence={0.8}
          envMapIntensity={2.2}
          flatShading
          toneMapped={false}
        />
      </mesh>
      <mesh scale={0.6}>
        <sphereGeometry args={[1, 24, 24]} />
        <meshBasicMaterial color={meta.color} transparent opacity={0.06} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>

      {/* woven ribbon cage */}
      <group ref={ribbonsA}>
        <mesh geometry={ribbonGeos.base}>
          <meshPhysicalMaterial
            color="#cbdcee"
            metalness={1}
            roughness={0.16}
            clearcoat={0.6}
            envMapIntensity={2.3}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
      <mesh ref={ribbonB} geometry={ribbonGeos.mirror} rotation={[0, Math.PI, 0.25]}>
        <meshPhysicalMaterial
          color="#082034"
          roughness={0.05}
          metalness={0.35}
          clearcoat={1}
          clearcoatRoughness={0.03}
          transmission={0.54}
          thickness={0.65}
          ior={1.46}
          iridescence={1}
          iridescenceIOR={1.75}
          iridescenceThicknessRange={[140, 480]}
          envMapIntensity={2.15}
          transparent
          opacity={0.86}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* machined gimbal rings */}
      <mesh rotation={[Math.PI / 2 + 0.25, 0.15, 0]}>
        <torusGeometry args={[1.03, 0.01, 10, low ? 96 : 160]} />
        <meshPhysicalMaterial color="#d4e3f4" metalness={1} roughness={0.14} envMapIntensity={2.25} />
      </mesh>
      <mesh ref={ringB} rotation={[1.02, 0.3, 0.35]}>
        <torusGeometry args={[1.11, 0.0045, 8, low ? 96 : 150]} />
        <meshPhysicalMaterial color="#8aa6c8" metalness={1} roughness={0.2} envMapIntensity={2} />
      </mesh>

      {/* state arcs */}
      <group ref={arcRef}>
        <mesh rotation={[Math.PI / 2 + 0.22, 0.2, 0]}>
          <torusGeometry args={[0.98, 0.006, 6, low ? 48 : 84, Math.PI * 0.48]} />
          <meshBasicMaterial color={meta.color} transparent opacity={0.78} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh rotation={[Math.PI / 2 - 0.3, 1.1, 0.45]}>
          <torusGeometry args={[1.07, 0.004, 6, low ? 36 : 64, Math.PI * 0.26]} />
          <meshBasicMaterial color={meta.accent} transparent opacity={0.46} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>

      {/* live data streams */}
      <points geometry={stream} frustumCulled={false} renderOrder={4}>
        <shaderMaterial
          ref={streamMat}
          uniforms={streamUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={/* glsl */ `
            uniform float uTime;
            uniform float uEnergy;
            uniform float uPixelRatio;
            attribute float aAngle;
            attribute float aRadius;
            attribute float aLane;
            attribute float aPhase;
            attribute float aSize;
            varying float vAlpha;
            varying float vMix;
            void main() {
              float dir = aLane < 0.5 ? 1.0 : -1.0;
              float ang = aAngle + uTime * (0.07 + uEnergy * 0.34) * dir;
              float tilt = aLane < 0.5 ? 0.46 : -0.6;
              float roll = aLane < 0.5 ? 0.24 : -0.36;
              vec3 p = vec3(cos(ang) * aRadius, 0.0, sin(ang) * aRadius);
              float y1 = p.y * cos(tilt) - p.z * sin(tilt);
              float z1 = p.y * sin(tilt) + p.z * cos(tilt);
              p = vec3(p.x * cos(roll) - y1 * sin(roll), p.x * sin(roll) + y1 * cos(roll), z1);
              p.y += sin(ang * 2.0 + aPhase * 6.2831) * 0.035;
              vec4 mv = modelViewMatrix * vec4(p, 1.0);
              gl_Position = projectionMatrix * mv;
              float tw = 0.55 + 0.45 * sin(uTime * 1.7 + aPhase * 19.0);
              vAlpha = (0.28 + 0.72 * uEnergy) * tw;
              vMix = aPhase;
              gl_PointSize = (10.0 + aSize * 8.0) * uPixelRatio * (0.7 + tw * 0.5) * 1.3 / max(0.6, -mv.z);
            }
          `}
          fragmentShader={/* glsl */ `
            uniform vec3 uColor;
            uniform vec3 uAccent;
            varying float vAlpha;
            varying float vMix;
            void main() {
              vec2 c = gl_PointCoord - 0.5;
              float d = length(c);
              if (d > 0.5) discard;
              float core = 1.0 - smoothstep(0.0, 0.5, d);
              vec3 col = mix(uColor, uAccent, vMix);
              col = mix(col, vec3(1.0), core * 0.55);
              gl_FragColor = vec4(col * 1.05, core * core * vAlpha * 0.92);
            }
          `}
        />
      </points>

      {/* one-shot state-change shock ring */}
      <mesh ref={shockRef} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.24, 0.008, 6, 96]} />
        <meshBasicMaterial ref={shockMat} color={meta.color} transparent opacity={0} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>

      <pointLight ref={lightRef} color={meta.color} intensity={6} distance={6.5} decay={2} />
    </group>
  );
}
