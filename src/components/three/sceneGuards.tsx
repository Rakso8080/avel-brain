'use client';

import { Component, type ReactNode } from 'react';
import { reportClientError } from '@/lib/reportError';

let webglProbe: boolean | null = null;

/** True when this browser can create a WebGL context. The probe runs once per page load. */
export function hasWebGL(): boolean {
  if (webglProbe !== null) return webglProbe;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | WebGL2RenderingContext | null;
    webglProbe = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return webglProbe;
  } catch {
    webglProbe = false;
    return false;
  }
}

/** Hides a 3D scene that fails to start so the caller can show its 2D fallback. */
export class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    reportClientError(error, { scope: 'scene' });
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
