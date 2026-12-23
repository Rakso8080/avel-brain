'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Self-hosted studio lighting. It builds a small HDR-like environment locally
 * from emissive lightformers (no remote HDR downloads), giving PBR materials
 * real specular reflections and colored rim light.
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
      <ambientLight intensity={0.16} />
      <directionalLight position={[5, 7, 6]} intensity={1.6} color="#eaf5ff" />
      <pointLight position={[-5, 2.5, 3]} intensity={26} distance={16} decay={2} color={primary} />
      <pointLight position={[4.5, -3, 2]} intensity={18} distance={15} decay={2} color={secondary} />
      <pointLight position={[0, 3, -5]} intensity={12} distance={14} decay={2} color={warm} />
      <Environment resolution={128} frames={1}>
        <color attach="background" args={['#03060c']} />
        {/* large soft key overhead */}
        <Lightformer form="rect" intensity={3.2} color="#e9f5ff" position={[0, 5, -4]} scale={[9, 4, 1]} />
        {/* long spectral strips for specular streaks */}
        <Lightformer form="rect" intensity={4.5} color={primary} position={[-5, 1, -1]} rotation-y={Math.PI / 2} scale={[14, 1.4, 1]} />
        <Lightformer form="rect" intensity={3.2} color={secondary} position={[5, -1, 0]} rotation-y={-Math.PI / 2} scale={[12, 1.2, 1]} />
        <Lightformer form="ring" intensity={2.6} color={warm} position={[2, 3, 4]} scale={2.4} />
        <Lightformer form="circle" intensity={1.6} color="#ffffff" position={[0, -4, 2]} scale={4} />
      </Environment>
    </>
  );
}

/** Post-processing tuned for holographic light: only emissive peaks bloom. */
export function HoloBloom({ intensity = 0.72 }: { intensity?: number }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom mipmapBlur luminanceThreshold={0.82} luminanceSmoothing={0.28} intensity={intensity} radius={0.72} />
    </EffectComposer>
  );
}

/**
 * GPU particle field. Every particle is a GLSL point with its own phase and size,
 * drifting through a soft flow field. No CPU matrix updates per frame.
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
      sizes[i] = 0.45 + rand() * 1.25;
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
      uSize: { value: size * 26 },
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
    <points geometry={geo} frustumCulled={false}>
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
            p.y += sin(t + aPhase) * 0.22 + mod(t * 0.12 + aPhase, 1.0) * 0.35 - 0.175;
            p.x += cos(t * 0.7 + aPhase * 1.3) * 0.12;
            p.z += sin(t * 0.6 + aPhase) * 0.12;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = uSize * aSize * uPixelRatio * (1.0 / max(0.2, -mv.z));
            vColor = aColor;
            vTwinkle = 0.55 + 0.45 * sin(uTime * 1.6 + aPhase * 5.0);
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
            float core = smoothstep(0.5, 0.0, d);
            float star = pow(core, 3.0) * 1.4 + pow(core, 8.0);
            gl_FragColor = vec4(vColor * (1.1 + star), star * vTwinkle * uOpacity);
          }
        `}
      />
    </points>
  );
}

/**
 * A subtle circular light platform used under holographic objects.
 * Rendered as a shader plane: concentric rings + radial perspective fade.
 */
export function HoloPlatform({
  y = -1.4,
  radius = 3.4,
  color = '#5fb8ff',
  opacity = 0.55,
}: {
  y?: number;
  radius?: number;
  color?: string;
  opacity?: number;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
    }),
    [color, opacity]
  );
  useFrame((state, dt) => {
    if (mat.current) mat.current.uniforms.uTime.value += dt;
  });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]}>
      <planeGeometry args={[radius * 2, radius * 2, 1, 1]} />
      <shaderMaterial
        ref={mat}
        uniforms={uniforms}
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
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            float fade = smoothstep(1.0, 0.08, r);
            float rings = 0.0;
            rings += smoothstep(0.025, 0.0, abs(fract(r * 9.0 - uTime * 0.06) - 0.5) / 9.0);
            rings += 0.45 * smoothstep(0.012, 0.0, abs(fract(r * 19.0 + uTime * 0.03) - 0.5) / 19.0);
            float spokes = smoothstep(0.92, 0.99, abs(sin(atan(p.y, p.x) * 6.0 + uTime * 0.05))) * 0.12;
            float glow = exp(-r * 3.8) * 0.42;
            float a = (rings * 0.32 + spokes + glow) * fade * uOpacity;
            gl_FragColor = vec4(uColor * (0.8 + glow * 2.2), a);
          }
        `}
      />
    </mesh>
  );
}
