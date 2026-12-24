'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Self-hosted studio lighting. A procedural HDRI-style rig built from local
 * emissive softboxes and spectral strip lights. No remote HDR downloads, and
 * every metal, glass and clearcoat surface picks up crisp studio highlights.
 */
export function HoloStudio({
  primary = '#5aa9ff',
  secondary = '#8a7dff',
  warm = '#ffb878',
}: {
  primary?: string;
  secondary?: string;
  warm?: string;
}) {
  return (
    <>
      <hemisphereLight args={['#7db9ff', '#05070b', 0.38]} />
      <ambientLight intensity={0.1} />
      <directionalLight position={[5, 8, 5]} intensity={1.5} color="#eef7ff" />
      <spotLight position={[0, 7.5, 2.5]} angle={0.55} penumbra={0.9} intensity={95} decay={2} color="#dfeeff" />
      <pointLight position={[-5, 2.4, 3]} intensity={30} distance={18} decay={2} color={primary} />
      <pointLight position={[4.6, -2.6, 2.4]} intensity={22} distance={16} decay={2} color={secondary} />
      <pointLight position={[0, 3.4, -5]} intensity={16} distance={16} decay={2} color={warm} />
      <pointLight position={[0, 1.8, -4.8]} intensity={18} distance={16} decay={2} color="#4d7dff" />
      <Environment resolution={256} frames={1}>
        <color attach="background" args={['#02050a']} />
        {/* Large overhead softbox — broad, clean key reflection on glass and metal */}
        <Lightformer form="rect" intensity={4.6} color="#f1f8ff" position={[0, 6, -2.5]} rotation-x={Math.PI / 2.4} scale={[10, 5, 1]} />
        {/* Razor-thin overhead strip for crisp chrome lines */}
        <Lightformer form="rect" intensity={9} color="#ffffff" position={[0, 5.2, -1.2]} rotation-x={Math.PI / 2.2} scale={[8.5, 0.28, 1]} />
        {/* Left spectral column */}
        <Lightformer form="rect" intensity={6.5} color={primary} position={[-6, 1.2, -0.6]} rotation-y={Math.PI / 2} scale={[15, 1.25, 1]} />
        {/* Right counter column */}
        <Lightformer form="rect" intensity={4.8} color={secondary} position={[6, -0.6, 0.2]} rotation-y={-Math.PI / 2} scale={[13, 1.05, 1]} />
        {/* Mid warm practical for edge separation */}
        <Lightformer form="ring" intensity={4} color={warm} position={[2.3, 3.1, 4.8]} scale={2.2} />
        {/* Cool circular bounce from below-front */}
        <Lightformer form="circle" intensity={2.2} color="#bcd8ff" position={[-2.4, -3.4, 3.4]} scale={3.6} />
        {/* Fine vertical light blades for sequenced specular streaks */}
        <Lightformer form="rect" intensity={3.8} color="#9ed4ff" position={[-1.8, 2.2, 6]} scale={[0.22, 5.5, 1]} />
        <Lightformer form="rect" intensity={2.8} color={secondary} position={[2.6, 2.2, 6]} scale={[0.18, 4.2, 1]} />
        {/* Far horizon wash */}
        <Lightformer form="rect" intensity={1.8} color={primary} position={[0, -2.8, -7]} scale={[14, 1.1, 1]} />
        {/* Back rim blades — separation for glass edges and brushed metal */}
        <Lightformer form="rect" intensity={5.5} color="#5f8dff" position={[-4.2, 1.6, -5.5]} rotation-y={0.6} scale={[0.32, 7, 1]} />
        <Lightformer form="rect" intensity={4.2} color="#6fe6ff" position={[4.4, 0.8, -5.2]} rotation-y={-0.6} scale={[0.24, 6, 1]} />
      </Environment>
    </>
  );
}

/** Post-processing tuned for controlled cinematic glow: only hot emissive peaks bleed. */
export function HoloBloom({ intensity = 0.62 }: { intensity?: number }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom mipmapBlur luminanceThreshold={0.86} luminanceSmoothing={0.3} intensity={intensity} radius={0.78} />
    </EffectComposer>
  );
}

/**
 * Optional device profile. Uses WebGL context limits and hardware hints to
 * scale resolution and particle counts without changing the composition.
 */
export function sceneProfile(): { dpr: [number, number]; low: boolean; particles: number } {
  if (typeof navigator === 'undefined') return { dpr: [1, 1.5], low: false, particles: 260 };
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency || 8;
  const mem = nav.deviceMemory || 8;
  const low = cores <= 4 || mem <= 4;
  return low ? { dpr: [1, 1.2], low: true, particles: 150 } : { dpr: [1, 1.65], low: false, particles: 320 };
}

/**
 * Pointer-reactive practical light. It follows the cursor with soft inertia,
 * grazing the glass and metal surfaces with a moving highlight. It never
 * depends on orbit state, so dragging the scene still feels natural.
 */
export function HoloPointerLight({
  color = '#b9e2ff',
  accent = '#8a90ff',
  intensity = 11,
  distance = 13,
}: {
  color?: string;
  accent?: string;
  intensity?: number;
  distance?: number;
}) {
  const main = useRef<THREE.PointLight>(null);
  const rim = useRef<THREE.PointLight>(null);
  const target = useMemo(() => new THREE.Vector3(2.6, 1.6, 3.2), []);

  useFrame((state, dt) => {
    const k = Math.min(1, dt * 3.4);
    target.x = THREE.MathUtils.lerp(target.x, state.pointer.x * 4.4, k);
    target.y = THREE.MathUtils.lerp(target.y, state.pointer.y * 2.6 + 0.3, k);
    if (main.current) main.current.position.copy(target);
    if (rim.current) {
      rim.current.position.x = THREE.MathUtils.lerp(rim.current.position.x, -state.pointer.x * 3.6, k);
      rim.current.position.y = THREE.MathUtils.lerp(rim.current.position.y, -state.pointer.y * 2.2 - 0.6, k);
    }
  });

  return (
    <>
      <pointLight ref={main} position={[2.6, 1.6, 3.2]} intensity={intensity} distance={distance} decay={2} color={color} />
      <pointLight ref={rim} position={[-2.4, -1.4, 2.2]} intensity={intensity * 0.45} distance={distance} decay={2} color={accent} />
    </>
  );
}

/**
 * Pointer-driven parallax rig. Wraps the floating objects (not the floor or
 * camera controls) and tilts them subtly toward the cursor with inertia, so the
 * scene gains physical depth without fighting OrbitControls.
 */
export function HoloParallax({
  children,
  strength = 0.045,
  disabled = false,
}: {
  children: ReactNode;
  strength?: number;
  disabled?: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame((state, dt) => {
    const g = ref.current;
    if (!g) return;
    const k = Math.min(1, dt * 2.1);
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, disabled ? 0 : -state.pointer.y * strength, k);
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, disabled ? 0 : state.pointer.x * strength * 1.3, k);
    g.position.x = THREE.MathUtils.lerp(g.position.x, disabled ? 0 : state.pointer.x * 0.05, k);
    g.position.y = THREE.MathUtils.lerp(g.position.y, disabled ? 0 : state.pointer.y * 0.035, k);
  });
  return <group ref={ref}>{children}</group>;
}

/**
 * Thin-film spectral membrane. A GLSL shader that models the interference
 * colors of an optical coating: almost invisible face-on, then split into
 * cyan / violet / mint bands at grazing angles with a slow travelling sheen
 * and a fine latitudinal scan. Used as the outer skin of cores and archives.
 */
export function HoloSpectralShell({
  colorA = '#6ed8ff',
  colorB = '#a78cff',
  colorC = '#8bffe6',
  opacity = 0.38,
  scale = [1, 1, 1] as [number, number, number],
  position = [0, 0, 0] as [number, number, number],
  speed = 0.22,
  segments = 48,
}: {
  colorA?: string;
  colorB?: string;
  colorC?: string;
  opacity?: number;
  scale?: [number, number, number];
  position?: [number, number, number];
  speed?: number;
  segments?: number;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uOpacity: { value: opacity },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uColorC: { value: new THREE.Color(colorC) },
    }),
    [colorA, colorB, colorC, opacity, speed]
  );
  useFrame((_, dt) => {
    if (mat.current) mat.current.uniforms.uTime.value += dt;
  });
  return (
    <mesh position={position} scale={scale} renderOrder={5}>
      <sphereGeometry args={[1, segments, Math.max(24, Math.round(segments * 0.7))]} />
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.FrontSide}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          varying vec3 vLocal;
          void main() {
            vLocal = position;
            vec4 world = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `}
        fragmentShader={/* glsl */ `
          uniform float uTime;
          uniform float uSpeed;
          uniform float uOpacity;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform vec3 uColorC;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          varying vec3 vLocal;
          void main() {
            vec3 n = normalize(vNormalW);
            vec3 v = normalize(vViewDir);
            float ndv = clamp(dot(n, v), 0.0, 1.0);
            float fres = pow(1.0 - ndv, 3.0);
            float phase = fres * 5.4 + vLocal.y * 2.6 + uTime * uSpeed;
            float film = 0.5 + 0.5 * sin(phase);
            float thin = 0.5 + 0.5 * cos(phase * 1.7 + 1.15);
            vec3 col = mix(uColorA, uColorB, smoothstep(0.18, 0.86, film));
            col = mix(col, uColorC, thin * fres * 0.72 + 0.07);
            float sheen = pow(0.5 + 0.5 * sin(vLocal.x * 3.1 - vLocal.y * 2.3 + uTime * 0.35), 9.0) * 0.22;
            float scan = smoothstep(0.984, 1.0, sin(vLocal.y * 19.0 - uTime * 0.62)) * 0.16;
            float alpha = (fres * 0.74 + 0.02 + sheen + scan) * uOpacity;
            gl_FragColor = vec4(col * (0.82 + fres * 1.25 + sheen * 1.3), clamp(alpha, 0.0, 1.0));
          }
        `}
      />
    </mesh>
  );
}

/**
 * Fresnel optical shell. Shows almost nothing face-on, then catches a sharp
 * spectral rim at grazing angles with a slow travelling sheen. This is the
 * transparent "field" hugging a physical core, not a neon outline.
 */
export function HoloFresnelShell({
  colorA = '#76d4ff',
  colorB = '#b09aff',
  opacity = 0.55,
  scale = [1, 1, 1] as [number, number, number],
  position = [0, 0, 0] as [number, number, number],
  speed = 0.14,
  segments = 56,
  additive = true,
}: {
  colorA?: string;
  colorB?: string;
  opacity?: number;
  scale?: [number, number, number];
  position?: [number, number, number];
  speed?: number;
  segments?: number;
  additive?: boolean;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uOpacity: { value: opacity },
      uSpeed: { value: speed },
    }),
    [colorA, colorB, opacity, speed]
  );
  useFrame((_, dt) => {
    if (mat.current) mat.current.uniforms.uTime.value += dt;
  });
  return (
    <mesh position={position} scale={scale} renderOrder={4}>
      <sphereGeometry args={[1, segments, segments]} />
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.FrontSide}
        blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending}
        vertexShader={/* glsl */ `
          varying vec3 vNormalW;
          varying vec3 vWorld;
          varying vec3 vViewDir;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `}
        fragmentShader={/* glsl */ `
          uniform float uTime;
          uniform float uOpacity;
          uniform float uSpeed;
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying vec3 vNormalW;
          varying vec3 vWorld;
          varying vec3 vViewDir;
          void main() {
            vec3 n = normalize(vNormalW);
            vec3 v = normalize(vViewDir);
            float ndv = clamp(dot(n, v), 0.0, 1.0);
            float fres = pow(1.0 - ndv, 2.8);
            float rim = pow(1.0 - ndv, 5.0);
            float flow = 0.5 + 0.5 * sin(vWorld.y * 5.2 + vWorld.x * 2.4 + uTime * uSpeed * 2.2);
            float micro = 0.7 + 0.3 * sin(vWorld.y * 46.0 + uTime * 0.9);
            vec3 col = mix(uColorA, uColorB, clamp(fres * 1.15 + flow * 0.22, 0.0, 1.0));
            col += vec3(0.55, 0.78, 1.0) * rim * 0.5;
            float alpha = (fres * 0.78 + rim * 0.5) * uOpacity * (0.86 + flow * 0.14) * micro;
            gl_FragColor = vec4(col * (0.9 + fres * 1.2), clamp(alpha, 0.0, 1.0));
          }
        `}
      />
    </mesh>
  );
}

/**
 * Dark polished stage floor. Near-black optical surface with an additive
 * light pool and a radial falloff mask, so the cores and rings sit on a surface
 * without the cost or artefacts of a planar mirror pass.
 */
export function HoloFloor({
  y = -1.5,
  size = 40,
  glow = '#3f8cff',
}: {
  y?: number;
  size?: number;
  glow?: string;
  /** Accepted for caller compatibility; every scene now uses the dark pool floor. */
  polished?: boolean;
}) {
  const poolMat = useRef<THREE.ShaderMaterial>(null);
  const poolUniforms = useMemo(
    () => ({ uColor: { value: new THREE.Color(glow) }, uTime: { value: 0 } }),
    [glow]
  );
  useFrame((_, dt) => {
    if (poolMat.current) poolMat.current.uniforms.uTime.value += dt;
  });
  // Radial falloff mask: keeps the mirror pool near the stage and dissolves the
  // far floor into the room tone so the plane edge never reads as a hard horizon.
  const fadeMap = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      g.addColorStop(0, 'rgb(0,0,0)');
      g.addColorStop(0.19, 'rgb(0,0,0)');
      g.addColorStop(0.31, 'rgb(72,72,72)');
      g.addColorStop(0.44, 'rgb(228,228,228)');
      g.addColorStop(0.5, 'rgb(255,255,255)');
      g.addColorStop(1, 'rgb(255,255,255)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  }, []);
  useEffect(() => () => fadeMap.dispose(), [fadeMap]);
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} renderOrder={-2}>
        <planeGeometry args={[size, size, 1, 1]} />
        <meshBasicMaterial color="#040910" transparent opacity={0.95} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y + 0.008, 0]} renderOrder={-1.5}>
        <planeGeometry args={[size * 0.7, size * 0.7, 1, 1]} />
        <shaderMaterial
          ref={poolMat}
          uniforms={poolUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={/* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `}
          fragmentShader={/* glsl */ `
            uniform vec3 uColor;
            varying vec2 vUv;
            void main() {
              vec2 p = (vUv - 0.5) * 2.0;
              float r = length(p);
              float pool = pow(max(0.0, 1.0 - r), 4.0);
              float fade = 1.0 - smoothstep(0.45, 1.0, r);
              float alpha = pool * 0.1 * fade;
              gl_FragColor = vec4(uColor * (0.75 + pool * 0.3), alpha);
            }
          `}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y + 0.012, 0]} renderOrder={-1}>
        <planeGeometry args={[size, size, 1, 1]} />
        <meshBasicMaterial color="#03070c" alphaMap={fadeMap} transparent opacity={0.96} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}

/**
 * Machined instrument dais: dark anodised metal disc with a polished rim,
 * luminous engraved rings and an instanced ring of radial measurement ticks.
 */
export function HoloDais({
  y = -1.5,
  radius = 3.3,
  color = '#69bdff',
  ticks = 72,
  thickness = 0.09,
}: {
  y?: number;
  radius?: number;
  color?: string;
  ticks?: number;
  thickness?: number;
}) {
  const tickRef = useRef<THREE.InstancedMesh>(null);
  const scanRef = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (scanRef.current) scanRef.current.rotation.y += dt * 0.32;
  });
  useLayoutEffect(() => {
    const mesh = tickRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const inner = radius * 0.82;
    const outer = radius * 0.89;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      const long = i % 6 === 0;
      const r = (inner + outer) / 2;
      dummy.position.set(Math.cos(a) * r, thickness * 0.56, Math.sin(a) * r);
      dummy.rotation.set(0, -a, 0);
      dummy.scale.set(long ? 0.022 : 0.011, 0.004, outer - inner);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [radius, thickness, ticks]);

  return (
    <group position={[0, y, 0]}>
      {/* dark machined base */}
      <mesh position={[0, -thickness / 2, 0]}>
        <cylinderGeometry args={[radius * 0.93, radius, thickness, 96, 1, false]} />
        <meshPhysicalMaterial color="#060b14" metalness={0.94} roughness={0.2} clearcoat={1} clearcoatRoughness={0.12} envMapIntensity={1.8} />
      </mesh>
      {/* polished titanium rim */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius * 0.995, radius * 0.006 + 0.008, 12, 192]} />
        <meshPhysicalMaterial color="#d4e3f7" metalness={1} roughness={0.12} envMapIntensity={2} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
        <torusGeometry args={[radius * 0.93, 0.004, 6, 160]} />
        <meshBasicMaterial color={color} transparent opacity={0.42} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      {/* engraved measurement ticks */}
      <instancedMesh ref={tickRef} args={[undefined, undefined, ticks]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#b9d8ff" transparent opacity={0.34} toneMapped={false} depthWrite={false} />
      </instancedMesh>
      {/* slow optical sweep arc on the outer dial */}
      <group ref={scanRef}>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, thickness * 0.62, 0]}>
          <torusGeometry args={[radius * 0.975, 0.006, 6, 40, Math.PI * 0.24]} />
          <meshBasicMaterial color={color} transparent opacity={0.6} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, thickness * 0.66, 0]}>
          <torusGeometry args={[radius * 0.9, 0.004, 6, 30, Math.PI * 0.12]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.32} toneMapped={false} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Soft volumetric light shaft. Additive cone with facing-angle and vertical
 * falloff so the silhouette stays invisible while the interior glows gently.
 */
export function HoloLightShaft({
  position = [0, 2.1, -1.6] as [number, number, number],
  rotation = [0.12, 0, 0.06] as [number, number, number],
  topRadius = 0.32,
  bottomRadius = 2.6,
  height = 6.4,
  color = '#74c8ff',
  opacity = 0.055,
}: {
  position?: [number, number, number];
  rotation?: [number, number, number];
  topRadius?: number;
  bottomRadius?: number;
  height?: number;
  color?: string;
  opacity?: number;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } }),
    [color, opacity]
  );
  useFrame((_, dt) => {
    if (mat.current) mat.current.uniforms.uTime.value += dt;
  });
  return (
    <mesh position={position} rotation={rotation} renderOrder={1}>
      <cylinderGeometry args={[topRadius, bottomRadius, height, 56, 1, true]} />
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 world = modelMatrix * vec4(position, 1.0);
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vViewDir = normalize(cameraPosition - world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `}
        fragmentShader={/* glsl */ `
          uniform float uTime;
          uniform float uOpacity;
          uniform vec3 uColor;
          varying vec2 vUv;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          void main() {
            float facing = abs(dot(normalize(vNormalW), normalize(vViewDir)));
            float soft = pow(facing, 2.8);
            // Bright near the emitter at the top of the cone, dissolving toward the stage.
            float vertical = smoothstep(0.0, 0.86, vUv.y) * (1.0 - smoothstep(0.9, 1.0, vUv.y));
            float streaks = 0.78 + 0.22 * sin(vUv.x * 58.0 + sin(vUv.y * 5.0 + uTime * 0.24) * 2.0);
            float breath = 0.88 + 0.12 * sin(uTime * 0.42);
            float alpha = soft * vertical * streaks * uOpacity * breath;
            gl_FragColor = vec4(uColor * (0.9 + soft * 0.5), alpha);
          }
        `}
      />
    </mesh>
  );
}

/**
 * GPU particle field. Every particle is a GLSL point with its own phase, size
 * and spectral tint, drifting through a soft flow field. No CPU matrix updates.
 */
export function HoloParticles({
  count = 420,
  radius = 5,
  height = 3.2,
  size = 0.035,
  colorA = '#7fd7ff',
  colorB = '#b7a4ff',
  speed = 0.22,
  seed = 11,
  opacity = 0.8,
}: {
  count?: number;
  radius?: number;
  height?: number;
  size?: number;
  colorA?: string;
  colorB?: string;
  speed?: number;
  seed?: number;
  opacity?: number;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const geo = useMemo(() => {
    let s = seed >>> 0;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const ca = new THREE.Color(colorA);
    const cb = new THREE.Color(colorB);
    const tmp = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * radius;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = (rand() - 0.5) * height;
      positions[i * 3 + 2] = Math.sin(a) * r;
      phases[i] = rand() * 6.283;
      sizes[i] = 0.35 + rand() * 1.45;
      tmp.copy(ca).lerp(cb, rand());
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    return g;
  }, [count, radius, height, colorA, colorB, seed]);

  useEffect(() => () => geo.dispose(), [geo]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSize: { value: size * 24 },
      uSpeed: { value: speed },
      uOpacity: { value: opacity },
    }),
    [size, speed, opacity]
  );

  useFrame((state, dt) => {
    if (mat.current) {
      mat.current.uniforms.uTime.value += dt;
      mat.current.uniforms.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);
    }
  });

  return (
    <points geometry={geo} frustumCulled={false} renderOrder={3}>
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          uniform float uTime;
          uniform float uPixelRatio;
          uniform float uSize;
          uniform float uSpeed;
          attribute float aPhase;
          attribute float aSize;
          attribute vec3 aColor;
          varying vec3 vColor;
          varying float vTwinkle;
          void main() {
            vec3 p = position;
            float t = uTime * uSpeed;
            p.y += sin(t + aPhase) * 0.2 + mod(t * 0.1 + aPhase, 1.0) * 0.28 - 0.14;
            p.x += cos(t * 0.62 + aPhase * 1.3) * 0.12;
            p.z += sin(t * 0.54 + aPhase) * 0.12;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = uSize * aSize * uPixelRatio * (1.0 / max(0.2, -mv.z));
            vColor = aColor;
            vTwinkle = 0.5 + 0.5 * sin(uTime * 1.25 + aPhase * 5.0);
          }
        `}
        fragmentShader={/* glsl */ `
          uniform float uOpacity;
          varying vec3 vColor;
          varying float vTwinkle;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float d = length(c);
            if (d > 0.5) discard;
            float core = 1.0 - smoothstep(0.0, 0.5, d);
            float bokeh = pow(core, 1.7) * 0.35;
            float star = pow(core, 4.5) * 1.25 + pow(core, 10.0) * 0.6;
            float alpha = clamp((bokeh + star) * vTwinkle * uOpacity, 0.0, 1.0);
            gl_FragColor = vec4(vColor * (0.85 + star * 1.1), alpha);
          }
        `}
      />
    </points>
  );
}


