'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { isMotionReduced, MOTION_EVENT } from './motionPref';

/** Routes that show a cosmos 3D scene. A move between them plays the warp. */
const COSMOS_ROUTES = ['/agents', '/knowledge', '/brain', '/twin', '/ideas/atlas'];
function isCosmosRoute(path: string): boolean {
  return COSMOS_ROUTES.some((r) => path === r || path.startsWith(r + '/'));
}

/**
 * Shared particle sky behind every app page: slow icy dust and a faint nebula.
 * Same palette as the 3D scenes, but light (2D canvas, low count) so it costs
 * almost nothing.
 */
export function CosmosBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let reduced = isMotionReduced();
    let stars: { x: number; y: number; r: number; a: number; tw: number; sp: number; hue: number; ph: number }[] = [];
    let t = 0;

    function seed() {
      const count = Math.round(Math.min(170, Math.max(70, (width * height) / 15000)));
      stars = Array.from({ length: count }, (_, i) => {
        const k = ((i * 2654435761) >>> 0) / 4294967295;
        const k2 = ((i * 40503 + 17) >>> 0) / 65535;
        return {
          x: k * width,
          y: k2 * height,
          r: 0.4 + ((i * 7919) % 100) / 100 * 1.3,
          a: 0.18 + ((i * 104729) % 100) / 100 * 0.5,
          tw: 0.3 + ((i * 31337) % 100) / 100 * 1.1,
          sp: 0.8 + ((i * 15485863) % 100) / 100 * 1.8,
          hue: ((i * 2654435761) >>> 8) % 100,
          ph: ((i * 97) % 628) / 100,
        };
      });
    }

    function resize() {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas!.width = Math.round(width * dpr);
      canvas!.height = Math.round(height * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      draw();
    }

    function draw() {
      const c = ctx!;
      c.clearRect(0, 0, width, height);
      // faint nebula wash
      const g = c.createRadialGradient(width * 0.72, height * 0.2, 0, width * 0.72, height * 0.2, Math.max(width, height) * 0.7);
      g.addColorStop(0, 'rgba(28,62,150,0.16)');
      g.addColorStop(0.45, 'rgba(14,32,88,0.07)');
      g.addColorStop(1, 'rgba(2,5,14,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, width, height);
      const g2 = c.createRadialGradient(width * 0.12, height * 0.85, 0, width * 0.12, height * 0.85, Math.max(width, height) * 0.55);
      g2.addColorStop(0, 'rgba(20,80,130,0.10)');
      g2.addColorStop(1, 'rgba(2,5,14,0)');
      c.fillStyle = g2;
      c.fillRect(0, 0, width, height);

      for (const s of stars) {
        const flicker = reduced ? 0.85 : 0.62 + 0.38 * Math.sin(t * s.tw + s.ph);
        const alpha = s.a * flicker;
        const col = s.hue < 55 ? '190,225,255' : s.hue < 82 ? '150,200,255' : '235,245,255';
        c.beginPath();
        c.fillStyle = `rgba(${col},${alpha.toFixed(3)})`;
        c.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        c.fill();
        if (s.r > 1.25) {
          const h = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 5);
          h.addColorStop(0, `rgba(140,200,255,${(alpha * 0.35).toFixed(3)})`);
          h.addColorStop(1, 'rgba(140,200,255,0)');
          c.fillStyle = h;
          c.beginPath();
          c.arc(s.x, s.y, s.r * 5, 0, Math.PI * 2);
          c.fill();
        }
      }
    }

    function frame(_now: number) {
      raf = 0;
      if (reduced || document.hidden) {
        draw();
        return;
      }
      t += 0.016;
      for (const s of stars) {
        s.y -= s.sp * 0.06;
        if (s.y < -4) s.y = height + 4;
      }
      draw();
      raf = requestAnimationFrame(frame);
    }

    function start() {
      if (!raf && !reduced && !document.hidden) raf = requestAnimationFrame(frame);
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    const onMotion = () => {
      reduced = isMotionReduced();
      t = 0;
      stars.forEach((s) => (s.y = s.y));
      stop();
      draw();
      start();
    };

    resize();
    start();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(MOTION_EVENT, onMotion);
    return () => {
      stop();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(MOTION_EVENT, onMotion);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-80" />;
}

/**
 * Short warp effect when the user moves between two cosmos 3D pages: icy
 * particles streak outward from the centre. Skipped when motion is reduced.
 */
export function CosmosRouteFlight() {
  const pathname = usePathname() || '/';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prevPath = useRef<string | null>(null);
  const playRef = useRef<((kind: 'warp') => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(1.5, window.devicePixelRatio || 1);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    type Streak = { ang: number; r: number; speed: number; len: number; col: string; w: number };
    function drawFrame(elapsed: number, duration: number) {
      const p = Math.min(1, elapsed / duration);
      ctx!.clearRect(0, 0, width, height);
      const fade = Math.sin(Math.PI * p); // ease in, out
      const cx = width / 2;
      const cy = height / 2;
      const maxR = Math.hypot(width, height) * 0.62;
      // soft blue core flash
      const g = ctx!.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.8);
      g.addColorStop(0, `rgba(120,190,255,${(0.16 * fade).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(30,90,200,${(0.07 * fade).toFixed(3)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx!.fillStyle = g;
      ctx!.fillRect(0, 0, width, height);

      const n = 130;
      const eased = p * p * (3 - 2 * p);
      for (let i = 0; i < n; i++) {
        const h = ((i * 2654435761) >>> 0) / 4294967295;
        const h2 = ((i * 40503 + 29) % 1000) / 1000;
        const ang = h * Math.PI * 2;
        const start = ((h2 + eased * (0.9 + h2)) % 1) * maxR;
        const speedK = 0.7 + h2 * 0.9;
        const len = (40 + h2 * 190) * fade * speedK;
        const r0 = start;
        const r1 = Math.min(maxR, start + len);
        const alpha = Math.min(1, fade * (0.25 + h2 * 0.7));
        const col = h2 < 0.5 ? '190,225,255' : h2 < 0.8 ? '120,185,255' : '235,245,255';
        ctx!.strokeStyle = `rgba(${col},${alpha.toFixed(3)})`;
        ctx!.lineWidth = 0.8 + h2 * 1.8;
        ctx!.beginPath();
        ctx!.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx!.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx!.stroke();
      }
    }

    playRef.current = (kind: 'warp') => {
      if (kind !== 'warp' || isMotionReduced() || document.hidden) return;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      resize();
      const duration = 820;
      const started = performance.now();
      const step = (now: number) => {
        const e = now - started;
        if (e >= duration) {
          ctx!.clearRect(0, 0, width, height);
          raf = 0;
          return;
        }
        drawFrame(e, duration);
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    return () => {
      if (raf) cancelAnimationFrame(raf);
      playRef.current = null;
    };
  }, []);

  useEffect(() => {
    const prev = prevPath.current;
    prevPath.current = pathname;
    if (prev == null) return;
    if (prev !== pathname && isCosmosRoute(prev) && isCosmosRoute(pathname)) {
      playRef.current?.('warp');
    }
  }, [pathname]);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-[95] h-full w-full" />;
}
