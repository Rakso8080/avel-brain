'use client';

import { useEffect, useRef } from 'react';

/**
 * AVEL atmosphere: a restrained procedural observatory field.
 * It is drawn with Canvas 2D (no WebGL cost), reacts gently to the cursor,
 * pauses when hidden and renders one static frame for reduced-motion users.
 */
export function AmbientField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let disposed = false;
    let visible = true;
    let last = 0;
    const pointer = { x: 0.5, y: 0.42, tx: 0.5, ty: 0.42 };
    let s = 20261223 >>> 0;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const dust = Array.from({ length: 72 }, () => ({ x: rand(), y: rand(), r: 0.35 + rand() * 1.05, p: rand() * 6.283, sp: 0.6 + rand() * 1.8 }));

    const rgb = (name: string, fallback: string) => {
      const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      const raw = value || fallback;
      // CSS variables hold space-separated channels; canvas gradients need commas.
      return raw.split(/[,\s]+/).filter(Boolean).join(', ');
    };

    function resize() {
      if (!canvas) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.35);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function contour(cx: number, cy: number, rx: number, ry: number, rot: number, alpha: number, color: string) {
      ctx!.save();
      ctx!.translate(cx, cy);
      ctx!.rotate(rot);
      ctx!.beginPath();
      ctx!.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx!.strokeStyle = `rgba(${color}, ${alpha})`;
      ctx!.lineWidth = 1;
      ctx!.stroke();
      ctx!.restore();
    }

    function draw(now: number) {
      if (!canvas || disposed) return;
      const t = now / 1000;
      pointer.x += (pointer.tx - pointer.x) * 0.035;
      pointer.y += (pointer.ty - pointer.y) * 0.035;

      const a = rgb('--env-a', '96 190 255');
      const b = rgb('--env-b', '140 120 255');
      const c = rgb('--env-c', '70 230 190');
      if (!a || !b || !c) return;

      ctx!.clearRect(0, 0, w, h);

      const base = ctx!.createLinearGradient(0, 0, w, h);
      base.addColorStop(0, '#03060c');
      base.addColorStop(0.52, '#050a13');
      base.addColorStop(1, '#04070e');
      ctx!.fillStyle = base;
      ctx!.fillRect(0, 0, w, h);

      // Deep volumetric light wells. Positions breathe slowly and follow the pointer a little.
      const px = (pointer.x - 0.5) * 90;
      const py = (pointer.y - 0.5) * 70;
      const glow = (gx: number, gy: number, radius: number, color: string, alpha: number) => {
        const g = ctx!.createRadialGradient(gx, gy, 0, gx, gy, radius);
        g.addColorStop(0, `rgba(${color}, ${alpha})`);
        g.addColorStop(0.45, `rgba(${color}, ${alpha * 0.35})`);
        g.addColorStop(1, `rgba(${color}, 0)`);
        ctx!.fillStyle = g;
        ctx!.fillRect(gx - radius, gy - radius, radius * 2, radius * 2);
      };

      const pulseA = 0.5 + Math.sin(t * 0.17) * 0.5;
      const pulseB = 0.5 + Math.cos(t * 0.13) * 0.5;
      glow(w * 0.2 + px * 0.5 + Math.sin(t * 0.08) * 40, h * 0.1 + py * 0.4, Math.max(w, 700) * 0.6, a, 0.13 + pulseA * 0.032);
      glow(w * 0.88 + px * 0.7 + Math.cos(t * 0.07) * 50, h * 0.58 + py * 0.5, Math.max(w, 700) * 0.52, b, 0.095 + pulseB * 0.028);
      glow(w * 0.46 - px * 0.4, h * 1.02 + py * 0.3, Math.max(w, 700) * 0.46, c, 0.06 + pulseA * 0.018);

      // Spectral horizon: a thin luminous atmospheric band and a receding floor plane.
      const horizonY = h * 0.74 + py * 14;
      const horizon = ctx!.createLinearGradient(0, horizonY - 90, 0, horizonY + 90);
      horizon.addColorStop(0, 'rgba(0,0,0,0)');
      horizon.addColorStop(0.5, `rgba(${a}, 0.055)`);
      horizon.addColorStop(1, 'rgba(0,0,0,0)');
      ctx!.fillStyle = horizon;
      ctx!.fillRect(0, horizonY - 90, w, 180);

      ctx!.save();
      ctx!.lineWidth = 0.65;
      ctx!.strokeStyle = `rgba(${a}, 0.032)`;
      for (let i = 0; i <= 18; i++) {
        const x = (i / 18) * w;
        const bx = w * 0.5 + (x - w * 0.5) * 2.7;
        const tx = w * 0.5 + (x - w * 0.5) * 0.16;
        ctx!.beginPath();
        ctx!.moveTo(tx, horizonY);
        ctx!.lineTo(bx, h * 1.04);
        ctx!.stroke();
      }
      for (let j = 1; j <= 12; j++) {
        const f = Math.pow(j / 12, 2.35);
        const y = horizonY + (h * 1.02 - horizonY) * f;
        ctx!.strokeStyle = `rgba(${a}, ${0.024 * (1 - f * 0.45)})`;
        ctx!.beginPath();
        ctx!.moveTo(0, y);
        ctx!.lineTo(w, y);
        ctx!.stroke();
      }
      ctx!.restore();

      // Suspended dust motes catching the volumetric light.
      for (const d of dust) {
        const drift = Math.sin(t * 0.08 * d.sp + d.p) * 26;
        const dy = Math.cos(t * 0.05 * d.sp + d.p * 1.7) * 18;
        const dx = d.x * w + drift + px * 0.3 * (d.r / 1.4);
        const dyy = d.y * h + dy + py * 0.3 * (d.r / 1.4);
        const aDust = (0.18 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.7 * d.sp + d.p))) * 0.28;
        ctx!.beginPath();
        ctx!.fillStyle = `rgba(190, 225, 255, ${aDust})`;
        ctx!.arc(dx, dyy, d.r, 0, Math.PI * 2);
        ctx!.fill();
      }

      // Magnetic observatory contours — anchored to the viewport, gently lagging the cursor.
      const cx = w * 0.68 + px * 0.55;
      const cy = h * 0.42 + py * 0.55;
      const rows = window.innerWidth < 768 ? 6 : 11;
      for (let i = 0; i < rows; i++) {
        const k = i / (rows - 1);
        const rx = 180 + k * Math.max(w, h) * 0.62;
        const ry = rx * (0.26 + k * 0.14);
        const alpha = 0.045 * (1 - k * 0.78) + (i === 0 ? 0.03 : 0);
        contour(cx, cy, rx, ry, -0.32 + Math.sin(t * 0.05 + i) * 0.014, alpha, i % 3 === 0 ? b : a);
        contour(cx, cy, rx * 0.965, ry * 0.965, -0.32 + Math.cos(t * 0.04 + i) * 0.014, alpha * 0.34, c);
      }

      // Slow data meridian: a single spectral arc sweeping across the field.
      const sweep = (t * 0.018 + 0.12) % 1;
      const gx = -w * 0.2 + sweep * w * 1.4;
      const beam = ctx!.createLinearGradient(gx - 180, 0, gx + 180, 0);
      beam.addColorStop(0, 'rgba(255,255,255,0)');
      beam.addColorStop(0.5, `rgba(${a}, 0.028)`);
      beam.addColorStop(1, 'rgba(255,255,255,0)');
      ctx!.save();
      ctx!.translate(gx, h * 0.52);
      ctx!.rotate(-0.36);
      ctx!.fillStyle = beam;
      ctx!.fillRect(-240, -h, 480, h * 2);
      ctx!.restore();

      // Pointer light: a soft optical highlight that follows the pointer across the environment.
      if (pointer.x > 0.01 && pointer.x < 0.99) {
        glow(pointer.x * w, pointer.y * h, 340, '180, 225, 255', 0.036);
      }

      // Vignette and top/bottom cinematic falloff.
      const vignette = ctx!.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.25, w * 0.5, h * 0.45, Math.max(w, h) * 0.78);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx!.fillStyle = vignette;
      ctx!.fillRect(0, 0, w, h);

    }

    // One rAF loop, capped near 30 fps. It stops completely while the tab is hidden.
    function loop(now: number) {
      raf = 0;
      if (disposed || reduced || !visible) return;
      if (now - last >= 33) {
        last = now;
        draw(now);
      }
      raf = requestAnimationFrame(loop);
    }
    function start() {
      if (!raf && !reduced && visible && !disposed) {
        last = 0;
        raf = requestAnimationFrame(loop);
      }
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    function onPointerMove(e: PointerEvent) {
      pointer.tx = e.clientX / Math.max(1, window.innerWidth);
      pointer.ty = e.clientY / Math.max(1, window.innerHeight);
    }
    function onVisibility() {
      visible = document.visibilityState === 'visible';
      if (visible) {
        draw(performance.now());
        start();
      } else {
        stop();
      }
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    function onPrefChange() {
      reduced = mq.matches;
      resize();
      if (reduced) stop();
      draw(performance.now());
      start();
    }

    resize();
    draw(performance.now());
    start();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    mq.addEventListener?.('change', onPrefChange);

    const observer = new MutationObserver(() => {
      if (reduced) draw(performance.now());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-module'] });

    return () => {
      disposed = true;
      stop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
      mq.removeEventListener?.('change', onPrefChange);
      observer.disconnect();
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <canvas ref={ref} className="ambient-canvas" />
      <div className="ambient-grain" />
      <div className="ambient-horizon" />
    </div>
  );
}
