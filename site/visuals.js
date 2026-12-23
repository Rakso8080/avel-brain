/* AVEL BRAIN — visual engines (no dependencies, no network).
 * 1. Dreaming Brain: voxel brain drawn with WebGL2 instanced cubes, with a Canvas 2D fallback.
 * 2. Graph universes: interactive 3D-projected graphs for ideas, knowledge and AI activity.
 * Every visual reads real workspace data passed by the app. Nothing here invents events.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const force2D = () => /(?:\?|&)nogl=1\b/.test(location.search);
  const controllers = [];
  let lastEvent = null;
  const FONT = '"Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

  function register(c) {
    controllers.push(c);
    // A view may remount right after a real event (for example the dashboard after a briefing).
    // Replay that one fresh event so the reaction stays visible instead of dying with the old controller.
    if (lastEvent && performance.now() - lastEvent.at < 3000 && typeof c.pulse === 'function') {
      const evt = lastEvent.evt;
      setTimeout(() => {
        if (!c.alive) return;
        try {
          c.pulse(evt);
        } catch {
          /* ignore */
        }
      }, 160);
    }
    return c;
  }
  function unregister(c) {
    const i = controllers.indexOf(c);
    if (i >= 0) controllers.splice(i, 1);
  }
  function disposeAll() {
    for (const c of controllers.splice(0)) {
      try {
        c.destroy();
      } catch {
        /* ignore */
      }
    }
  }
  function emit(evt) {
    if (!evt) return;
    lastEvent = { evt, at: performance.now() };
    for (const c of controllers) {
      if (c.alive && typeof c.pulse === 'function') {
        try {
          c.pulse(evt);
        } catch {
          /* ignore */
        }
      }
    }
  }

  /* ───────────────────────────── matrix helpers ───────────────────────────── */

  function m4mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }
  function m4persp(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    const nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function m4rotY(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
  }
  function m4rotX(a) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
  }
  function m4trans(x, y, z) {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  }
  function makeProjector(vp, w, h) {
    return function (x, y, z) {
      const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (cw <= 0.001) return null;
      const cx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw;
      const cy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw;
      return { x: (cx * 0.5 + 0.5) * w, y: (1 - (cy * 0.5 + 0.5)) * h, w: cw };
    };
  }

  /* ───────────────────────────── voxel brain geometry ───────────────────────────── */

  function buildVoxels(res) {
    const span = 1.32;
    const step = (span * 2) / res;
    const half = step * 0.86;
    const vox = [];
    for (let ix = 0; ix < res; ix++) {
      const x = -span + (ix + 0.5) * step;
      for (let iy = 0; iy < res; iy++) {
        const y = -span + (iy + 0.5) * step + 0.1;
        for (let iz = 0; iz < res; iz++) {
          const z = -span + (iz + 0.5) * step;
          const ex = x / 0.98;
          const ey = (y - 0.08) / 0.8;
          const ez = (z + 0.02) / 0.9;
          const r0 = Math.sqrt(ex * ex + ey * ey + ez * ez);
          const fold =
            0.075 * Math.sin(x * 8.2 + Math.sin(z * 5.2 + y * 4.1) * 1.9) * Math.sin(z * 7.6 + y * 6.2) +
            0.05 * Math.sin(y * 10.5 + z * 6.4) +
            0.035 * Math.sin(x * 11.5 - z * 4.3);
          const r = r0 + fold;
          const inCerebrum = Math.abs(x) > 0.06 && r < 1 && r > 0.775 && y > -0.52;
          const qx = x / 0.5;
          const qy = (y + 0.68) / 0.27;
          const qz = (z + 0.56) / 0.38;
          const r2 = Math.sqrt(qx * qx + qy * qy + qz * qz) + 0.07 * Math.sin(y * 24 + z * 8);
          const inCereb = Math.abs(x) > 0.045 && r2 < 1 && r2 > 0.7 && y < -0.3;
          const stemX = x / 0.13;
          const stemZ = (z + 0.2 - (y + 0.5) * 0.28) / 0.14;
          const inStem = y <= -0.3 && y > -1.14 && stemX * stemX + stemZ * stemZ < 1 && (y > -0.92 || stemX * stemX + stemZ * stemZ > 0.3);
          if (!inCerebrum && !inCereb && !inStem) continue;
          const region = inCereb ? 1 : inStem ? 2 : 0;
          const tone = clamp(0.5 + fold * 6, 0, 1);
          const seed = ((ix * 73 + iy * 37 + iz * 17) % 100) / 100;
          vox.push({ x, y, z, s: half, region, tone, seed });
        }
      }
    }
    return { vox, step };
  }
  function voxColor(v) {
    if (v.region === 1) return [0.2 + 0.2 * v.tone, 0.4 + 0.24 * v.tone, 0.66 + 0.22 * v.tone];
    if (v.region === 2) return [0.28 + 0.16 * v.tone, 0.44 + 0.2 * v.tone, 0.64 + 0.22 * v.tone];
    const side = v.x > 0 ? 1 : 0.88;
    return [(0.18 + 0.28 * v.tone) * side, (0.38 + 0.32 * v.tone) * side, (0.66 + 0.3 * v.tone) * side];
  }
  const KIND_COLORS = {
    idea: '#8fd6ff',
    project: '#96a9ff',
    note: '#67f0d0',
    concept: '#ffce7a',
    worker: '#7fb6ff',
    provider: '#9fe9c9',
    hub: '#ffffff',
    chat: '#ffffff',
  };
  function kindColor(kind) {
    return KIND_COLORS[kind] || '#8fd6ff';
  }
  function markerSpots(n) {
    const spots = [];
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / Math.max(1, n);
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const th = i * 2.399963 + 0.7;
      const dir = [Math.cos(th) * rad, y * 0.82 + 0.06, Math.sin(th) * rad];
      spots.push({ dir, pos: [dir[0] * 1.26, dir[1] * 1.26, dir[2] * 1.26] });
    }
    // Spread the first few markers to the front so the default view shows them.
    const front = [
      [0.38, 0.42, 0.86],
      [-0.44, 0.28, 0.84],
      [0.12, 0.62, 0.74],
      [-0.22, -0.28, 0.9],
      [0.62, -0.1, 0.62],
      [-0.66, -0.02, 0.56],
    ];
    for (let i = 0; i < Math.min(front.length, n); i++) {
      const d = front[i];
      spots[i] = { dir: d, pos: [d[0] * 1.26, d[1] * 1.26, d[2] * 1.26] };
    }
    return spots;
  }

  /* ───────────────────────────── Dreaming Brain ───────────────────────────── */

  function mountBrain(container, opts = {}) {
    if (!container) return null;
    container.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'viz-layer';
    const glc = document.createElement('canvas');
    glc.className = 'viz-canvas viz-gl';
    glc.setAttribute('aria-hidden', 'true');
    const ov = document.createElement('canvas');
    ov.className = 'viz-canvas viz-overlay';
    ov.tabIndex = 0;
    ov.setAttribute('role', 'application');
    ov.setAttribute('aria-label', 'Dreaming Brain. Drag to rotate. Use the node list below the view to select an idea, project or note.');
    wrap.append(glc, ov);
    container.appendChild(wrap);

    const small = Math.min(window.innerWidth, window.innerHeight) < 700 || (navigator.hardwareConcurrency || 4) <= 4;
    const res = small ? 25 : 34;
    const { vox, step } = buildVoxels(res);
    const colors = vox.map((v) => voxColor(v));
    const ovc = ov.getContext('2d');
    const reduce = reduceMotion();
    const C = {
      alive: true,
      mode: 'canvas',
      kind: 'brain',
      voxelCount: vox.length,
      container,
      nodes: [],
      links: [],
      markers: {},
      selectedId: '',
      hoverId: '',
      yaw: -0.42,
      pitch: 0.16,
      targetYaw: null,
      targetPitch: null,
      zoom: 1,
      dist: small ? 4.05 : 3.42,
      focused: false,
      w: 0,
      h: 0,
      dpr: 1,
      dirty: true,
      pulses: [],
      fired: [],
      lastMove: 0,
      dragging: false,
      pointers: new Map(),
      pinch: 0,
      raf: 0,
      visible: true,
      t0: performance.now(),
      gl: null,
      program: null,
      buffers: null,
      locations: null,
    };

    function setNodes(nodes, links) {
      C.nodes = Array.isArray(nodes) ? nodes.slice(0, 12) : [];
      C.links = Array.isArray(links) ? links.filter((l) => l && l.a && l.b) : [];
      const spots = markerSpots(C.nodes.length);
      C.markers = {};
      C.nodes.forEach((n, i) => {
        C.markers[n.id] = { node: n, pos: spots[i].pos, dir: spots[i].dir, energy: 0 };
      });
      if (C.selectedId && !C.markers[C.selectedId]) C.selectedId = '';
      C.dirty = true;
    }
    setNodes(opts.nodes, opts.links);

    /* ── WebGL2 path ── */
    function initGL() {
      if (force2D()) return false;
      let gl = null;
      try {
        gl = glc.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
      } catch {
        gl = null;
      }
      if (!gl || !window.WebGL2RenderingContext) return false;
      const vs = `#version 300 es
        precision highp float;
        layout(location=0) in vec3 aCube;
        layout(location=1) in vec3 aNormal;
        layout(location=2) in vec3 aOffset;
        layout(location=3) in float aScale;
        layout(location=4) in vec3 aColor;
        layout(location=5) in float aSeed;
        uniform mat4 uVP;
        uniform float uTime;
        uniform vec3 uPulsePos[3];
        uniform float uPulseT[3];
        uniform float uPulseS[3];
        out vec3 vNormal;
        out vec3 vColor;
        out float vBright;
        void main() {
          vec3 world = aOffset + aCube * aScale;
          vNormal = aNormal;
          float pulse = 0.0;
          for (int i = 0; i < 3; i++) {
            float age = uTime - uPulseT[i];
            if (age > 0.0 && age < 1.7) {
              float dist = distance(aOffset, uPulsePos[i]);
              float ring = age * 3.1;
              pulse += exp(-pow((dist - ring) * 6.5, 2.0)) * (1.0 - age / 1.7) * uPulseS[i];
            }
          }
          pulse = clamp(pulse, 0.0, 1.4);
          vBright = 0.86 + 0.13 * sin(uTime * 1.25 + aSeed * 6.2831) + pulse * 1.5;
          vColor = mix(aColor, vec3(0.52, 0.86, 1.0), clamp(pulse, 0.0, 1.0) * 0.85);
          gl_Position = uVP * vec4(world, 1.0);
        }`;
      const fs = `#version 300 es
        precision highp float;
        in vec3 vNormal;
        in vec3 vColor;
        in float vBright;
        out vec4 outColor;
        void main() {
          vec3 n = normalize(vNormal);
          float key = max(dot(n, normalize(vec3(0.35, 0.8, 0.6))), 0.0);
          float fillL = max(dot(n, normalize(vec3(-0.6, -0.25, 0.45))), 0.0);
          float rim = pow(1.0 - abs(n.z), 2.0);
          vec3 col = vColor * (0.34 + 0.52 * key + 0.2 * fillL) * vBright;
          col += vec3(0.22, 0.52, 0.95) * rim * 0.42;
          outColor = vec4(col, 1.0);
        }`;
      function compile(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          gl.deleteShader(s);
          return null;
        }
        return s;
      }
      const v = compile(gl.VERTEX_SHADER, vs);
      const f = compile(gl.FRAGMENT_SHADER, fs);
      if (!v || !f) return false;
      const prog = gl.createProgram();
      gl.attachShader(prog, v);
      gl.attachShader(prog, f);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
      gl.deleteShader(v);
      gl.deleteShader(f);

      const cube = [];
      const norms = [];
      const faces = [
        [[1, 0, 0], [[0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [0.5, -0.5, 0.5]]],
        [[-1, 0, 0], [[-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5], [-0.5, -0.5, -0.5]]],
        [[0, 1, 0], [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]]],
        [[0, -1, 0], [[-0.5, -0.5, 0.5], [-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5]]],
        [[0, 0, 1], [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]]],
        [[0, 0, -1], [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]]],
      ];
      for (const [n, q] of faces) {
        for (const idx of [0, 1, 2, 0, 2, 3]) {
          cube.push(...q[idx]);
          norms.push(...n);
        }
      }
      const mkBuf = (data, target) => {
        const b = gl.createBuffer();
        gl.bindBuffer(target || gl.ARRAY_BUFFER, b);
        gl.bufferData(target || gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        return b;
      };
      const offsets = new Float32Array(vox.length * 3);
      const scales = new Float32Array(vox.length);
      const cols = new Float32Array(vox.length * 3);
      const seeds = new Float32Array(vox.length);
      for (let i = 0; i < vox.length; i++) {
        offsets[i * 3] = vox[i].x;
        offsets[i * 3 + 1] = vox[i].y;
        offsets[i * 3 + 2] = vox[i].z;
        scales[i] = vox[i].s;
        cols[i * 3] = colors[i][0];
        cols[i * 3 + 1] = colors[i][1];
        cols[i * 3 + 2] = colors[i][2];
        seeds[i] = vox[i].seed;
      }
      const buffers = {
        cube: mkBuf(new Float32Array(cube)),
        norm: mkBuf(new Float32Array(norms)),
        offset: mkBuf(offsets),
        scale: mkBuf(scales),
        color: mkBuf(cols),
        seed: mkBuf(seeds),
      };
      gl.useProgram(prog);
      const bind = (buf, loc, size, divisor) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        if (divisor) gl.vertexAttribDivisor(loc, divisor);
      };
      bind(buffers.cube, 0, 3, 0);
      bind(buffers.norm, 1, 3, 0);
      bind(buffers.offset, 2, 3, 1);
      bind(buffers.scale, 3, 1, 1);
      bind(buffers.color, 4, 3, 1);
      bind(buffers.seed, 5, 1, 1);
      C.gl = gl;
      C.program = prog;
      C.buffers = buffers;
      C.loc = {
        vp: gl.getUniformLocation(prog, 'uVP'),
        time: gl.getUniformLocation(prog, 'uTime'),
        pulsePos: gl.getUniformLocation(prog, 'uPulsePos[0]'),
        pulseT: gl.getUniformLocation(prog, 'uPulseT[0]'),
        pulseS: gl.getUniformLocation(prog, 'uPulseS[0]'),
      };
      C.mode = 'webgl';
      return true;
    }
    const glOK = initGL();

    function resize() {
      const rect = container.getBoundingClientRect();
      const w = Math.max(120, Math.round(rect.width));
      const h = Math.max(160, Math.round(rect.height));
      C.w = w;
      C.h = h;
      C.dpr = Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.6);
      glc.width = Math.round(w * C.dpr);
      glc.height = Math.round(h * C.dpr);
      ov.width = Math.round(w * C.dpr);
      ov.height = Math.round(h * C.dpr);
      ovc.setTransform(C.dpr, 0, 0, C.dpr, 0, 0);
      C.dirty = true;
    }

    function viewMatrix() {
      const dist = C.dist / C.zoom;
      return m4mul(m4trans(0, 0, -dist), m4mul(m4rotX(C.pitch), m4mul(m4rotY(C.yaw), m4trans(0, 0.04, 0))));
    }
    function currentVP() {
      const aspect = C.w / Math.max(1, C.h);
      return m4mul(m4persp((42 * Math.PI) / 180, aspect, 0.1, 40), viewMatrix());
    }

    function drawOverlay(tSec, vp, project) {
      const w = C.w;
      const h = C.h;
      ovc.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;

      // Faint orbital rings for a laboratory feel.
      const ringR = Math.min(w, h) * 0.44 * clamp(C.zoom, 0.7, 1.5);
      ovc.save();
      ovc.translate(cx, cy + Math.min(w, h) * 0.015);
      ovc.rotate(-0.22);
      for (const [k, alpha] of [[1, 0.1], [1.28, 0.06]]) {
        ovc.strokeStyle = `rgba(120,190,255,${alpha})`;
        ovc.lineWidth = 1;
        ovc.beginPath();
        ovc.ellipse(0, 0, ringR * k, ringR * 0.24 * k, 0, 0, TAU);
        ovc.stroke();
      }
      ovc.restore();

      // Links between real nodes.
      for (const link of C.links) {
        const a = C.markers[link.a];
        const b = C.markers[link.b];
        if (!a || !b) continue;
        const pa = project(a.pos[0], a.pos[1], a.pos[2]);
        const pb = project(b.pos[0], b.pos[1], b.pos[2]);
        if (!pa || !pb) continue;
        const hot = C.selectedId && (link.a === C.selectedId || link.b === C.selectedId);
        const mx = (pa.x + pb.x) / 2;
        const my = (pa.y + pb.y) / 2;
        const dx = mx - cx;
        const dy = my - cy;
        const qx = mx + dx * 0.42;
        const qy = my + dy * 0.42 - 14;
        ovc.strokeStyle = hot ? 'rgba(150,220,255,0.85)' : 'rgba(130,180,240,0.22)';
        ovc.lineWidth = hot ? 1.5 : 1;
        ovc.beginPath();
        ovc.moveTo(pa.x, pa.y);
        ovc.quadraticCurveTo(qx, qy, pb.x, pb.y);
        ovc.stroke();
      }

      // Pulse rings at targets.
      const now = tSec;
      for (const p of C.pulses) {
        const age = now - p.start;
        if (age < 0 || age > p.dur) continue;
        const ph = age / p.dur;
        const m = C.markers[p.targetId];
        const pt = m ? project(m.pos[0], m.pos[1], m.pos[2]) : null;
        const px = pt ? pt.x : cx;
        const py = pt ? pt.y : cy + 10;
        ovc.strokeStyle = p.color;
        ovc.globalAlpha = (1 - ph) * 0.55;
        ovc.lineWidth = 1.6;
        ovc.beginPath();
        ovc.arc(px, py, 8 + ph * 42, 0, TAU);
        ovc.stroke();
        ovc.globalAlpha = 1;
        // travelling spark
        const from = p.from;
        const to = [m ? m.pos[0] : 0, m ? m.pos[1] : 0, m ? m.pos[2] : 0];
        const fx = lerp(from[0], to[0], ph);
        const fy = lerp(from[1], to[1], ph);
        const fz = lerp(from[2], to[2], ph);
        const ps = project(fx, fy, fz);
        if (ps) {
          ovc.fillStyle = p.color;
          ovc.globalAlpha = 0.9 - ph * 0.5;
          ovc.beginPath();
          ovc.arc(ps.x, ps.y, 2.6, 0, TAU);
          ovc.fill();
          ovc.globalAlpha = 1;
        }
      }

      // Node markers & labels.
      const entries = Object.values(C.markers)
        .map((m) => ({ m, p: project(m.pos[0], m.pos[1], m.pos[2]) }))
        .filter((e) => e.p);
      entries.sort((a, b) => a.p.w - b.p.w);
      for (const { m, p } of entries) {
        const sel = m.node.id === C.selectedId;
        const hov = m.node.id === C.hoverId;
        const color = m.node.color || kindColor(m.node.kind);
        const back = p.w > (C.dist / C.zoom) * 0.98;
        if (back && !sel && !hov) continue;
        const pulse = reduce ? 0 : Math.max(0, Math.sin(tSec * 2.2 + (m.node.id.length % 5))) * 0.25;
        ovc.globalAlpha = back ? 0.4 : 1;
        ovc.fillStyle = color;
        ovc.shadowColor = color;
        ovc.shadowBlur = sel || hov ? 16 : 8;
        const r = sel || hov ? 5 : 3.4;
        ovc.beginPath();
        ovc.moveTo(p.x, p.y - r - 1);
        ovc.lineTo(p.x + r + 1, p.y);
        ovc.lineTo(p.x, p.y + r + 1);
        ovc.lineTo(p.x - r - 1, p.y);
        ovc.closePath();
        ovc.fill();
        ovc.shadowBlur = 0;
        if (sel || hov) {
          ovc.strokeStyle = color;
          ovc.globalAlpha = (back ? 0.4 : 1) * (0.55 + pulse);
          ovc.lineWidth = 1.2;
          ovc.beginPath();
          ovc.arc(p.x, p.y, sel ? 11 + pulse * 8 : 9, 0, TAU);
          ovc.stroke();
          ovc.globalAlpha = back ? 0.6 : 1;
          const label = String(m.node.labelText || m.node.title || (typeof m.node.label === 'string' ? m.node.label : '') || m.node.id);
          const sub = m.node.sub || '';
          ovc.font = `600 11.5px ${FONT}`;
          const tw = Math.min(190, ovc.measureText(label).width);
          ovc.font = `500 10px ${FONT}`;
          const sw = sub ? Math.min(170, ovc.measureText(sub).width) : 0;
          const bw = Math.max(tw, sw) + 18;
          const bh = sub ? 36 : 24;
          let bx = clamp(p.x + 14, 6, w - bw - 6);
          let by = clamp(p.y - bh - 8, 6, h - bh - 6);
          if (p.x + 14 + bw > w - 6) bx = clamp(p.x - bw - 14, 6, w - bw - 6);
          ovc.fillStyle = 'rgba(5,10,18,0.86)';
          ovc.strokeStyle = 'rgba(140,200,255,0.35)';
          ovc.lineWidth = 1;
          roundRect(ovc, bx, by, bw, bh, 8);
          ovc.fill();
          ovc.stroke();
          ovc.fillStyle = '#eaf3ff';
          ovc.font = `600 11.5px ${FONT}`;
          ovc.textBaseline = 'top';
          ovc.fillText(truncate(ovc, label, bw - 16), bx + 9, by + 5);
          if (sub) {
            ovc.fillStyle = 'rgba(160,190,225,0.92)';
            ovc.font = `500 10px ${FONT}`;
            ovc.fillText(truncate(ovc, sub, bw - 16), bx + 9, by + 19);
          }
        }
        ovc.globalAlpha = 1;
      }
    }
    function roundRect(c, x, y, w, h, r) {
      c.beginPath();
      c.moveTo(x + r, y);
      c.lineTo(x + w - r, y);
      c.quadraticCurveTo(x + w, y, x + w, y + r);
      c.lineTo(x + w, y + h - r);
      c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      c.lineTo(x + r, y + h);
      c.quadraticCurveTo(x, y + h, x, y + h - r);
      c.lineTo(x, y + r);
      c.quadraticCurveTo(x, y, x + r, y);
      c.closePath();
    }
    function truncate(c, text, maxW) {
      const s = String(text || '');
      if (c.measureText(s).width <= maxW) return s;
      let out = s;
      while (out.length > 2 && c.measureText(out + '…').width > maxW) out = out.slice(0, -1);
      return out + '…';
    }

    function drawCanvas2D(tSec, vp, project) {
      const c2 = C.fallbackCtx || (C.fallbackCtx = glc.getContext('2d'));
      if (!c2) return;
      c2.setTransform(C.dpr, 0, 0, C.dpr, 0, 0);
      c2.clearRect(0, 0, C.w, C.h);
      const items = [];
      for (let i = 0; i < vox.length; i++) {
        const p = project(vox[i].x, vox[i].y, vox[i].z);
        if (p) items.push({ x: p.x, y: p.y, w: p.w, i });
      }
      items.sort((a, b) => b.w - a.w);
      const scale = (Math.min(C.w, C.h) / 380) * C.zoom;
      for (const it of items) {
        const v = vox[it.i];
        const col = colors[it.i];
        const depress = clamp(1.2 - it.w / (C.dist / C.zoom) * 0.45, 0.55, 1.25);
        const s = Math.max(1.4, step * 24 * scale * (3.08 / it.w) * 0.95);
        const sh = (0.62 + v.tone * 0.55) * depress;
        c2.fillStyle = `rgb(${Math.round(clamp(col[0] * 255 * sh, 20, 235))},${Math.round(clamp(col[1] * 255 * sh, 40, 245))},${Math.round(clamp(col[2] * 255 * sh, 70, 255))})`;
        c2.fillRect(it.x - s / 2, it.y - s / 2, s, s);
      }
    }

    function draw() {
      const tSec = (performance.now() - C.t0) / 1000;
      const vp = currentVP();
      const project = makeProjector(vp, C.w, C.h);
      if (glOK && C.gl) {
        const gl = C.gl;
        gl.viewport(0, 0, glc.width, glc.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.useProgram(C.program);
        gl.uniformMatrix4fv(C.loc.vp, false, vp);
        gl.uniform1f(C.loc.time, tSec);
        const pp = new Float32Array(9);
        const pt = new Float32Array(3);
        const ps = new Float32Array(3);
        const maxP = C.pulses.slice(-3);
        maxP.forEach((p, idx) => {
          const m = C.markers[p.targetId];
          if (m) {
            pp[idx * 3] = m.pos[0];
            pp[idx * 3 + 1] = m.pos[1];
            pp[idx * 3 + 2] = m.pos[2];
          } else {
            pp[idx * 3 + 2] = 1;
          }
          pt[idx] = p.start;
          ps[idx] = p.strength || 1;
        });
        gl.uniform3fv(C.loc.pulsePos, pp);
        gl.uniform1fv(C.loc.pulseT, pt);
        gl.uniform1fv(C.loc.pulseS, ps);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, vox.length);
      } else {
        drawCanvas2D(tSec, vp, project);
      }
      drawOverlay(tSec, vp, project);
      C.fired = C.pulses.filter((p) => tSec - p.start < p.dur + 0.1);
    }
    C.pulses = C.fired;

    function loop() {
      if (!C.alive) return;
      if (!C.visible || document.hidden) {
        C.raf = requestAnimationFrame(loop);
        return;
      }
      const now = performance.now();
      const tSec = (now - C.t0) / 1000;
      if (C.targetYaw != null) {
        const dy = shortestAngle(C.yaw, C.targetYaw);
        C.yaw += dy * 0.09;
        if (Math.abs(dy) < 0.004) {
          C.yaw = C.targetYaw;
          C.targetYaw = null;
        }
        C.dirty = true;
      }
      if (C.targetPitch != null) {
        C.pitch += (C.targetPitch - C.pitch) * 0.09;
        if (Math.abs(C.targetPitch - C.pitch) < 0.004) {
          C.pitch = C.targetPitch;
          C.targetPitch = null;
        }
        C.dirty = true;
      }
      if (!reduce && !C.dragging && C.pointers.size === 0 && !C.targetYaw && now - C.lastMove > 1400) {
        C.yaw += 0.0032;
        C.dirty = true;
      }
      const live = C.pulses.some((p) => tSec - p.start < p.dur + 0.05);
      if (live) C.dirty = true;
      if (!reduce || C.dirty) {
        draw();
        C.dirty = false;
      }
      C.pulses = C.pulses.filter((p) => tSec - p.start < p.dur + 0.1);
      C.raf = requestAnimationFrame(loop);
    }
    function shortestAngle(a, b) {
      let d = (b - a) % TAU;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      return d;
    }

    function pick(x, y) {
      const project = makeProjector(currentVP(), C.w, C.h);
      let best = null;
      let bestD = 20;
      for (const m of Object.values(C.markers)) {
        const p = project(m.pos[0], m.pos[1], m.pos[2]);
        if (!p) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) {
          bestD = d;
          best = m;
        }
      }
      return best ? best.node : null;
    }
    function faceNode(id) {
      const m = C.markers[id];
      if (!m) return;
      const d = m.dir;
      C.targetYaw = Math.atan2(-d[0], d[2]);
      C.targetPitch = clamp(-Math.asin(clamp(d[1] / Math.hypot(d[0], d[1], d[2]), -1, 1)) * 0.7 + 0.1, -0.7, 0.7);
      C.zoom = Math.max(C.zoom, 1.05);
      C.dirty = true;
    }
    function select(id, doFace) {
      C.selectedId = C.markers[id] ? id : '';
      if (C.selectedId && doFace) faceNode(id);
      C.dirty = true;
      if (opts.onSelect) opts.onSelect(C.selectedId ? C.markers[id].node : null);
      render();
    }
    function pulse(evt) {
      if (!C.alive) return;
      const nowSec = (performance.now() - C.t0) / 1000;
      let nodeId = evt && evt.nodeId && C.markers[evt.nodeId] ? evt.nodeId : '';
      const action = String((evt && evt.action) || '');
      const ref = evt && evt.ref ? String(evt.ref) : '';
      if (!nodeId && ref) {
        const cands = action.startsWith('idea')
          ? ['idea:' + ref, 'note:' + ref]
          : action.startsWith('project') || action.startsWith('task')
            ? ['project:' + ref, 'idea:' + ref]
            : action.startsWith('note')
              ? ['note:' + ref]
              : ['idea:' + ref, 'project:' + ref, 'note:' + ref];
        nodeId = cands.find((id) => C.markers[id]) || '';
      }
      if (!nodeId) {
        const pref = action.startsWith('idea') ? 'idea' : action.startsWith('project') || action.startsWith('task') ? 'project' : action.startsWith('note') ? 'note' : '';
        const hit = pref ? C.nodes.find((n) => n.kind === pref) : null;
        nodeId = hit ? hit.id : '';
      }
      const m = nodeId ? C.markers[nodeId] : null;
      const color = evt.action === 'ai.error' ? '#ff8a95' : kindColor(m ? m.node.kind : 'idea');
      const from = m ? [m.dir[0] * 2.7, m.dir[1] * 2.7, m.dir[2] * 2.7 + 0.6] : [0.4, 0.8, 2.4];
      C.pulses.push({ targetId: nodeId, from, start: nowSec, dur: 1.5, color, strength: evt.action === 'ai.error' ? 1 : 0.9 });
      if (C.pulses.length > 4) C.pulses = C.pulses.slice(-4);
      C.dirty = true;
    }
    function render() {
      if (!C.w) resize();
      draw();
    }

    function onPointerDown(e) {
      if (!C.pointers.size) ov.focus({ preventScroll: true });
      C.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        ov.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      C.dragging = false;
      C.down = { x: e.clientX, y: e.clientY, moved: 0, yaw: C.yaw, pitch: C.pitch, zoom: C.zoom };
      C.lastMove = performance.now();
      if (C.pointers.size === 2) {
        const pts = Array.from(C.pointers.values());
        C.pinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
      e.preventDefault();
    }
    function onPointerMove(e) {
      const rect = ov.getBoundingClientRect();
      if (C.pointers.has(e.pointerId)) {
        C.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (C.pointers.size === 2) {
          const pts = Array.from(C.pointers.values());
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (C.pinch > 0) C.zoom = clamp(C.zoom * (d / C.pinch), 0.65, 2.2);
          C.pinch = d;
          C.lastMove = performance.now();
          C.dirty = true;
          return;
        }
        if (C.down) {
          const dx = e.clientX - C.down.x;
          const dy = e.clientY - C.down.y;
          C.down.moved = Math.max(C.down.moved, Math.hypot(dx, dy));
          if (C.down.moved > 4) {
            C.dragging = true;
            C.targetYaw = null;
            C.targetPitch = null;
            C.yaw = C.down.yaw + dx * 0.0075;
            C.pitch = clamp(C.down.pitch - dy * 0.0055, -1.05, 1.05);
            C.lastMove = performance.now();
            C.dirty = true;
          }
        }
        return;
      }
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = pick(x, y);
      const id = hit ? hit.id : '';
      ov.style.cursor = id ? 'pointer' : 'grab';
      if (id !== C.hoverId) {
        C.hoverId = id;
        C.dirty = true;
      }
    }
    function onPointerUp(e) {
      const wasDragging = C.dragging;
      const down = C.down;
      C.pointers.delete(e.pointerId);
      try {
        ov.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (C.pointers.size < 2) C.pinch = 0;
      C.dragging = false;
      C.down = null;
      C.lastMove = performance.now();
      if (!wasDragging && down && down.moved <= 4) {
        const rect = ov.getBoundingClientRect();
        const hit = pick(e.clientX - rect.left, e.clientY - rect.top);
        select(hit ? hit.id : '', false);
      }
    }
    function onWheel(e) {
      if (!C.focused) return;
      e.preventDefault();
      C.zoom = clamp(C.zoom * Math.exp(-e.deltaY * 0.0012), 0.65, 2.2);
      C.lastMove = performance.now();
      C.dirty = true;
    }
    function onKey(e) {
      if (e.key === 'ArrowLeft') {
        C.targetYaw = C.yaw - 0.3;
        C.lastMove = performance.now();
        e.preventDefault();
      } else if (e.key === 'ArrowRight') {
        C.targetYaw = C.yaw + 0.3;
        C.lastMove = performance.now();
        e.preventDefault();
      } else if (e.key === '+' || e.key === '=') {
        C.zoom = clamp(C.zoom * 1.15, 0.65, 2.2);
        C.dirty = true;
      } else if (e.key === '-') {
        C.zoom = clamp(C.zoom / 1.15, 0.65, 2.2);
        C.dirty = true;
      }
    }
    ov.addEventListener('pointerdown', onPointerDown);
    ov.addEventListener('pointermove', onPointerMove);
    ov.addEventListener('pointerup', onPointerUp);
    ov.addEventListener('pointercancel', onPointerUp);
    ov.addEventListener('pointerleave', () => {
      if (C.hoverId) {
        C.hoverId = '';
        C.dirty = true;
      }
    });
    ov.addEventListener('wheel', onWheel, { passive: false });
    ov.addEventListener('keydown', onKey);
    ov.addEventListener('focus', () => {
      C.focused = true;
      wrap.classList.add('is-focused');
    });
    ov.addEventListener('blur', () => {
      C.focused = false;
      wrap.classList.remove('is-focused');
    });

    let ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(() => {
        resize();
        if (reduce) render();
      });
      ro.observe(container);
    } else {
      window.addEventListener('resize', resize);
    }
    let io = null;
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(
        (entries) => {
          C.visible = entries.some((en) => en.isIntersecting);
          if (C.visible) C.dirty = true;
        },
        { threshold: 0.02 }
      );
      io.observe(container);
    }

    C.select = select;
    C.pulse = pulse;
    C.resize = resize;
    C.zoomBy = (f) => {
      C.zoom = clamp(C.zoom * f, 0.65, 2.2);
      C.lastMove = performance.now();
      C.dirty = true;
    };
    C.resetView = () => {
      C.targetYaw = -0.42;
      C.targetPitch = 0.16;
      C.zoom = 1;
      C.dirty = true;
    };
    C.setNodes = setNodes;
    C.pointAt = faceNode;
    C.destroy = () => {
      C.alive = false;
      unregister(C);
      cancelAnimationFrame(C.raf);
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      ov.removeEventListener('pointerdown', onPointerDown);
      ov.removeEventListener('pointermove', onPointerMove);
      ov.removeEventListener('pointerup', onPointerUp);
      ov.removeEventListener('pointercancel', onPointerUp);
      ov.removeEventListener('wheel', onWheel);
      ov.removeEventListener('keydown', onKey);
      const gl = C.gl;
      if (gl) {
        try {
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {
          /* ignore */
        }
      }
      container.innerHTML = '';
    };

    resize();
    render();
    if (!reduce) C.raf = requestAnimationFrame(loop);
    else {
      // Render a few frames so pulses still animate with reduced motion off, and redraw on demand.
      const reducedKick = () => {
        if (!C.alive) return;
        const tSec = (performance.now() - C.t0) / 1000;
        const live = C.pulses.some((p) => tSec - p.start < p.dur + 0.05);
        if (live || C.dirty) {
          draw();
          C.dirty = false;
          C.pulses = C.pulses.filter((p) => tSec - p.start < p.dur + 0.1);
        }
        C.raf = requestAnimationFrame(reducedKick);
      };
      C.raf = requestAnimationFrame(reducedKick);
    }
    register(C);
    return C;
  }

  /* ───────────────────────────── 3D graph universe ───────────────────────────── */

  function mountGraph(container, opts = {}) {
    if (!container) return null;
    container.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.className = 'graph-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', opts.ariaLabel || 'Interactive 3D graph. Use the lists beside or below the view for keyboard access.');
    container.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const reduce = reduceMotion();
    const G = {
      alive: true,
      kind: 'graph',
      mode: 'canvas2d',
      container,
      canvas,
      data: { nodes: [], links: [], radius: 5.4 },
      proj: {},
      screen: {},
      selectedId: '',
      hoverId: '',
      yaw: opts.yaw != null ? opts.yaw : -0.38,
      pitch: opts.pitch != null ? opts.pitch : 0.3,
      zoom: opts.zoom != null ? opts.zoom : 1,
      w: 0,
      h: 0,
      dpr: 1,
      dirty: true,
      visible: true,
      beams: [],
      energy: {},
      raf: 0,
      pointers: new Map(),
      pinch: 0,
      down: null,
      lastMove: 0,
      dragging: false,
      t0: performance.now(),
      destroyed: false,
    };

    function setData(data) {
      G.data = {
        nodes: Array.isArray(data && data.nodes) ? data.nodes.filter((n) => n && n.id && Array.isArray(n.pos)) : [],
        links: Array.isArray(data && data.links) ? data.links.filter((l) => l && l.a && l.b) : [],
        radius: (data && data.radius) || 5.4,
      };
      if (G.selectedId && !G.data.nodes.some((n) => n.id === G.selectedId)) G.selectedId = '';
      G.dirty = true;
    }
    setData(opts.data);

    function resize() {
      const rect = container.getBoundingClientRect();
      const w = Math.max(160, Math.round(rect.width));
      const h = Math.max(200, Math.round(rect.height));
      G.w = w;
      G.h = h;
      G.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * G.dpr);
      canvas.height = Math.round(h * G.dpr);
      G.dirty = true;
    }

    function compute() {
      const w = G.w;
      const h = G.h;
      const cx = w / 2;
      const cy = h / 2;
      const R = G.data.radius || 5.4;
      const cyaw = Math.cos(G.yaw);
      const syaw = Math.sin(G.yaw);
      const cp = Math.cos(G.pitch);
      const sp = Math.sin(G.pitch);
      const focal = R * 3.6;
      const base = (Math.min(w, h) / (2 * R)) * 0.98 * G.zoom;
      G.proj = {};
      G.screen = {};
      for (const n of G.data.nodes) {
        const [x, y, z] = n.pos;
        const x1 = cyaw * x + syaw * z;
        const z1 = -syaw * x + cyaw * z;
        const y2 = cp * y - sp * z1;
        const z2 = sp * y + cp * z1;
        const depth = focal - z2;
        const persp = focal / Math.max(1.4, depth);
        const sx = cx + x1 * persp * base;
        const sy = cy - y2 * persp * base;
        G.proj[n.id] = { x: sx, y: sy, z: z2, depth, persp };
        G.screen[n.id] = { x: sx, y: sy };
      }
    }

    function drawRounded(c, x, y, w, h, r) {
      c.beginPath();
      c.moveTo(x + r, y);
      c.lineTo(x + w - r, y);
      c.quadraticCurveTo(x + w, y, x + w, y + r);
      c.lineTo(x + w, y + h - r);
      c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      c.lineTo(x + r, y + h);
      c.quadraticCurveTo(x, y + h, x, y + h - r);
      c.lineTo(x, y + r);
      c.quadraticCurveTo(x, y, x + r, y);
      c.closePath();
    }

    function focusSet() {
      if (G.hoverId) return G.hoverId;
      if (G.selectedId) return G.selectedId;
      return '';
    }

    function draw() {
      if (!ctx) return;
      compute();
      const t = (performance.now() - G.t0) / 1000;
      ctx.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
      ctx.clearRect(0, 0, G.w, G.h);
      const focus = focusSet();
      const nodesById = {};
      for (const n of G.data.nodes) nodesById[n.id] = n;
      const neighbors = {};
      if (focus) {
        for (const l of G.data.links) {
          if (l.a === focus) neighbors[l.b] = true;
          if (l.b === focus) neighbors[l.a] = true;
        }
      }
      const isDim = (id) => {
        const n = nodesById[id];
        if (!n) return true;
        if (n.dim) return true;
        if (focus && id !== focus && !neighbors[id]) return true;
        return false;
      };

      // Links
      const linkList = G.data.links
        .map((l) => {
          const a = G.proj[l.a];
          const b = G.proj[l.b];
          if (!a || !b) return null;
          return { l, a, b, z: (a.z + b.z) / 2 };
        })
        .filter(Boolean)
        .sort((x, y) => x.z - y.z);
      for (const { l, a, b } of linkList) {
        const dim = isDim(l.a) && isDim(l.b);
        const hot = focus && (l.a === focus || l.b === focus);
        const baseA = hot ? 0.72 : dim ? 0.04 : 0.16;
        const depthA = clamp(0.55 + ((a.z + b.z) / (G.data.radius * 2)) * 0.45, 0.3, 1);
        const na = nodesById[l.a] || {};
        const nb = nodesById[l.b] || {};
        const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
        const ca = hot ? '150,220,255' : l.kind === 'project' ? '150,170,255' : l.kind === 'concept' ? '255,206,122' : '120,190,255';
        grad.addColorStop(0, `rgba(${na.color ? hexRgb(na.color) : ca},${(baseA * depthA).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${nb.color ? hexRgb(nb.color) : ca},${(baseA * depthA).toFixed(3)})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = hot ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        if (l.kind === 'curve' && !hot) {
          const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.14;
          const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.14;
          ctx.quadraticCurveTo(mx, my, b.x, b.y);
        } else {
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
        if (hot && !reduce) {
          const ph = (t * 0.55 + (l.a.length % 7) * 0.13) % 1;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const mx = l.kind === 'curve' ? (a.x + b.x) / 2 + (b.y - a.y) * 0.14 : null;
          let px;
          let py;
          if (mx != null) {
            const u = 1 - ph;
            const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.14;
            px = u * u * a.x + 2 * u * ph * mx + ph * ph * b.x;
            py = u * u * a.y + 2 * u * ph * my + ph * ph * b.y;
          } else {
            px = a.x + dx * ph;
            py = a.y + dy * ph;
          }
          ctx.fillStyle = 'rgba(190,235,255,0.9)';
          ctx.beginPath();
          ctx.arc(px, py, 1.8, 0, TAU);
          ctx.fill();
        }
      }

      // Nodes sorted far to near
      const order = G.data.nodes.slice().sort((a, b) => G.proj[a.id].z - G.proj[b.id].z);
      for (const n of order) {
        const p = G.proj[n.id];
        if (!p) continue;
        const dim = isDim(n.id);
        const sel = n.id === G.selectedId;
        const hov = n.id === G.hoverId;
        const hot = sel || hov;
        const col = n.color || kindColor(n.kind);
        const rgb = hexRgb(col);
        const energy = Math.max(0, G.energy[n.id] || 0);
        const baseSize = (n.size || 5) * clamp(p.persp, 0.62, 1.5) * (n.kind === 'hub' ? 1.5 : 1);
        const r = baseSize + energy * 7;
        const alpha = dim ? 0.16 : 1;
        if (n.kind === 'hub') {
          ctx.strokeStyle = `rgba(${rgb},${0.36 * alpha})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 12 + (reduce ? 0 : Math.sin(t * 1.2) * 2), 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = `rgba(${rgb},${0.16 * alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 24, 0, TAU);
          ctx.stroke();
        }
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * (hot ? 5 : 3.6));
        glow.addColorStop(0, `rgba(${rgb},${(hot ? 0.55 : 0.34) * alpha + energy * 0.25})`);
        glow.addColorStop(0.45, `rgba(${rgb},${0.14 * alpha})`);
        glow.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * (hot ? 5 : 3.6), 0, TAU);
        ctx.fill();
        ctx.fillStyle = `rgba(${rgb},${(dim ? 0.35 : 1)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.fill();
        if (n.kind === 'hub') {
          ctx.fillStyle = `rgba(255,255,255,${0.9 * alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 0.42, 0, TAU);
          ctx.fill();
        }
        if (hot) {
          ctx.strokeStyle = `rgba(255,255,255,${0.85 * alpha})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r + 3, 0, TAU);
          ctx.stroke();
        }
        // Labels
        const showLabel = n.kind === 'hub' || hot || (n.label === true && G.w >= 480);
        if (showLabel && !dim) {
          ctx.font = `${hot || n.kind === 'hub' ? '600 12px' : '500 11px'} ${FONT}`;
          const text = String(n.labelText || n.title || n.label || '');
          const tw = Math.min(180, ctx.measureText(text).width);
          const lx = clamp(p.x + r + 8, 6, G.w - tw - 22);
          const ly = clamp(p.y - 9, 16, G.h - 12);
          if (hot || n.kind === 'hub') {
            ctx.fillStyle = 'rgba(5,10,18,0.8)';
            ctx.strokeStyle = 'rgba(140,200,255,0.3)';
            ctx.lineWidth = 1;
            drawRounded(ctx, lx - 6, ly - 3, tw + 12, 20, 6);
            ctx.fill();
            ctx.stroke();
          }
          ctx.fillStyle = hot ? '#f2f8ff' : 'rgba(215,230,248,0.88)';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, lx, ly + 7, 180);
        }
      }

      // Beams
      if (G.beams.length) {
        const hub = G.data.nodes.find((n) => n.kind === 'hub');
        const hp = hub ? G.proj[hub.id] : { x: G.w / 2, y: G.h / 2 };
        for (const b of G.beams) {
          const age = t - b.start;
          if (age < 0 || age > b.dur) continue;
          const p = G.proj[b.nodeId];
          if (!p) continue;
          const ph = age / b.dur;
          const px = lerp(hp.x, p.x, ph);
          const py = lerp(hp.y, p.y, ph);
          const rgb = hexRgb(b.color || '#8fd6ff');
          const g = ctx.createRadialGradient(px, py, 0, px, py, 12);
          g.addColorStop(0, `rgba(${rgb},0.95)`);
          g.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, 12, 0, TAU);
          ctx.fill();
        }
      }
    }

    function hexRgb(hex) {
      const h = String(hex || '').replace('#', '');
      const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
      const n = parseInt(v || '8fd6ff', 16);
      if (!Number.isFinite(n)) return '143,214,255';
      return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
    }

    function pick(x, y) {
      compute();
      let best = null;
      let bestD = 16;
      for (const n of G.data.nodes) {
        const p = G.screen[n.id];
        if (!p) continue;
        const r = (n.size || 5) + 7;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < Math.max(bestD, r)) {
          bestD = d;
          best = n;
        }
      }
      return best;
    }

    function loop() {
      if (!G.alive) return;
      if (!G.visible || document.hidden) {
        G.raf = requestAnimationFrame(loop);
        return;
      }
      const now = performance.now();
      const t = (now - G.t0) / 1000;
      const hasEnergy = Object.values(G.energy).some((v) => v > 0.01) || G.beams.some((b) => t - b.start < b.dur);
      const auto = !reduce && !G.dragging && G.pointers.size === 0 && now - G.lastMove > 1800 && (opts.autoRotate !== false);
      if (auto) {
        G.yaw += 0.0022;
        G.dirty = true;
      }
      if (opts.live || G.beams.length) {
        // Energy decay
        let changed = false;
        for (const k of Object.keys(G.energy)) {
          if (G.energy[k] > 0.005) {
            G.energy[k] *= 0.94;
            changed = true;
          } else if (G.energy[k] !== 0) {
            G.energy[k] = 0;
            changed = true;
          }
        }
        if (changed || hasEnergy) G.dirty = true;
      }
      if (G.beams.length) {
        G.beams = G.beams.filter((b) => t - b.start < b.dur + 0.05);
        G.dirty = true;
      }
      if (!reduce || G.dirty || hasEnergy) {
        draw();
        G.dirty = false;
      }
      G.raf = requestAnimationFrame(loop);
    }

    function localXY(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }
    function onDown(e) {
      if (!G.pointers.size) canvas.focus({ preventScroll: true });
      G.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      G.dragging = false;
      G.down = { x: e.clientX, y: e.clientY, moved: 0, yaw: G.yaw, pitch: G.pitch };
      G.lastMove = performance.now();
      if (G.pointers.size === 2) {
        const pts = Array.from(G.pointers.values());
        G.pinch = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    }
    function onMove(e) {
      const { x, y } = localXY(e);
      if (G.pointers.has(e.pointerId)) {
        G.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (G.pointers.size === 2) {
          const pts = Array.from(G.pointers.values());
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (G.pinch > 0) G.zoom = clamp(G.zoom * (d / G.pinch), 0.6, 2.6);
          G.pinch = d;
          G.lastMove = performance.now();
          G.dirty = true;
          return;
        }
        if (G.down) {
          const dx = e.clientX - G.down.x;
          const dy = e.clientY - G.down.y;
          G.down.moved = Math.max(G.down.moved, Math.hypot(dx, dy));
          if (G.down.moved > 4) {
            G.dragging = true;
            G.yaw = G.down.yaw + dx * 0.0062;
            G.pitch = clamp(G.down.pitch - dy * 0.0048, -0.95, 0.95);
            G.lastMove = performance.now();
            G.dirty = true;
          }
        }
        return;
      }
      const hit = pick(x, y);
      const id = hit ? hit.id : '';
      canvas.style.cursor = id ? 'pointer' : 'grab';
      if (id !== G.hoverId) {
        G.hoverId = id;
        G.dirty = true;
        if (opts.onHover) opts.onHover(hit || null);
      }
    }
    function onUp(e) {
      const wasDragging = G.dragging;
      const down = G.down;
      G.pointers.delete(e.pointerId);
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (G.pointers.size < 2) G.pinch = 0;
      G.dragging = false;
      G.down = null;
      G.lastMove = performance.now();
      if (!wasDragging && down && down.moved <= 4) {
        const { x, y } = localXY(e);
        const hit = pick(x, y);
        if (hit) {
          G.selectedId = hit.id;
          G.dirty = true;
          if (opts.onSelect) opts.onSelect(hit);
        } else if (opts.onSelect) opts.onSelect(null);
      }
    }
    function onDbl(e) {
      const { x, y } = localXY(e);
      const hit = pick(x, y);
      if (hit && opts.onOpen) opts.onOpen(hit);
    }
    function onWheel(e) {
      const now = performance.now();
      if (!canvas.matches(':focus') && now - (G.lastWheel || 0) > 400) {
        // First wheel scroll over the graph scrolls the page; click the graph to zoom.
        return;
      }
      e.preventDefault();
      G.zoom = clamp(G.zoom * Math.exp(-e.deltaY * 0.0011), 0.6, 2.6);
      G.lastWheel = now;
      G.lastMove = now;
      G.dirty = true;
    }
    function onKey(e) {
      if (e.key === 'ArrowLeft') {
        G.yaw -= 0.22;
        G.lastMove = performance.now();
        G.dirty = true;
      } else if (e.key === 'ArrowRight') {
        G.yaw += 0.22;
        G.lastMove = performance.now();
        G.dirty = true;
      } else if (e.key === 'ArrowUp') {
        G.pitch = clamp(G.pitch + 0.12, -0.95, 0.95);
        G.dirty = true;
      } else if (e.key === 'ArrowDown') {
        G.pitch = clamp(G.pitch - 0.12, -0.95, 0.95);
        G.dirty = true;
      } else if (e.key === '+' || e.key === '=') {
        G.zoom = clamp(G.zoom * 1.15, 0.6, 2.6);
        G.dirty = true;
      } else if (e.key === '-') {
        G.zoom = clamp(G.zoom / 1.15, 0.6, 2.6);
        G.dirty = true;
      } else if (e.key === 'Escape') {
        G.selectedId = '';
        G.dirty = true;
        if (opts.onSelect) opts.onSelect(null);
      } else {
        return;
      }
      e.preventDefault();
    }

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', () => {
      if (G.hoverId) {
        G.hoverId = '';
        G.dirty = true;
        if (opts.onHover) opts.onHover(null);
      }
    });
    canvas.addEventListener('dblclick', onDbl);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('keydown', onKey);

    let ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(resize);
      ro.observe(container);
    } else {
      window.addEventListener('resize', resize);
    }
    let io = null;
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(
        (entries) => {
          G.visible = entries.some((en) => en.isIntersecting);
          if (G.visible) G.dirty = true;
        },
        { threshold: 0.02 }
      );
      io.observe(container);
    }

    G.setData = setData;
    G.select = (id) => {
      G.selectedId = id && G.data.nodes.some((n) => n.id === id) ? id : '';
      G.dirty = true;
      draw();
    };
    G.zoomBy = (f) => {
      G.zoom = clamp(G.zoom * f, 0.6, 2.6);
      G.lastMove = performance.now();
      G.dirty = true;
    };
    G.resetView = () => {
      G.yaw = opts.yaw != null ? opts.yaw : -0.38;
      G.pitch = opts.pitch != null ? opts.pitch : 0.3;
      G.zoom = opts.zoom != null ? opts.zoom : 1;
      G.dirty = true;
    };
    G.pulse = (evt) => {
      if (!G.alive || !G.data.nodes.length) return;
      const has = (x) => G.data.nodes.some((n) => n.id === x);
      let id = evt && evt.nodeId && has(evt.nodeId) ? evt.nodeId : '';
      const action = String((evt && evt.action) || '');
      const ref = evt && evt.ref ? String(evt.ref) : '';
      if (!id && ref) {
        const cands = ['idea:' + ref, 'proj:' + ref, 'project:' + ref, 'note:' + ref, 'w:' + ref, 'prov:' + ref, 'sim:' + ref];
        id = cands.find((x) => has(x)) || '';
      }
      if (!id && evt) {
        const kind = action.startsWith('idea')
          ? 'idea'
          : action.startsWith('project') || action.startsWith('task')
            ? 'project'
            : action.startsWith('note')
              ? 'note'
              : '';
        if (!kind && (action.startsWith('ai.') || action.startsWith('briefing'))) {
          const w = 'w:' + (action.startsWith('ai.') ? 'pilot' : 'brain');
          if (has(w)) id = w;
        }
        if (!id && kind) {
          const n = G.data.nodes.find((x) => x.kind === kind && !x.dim) || G.data.nodes.find((x) => x.kind !== 'hub');
          id = n ? n.id : '';
        }
      }
      if (!id) return;
      const t = (performance.now() - G.t0) / 1000;
      G.energy[id] = 1.2;
      G.beams.push({ nodeId: id, start: t, dur: 1.2, color: evt && evt.action === 'ai.error' ? '#ff8a95' : '#8fd6ff' });
      if (G.beams.length > 8) G.beams = G.beams.slice(-8);
      G.dirty = true;
    };
    G.destroy = () => {
      G.alive = false;
      unregister(G);
      cancelAnimationFrame(G.raf);
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('dblclick', onDbl);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('keydown', onKey);
      container.innerHTML = '';
    };

    resize();
    draw();
    G.raf = requestAnimationFrame(loop);
    register(G);
    return G;
  }

  window.AvelViz = { mountBrain, mountGraph, emit, disposeAll, kindColor, controllers };
})();
