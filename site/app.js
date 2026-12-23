/* AVEL BRAIN — Local Edition
 * Static, browser-only workspace. All data is saved in localStorage.
 * AI features call the provider the user configures, directly from the browser.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'avel-brain-local-v1';
  const ACCESS_STORAGE_KEY = 'avel-brain-local-access-v1';
  const ACCESS_HASH = 'ae93631a3b923316c3e55a42cf59ff50c9046ec771cd3879c2c1320574548e70';
  const CURRENCIES = ['USD', 'EUR', 'NOK', 'GBP', 'SEK', 'DKK', 'CAD', 'AUD'];
  const IDEA_STATUSES = [
    ['seed', 'Seed'],
    ['exploring', 'Exploring'],
    ['validated', 'Validated'],
    ['building', 'Building'],
    ['parked', 'Parked'],
  ];
  const FINANCE_KINDS = [
    ['revenue', 'Revenue'],
    ['expense', 'Expense'],
  ];
  const DECISION_STATUSES = [
    ['open', 'Open'],
    ['decided', 'Decided'],
    ['rejected', 'Rejected'],
  ];
  const DECISION_TONE = { open: 'amber', decided: 'green', rejected: 'rose' };
  const MAX_NOTE_CHARS = 120000;
  const MAX_NOTE_FILES = 20;
  const STUDIO_KINDS = [
    {
      key: 'improve',
      label: 'Improve',
      system:
        'You are a sharp business coach inside AVEL BRAIN. Improve the idea given by the user. Return concise markdown with exactly these sections: "## Sharper version" (one paragraph), "## 5 concrete upgrades" (a list of 5 bullets) and "## What to remove" (bullets). Do not invent market numbers or statistics. Label assumptions as assumptions.',
    },
    {
      key: 'alternatives',
      label: 'Alternatives',
      system:
        'You are a creative strategist inside AVEL BRAIN. Suggest 4 alternative directions for the idea given by the user. Return concise markdown with one "## " heading per alternative. Under each heading, give: who it is for, why it could work, and the main risk. Do not invent statistics.',
    },
    {
      key: 'redteam',
      label: 'Red-team',
      system:
        'You are a direct, skeptical investor inside AVEL BRAIN. Red-team the idea given by the user. Return concise markdown with exactly these sections: "## Biggest risks" (bullets), "## Fatal flaws to test first" (bullets), "## Questions the founder must answer" (bullets) and "## Kill criteria" (bullets). Be specific. Do not invent numbers.',
    },
    {
      key: 'model',
      label: 'Business models',
      system:
        'You are a business model designer inside AVEL BRAIN. Propose 3 business models for the idea given by the user. Return concise markdown with one "## " heading per model. Under each heading, give: how it earns money, who pays, the price logic (do not invent market data), and the main trade-off.',
    },
  ];

  /* ───────────────────────────── helpers ───────────────────────────── */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  const now = () => new Date().toISOString();
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  function sha256Hex(input) {
    const bytes = new TextEncoder().encode(String(input));
    const K = new Uint32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ]);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const len = bytes.length;
    const total = Math.ceil((len + 9) / 64) * 64;
    const msg = new Uint8Array(total);
    msg.set(bytes);
    msg[len] = 0x80;
    const view = new DataView(msg.buffer);
    view.setUint32(total - 8, Math.floor((len * 8) / 0x100000000), false);
    view.setUint32(total - 4, (len * 8) >>> 0, false);
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, hh] = h;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
    }
    return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
  }
  let accessUnlockedSession = false;
  function isAccessUnlocked() {
    if (accessUnlockedSession) return true;
    try {
      return localStorage.getItem(ACCESS_STORAGE_KEY) === ACCESS_HASH;
    } catch {
      return false;
    }
  }
  function unlockAccess() {
    accessUnlockedSession = true;
    try {
      localStorage.setItem(ACCESS_STORAGE_KEY, ACCESS_HASH);
      return true;
    } catch {
      return false;
    }
  }
  function lockAccess() {
    accessUnlockedSession = false;
    try {
      localStorage.removeItem(ACCESS_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
  function checkAccessCode(value) {
    return sha256Hex(String(value || '').trim()) === ACCESS_HASH;
  }
  function verifyAccessCodeWithUI(value, errEl, inputEl) {
    const code = String(value || '').trim();
    const msg = !code ? 'Enter the access code to continue.' : checkAccessCode(code) ? '' : 'That access code is not correct. Check it and try again.';
    if (!msg) return true;
    if (errEl) {
      errEl.textContent = msg;
      errEl.style.display = '';
    }
    if (code) toast(msg, 4000);
    if (inputEl) {
      inputEl.focus();
      if (code) inputEl.select();
    }
    return false;
  }
  function ymd(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function cleanDay(v, fallbackIso) {
    const s = String(v || '').slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const day = Number(m[3]);
      const d = new Date(y, mo - 1, day);
      if (y >= 1900 && y <= 2999 && d.getFullYear() === y && d.getMonth() === mo - 1 && d.getDate() === day) return s;
    }
    const f = fallbackIso ? new Date(fallbackIso) : new Date();
    return ymd(isNaN(f.getTime()) ? new Date() : f);
  }

  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
    brain:
      '<path d="M9.5 3a3.5 3.5 0 0 0-3.3 4.6A3.6 3.6 0 0 0 4 11a3.5 3.5 0 0 0 1.8 3.05A3.5 3.5 0 0 0 9.5 21c1 0 2-.4 2.5-1.1V4.6A2.5 2.5 0 0 0 9.5 3Z"/><path d="M14.5 3a3.5 3.5 0 0 1 3.3 4.6A3.6 3.6 0 0 1 20 11a3.5 3.5 0 0 1-1.8 3.05A3.5 3.5 0 0 1 14.5 21c-1 0-2-.4-2.5-1.1"/>',
    bulb: '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2Z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
    chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6h.09A1.7 1.7 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v10a2 2 0 0 0 2 2h14V9H5a2 2 0 0 1-2-2Z"/><circle cx="16" cy="14" r="1.2"/>',
    lock: '<path d="M7 11V8a5 5 0 0 1 10 0v3"/><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M12 15v2"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    spark: '<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/>',
    download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v3h16v-3"/>',
    upload: '<path d="M12 21V9m0 0 4 4m-4-4-4 4"/><path d="M4 4h16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    pulse: '<path d="M3 12h4l2.5-7 5 14L17 12h4"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    wand: '<path d="m15 4 5 5L7 22H2v-5Z"/><path d="m13 6 5 5"/><path d="M19 2v3M22 5h-3"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    orbit: '<circle cx="12" cy="12" r="2.2"/><ellipse cx="12" cy="12" rx="9.5" ry="4.2" transform="rotate(-28 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="4.2" transform="rotate(32 12 12)"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 5v6h-6"/>',
    fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    alert: '<path d="M12 3 2.5 20h19Z"/><path d="M12 10v4M12 17.2v.2"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
  };
  function svgIcon(name, size = 17) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }
  function statusLabel(v) {
    const f = IDEA_STATUSES.find(([k]) => k === v);
    return f ? f[1] : 'Seed';
  }
  function decisionStatusLabel(v) {
    const f = DECISION_STATUSES.find(([k]) => k === v);
    return f ? f[1] : 'Open';
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        toast('Copied to clipboard');
        return;
      }
      throw new Error('no clipboard');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        toast('Copied to clipboard');
      } catch {
        toast('Could not copy. Select the text and copy it manually.');
      }
    }
  }
  function downloadBlob(filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ───────────────────────────── state ───────────────────────────── */

  function defaultState() {
    return {
      version: 1,
      workspace: { name: '', owner: '', language: 'en', currency: 'USD', onboarded: false, createdAt: null },
      settings: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: '', apiKey: '', auto: true, connections: [], activeId: '', cooldowns: {}, fallback: false },
      ideas: [],
      projects: [],
      tasks: [],
      notes: [],
      finance: [],
      decisions: [],
      simulations: [],
      activity: [],
      chat: [],
      briefing: null,
      usage: { requests: 0, input_tokens: 0, output_tokens: 0 },
    };
  }
  const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
  const txt = (v, max = 1000) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
  const numOr = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  function normalizeAnalysis(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a) || !Array.isArray(a.dimensions)) return null;
    const dims = a.dimensions
      .filter((d) => d && typeof d === 'object' && typeof d.key === 'string')
      .slice(0, 20)
      .map((d) => ({
        key: txt(d.key, 60),
        score: Math.round(clamp(numOr(d.score, 0), 0, 10) * 10) / 10,
        level: ['low', 'medium', 'high'].includes(d.level) ? d.level : 'medium',
        assessment: txt(d.assessment, 600),
        basis: ['evidence', 'assumption', 'estimate'].includes(d.basis) ? d.basis : 'estimate',
      }));
    if (!dims.length) return null;
    const list = (v) => (Array.isArray(v) ? v.map((x) => txt(x, 300)).filter(Boolean).slice(0, 8) : []);
    return {
      overall_score: Math.round(clamp(numOr(a.overall_score, 0), 0, 10) * 10) / 10,
      verdict: ['promising', 'promising_with_risks', 'weak', 'insufficient_info'].includes(a.verdict) ? a.verdict : 'promising_with_risks',
      summary: txt(a.summary, 1200),
      dimensions: dims,
      strengths: list(a.strengths),
      weaknesses: list(a.weaknesses),
      next_steps: list(a.next_steps),
      model: txt(a.model, 120),
      analyzed_at: txt(a.analyzed_at, 40),
    };
  }
  function normalizeStudio(list) {
    const kinds = STUDIO_KINDS.map((k) => k.key);
    return (Array.isArray(list) ? list : [])
      .filter((o) => o && typeof o === 'object' && !Array.isArray(o))
      .slice(0, 12)
      .map((o) => ({
        id: SAFE_ID.test(String(o.id || '')) ? String(o.id) : uid(),
        kind: kinds.includes(o.kind) ? o.kind : 'improve',
        content: txt(o.content, 20000),
        model: txt(o.model, 120),
        at: txt(o.at, 40) || now(),
      }))
      .filter((o) => o.content);
  }
  function normalizeState(parsed) {
    const d = defaultState();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return d;
    const ws = parsed.workspace && typeof parsed.workspace === 'object' ? parsed.workspace : {};
    const st = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
    const us = parsed.usage && typeof parsed.usage === 'object' ? parsed.usage : {};
    const provider = ['openai', 'anthropic', 'gemini'].includes(st.provider) ? st.provider : 'openai';
    const arr = (v) => (Array.isArray(v) ? v : []);
    const records = (v, max) => arr(v).filter((x) => x && typeof x === 'object' && !Array.isArray(x)).slice(0, max);
    const indexed = (v, max) => {
      const map = new Map();
      const used = new Set();
      const list = records(v, max).map((raw) => {
        const orig = raw.id == null ? '' : String(raw.id);
        let id = SAFE_ID.test(orig) ? orig : '';
        if (!id || used.has(id)) id = uid();
        used.add(id);
        if (orig && !map.has(orig)) map.set(orig, id);
        return { raw, id };
      });
      return { list, map };
    };
    const ref = (map, v) => (v == null ? '' : map.get(String(v)) || '');
    const ideaSrc = indexed(parsed.ideas, 1000);
    const ideas = ideaSrc.list.map(({ raw, id }) => ({
      id,
      name: txt(raw.name, 160).trim() || 'Untitled idea',
      category: txt(raw.category, 60).trim(),
      status: IDEA_STATUSES.some(([k]) => k === raw.status) ? raw.status : 'seed',
      description: txt(raw.description, 8000),
      problem: txt(raw.problem, 2000),
      solution: txt(raw.solution, 2000),
      target_audience: txt(raw.target_audience, 300),
      business_model: txt(raw.business_model, 300),
      analysis: normalizeAnalysis(raw.analysis),
      studio: normalizeStudio(raw.studio),
      combinedFrom: arr(raw.combinedFrom).map((x) => ref(ideaSrc.map, x)).filter(Boolean),
      createdAt: txt(raw.createdAt, 40) || now(),
      updatedAt: txt(raw.updatedAt, 40) || txt(raw.createdAt, 40) || now(),
    }));
    const projectSrc = indexed(parsed.projects, 500);
    const projects = projectSrc.list.map(({ raw, id }) => ({
      id,
      name: txt(raw.name, 160).trim() || 'Untitled project',
      description: txt(raw.description, 4000),
      targetDate: txt(raw.targetDate, 20),
      ideaId: ref(ideaSrc.map, raw.ideaId),
      createdAt: txt(raw.createdAt, 40) || now(),
    }));
    const tasks = indexed(parsed.tasks, 2000).list.map(({ raw, id }) => ({
      id,
      projectId: ref(projectSrc.map, raw.projectId),
      title: txt(raw.title, 180).trim() || 'Untitled task',
      done: !!raw.done,
      createdAt: txt(raw.createdAt, 40) || now(),
    }));
    const notes = indexed(parsed.notes, 500).list.map(({ raw, id }) => ({
      id,
      title: txt(raw.title, 140).trim() || 'Untitled note',
      content: txt(raw.content, MAX_NOTE_CHARS),
      createdAt: txt(raw.createdAt, 40) || now(),
      updatedAt: txt(raw.updatedAt, 40) || txt(raw.createdAt, 40) || now(),
    }));
    const finance = indexed(parsed.finance, 2000).list
      .map(({ raw, id }) => ({
        id,
        kind: raw.kind === 'expense' ? 'expense' : raw.kind === 'revenue' ? 'revenue' : '',
        label: txt(raw.label, 120).trim(),
        amount: Math.round(clamp(numOr(raw.amount, 0), 0, 1e12) * 100) / 100,
        category: txt(raw.category, 60).trim(),
        date: cleanDay(raw.date, raw.createdAt),
        projectId: ref(projectSrc.map, raw.projectId),
        note: txt(raw.note, 400),
        createdAt: txt(raw.createdAt, 40) || now(),
        updatedAt: txt(raw.updatedAt, 40) || txt(raw.createdAt, 40) || now(),
      }))
      .filter((t) => t.kind && t.amount > 0)
      .map((t) => ({ ...t, label: t.label || (t.kind === 'revenue' ? 'Revenue' : 'Expense') }));
    const decisions = indexed(parsed.decisions, 1000).list.map(({ raw, id }) => {
      const choice = txt(raw.choice, 2000).trim();
      let status = DECISION_STATUSES.some(([k]) => k === raw.status) ? raw.status : 'open';
      if (status !== 'open' && !choice) status = 'open';
      return {
        id,
        title: txt(raw.title, 160).trim() || 'Untitled decision',
        status,
        context: txt(raw.context, 2000),
        choice,
        date: cleanDay(raw.date, raw.createdAt),
        projectId: ref(projectSrc.map, raw.projectId),
        ideaId: ref(ideaSrc.map, raw.ideaId),
        createdAt: txt(raw.createdAt, 40) || now(),
        updatedAt: txt(raw.updatedAt, 40) || txt(raw.createdAt, 40) || now(),
      };
    });
    const simRow = (r) => r && typeof r === 'object' && ['month', 'customers', 'revenue', 'costs', 'profit', 'cash'].every((k) => Number.isFinite(Number(r[k])));
    const simTotals = (t) => t && typeof t === 'object' && ['customers', 'revenue', 'profit', 'cash'].every((k) => Number.isFinite(Number(t[k])));
    const simScenario = (s) => s && typeof s === 'object' && Array.isArray(s.rows) && s.rows.length > 0 && s.rows.length <= 60 && s.rows.every(simRow) && simTotals(s.totals);
    const normScenario = (s) => ({
      rows: s.rows.map((r) => ({ month: numOr(r.month), customers: numOr(r.customers), revenue: numOr(r.revenue), costs: numOr(r.costs), profit: numOr(r.profit), cash: numOr(r.cash) })),
      totals: { customers: numOr(s.totals.customers), revenue: numOr(s.totals.revenue), profit: numOr(s.totals.profit), cash: numOr(s.totals.cash) },
    });
    const simulations = indexed(parsed.simulations, 100).list
      .filter(({ raw }) => raw.results && ['base', 'best', 'worst'].every((k) => simScenario(raw.results[k])) && raw.inputs && typeof raw.inputs === 'object' && !Array.isArray(raw.inputs))
      .map(({ raw, id }) => {
        const inputs = {};
        for (const k of ['price', 'startCustomers', 'newPerMonth', 'growth', 'churn', 'unitCost', 'fixedCosts', 'startCash', 'months']) {
          if (raw.inputs[k] != null && Number.isFinite(Number(raw.inputs[k]))) inputs[k] = Number(raw.inputs[k]);
        }
        inputs.ideaId = ref(ideaSrc.map, raw.ideaId);
        return {
          id,
          name: txt(raw.name, 120).trim() || 'Saved simulation',
          ideaId: inputs.ideaId,
          inputs,
          results: { base: normScenario(raw.results.base), best: normScenario(raw.results.best), worst: normScenario(raw.results.worst) },
          at: txt(raw.at, 40) || now(),
        };
      });
    const activity = indexed(parsed.activity, 200).list.map(({ raw, id }) => ({
      id,
      action: txt(raw.action, 60) || 'other',
      summary: txt(raw.summary, 300),
      at: txt(raw.at, 40) || now(),
    }));
    const chat = records(parsed.chat, 60)
      .map((raw) => ({
        role: raw.role === 'assistant' ? 'assistant' : 'user',
        content: txt(raw.content, 20000),
        model: txt(raw.model, 120),
        at: txt(raw.at, 40),
        stopped: !!raw.stopped,
      }))
      .filter((m) => m.content);
    const workspace = {
      ...d.workspace,
      name: txt(ws.name, 80),
      owner: txt(ws.owner, 80),
      language: ws.language === 'nb' ? 'nb' : 'en',
      currency: CURRENCIES.includes(ws.currency) ? ws.currency : 'USD',
      onboarded: !!ws.onboarded,
      createdAt: ws.createdAt ? txt(ws.createdAt, 40) : null,
    };
    const connList = [];
    const seenConn = new Set();
    for (const raw of arr(st.connections).filter((x) => x && typeof x === 'object' && !Array.isArray(x)).slice(0, 8)) {
      const prov = ['openai', 'anthropic', 'gemini'].includes(raw.provider) ? raw.provider : 'openai';
      const c = {
        id: SAFE_ID.test(String(raw.id || '')) ? String(raw.id) : uid(),
        label: txt(raw.label, 60).trim(),
        provider: prov,
        baseUrl: prov === 'openai' ? txt(raw.baseUrl, 500).trim() : '',
        model: txt(raw.model, 200).trim(),
        apiKey: txt(raw.apiKey, 1000).trim(),
      };
      if (!c.model) continue;
      if (c.id === 'main' || c.id === 'free' || seenConn.has(c.id)) c.id = uid();
      seenConn.add(c.id);
      connList.push(c);
      if (connList.length >= 5) break;
    }
    const cool = {};
    if (st.cooldowns && typeof st.cooldowns === 'object' && !Array.isArray(st.cooldowns)) {
      for (const [k, v] of Object.entries(st.cooldowns).slice(0, 12)) {
        if (!SAFE_ID.test(k)) continue;
        const t = new Date(v).getTime();
        if (Number.isFinite(t) && t > Date.now() - 1000 && t < Date.now() + 25 * 3600 * 1000) cool[k] = new Date(t).toISOString();
      }
    }
    const settings = {
      provider,
      baseUrl: provider === 'openai' ? txt(st.baseUrl, 500).trim() : '',
      model: txt(st.model, 200).trim(),
      apiKey: txt(st.apiKey, 1000).trim(),
      auto: st.auto !== false,
      connections: connList,
      activeId: SAFE_ID.test(String(st.activeId || '')) ? String(st.activeId) : '',
      cooldowns: cool,
      fallback: st.fallback === true,
    };
    const usage = {
      requests: Math.max(0, Math.round(numOr(us.requests, 0))),
      input_tokens: Math.max(0, Math.round(numOr(us.input_tokens, 0))),
      output_tokens: Math.max(0, Math.round(numOr(us.output_tokens, 0))),
    };
    const br = parsed.briefing && typeof parsed.briefing === 'object' && !Array.isArray(parsed.briefing) ? parsed.briefing : null;
    const briefing = br && typeof br.text === 'string' && br.text.trim() ? { text: txt(br.text, 4000), model: txt(br.model, 200), at: txt(br.at, 40), sig: txt(br.sig, 120) } : null;
    return { version: 1, workspace, settings, ideas, projects, tasks, notes, finance, decisions, simulations, activity, chat, briefing, usage };
  }
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return normalizeState(JSON.parse(raw));
    } catch {
      return defaultState();
    }
  }
  let state = loadState();

  function save(snap) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      if (snap) {
        try {
          state = normalizeState(JSON.parse(snap));
        } catch {
          state = loadState();
        }
      }
      toast('Not saved: browser storage is full or blocked. Export your data, then remove old items.', 6000);
      return false;
    }
  }
  function storageKb() {
    try {
      return (new Blob([JSON.stringify(state)]).size / 1024).toFixed(1);
    } catch {
      return '0';
    }
  }
  function logActivity(action, summary, ref) {
    state.activity.unshift({ id: uid(), action, summary, at: now() });
    state.activity = state.activity.slice(0, 200);
    if (window.AvelViz) window.AvelViz.emit({ action, summary, ref: ref ? String(ref) : '' });
  }

  const locale = () => (state.workspace.language === 'nb' ? 'nb-NO' : 'en-US');
  function money(n) {
    const v = Number.isFinite(Number(n)) ? Number(n) : 0;
    try {
      return new Intl.NumberFormat(locale(), {
        style: 'currency',
        currency: state.workspace.currency || 'USD',
        maximumFractionDigits: 0,
      }).format(v);
    } catch {
      return Math.round(v).toLocaleString() + ' ' + (state.workspace.currency || '');
    }
  }
  function money2(n) {
    const v = Number.isFinite(Number(n)) ? Number(n) : 0;
    try {
      return new Intl.NumberFormat(locale(), { style: 'currency', currency: state.workspace.currency || 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
    } catch {
      return Math.round(v * 100) / 100 + ' ' + (state.workspace.currency || '');
    }
  }
  function moneyCompact(n) {
    const v = Number.isFinite(Number(n)) ? Number(n) : 0;
    try {
      return new Intl.NumberFormat(locale(), { style: 'currency', currency: state.workspace.currency || 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(v);
    } catch {
      return money(v);
    }
  }
  function num(n) {
    return Math.round(Number(n) || 0).toLocaleString(locale());
  }
  function fmtDate(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(d);
    } catch {
      return d.toISOString().slice(0, 16).replace('T', ' ');
    }
  }
  function relTime(iso) {
    const t = new Date(iso).getTime();
    if (!t) return '';
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return fmtDate(iso);
  }

  /* ───────────────────────────── toast & modals ───────────────────────────── */

  let toastTimer = null;
  function toast(msg, ms = 3000) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }
  let lastFocus = null;
  let pendingStorageRefresh = false;
  function openModal(html, opts = {}) {
    const root = $('#modal-root');
    const wasOpen = !!root.innerHTML.trim();
    if (!wasOpen && document.activeElement instanceof HTMLElement) lastFocus = document.activeElement;
    root.dataset.ideaId = '';
    root.innerHTML = `<div class="modal-backdrop" data-backdrop><div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
    document.body.classList.add('modal-open');
  }
  function closeModal() {
    const root = $('#modal-root');
    const wasOpen = !!root.innerHTML.trim();
    root.innerHTML = '';
    delete root.dataset.ideaId;
    document.body.classList.remove('modal-open');
    const focusTarget = lastFocus;
    lastFocus = null;
    if (wasOpen && pendingStorageRefresh) {
      pendingStorageRefresh = false;
      if (!isAccessUnlocked()) renderAccessGate();
      else if (state.workspace.onboarded) renderShell();
      else renderOnboarding();
      toast('Workspace updated from another tab');
    } else if (focusTarget && focusTarget.isConnected) {
      try {
        focusTarget.focus();
      } catch {
        /* ignore */
      }
    }
  }
  function confirmModal(title, text, onConfirm, confirmLabel = 'Delete') {
    openModal(
      `<div class="modal-head"><h3>${esc(title)}</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>` +
        `<p style="font-size:13.5px;color:var(--muted)">${esc(text)}</p>` +
        `<div class="modal-foot"><button class="btn" data-close type="button">Cancel</button><button class="btn btn-danger" id="confirm-yes" type="button">${esc(confirmLabel)}</button></div>`
    );
    $('#confirm-yes').addEventListener('click', onConfirm);
    const cancel = $('.modal-foot [data-close]', $('#modal-root'));
    if (cancel && cancel.focus) cancel.focus();
  }
  function promptModal(title, label, placeholder, initial, onSubmit) {
    openModal(
      `<div class="modal-head"><h3>${esc(title)}</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>` +
        `<form id="prompt-form"><label class="field"><span class="lbl">${esc(label)}</span><input class="input" name="value" required maxlength="120" placeholder="${esc(placeholder)}" value="${esc(initial || '')}"></label>` +
        `<div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`
    );
    const form = $('#prompt-form');
    form.querySelector('input').focus();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = String(new FormData(form).get('value') || '').trim();
      if (!v) return;
      onSubmit(v);
    });
  }

  /* ───────────────────────────── markdown-lite ───────────────────────────── */

  function mdToHtml(md) {
    const lines = esc(md).split(/\r?\n/);
    const inline = (s) =>
      s
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/(^|\W)\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    let html = '';
    let inList = false;
    for (const line of lines) {
      const t = line.trim();
      if (/^#{1,4}\s+/.test(t)) {
        if (inList) {
          html += '</ul>';
          inList = false;
        }
        html += `<h4>${inline(t.replace(/^#{1,4}\s+/, ''))}</h4>`;
        continue;
      }
      if (/^[-*]\s+/.test(t)) {
        if (!inList) {
          html += '<ul>';
          inList = true;
        }
        html += `<li>${inline(t.replace(/^[-*]\s+/, ''))}</li>`;
        continue;
      }
      if (/^\d+[.)]\s+/.test(t)) {
        if (inList) {
          html += '</ul>';
          inList = false;
        }
        html += `<p>${inline(t)}</p>`;
        continue;
      }
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      if (t) html += `<p>${inline(t)}</p>`;
    }
    if (inList) html += '</ul>';
    return html || '';
  }

  /* ───────────────────────────── AI layer ───────────────────────────── */

  function isLocalBase(url) {
    try {
      const u = new URL(String(url || ''));
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    } catch {
      return false;
    }
  }
  /* Auto-Pilot: a pool of AI connections. The app uses the first one that works
   * and switches to the next automatically when one runs out of tokens, is
   * rate-limited or cannot be reached. The built-in free AI is the last
   * fallback while Auto mode is on. */
  const FREE_AI = {
    id: 'free',
    label: 'Free AI',
    provider: 'openai',
    baseUrl: 'https://text.pollinations.ai/v1',
    model: 'openai-fast',
    apiKey: '',
    free: true,
  };
  const AI_PROVIDERS = {
    openai: {
      label: 'OpenAI',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      models: ['gpt-6-luna', 'gpt-4o-mini', 'gpt-5.4-mini'],
    },
    anthropic: {
      label: 'Claude',
      provider: 'anthropic',
      baseUrl: '',
      models: ['claude-haiku-5-5', 'claude-haiku-4-5', 'claude-sonnet-5-5'],
    },
    gemini: {
      label: 'Gemini',
      provider: 'gemini',
      baseUrl: '',
      models: ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
    },
    openrouter: {
      label: 'OpenRouter',
      provider: 'openai',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: ['openrouter/free', 'nvidia/nemotron-3.5-lightning:free'],
    },
    groq: {
      label: 'Groq',
      provider: 'openai',
      baseUrl: 'https://api.groq.com/openai/v1',
      models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'],
    },
  };
  function brandOf(cfg) {
    const c = cfg || {};
    if (c.free) return 'Free AI';
    if (c.label) return c.label;
    if (c.provider === 'anthropic') return 'Claude';
    if (c.provider === 'gemini') return 'Gemini';
    const base = String(c.baseUrl || '').toLowerCase();
    if (base.includes('openrouter.ai')) return 'OpenRouter';
    if (base.includes('groq.com')) return 'Groq';
    if (isLocalBase(c.baseUrl)) return 'Ollama';
    if (base.includes('pollinations.ai')) return 'Free AI';
    return 'OpenAI';
  }
  function endpointKey(cfg) {
    const c = cfg || {};
    const provider = ['openai', 'anthropic', 'gemini'].includes(c.provider) ? c.provider : 'openai';
    const base = provider === 'openai' ? String(c.baseUrl || '').trim().replace(/\/+$/, '').toLowerCase() : '';
    return `${provider}|${base}`;
  }
  function connectionConfigured(cfg) {
    if (!cfg || !String(cfg.model || '').trim()) return false;
    if (cfg.free) return true;
    const provider = cfg.provider || 'openai';
    if (provider === 'openai') {
      const base = String(cfg.baseUrl || '').trim();
      if (!base) return false;
      if (!String(cfg.apiKey || '').trim() && !isLocalBase(base)) return false;
      return true;
    }
    return !!String(cfg.apiKey || '').trim();
  }
  function aiConfigured(cfg = state.settings) {
    if (!cfg) return false;
    if (cfg.auto !== false) return true;
    return connectionConfigured(cfg) || (Array.isArray(cfg.connections) && cfg.connections.some(connectionConfigured));
  }
  function cooldownUntil(id) {
    const v = state.settings.cooldowns && state.settings.cooldowns[id];
    const t = v ? new Date(v).getTime() : 0;
    return t > Date.now() ? t : 0;
  }
  function cooldownLeft(id) {
    const t = cooldownUntil(id);
    return t ? Math.max(1, Math.ceil((t - Date.now()) / 1000)) : 0;
  }
  function setCooldown(id, seconds) {
    if (!id) return;
    const secs = Math.max(5, Math.min(86400, Math.round(Number(seconds) || 60)));
    if (!state.settings.cooldowns || typeof state.settings.cooldowns !== 'object') state.settings.cooldowns = {};
    const cool = state.settings.cooldowns;
    cool[id] = new Date(Date.now() + secs * 1000).toISOString();
    for (const k of Object.keys(cool)) {
      if (new Date(cool[k]).getTime() <= Date.now()) delete cool[k];
    }
    const keys = Object.keys(cool);
    if (keys.length > 12) {
      keys.sort((a, b) => new Date(cool[a]) - new Date(cool[b]));
      for (const k of keys.slice(0, keys.length - 12)) delete cool[k];
    }
    save();
  }
  function mainConnection() {
    if (!connectionConfigured(state.settings)) return null;
    return {
      id: 'main',
      label: brandOf(state.settings),
      provider: state.settings.provider || 'openai',
      baseUrl: state.settings.baseUrl || '',
      model: state.settings.model,
      apiKey: state.settings.apiKey || '',
      free: false,
    };
  }
  function backupConnections() {
    return (Array.isArray(state.settings.connections) ? state.settings.connections : [])
      .filter(connectionConfigured)
      .map((c) => ({
        id: c.id,
        label: c.label || brandOf(c),
        provider: c.provider || 'openai',
        baseUrl: c.baseUrl || '',
        model: c.model,
        apiKey: c.apiKey || '',
        free: false,
      }));
  }
  function connectionPool() {
    const pool = [];
    const main = mainConnection();
    if (main) pool.push(main);
    for (const c of backupConnections()) pool.push(c);
    if (state.settings.auto !== false) pool.push({ ...FREE_AI });
    return pool;
  }
  function aiStatusLabel() {
    if (!aiConfigured()) return 'AI off';
    const pool = connectionPool();
    if (!pool.length) return 'AI off';
    const active = pool.find((c) => c.id === state.settings.activeId);
    const hasKey = pool.some((c) => !c.free);
    if (state.settings.auto === false) return (active || pool[0]).label;
    if (active) return active.label + ' · auto';
    if (hasKey) return 'AI auto';
    return 'Free AI · auto';
  }
  function updateAiChips() {
    const label = aiStatusLabel();
    const chip = $('#ai-chip');
    if (chip) {
      chip.className = 'chip ' + (label === 'AI off' ? 'rose' : 'green') + ' ai-chip';
      chip.innerHTML = `${svgIcon('spark', 12)} <span>${esc(label)}</span>`;
      chip.title = state.settings.auto === false ? 'Auto mode is off. Open Settings to turn it on.' : 'AI switches automatically when a provider runs out of tokens.';
    }
    const chatChip = $('#chat-ai-chip');
    if (chatChip) chatChip.innerHTML = `${svgIcon('spark', 13)} ${esc(label === 'AI off' ? 'No AI connection' : label)}`;
  }
  function geminiBase(cfg) {
    const b = String((cfg && cfg.baseUrl) || '').trim().replace(/\/+$/, '');
    return /^https:\/\/generativelanguage\.googleapis\.com(\/|$)/i.test(b) ? b : 'https://generativelanguage.googleapis.com/v1beta';
  }
  function aiConfigFromForm(form) {
    const fd = new FormData(form);
    const raw = String(fd.get('provider') || 'openai');
    const provider = ['openai', 'anthropic', 'gemini'].includes(raw) ? raw : 'openai';
    return {
      provider,
      baseUrl: provider === 'openai' ? String(fd.get('baseUrl') || '').trim() : '',
      model: String(fd.get('model') || '').trim(),
      apiKey: String(fd.get('apiKey') || '').trim(),
    };
  }
  function syncProviderFields(form) {
    const sel = form.querySelector('[name="provider"]');
    const base = form.querySelector('[name="baseUrl"]');
    if (!sel || !base) return;
    if (sel.value === 'openai') {
      base.disabled = false;
      if (!base.value.trim() || /generativelanguage\.googleapis\.com/i.test(base.value)) base.value = 'https://api.openai.com/v1';
    } else {
      base.value = '';
      base.disabled = true;
    }
  }
  async function readJson(res) {
    const raw = await res.text();
    try {
      return JSON.parse(raw);
    } catch {
      return { raw };
    }
  }
  function aiError(data, status, retryAfter) {
    const d = data || {};
    const msg =
      (d.error && d.error.message) ||
      d.message ||
      (typeof d.error === 'string' ? d.error : '') ||
      (typeof d.raw === 'string' ? d.raw.slice(0, 200) : '') ||
      `HTTP ${status}`;
    const err = new Error(String(msg).slice(0, 300));
    err.status = Number(status) || 0;
    err.retryAfter = Number(retryAfter) || 0;
    return err;
  }
  async function aiRequestOnce(cfg, { system = '', messages = [], temperature = 0.4, maxTokens = 1800, count = true } = {}) {
    if (!connectionConfigured(cfg)) throw new Error('This AI connection is missing a model or API key.');
    const provider = cfg.provider || 'openai';
    let text = '';
    let usage = null;
    let modelUsed = cfg.model;
    try {
      if (provider === 'anthropic') {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': cfg.apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify({
            model: cfg.model,
            max_tokens: maxTokens,
            temperature,
            ...(system ? { system } : {}),
            messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
          }),
        });
        const data = await readJson(res);
        if (!res.ok) throw aiError(data, res.status, res.headers.get('retry-after'));
        text = (data.content || [])
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();
        usage = { input: data.usage?.input_tokens ?? 0, output: data.usage?.output_tokens ?? 0 };
        modelUsed = data.model || cfg.model;
      } else if (provider === 'gemini') {
        const base = geminiBase(cfg);
        const url = `${base}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const body = {
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        };
        if (system) body.systemInstruction = { parts: [{ text: system }] };
        const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const data = await readJson(res);
        if (!res.ok) throw aiError(data, res.status, res.headers.get('retry-after'));
        text = (data.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || '')
          .join('')
          .trim();
        usage = { input: data.usageMetadata?.promptTokenCount ?? 0, output: data.usageMetadata?.candidatesTokenCount ?? 0 };
      } else {
        const base = String(cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
        const msgs = [];
        if (system) msgs.push({ role: 'system', content: system });
        for (const m of messages) msgs.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content });
        const res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
          body: JSON.stringify({ model: cfg.model, messages: msgs, temperature }),
        });
        const data = await readJson(res);
        if (!res.ok) throw aiError(data, res.status, res.headers.get('retry-after'));
        text = String(data.choices?.[0]?.message?.content ?? '').trim();
        usage = { input: data.usage?.prompt_tokens ?? 0, output: data.usage?.completion_tokens ?? 0 };
        modelUsed = data.model || cfg.model;
      }
    } catch (err) {
      if (err && err.name === 'TypeError') {
        throw new Error(
          'Could not reach the AI provider. Check the base URL, your internet connection, and whether the provider allows direct browser requests (CORS). For Ollama, start it with OLLAMA_ORIGINS=*.'
        );
      }
      throw err;
    }
    if (!text) throw new Error('The model returned an empty reply. Try again or choose another model.');
    if (usage && count) {
      state.usage.requests += 1;
      state.usage.input_tokens += Number(usage.input) || 0;
      state.usage.output_tokens += Number(usage.output) || 0;
      save();
    }
    return { text, usage, model: modelUsed };
  }
  async function aiStreamOnce(cfg, { system = '', messages = [], temperature = 0.4, maxTokens = 1200, onDelta, signal } = {}) {
    if (!connectionConfigured(cfg)) throw new Error('This AI connection is missing a model or API key.');
    const provider = cfg.provider || 'openai';
    let text = '';
    let usage = null;
    let modelUsed = cfg.model;
    const emit = (piece) => {
      if (!piece) return;
      text += piece;
      if (onDelta) onDelta(piece, text);
    };
    const readSSE = async (res, onEvent) => {
      if (!res.body) throw new Error('This browser does not support streaming responses.');
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      const handleLine = (rawLine) => {
        const line = rawLine.replace(/\r$/, '');
        if (!line.startsWith('data:')) return;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') return;
        try {
          onEvent(JSON.parse(data));
        } catch {
          /* skip malformed keepalive frames */
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let cut;
        while ((cut = buf.indexOf('\n')) !== -1) {
          handleLine(buf.slice(0, cut));
          buf = buf.slice(cut + 1);
        }
      }
      buf += dec.decode();
      if (buf.trim()) handleLine(buf);
    };
    try {
      if (provider === 'anthropic') {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal,
          headers: {
            'content-type': 'application/json',
            'x-api-key': cfg.apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify({
            model: cfg.model,
            max_tokens: maxTokens,
            temperature,
            stream: true,
            ...(system ? { system } : {}),
            messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
          }),
        });
        if (!res.ok) {
          const data = await readJson(res);
          throw aiError(data, res.status, res.headers.get('retry-after'));
        }
        let streamErr = null;
        await readSSE(res, (ev) => {
          if (ev.type === 'message_start') {
            if (ev.message && ev.message.model) modelUsed = ev.message.model;
            usage = { ...(usage || {}), input: (ev.message && ev.message.usage && ev.message.usage.input_tokens) ?? 0 };
          } else if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') {
            emit(ev.delta.text || '');
          } else if (ev.type === 'message_delta') {
            if (ev.usage) usage = { ...(usage || {}), output: ev.usage.output_tokens ?? 0 };
          } else if (ev.type === 'error') {
            streamErr = (ev.error && ev.error.message) || 'stream error';
          }
        });
        if (streamErr) throw new Error('AI provider error: ' + streamErr);
      } else if (provider === 'gemini') {
        const base = geminiBase(cfg);
        const url = `${base}/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey)}`;
        const body = {
          contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        };
        if (system) body.systemInstruction = { parts: [{ text: system }] };
        const res = await fetch(url, { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (!res.ok) {
          const data = await readJson(res);
          throw aiError(data, res.status, res.headers.get('retry-after'));
        }
        await readSSE(res, (ev) => {
          const parts = (ev.candidates && ev.candidates[0] && ev.candidates[0].content && ev.candidates[0].content.parts) || [];
          emit(parts.map((p) => p.text || '').join(''));
          if (ev.usageMetadata) usage = { input: ev.usageMetadata.promptTokenCount ?? 0, output: ev.usageMetadata.candidatesTokenCount ?? 0 };
          if (ev.modelVersion) modelUsed = ev.modelVersion;
        });
      } else {
        const base = String(cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
        const msgs = [];
        if (system) msgs.push({ role: 'system', content: system });
        for (const m of messages) msgs.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content });
        const isOpenAI = /^https:\/\/api\.openai\.com\//i.test(base);
        const body = { model: cfg.model, messages: msgs, temperature, stream: true, ...(isOpenAI ? { stream_options: { include_usage: true } } : {}) };
        const res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          signal,
          headers: { 'content-type': 'application/json', ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const data = await readJson(res);
          throw aiError(data, res.status, res.headers.get('retry-after'));
        }
        const ctype = String(res.headers.get('content-type') || '').toLowerCase();
        if (ctype.includes('application/json')) {
          const data = await readJson(res);
          if (data.error) throw aiError(data, 200);
          const choice = data.choices && data.choices[0];
          const msg = choice && choice.message ? choice.message.content : choice ? choice.text : '';
          if (typeof msg === 'string') emit(msg);
          if (data.usage) usage = { input: data.usage.prompt_tokens ?? 0, output: data.usage.completion_tokens ?? 0 };
          if (data.model) modelUsed = data.model;
        } else {
          await readSSE(res, (ev) => {
            const choice = ev.choices && ev.choices[0];
            const piece = choice && choice.delta ? choice.delta.content : undefined;
            if (typeof piece === 'string') emit(piece);
            if (ev.usage) usage = { input: ev.usage.prompt_tokens ?? 0, output: ev.usage.completion_tokens ?? 0 };
            if (ev.model) modelUsed = ev.model;
          });
        }
      }
    } catch (err) {
      if (err && err.name === 'TypeError') {
        const wrapped = new Error(
          'Could not reach the AI provider. Check the base URL, your internet connection, and whether the provider allows direct browser requests (CORS). For Ollama, start it with OLLAMA_ORIGINS=*.'
        );
        wrapped.streamModel = modelUsed;
        throw wrapped;
      }
      if (err && typeof err === 'object' && !err.streamModel) {
        try {
          err.streamModel = modelUsed;
        } catch {
          /* ignore */
        }
      }
      throw err;
    }
    if (!text.trim()) throw new Error('The model returned an empty reply. Try again or choose another model.');
    state.usage.requests += 1;
    if (usage) {
      state.usage.input_tokens += Number(usage.input) || 0;
      state.usage.output_tokens += Number(usage.output) || 0;
    }
    save();
    return { text, usage, model: modelUsed };
  }
  function failoverSeconds(err) {
    const ra = Number(err && err.retryAfter);
    if (ra > 0) return Math.min(86400, Math.max(5, ra + 2));
    const st = Number(err && err.status) || 0;
    if (st === 402) return 3600;
    if (st === 429) return 90;
    if (st === 401 || st === 403) return 600;
    if (st === 404 || st === 400 || st === 422) return 300;
    return 20;
  }
  async function withFailover(kind, opts) {
    const rest = opts || {};
    const pool = connectionPool();
    if (!pool.length) {
      throw new Error('AI is off. Paste an API key in Settings, or turn Auto on to use free AI.');
    }
    const activeAtStart = state.settings.activeId;
    const preferred = activeAtStart && pool.some((c) => c.id === activeAtStart) ? activeAtStart : pool[0].id;
    const queue = pool.slice();
    if (state.settings.auto === false) {
      // Auto mode off: use one connection only, with no switching and no free AI.
      queue.length = 0;
      queue.push(pool.find((c) => c.id === preferred));
    } else if (state.settings.fallback !== true) {
      // A connection picked with Use goes first. After a failover we keep pool order (primary first).
      const activeIdx = queue.findIndex((c) => c.id === preferred);
      if (activeIdx > 0) queue.unshift(queue.splice(activeIdx, 1)[0]);
    }
    const ready = queue.filter((c) => !cooldownUntil(c.id));
    if (!ready.length) {
      const next = queue.slice().sort((a, b) => cooldownUntil(a.id) - cooldownUntil(b.id))[0];
      const left = Math.max(1, Math.ceil((cooldownUntil(next.id) - Date.now()) / 1000));
      if (state.settings.auto === false) throw new Error(`${next.label} is cooling down. Try again in ${left} s.`);
      throw new Error(`All AI connections are cooling down. ${next.label} can be used again in ${left} s. Add another key in Settings to switch without waiting.`);
    }
    let lastErr = null;
    let firstFailed = '';
    let triedCount = 0;
    let authFails = 0;
    for (const conn of ready) {
      triedCount += 1;
      let emitted = false;
      const connOpts = { ...rest };
      if (kind === 'stream' && rest.onDelta) {
        connOpts.onDelta = (piece, full) => {
          emitted = true;
          rest.onDelta(piece, full);
        };
      }
      try {
        const res = kind === 'stream' ? await aiStreamOnce(conn, connOpts) : await aiRequestOnce(conn, connOpts);
        let dirty = false;
        if (state.settings.activeId !== conn.id) {
          state.settings.activeId = conn.id;
          dirty = true;
        }
        if (!state.settings.cooldowns || typeof state.settings.cooldowns !== 'object') state.settings.cooldowns = {};
        if (conn.free) {
          // The free service allows about one reply per 45 s, so rest it before the next call.
          state.settings.cooldowns.free = new Date(Date.now() + 47000).toISOString();
          dirty = true;
        } else if (state.settings.cooldowns[conn.id]) {
          delete state.settings.cooldowns[conn.id];
          dirty = true;
        }
        const switched = conn.id !== preferred;
        const newFallback = state.settings.auto === false || conn.id === pool[0].id ? false : switched || state.settings.fallback === true;
        if (state.settings.fallback !== newFallback) {
          state.settings.fallback = newFallback;
          dirty = true;
        }
        let logged = false;
        if (switched && firstFailed) {
          logActivity('ai.failover', `Switched to ${conn.label}. ${firstFailed} was out of tokens or busy.`);
          logged = true;
        } else if (switched && conn.id === pool[0].id) {
          logActivity('ai.recovered', `Back on ${conn.label}.`);
          logged = true;
        }
        if (dirty || logged) save();
        if (switched) {
          const old = pool.find((c) => c.id === preferred);
          if (firstFailed) toast(`AI switched to ${conn.label}. ${firstFailed} is out of tokens or busy.`, 4500);
          else if (conn.id === pool[0].id) toast(`AI is back on ${conn.label}.`, 3500);
          else toast(`AI switched to ${conn.label}.`, 3500);
        }
        updateAiChips();
        return { ...res, connection: conn.id, label: conn.label, switched };
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        if (kind === 'stream' && emitted) {
          setCooldown(conn.id, failoverSeconds(err));
          throw err;
        }
        lastErr = err;
        if (!firstFailed) firstFailed = conn.label;
        if (err && (err.status === 401 || err.status === 403)) authFails += 1;
        setCooldown(conn.id, failoverSeconds(err));
      }
    }
    const base = lastErr && lastErr.message ? String(lastErr.message) : 'The AI request failed.';
    const waits = pool.map((c) => cooldownLeft(c.id)).filter((n) => n > 0);
    const left = waits.length ? Math.min(...waits) : 0;
    let hint = '';
    if (triedCount && authFails === triedCount) hint = ' Check the API key in Settings.';
    else if (state.settings.auto === false) hint = ' Turn Auto on to switch to free AI or backup keys automatically.';
    else if (left && left <= 600) hint = ` Next connection ready in about ${left} s.`;
    else hint = ' Add another API key in Settings to switch without waiting.';
    logActivity('ai.error', `AI request failed: ${base}`.slice(0, 180));
    save();
    updateAiChips();
    throw new Error(`${base}${hint}`);
  }
  function aiRequest(opts = {}) {
    return withFailover('request', opts);
  }
  function aiStream(opts = {}) {
    return withFailover('stream', opts);
  }
  function extractJson(text) {
    let t = String(text || '').trim();
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) t = fence[1].trim();
    try {
      return JSON.parse(t);
    } catch {
      /* try harder below */
    }
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch {
        /* fallthrough */
      }
    }
    throw new Error('The model did not return valid JSON. Try again or use a stronger model.');
  }
  async function runConnectionTest(cfg, outEl, btn) {
    outEl.style.display = '';
    outEl.className = 'note';
    outEl.textContent = 'Testing the connection…';
    btn.disabled = true;
    const old = btn.innerHTML;
    btn.innerHTML = `<span class="spinner"></span> Testing…`;
    const t0 = performance.now();
    try {
      const res = await aiRequestOnce(cfg, {
        system: 'You are a connection test. Reply with exactly: OK',
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        temperature: 0,
        maxTokens: 20,
        count: false,
      });
      const ms = Math.round(performance.now() - t0);
      const ok = /ok/i.test(res.text);
      outEl.className = 'note ' + (ok ? 'ok' : 'info');
      outEl.textContent = `Connected in ${ms} ms. Model reply: “${res.text.slice(0, 120)}” (model: ${res.model})`;
      return true;
    } catch (err) {
      outEl.className = 'note err';
      outEl.textContent = err.message || 'Connection test failed.';
      return false;
    } finally {
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  function detectKeyProvider(raw) {
    const key = String(raw || '').trim().replace(/^Bearer\s+/i, '');
    if (!key) return null;
    let name = '';
    if (/^sk-ant-/i.test(key)) name = 'anthropic';
    else if (/^sk-or-/i.test(key)) name = 'openrouter';
    else if (/^gsk_/i.test(key)) name = 'groq';
    else if (/^AIza/.test(key)) name = 'gemini';
    else if (/^sk-/.test(key)) name = 'openai';
    if (!name) return null;
    const p = AI_PROVIDERS[name];
    return { name, key, label: p.label, provider: p.provider, baseUrl: p.baseUrl, models: p.models };
  }
  /* Tests the key and finds a working model for it. Tries the default models
   * of the detected provider in order, so retired or renamed models do not
   * stop the connection. */
  async function tryConnectKey(raw) {
    const det = detectKeyProvider(raw);
    if (!det) {
      throw new Error('This key is not recognized. Keys start with sk- (OpenAI), sk-ant- (Claude), AIza (Gemini), sk-or- (OpenRouter) or gsk_ (Groq). For another provider, use Advanced setup in Settings.');
    }
    let lastErr = null;
    for (const model of det.models) {
      const cfg = { provider: det.provider, baseUrl: det.baseUrl, model, apiKey: det.key };
      try {
        await aiRequestOnce(cfg, {
          system: 'You are a connection test. Reply with exactly: OK',
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          temperature: 0,
          maxTokens: 24,
          count: false,
        });
        return { cfg, label: det.label, model };
      } catch (err) {
        lastErr = err || lastErr;
        if (err && (err.name === 'AbortError' || /Could not reach the AI provider/i.test(String(err.message || '')))) throw err;
      }
    }
    throw lastErr || new Error('The key was not accepted.');
  }
  async function connectKeyWithUI(raw, outEl, btn, onDone) {
    const key = String(raw || '').trim();
    if (!key) {
      if (outEl) {
        outEl.style.display = '';
        outEl.className = 'note err';
        outEl.textContent = 'Paste an API key first.';
      }
      return null;
    }
    const old = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Checking…';
    }
    if (outEl) {
      outEl.style.display = '';
      outEl.className = 'note';
      outEl.textContent = 'Checking the key and choosing a model…';
    }
    try {
      const found = await tryConnectKey(key);
      const snap = JSON.stringify(state);
      const hasMain = !!mainConnection();
      if (!hasMain) {
        state.settings.provider = found.cfg.provider;
        state.settings.baseUrl = found.cfg.baseUrl;
        state.settings.model = found.cfg.model;
        state.settings.apiKey = found.cfg.apiKey;
        state.settings.activeId = 'main';
        state.settings.fallback = false;
        if (state.settings.cooldowns) delete state.settings.cooldowns.main;
      } else {
        const list = Array.isArray(state.settings.connections) ? state.settings.connections : (state.settings.connections = []);
        const dup = list.find((c) => c.apiKey === found.cfg.apiKey && c.provider === found.cfg.provider && c.baseUrl === found.cfg.baseUrl);
        if (dup) {
          dup.model = found.cfg.model;
          dup.label = found.label;
          if (state.settings.cooldowns) delete state.settings.cooldowns[dup.id];
        } else {
          if (list.length >= 5) throw new Error('You can save up to 5 backup connections. Remove one first.');
          list.unshift({
            id: uid(),
            label: found.label,
            provider: found.cfg.provider,
            baseUrl: found.cfg.baseUrl,
            model: found.cfg.model,
            apiKey: found.cfg.apiKey,
          });
        }
      }
      logActivity('ai.connected', `AI connected: ${found.label} (${found.cfg.model})`);
      if (!save(snap)) {
        if (outEl) outEl.style.display = 'none';
        return null;
      }
      const autoOff = state.settings.auto === false;
      const msg = hasMain
        ? `Connected to ${found.label} · ${found.cfg.model}. Saved as a backup.${autoOff ? ' Auto mode is off, so it is not used until you turn Auto on.' : ' It takes over automatically when your primary AI runs out of tokens.'}`
        : `Connected to ${found.label} · ${found.cfg.model}.${autoOff ? ' Auto mode is off: turn Auto on to switch automatically.' : ' Auto-switch is on.'}`;
      if (outEl) {
        outEl.style.display = '';
        outEl.className = 'note ok';
        outEl.textContent = msg;
      }
      toast(hasMain ? `Backup AI added: ${found.label}` : `Connected to ${found.label}`);
      updateAiChips();
      if (onDone) onDone(found);
      return found;
    } catch (err) {
      const msg = err && err.message ? err.message : 'The key was not accepted.';
      if (outEl) {
        outEl.style.display = '';
        outEl.className = 'note err';
        outEl.textContent = msg;
      }
      toast('Could not connect this key', 3500);
      return null;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = old;
      }
    }
  }
  function openKeyGuide() {
    openModal(
      `<div class="modal-head"><h3>Get an AI key in about a minute</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <p class="hint" style="margin-bottom:14px">Paste the key in Settings and the app finds the provider and a working model by itself. Free AI already works without a key, but it is shared and slow. Your own key is faster and has more tokens.</p>
      <div class="guide-list">
        <div class="glass-soft guide-item"><div><span class="chip green">Free</span> <strong>Google Gemini</strong><p class="hint">1. Open Google AI Studio. 2. Sign in with Google. 3. Click “Create API key” and copy it. It starts with AIza.</p></div><a class="btn btn-sm" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener">Open AI Studio</a></div>
        <div class="glass-soft guide-item"><div><span class="chip green">Free</span> <strong>Groq</strong><p class="hint">1. Open Groq Console. 2. Sign in. 3. Click “Create API Key” and copy it. It starts with gsk_.</p></div><a class="btn btn-sm" href="https://console.groq.com/keys" target="_blank" rel="noopener">Open Groq</a></div>
        <div class="glass-soft guide-item"><div><span class="chip green">Free models</span> <strong>OpenRouter</strong><p class="hint">1. Open OpenRouter. 2. Sign in. 3. Click “Create Key” and copy it. It starts with sk-or-. The app uses the free model router, so you pay nothing.</p></div><a class="btn btn-sm" href="https://openrouter.ai/settings/keys" target="_blank" rel="noopener">Open OpenRouter</a></div>
        <div class="glass-soft guide-item"><div><span class="chip">Paid</span> <strong>OpenAI and Claude</strong><p class="hint">OpenAI keys start with sk-. Claude keys start with sk-ant-. Both need credit on your account.</p></div><div style="display:flex;gap:6px;flex-wrap:wrap"><a class="btn btn-sm" href="https://platform.openai.com/api-keys" target="_blank" rel="noopener">OpenAI</a><a class="btn btn-sm" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">Claude</a></div></div>
      </div>
      <div class="modal-foot"><button class="btn btn-primary" type="button" data-close>Got it</button></div>`
    );
  }

  /* ───────────────────────────── onboarding ───────────────────────────── */

  function renderAccessGate() {
    const app = $('#app');
    const brand = `<div class="brand"><div class="brand-mark">${svgIcon('spark', 19)}</div><div><div class="brand-name">AVEL BRAIN</div><div class="brand-sub">Local Edition</div></div></div>`;
    app.innerHTML = `<div class="onboard"><div class="onboard-card glass">${brand}
      <span class="eyebrow">Private access</span>
      <h1>Enter your access code.</h1>
      <p class="lead">This workspace is private. Type the access code you received to open it. Each browser asks once, then remembers your entry.</p>
      <form id="access-form" novalidate>
        <label class="field"><span class="lbl">Access code</span><input class="input" type="password" name="code" required maxlength="200" autocomplete="off" spellcheck="false" placeholder="Enter your access code"><span class="hint">The code is checked in this browser and is not sent anywhere.</span></label>
        <div class="note err" id="access-err" role="alert" style="display:none;margin-bottom:12px"></div>
        <div class="actions"><button class="btn btn-primary" type="submit">Unlock workspace</button></div>
      </form>
      <p class="hint" style="margin-top:16px">No code? Ask the owner of this workspace.</p>
    </div></div>`;
    const form = $('#access-form');
    const input = form.querySelector('input[name="code"]');
    const errEl = $('#access-err');
    input.focus();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!verifyAccessCodeWithUI(input.value, errEl, input)) return;
      const stored = unlockAccess();
      renderRoute();
      toast(stored ? 'Access granted' : 'Access granted for this tab');
    });
  }

  let onboardStep = 1;
  const onboardDraft = { owner: '', workspace: '', language: 'en', currency: 'USD' };

  function renderOnboarding() {
    const app = $('#app');
    const brand = `<div class="brand"><div class="brand-mark">${svgIcon('spark', 19)}</div><div><div class="brand-name">AVEL BRAIN</div><div class="brand-sub">Local Edition</div></div></div>`;
    if (onboardStep === 1) {
      app.innerHTML = `<div class="onboard"><div class="onboard-card glass">${brand}<div class="steps"><i class="on"></i><i></i></div>
        <span class="eyebrow">Step 1 of 2</span>
        <h1>Welcome to your new Business Brain.</h1>
        <p class="lead">Set up your private workspace. Type the access code you received and your details. Everything you add stays in this browser (local storage) — no server and no account needed.</p>
        <form id="ob1">
          <label class="field"><span class="lbl">Your name</span><input class="input" name="owner" required maxlength="80" placeholder="e.g. Alex" value="${esc(onboardDraft.owner)}" autocomplete="name"></label>
          <label class="field"><span class="lbl">Workspace name</span><input class="input" name="workspace" required maxlength="80" placeholder="e.g. Avel Agency" value="${esc(onboardDraft.workspace)}"></label>
          ${isAccessUnlocked() ? '' : `<label class="field"><span class="lbl">Access code</span><input class="input" type="password" name="accessCode" required maxlength="200" autocomplete="off" spellcheck="false" placeholder="Enter the access code you received"><span class="hint">Each browser asks once and remembers a correct code. It is checked in this browser and is not sent anywhere.</span></label>`}
          <div class="note err" id="ob-access-err" role="alert" style="display:none;margin-bottom:12px"></div>
          <div class="form-row">
            <label class="field"><span class="lbl">Currency</span><select class="input" name="currency">${CURRENCIES.map((c) => `<option value="${c}" ${onboardDraft.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
            <label class="field"><span class="lbl">Language</span><select class="input" name="language"><option value="en" ${onboardDraft.language === 'en' ? 'selected' : ''}>English</option><option value="nb" ${onboardDraft.language === 'nb' ? 'selected' : ''}>Norsk</option></select></label>
          </div>
          <div class="actions"><button class="btn btn-primary" type="submit">Continue</button></div>
        </form>
        <p class="hint" style="margin-top:16px">Your data is saved only in this browser. Use Settings → Export to keep a copy.</p>
      </div></div>`;
      $('#ob1').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const owner = String(fd.get('owner') || '').trim();
        const workspace = String(fd.get('workspace') || '').trim();
        if (!owner || !workspace) return;
        const errEl = $('#ob-access-err');
        if (!isAccessUnlocked()) {
          const codeEl = e.target.querySelector('input[name="accessCode"]');
          if (!verifyAccessCodeWithUI(fd.get('accessCode'), errEl, codeEl)) return;
          unlockAccess();
        }
        onboardDraft.owner = owner;
        onboardDraft.workspace = workspace;
        onboardDraft.currency = String(fd.get('currency') || 'USD');
        onboardDraft.language = String(fd.get('language') || 'en');
        onboardStep = 2;
        renderOnboarding();
      });
      return;
    }
    app.innerHTML = `<div class="onboard"><div class="onboard-card glass">${brand}<div class="steps"><i class="on"></i><i class="on"></i></div>
      <span class="eyebrow">Step 2 of 2</span>
      <h1>AI is already on.</h1>
      <p class="lead">AVEL BRAIN connects to AI by itself. Free AI works with no key and no setup. If a provider runs out of tokens, the app switches to the next one automatically.</p>
      <div class="ai-auto-card">
        <div class="ai-orb on" aria-hidden="true"><span></span></div>
        <div><strong>Auto-Pilot is on</strong><div class="hint">Free AI is the fallback. Add your own key to make it faster: your keys are used first, then free AI takes over when tokens run out.</div></div>
      </div>
      <form id="ob-key" novalidate>
        <label class="field" style="margin-bottom:4px"><span class="lbl">Add your own key (optional)</span>
          <div class="key-row"><input class="input" type="password" name="apiKey" placeholder="Paste your API key here" autocomplete="off" spellcheck="false"><button class="btn" type="submit" id="ob-connect">Connect</button></div>
          <span class="hint">One paste is enough: the app detects the provider and picks a working model. The key stays in this browser. <button type="button" class="link-btn" id="ob-guide">How to get a free key</button></span>
        </label>
      </form>
      <div id="ob-test-out" class="note" style="display:none;margin:10px 0 12px"></div>
      <div class="actions"><button class="btn btn-primary" type="button" id="ob-start">Enter workspace</button></div>
      <p class="hint" style="margin-top:16px">Free AI is a shared public service with limits (about 1 reply per 45 s, 100 a day) and it receives your prompts and workspace context. Add a key in Settings to use a provider you choose. This edition has no server: AI requests go straight from your browser to the provider.</p>
    </div></div>`;
    const finish = () => {
      const snap = JSON.stringify(state);
      state.workspace = {
        name: onboardDraft.workspace,
        owner: onboardDraft.owner,
        language: onboardDraft.language,
        currency: onboardDraft.currency,
        onboarded: true,
        createdAt: now(),
      };
      logActivity('workspace.created', `Workspace created: ${onboardDraft.workspace}`);
      if (!save(snap)) return false;
      if (location.hash !== '#/') history.replaceState(null, '', location.pathname + location.search + '#/');
      renderRoute();
      toast('Welcome to AVEL BRAIN');
      return true;
    };
    const form = $('#ob-key');
    const input = form.querySelector('[name="apiKey"]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const found = await connectKeyWithUI(input.value, $('#ob-test-out'), $('#ob-connect'));
      if (found) input.value = '';
    });
    $('#ob-guide').addEventListener('click', openKeyGuide);
    $('#ob-start').addEventListener('click', finish);
  }

  /* ───────────────────────────── shell & router ───────────────────────────── */

  const NAV_GROUPS = [
    ['Overview', [['', 'Command Center', 'home'], ['business', 'Business', 'wallet'], ['brain', 'Central Brain', 'brain']]],
    ['Intelligence', [['ideas', 'Ideas', 'bulb'], ['projects', 'Projects', 'folder'], ['knowledge', 'Knowledge', 'book']]],
    ['Systems', [['activity', 'AI Activity', 'orbit'], ['analytics', 'Analytics', 'pulse'], ['simulator', 'Simulator', 'chart']]],
    ['Workspace', [['settings', 'Settings', 'gear']]],
  ];
  const NAV = NAV_GROUPS.reduce((all, [, items]) => all.concat(items), []);
  const VIEW_TITLES = {
    '': 'Command Center',
    business: 'Business',
    brain: 'Central Brain',
    ideas: 'Ideas',
    projects: 'Projects',
    knowledge: 'Knowledge',
    activity: 'AI Activity',
    analytics: 'Analytics',
    simulator: 'Simulator',
    settings: 'Settings',
  };
  function currentRoute() {
    const h = location.hash.replace(/^#\/?/, '');
    return h.split('?')[0].split('/')[0] || '';
  }
  function go(route) {
    const target = '#/' + route;
    if (location.hash === target) renderRoute();
    else location.hash = target;
  }
  function renderShell() {
    if (window.AvelViz) window.AvelViz.disposeAll();
    const active = currentRoute();
    const app = $('#app');
    app.innerHTML = `<div class="layout">
      <aside class="sidebar" id="sidebar">
        <div class="brand"><div class="brand-mark">${svgIcon('spark', 19)}</div><div><div class="brand-name">AVEL BRAIN</div><div class="brand-sub">Avel Agency · Local</div></div></div>
        ${NAV_GROUPS.map(([group, items]) => `<div class="nav-group">${group}</div>${items.map(([key, label, ic]) => `<a class="nav-item ${active === key ? 'active' : ''}" href="#/${key}"${active === key ? ' aria-current="page"' : ''}>${svgIcon(ic)}<span>${label}</span></a>`).join('')}`).join('')}
        <div class="sidebar-foot"><strong>THINK. BUILD. EXECUTE.</strong><br>Data stays in this browser. AI Auto-Pilot uses your key first and free AI as fallback.</div>
      </aside>
      <div class="nav-backdrop" id="nav-backdrop"></div>
      <div class="content">
        <header class="topbar">
          <div style="display:flex;align-items:center;gap:8px">
            <button class="btn btn-icon menu-btn" id="menu-btn" aria-label="Menu">${svgIcon('menu')}</button>
            <h2>${esc(VIEW_TITLES[active] || 'Command Center')}</h2>
          </div>
          <div class="topbar-right"><button class="btn btn-sm search-btn" id="open-palette" aria-label="Search workspace">${svgIcon('search', 14)}<span class="sb-label">Search…</span><kbd>⌘K</kbd></button><span class="chip ws-chip">${esc(state.workspace.name || 'Workspace')}</span><a class="chip ${aiConfigured() ? 'green' : 'rose'} ai-chip" id="ai-chip" href="#/settings" title="${state.settings.auto === false ? 'Auto mode is off. Open Settings to turn it on.' : 'AI switches automatically when a provider runs out of tokens.'}">${svgIcon('spark', 12)} <span>${esc(aiStatusLabel())}</span></a></div>
        </header>
        <main class="main view-in" id="main"></main>
      </div>
    </div>`;
    const menuBtn = $('#menu-btn');
    if (menuBtn) menuBtn.addEventListener('click', () => document.body.classList.toggle('nav-open'));
    const navBackdrop = $('#nav-backdrop');
    if (navBackdrop) navBackdrop.addEventListener('click', () => document.body.classList.remove('nav-open'));
    const paletteBtn = $('#open-palette');
    if (paletteBtn) paletteBtn.addEventListener('click', openPalette);
    $$('#sidebar .nav-item').forEach((a) => a.addEventListener('click', () => document.body.classList.remove('nav-open')));
    const main = $('#main');
    const views = {
      '': viewDashboard,
      business: viewBusiness,
      brain: viewBrain,
      ideas: viewIdeas,
      projects: viewProjects,
      knowledge: viewKnowledge,
      activity: viewActivity,
      analytics: viewAnalytics,
      simulator: viewSimulator,
      settings: viewSettings,
    };
    (views[active] || viewDashboard)(main);
  }
  function renderRoute() {
    closeModal();
    document.body.classList.remove('nav-open');
    if (window.AvelViz) window.AvelViz.disposeAll();
    if (!state.workspace.onboarded) {
      renderOnboarding();
      return;
    }
    if (!isAccessUnlocked()) {
      renderAccessGate();
      return;
    }
    renderShell();
  }

  /* ── insight helpers: shared by the Command Center, Idea Universe and AI Activity ── */

  const TAU = Math.PI * 2;
  const STOP_WORDS = new Set(['that', 'this', 'with', 'from', 'they', 'them', 'their', 'there', 'these', 'those', 'have', 'has', 'had', 'will', 'would', 'could', 'should', 'about', 'into', 'over', 'under', 'after', 'before', 'between', 'through', 'during', 'without', 'within', 'your', 'yours', 'ours', 'also', 'more', 'most', 'less', 'least', 'very', 'much', 'many', 'some', 'any', 'each', 'every', 'other', 'another', 'such', 'than', 'then', 'when', 'where', 'which', 'while', 'what', 'who', 'whom', 'whose', 'why', 'how', 'for', 'and', 'not', 'but', 'you', 'are', 'can', 'was', 'were', 'been', 'being', 'its', 'our', 'out', 'off', 'too', 'just', 'only', 'like', 'make', 'makes', 'made', 'using', 'used', 'use', 'need', 'needs', 'needed', 'onto', 'per', 'via', 'the', 'an', 'of', 'to', 'in', 'on', 'at', 'by', 'is', 'be', 'as', 'or', 'if', 'do', 'does', 'did', 'so', 'up', 'no', 'yes', 'all', 'one', 'two', 'new', 'get', 'got', 'let', 'may', 'might', 'must', 'shall', 'here', 'now', 'kan', 'og', 'til', 'med', 'fra', 'som', 'det', 'den', 'dei', 'ein', 'eit', 'eller', 'men', 'blir', 'vere', 'har', 'hadde', 'skal', 'vil', 'må', 'på', 'av', 'om', 'ved', 'mot', 'over', 'under', 'etter', 'før', 'mellom', 'gjennom', 'uten', 'innen', 'også', 'mer', 'mest', 'mindre', 'minst', 'veldig', 'mye', 'mange', 'noen', 'alle', 'hver', 'annen', 'andre', 'slik', 'enn', 'da', 'når', 'hvor', 'hvem', 'hvis', 'meg', 'deg', 'seg', 'oss', 'dykk', 'deira', 'vår', 'vårt', 'våre', 'ditt', 'dine', 'sin', 'sitt', 'sine']);
  function wordsOf(text) {
    const out = new Set();
    for (const w of String(text || '').toLowerCase().replace(/[^a-z0-9æøåäöü]+/g, ' ').split(' ')) {
      if (w.length >= 4 && !STOP_WORDS.has(w)) out.add(w);
    }
    return out;
  }
  function ideaFullText(i) {
    return [i.name, i.category, i.description, i.problem, i.solution, i.target_audience, i.business_model].filter(Boolean).join(' ');
  }
  function noteFullText(n) {
    return [n.title, n.content].filter(Boolean).join(' ');
  }
  function projectFullText(p) {
    return [p.name, p.description].filter(Boolean).join(' ');
  }
  function sharedWords(a, b) {
    const A = a instanceof Set ? a : wordsOf(a);
    const B = b instanceof Set ? b : wordsOf(b);
    const hit = [];
    for (const w of A) if (B.has(w)) hit.push(w);
    return hit;
  }
  function similarIdeas(idea, max = 4) {
    const base = wordsOf(ideaFullText(idea));
    return state.ideas
      .filter((o) => o.id !== idea.id)
      .map((o) => ({ idea: o, words: sharedWords(base, wordsOf(ideaFullText(o))) }))
      .filter((x) => x.words.length >= 2)
      .sort((a, b) => b.words.length - a.words.length)
      .slice(0, max);
  }
  function dueInfo(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return null;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const days = Math.round((d.getTime() - start.getTime()) / 86400000);
    return {
      days,
      overdue: days < 0,
      soon: days >= 0 && days <= 14,
      label: days < 0 ? `${Math.abs(days)} d overdue` : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${days} d`,
    };
  }
  function taskSummary() {
    const done = state.tasks.filter((t) => t.done).length;
    const total = state.tasks.length;
    return { done, total, open: total - done, pct: total ? Math.round((done / total) * 100) : 0 };
  }
  function projectProgress(p) {
    const tasks = state.tasks.filter((t) => t.projectId === p.id);
    const done = tasks.filter((t) => t.done).length;
    return { tasks, done, total: tasks.length, open: tasks.length - done, pct: tasks.length ? Math.round((done / tasks.length) * 100) : 0 };
  }
  function statTile(label, value, sub) {
    return `<div class="glass stat"><div class="k">${esc(label)}</div><div class="v">${esc(String(value))}</div><div class="s">${esc(sub)}</div></div>`;
  }
  function ringStyle(pct, color) {
    const p = clamp(Math.round(pct), 0, 100);
    return `background: conic-gradient(${color || '#7be2ff'} 0 ${p}%, rgba(140,178,232,0.14) ${p}% 100%)`;
  }
  function workspaceSig() {
    const s = state;
    const times = [];
    for (const i of s.ideas) times.push(i.updatedAt || i.createdAt || '');
    for (const p of s.projects) times.push(p.createdAt || '');
    for (const t of s.tasks) times.push(t.createdAt || '');
    for (const n of s.notes) times.push(n.updatedAt || n.createdAt || '');
    for (const f of s.finance || []) times.push(f.updatedAt || f.createdAt || '');
    for (const d of s.decisions || []) times.push(d.updatedAt || d.createdAt || '');
    for (const sim of s.simulations) times.push(sim.at || '');
    const latest = times.sort().pop() || '';
    const analyzed = s.ideas.filter((i) => i.analysis).length;
    return [s.ideas.length, analyzed, s.projects.length, s.tasks.filter((t) => t.done).length, s.tasks.length, s.notes.length, (s.finance || []).length, (s.decisions || []).length, s.simulations.length, s.chat.length, latest].join('|').slice(0, 118);
  }
  const DIM_ORDER = ['market_opportunity', 'competition', 'differentiation', 'demand', 'profitability', 'scalability', 'capital_requirements', 'execution_complexity', 'risks'];
  const DIM_SHORT = { market_opportunity: 'Market', competition: 'Compete', differentiation: 'Moat', demand: 'Demand', profitability: 'Profit', scalability: 'Scale', capital_requirements: 'Capital', execution_complexity: 'Execution', risks: 'Risk' };
  function radarSvg(dimensions, label) {
    const dims = DIM_ORDER.map((key) => {
      const d = (dimensions || []).find((x) => x && x.key === key);
      return d ? { key, score: clamp(Number(d.score) || 0, 0, 10) } : null;
    }).filter(Boolean);
    if (dims.length < 3) return '';
    const W = 246;
    const H = 230;
    const cx = W / 2;
    const cy = 112;
    const R = 68;
    const n = dims.length;
    const pt = (i, f) => {
      const a = -Math.PI / 2 + (i / n) * TAU;
      return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f];
    };
    const ring = (f) => dims.map((_, i) => pt(i, f).map((v) => v.toFixed(1)).join(',')).join(' ');
    const shape = dims.map((d, i) => pt(i, d.score / 10).map((v) => v.toFixed(1)).join(',')).join(' ');
    const labelTxt = dims.map((d) => `${DIM_SHORT[d.key] || d.key} ${d.score}/10`).join(' · ');
    let out = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label || 'Dimension radar')}: ${esc(labelTxt)}"><title>${esc(labelTxt)}</title>`;
    for (const f of [0.25, 0.5, 0.75, 1]) out += `<polygon class="radar-grid" points="${ring(f)}"/>`;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pt(i, 1);
      out += `<line class="radar-axis" x1="${cx}" y1="${cy}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}"/>`;
    }
    out += `<polygon class="radar-shape" points="${shape}"/>`;
    dims.forEach((d, i) => {
      const [px, py] = pt(i, d.score / 10);
      out += `<circle class="radar-point" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.1"/>`;
      const a = -Math.PI / 2 + (i / n) * TAU;
      const [lx, ly] = pt(i, 1.28);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const anchor = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
      const yOff = sin < -0.5 ? -4 : sin > 0.6 ? 8 : 3;
      out += `<text class="radar-label" x="${lx.toFixed(1)}" y="${(ly + yOff).toFixed(1)}" text-anchor="${anchor}">${esc(DIM_SHORT[d.key] || d.key)}</text>`;
    });
    out += '</svg>';
    return out;
  }
  function basisCounts() {
    const c = { evidence: 0, assumption: 0, estimate: 0 };
    for (const i of state.ideas) {
      const a = i.analysis;
      if (!a || !Array.isArray(a.dimensions)) continue;
      for (const d of a.dimensions) {
        const b = d && d.basis;
        if (b && c[b] != null) c[b] += 1;
      }
    }
    return c;
  }
  function averageDims() {
    const sum = {};
    const count = {};
    for (const i of state.ideas) {
      const a = i.analysis;
      if (!a || !Array.isArray(a.dimensions)) continue;
      for (const d of a.dimensions) {
        const k = d && d.key;
        if (!DIM_ORDER.includes(k)) continue;
        sum[k] = (sum[k] || 0) + clamp(Number(d.score) || 0, 0, 10);
        count[k] = (count[k] || 0) + 1;
      }
    }
    return DIM_ORDER.filter((k) => count[k]).map((k) => ({ key: k, score: Math.round((sum[k] / count[k]) * 10) / 10 }));
  }
  function notesLinkedCount() {
    const other = state.ideas.map((i) => wordsOf(ideaFullText(i))).concat(state.projects.map((p) => wordsOf(projectFullText(p))));
    let linked = 0;
    for (const n of state.notes) {
      const nw = wordsOf(noteFullText(n));
      if (other.some((set) => sharedWords(nw, set).length >= 2)) linked += 1;
    }
    return linked;
  }
  function financeSummary() {
    const list = Array.isArray(state.finance) ? state.finance : [];
    const curMonth = ymd(new Date()).slice(0, 7);
    let revenue = 0;
    let expenses = 0;
    let mRevenue = 0;
    let mExpenses = 0;
    const revMap = {};
    const expMap = {};
    const months = [];
    const base = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({ key, label: d.toLocaleDateString(locale(), { month: 'short' }), revenue: 0, expenses: 0, profit: 0 });
    }
    const monthIdx = new Map(months.map((m, i) => [m.key, i]));
    for (const t of list) {
      const amt = Math.max(0, Number(t.amount) || 0);
      const isExp = t.kind === 'expense';
      const cat = t.category || 'Uncategorized';
      if (isExp) {
        expenses += amt;
        expMap[cat] = (expMap[cat] || 0) + amt;
      } else {
        revenue += amt;
        revMap[cat] = (revMap[cat] || 0) + amt;
      }
      const mk = String(t.date || '').slice(0, 7);
      if (mk === curMonth) {
        if (isExp) mExpenses += amt;
        else mRevenue += amt;
      }
      if (monthIdx.has(mk)) {
        const row = months[monthIdx.get(mk)];
        if (isExp) row.expenses += amt;
        else row.revenue += amt;
      }
    }
    for (const m of months) m.profit = m.revenue - m.expenses;
    const top = (map) => Object.entries(map)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
    const profit = revenue - expenses;
    return {
      count: list.length,
      revenue,
      expenses,
      profit,
      margin: revenue > 0 ? (profit / revenue) * 100 : null,
      mRevenue,
      mExpenses,
      months,
      monthMax: Math.max(1, ...months.map((m) => Math.max(m.revenue, m.expenses))),
      revCats: top(revMap),
      expCats: top(expMap),
    };
  }
  function decisionSummary() {
    const list = Array.isArray(state.decisions) ? state.decisions : [];
    const byRecent = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    const open = list.filter((d) => d.status === 'open').sort(byRecent);
    const decided = list.filter((d) => d.status === 'decided').sort(byRecent);
    const rejected = list.filter((d) => d.status === 'rejected').sort(byRecent);
    return { total: list.length, open, decided, rejected, recent: list.slice().sort(byRecent) };
  }
  function opportunities(max = 3) {
    return state.ideas
      .filter((i) => i.analysis && !['parked', 'building'].includes(i.status || 'seed') && Number(i.analysis.overall_score) >= 5.5)
      .sort((a, b) => Number(b.analysis.overall_score) - Number(a.analysis.overall_score))
      .slice(0, max);
  }
  function bizChartHtml(fs) {
    const label = `Monthly revenue, expenses and net profit for the last six months. ${fs.months.map((m) => `${m.label}: revenue ${money(m.revenue)}, expenses ${money(m.expenses)}, net ${money(m.profit)}`).join('. ')}.`;
    return `<div class="biz-chart" role="img" aria-label="${esc(label)}">${fs.months
      .map((m) => {
        const rh = m.revenue ? Math.max(5, Math.round((m.revenue / fs.monthMax) * 100)) : 0;
        const eh = m.expenses ? Math.max(5, Math.round((m.expenses / fs.monthMax) * 100)) : 0;
        const empty = !m.revenue && !m.expenses;
        return `<div class="biz-month" title="${esc(m.label)}: revenue ${esc(money(m.revenue))}, expenses ${esc(money(m.expenses))}, net ${esc(money(m.profit))}"><div class="biz-month-bars"><span class="biz-bar rev" style="height:${rh}%"></span><span class="biz-bar exp" style="height:${eh}%"></span></div><span class="biz-month-label">${esc(m.label)}</span><span class="biz-month-net ${m.profit > 0 ? 'pos' : m.profit < 0 ? 'neg' : ''}">${empty ? '—' : (m.profit > 0 ? '+' : '') + esc(moneyCompact(m.profit))}</span></div>`;
      })
      .join('')}</div><div class="biz-legend"><span><i class="rev"></i>Revenue</span><span><i class="exp"></i>Expenses</span><span class="hint">Net shown below each month.</span></div>`;
  }
  function vizColor(kind) {
    if (window.AvelViz) return window.AvelViz.kindColor(kind);
    return ({ idea: '#8fd6ff', project: '#96a9ff', note: '#67f0d0', concept: '#ffce7a', worker: '#7fb6ff', provider: '#9fe9c9', hub: '#ffffff' })[kind] || '#8fd6ff';
  }
  let vizLoad = null;
  function loadViz() {
    if (window.AvelViz) return Promise.resolve(window.AvelViz);
    if (!vizLoad) {
      vizLoad = new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = 'visuals.js?v=12';
        s.async = true;
        s.onload = () => resolve(window.AvelViz || null);
        s.onerror = () => {
          vizLoad = null;
          resolve(null);
        };
        document.head.appendChild(s);
      });
    }
    return vizLoad;
  }

  function commandState() {
    const s = state;
    const ts = taskSummary();
    const fs = financeSummary();
    const ds = decisionSummary();
    const analyzed = s.ideas.filter((i) => i.analysis);
    const scored = analyzed.slice().sort((a, b) => Number(b.analysis.overall_score) - Number(a.analysis.overall_score));
    const pool = connectionPool();
    const aiOn = aiConfigured();
    const hasOwnKey = pool.some((c) => !c.free);
    const cooling = pool.filter((c) => cooldownLeft(c.id) > 0);
    const unanalyzed = s.ideas.length - analyzed.length;
    const alerts = [];
    if (!aiOn) alerts.push({ tone: 'rose', text: 'AI is off. Turn Auto on or add a key in Settings.', href: '#/settings', cta: 'Open settings' });
    else if (!hasOwnKey) alerts.push({ tone: '', text: 'Free AI is on (shared, about 1 reply per 45 s). Add a key for more speed and tokens.', href: '#/settings', cta: 'Add a key' });
    if (cooling.length) alerts.push({ tone: 'amber', text: `${cooling.map((c) => c.label).join(', ')} cooling down: next ready in ${Math.min(...cooling.map((c) => cooldownLeft(c.id)))} s.`, href: '#/activity', cta: 'AI Activity' });
    const recentErr = s.activity.find((a) => a.action === 'ai.error' && Date.now() - new Date(a.at).getTime() < 86400000);
    if (recentErr) alerts.push({ tone: 'amber', text: `An AI request failed in the last 24 h: ${recentErr.summary}`, href: '#/activity', cta: 'Details' });
    for (const p of s.projects) {
      const pr = projectProgress(p);
      const due = dueInfo(p.targetDate);
      if (due && pr.open > 0 && due.overdue) alerts.push({ tone: 'rose', text: `${p.name} is ${due.label} with ${pr.open} open task${pr.open === 1 ? '' : 's'}.`, href: '#/projects', cta: 'Open project' });
      else if (due && pr.open > 0 && due.soon) alerts.push({ tone: 'amber', text: `${p.name} is ${due.label.toLowerCase()} with ${pr.open} open task${pr.open === 1 ? '' : 's'}.`, href: '#/projects', cta: 'Open project' });
    }
    if (fs.count && fs.profit < 0) alerts.push({ tone: 'amber', text: `Expenses are ${money(fs.expenses - fs.revenue)} higher than revenue in your ledger. Net profit: ${money(fs.profit)}.`, href: '#/business', cta: 'Open Business' });
    if (ds.open.length) alerts.push({ tone: 'amber', text: `${ds.open.length} open decision${ds.open.length === 1 ? '' : 's'}: ${ds.open[0].title}`, href: '#/business', cta: 'Review decisions' });
    const low = analyzed.find((i) => Number(i.analysis.overall_score) < 4);
    if (low) alerts.push({ tone: 'amber', text: `“${low.name}” scored ${low.analysis.overall_score}/10. Review the risks before you build.`, href: '#/ideas', cta: 'Open idea' });
    if (aiOn && unanalyzed > 0) alerts.push({ tone: '', text: `${unanalyzed} idea${unanalyzed === 1 ? ' has' : 's have'} no AI analysis yet.`, href: '#/ideas', cta: 'Analyze' });
    if (!alerts.length) alerts.push({ tone: 'green', text: 'No alerts. Your workspace is in order.', href: '', cta: '' });

    const priorities = [];
    const seen = new Set();
    const addP = (p) => {
      if (seen.has(p.title) || priorities.length >= 4) return;
      seen.add(p.title);
      priorities.push(p);
    };
    if (!aiOn) addP({ icon: 'spark', tone: 'rose', title: 'Turn AI on', text: 'Paste a key in Settings or turn Auto on to use free AI.', href: '#/settings' });
    for (const p of s.projects) {
      const pr = projectProgress(p);
      const due = dueInfo(p.targetDate);
      if (due && due.overdue && pr.open > 0) addP({ icon: 'clock', tone: 'rose', title: `Finish ${p.name}`, text: `${due.label}. ${pr.open} task${pr.open === 1 ? '' : 's'} still open.`, href: '#/projects' });
    }
    for (const p of s.projects) {
      const pr = projectProgress(p);
      const due = dueInfo(p.targetDate);
      if (due && !due.overdue && due.soon && pr.open > 0) addP({ icon: 'clock', tone: 'amber', title: `Move ${p.name} forward`, text: `${due.label}. ${pr.done}/${pr.total} tasks done.`, href: '#/projects' });
    }
    for (const p of s.projects) {
      if (projectProgress(p).total === 0) addP({ icon: 'target', tone: '', title: `Break down ${p.name}`, text: 'No tasks yet. Add steps, or let Plan with AI propose them.', href: '#/projects' });
    }
    if (ds.open.length) addP({ icon: 'target', tone: 'amber', title: `Decide: ${ds.open[0].title}`, text: ds.open.length === 1 ? 'One open decision is waiting in the Business log.' : `${ds.open.length} open decisions are waiting in the Business log.`, href: '#/business' });
    if (aiOn && unanalyzed > 0) addP({ icon: 'spark', tone: '', title: `Analyze ${unanalyzed} idea${unanalyzed === 1 ? '' : 's'}`, text: 'A 9-dimension analysis shows strengths, risks and next steps. Each score shows its basis.', href: '#/ideas' });
    const openTasks = s.tasks.filter((t) => !t.done);
    if (openTasks.length) {
      const t = openTasks[0];
      const p = s.projects.find((x) => x.id === t.projectId);
      addP({ icon: 'target', tone: 'green', title: `Next task: ${t.title}`, text: p ? `In ${p.name}.` : 'Open task.', href: '#/projects' });
    }
    if (!s.ideas.length) addP({ icon: 'bulb', tone: '', title: 'Capture your first idea', text: 'Write one idea in your own words. Then let AI analyze it.', href: '#/ideas' });
    if (!s.projects.length) addP({ icon: 'folder', tone: '', title: 'Start a project', text: 'Turn an idea into tasks you can finish.', href: '#/projects' });
    if (!s.notes.length) addP({ icon: 'book', tone: '', title: 'Add business knowledge', text: 'Save notes. The Brain uses them as context for its answers.', href: '#/knowledge' });
    if (!fs.count) addP({ icon: 'chart', tone: '', title: 'Log your first revenue or expense', text: 'Real numbers feed performance on the Command Center. Nothing is estimated.', href: '#/business' });
    if (!priorities.length) addP({ icon: 'brain', tone: '', title: 'Ask the Brain what to focus on', text: 'It reads your ideas, projects, notes, money entries and decisions to answer with your own context.', href: '#/brain' });
    return { analyzed, scored, unanalyzed, ts, alerts, priorities, aiOn, hasOwnKey, cooling, fs, ds };
  }

  function briefingHtml(cs) {
    const b = state.briefing;
    if (!cs.aiOn) {
      return `<div class="card-head"><h3>${svgIcon('spark', 17)} Daily briefing</h3><span class="chip">AI off</span></div><div class="briefing-empty">Turn AI on to let the Brain write a short briefing from your workspace: what changed, what needs attention and what to do next. <a href="#/settings" class="link-btn">Open settings</a></div>`;
    }
    if (!b) {
      return `<div class="card-head"><h3>${svgIcon('spark', 17)} Daily briefing</h3><span class="chip blue">AI generated</span></div><div class="briefing-empty">Let the Brain read your ideas, projects, tasks, notes, money entries and decisions, then write a short briefing for today: what matters now, the main risks and three next actions. It makes one real AI request and uses only your workspace data.</div><div class="briefing-actions"><button class="btn btn-primary" type="button" id="gen-briefing">${svgIcon('spark', 15)} Generate briefing</button></div>`;
    }
    const outdated = b.sig !== workspaceSig();
    return `<div class="card-head"><h3>${svgIcon('spark', 17)} Daily briefing</h3><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><span class="chip blue">AI generated</span>${outdated ? '<span class="chip amber">Workspace changed since this briefing</span>' : ''}</div></div>
      <div class="briefing-body">${mdToHtml(b.text)}</div>
      <div class="briefing-meta"><span>Model: ${esc(b.model || 'AI')}</span><span>·</span><span>${esc(fmtDate(b.at))}</span><span>·</span><span>Built only from the data saved in this browser.</span></div>
      <div class="briefing-actions"><button class="btn btn-sm" type="button" id="gen-briefing">${svgIcon('refresh', 13)} ${outdated ? 'Refresh briefing' : 'Write a new briefing'}</button></div>`;
  }
  function mountBriefing(cs) {
    const cardEl = $('#briefing-card');
    if (!cardEl) return;
    const bind = () => {
      const btn = $('#gen-briefing', cardEl);
      if (!btn) return;
      btn.addEventListener('click', async () => {
        if (!aiConfigured()) return;
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner"></span> Reading your workspace…`;
        try {
          const res = await aiRequest({
            system: 'You are the chief of staff inside AVEL BRAIN, a private business workspace. Write a short daily briefing for the owner. Use ONLY the workspace data given. Never invent numbers, customers or market facts; call assumptions assumptions. Be concrete and brief. Use plain text with short headings and bullet lists. Maximum about 170 words.',
            messages: [{ role: 'user', content: `${buildBrainContext()}\n\nWrite the daily briefing for ${new Date().toLocaleDateString(locale(), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}. Structure: What matters now · Risks to watch · Next 3 actions. Mention business performance or open decisions when the data makes them relevant.` }],
            temperature: 0.4,
            maxTokens: 700,
          });
          const snap = JSON.stringify(state);
          state.briefing = { text: String(res.text || '').trim().slice(0, 4000), model: res.model || '', at: now(), sig: workspaceSig() };
          logActivity('briefing.created', 'Daily briefing generated');
          if (!save(snap)) {
            renderShell();
            return;
          }
          toast('Briefing ready');
          renderShell();
        } catch (err) {
          if (btn.isConnected) {
            btn.disabled = false;
            btn.innerHTML = `${svgIcon('refresh', 13)} Try again`;
          }
          toast(err && err.message ? err.message : 'Could not write the briefing.', 5000);
        }
      });
    };
    cardEl.innerHTML = briefingHtml(cs);
    bind();
  }

  function brainData() {
    const nodes = [];
    const links = [];
    const ideas = state.ideas
      .slice()
      .sort((a, b) => (b.analysis ? 1 : 0) - (a.analysis ? 1 : 0) || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
      .slice(0, 5);
    const projects = state.projects.slice(0, 3);
    const notes = state.notes.slice(0, 4);
    for (const i of ideas) nodes.push({ id: 'idea:' + i.id, kind: 'idea', refId: i.id, label: i.name, sub: `${i.category || 'General'}${i.analysis ? ' · ' + i.analysis.overall_score + '/10' : ' · not analyzed'}` });
    for (const p of projects) {
      const pr = projectProgress(p);
      nodes.push({ id: 'project:' + p.id, kind: 'project', refId: p.id, label: p.name, sub: `${pr.done}/${pr.total} tasks done` });
    }
    for (const n of notes) nodes.push({ id: 'note:' + n.id, kind: 'note', refId: n.id, label: n.title, sub: 'Knowledge note' });
    const ids = new Set(nodes.map((n) => n.id));
    for (const p of projects) if (p.ideaId && ids.has('project:' + p.id) && ids.has('idea:' + p.ideaId)) links.push({ a: 'project:' + p.id, b: 'idea:' + p.ideaId });
    const words = {};
    for (const i of ideas) words['idea:' + i.id] = wordsOf(ideaFullText(i));
    for (const n of notes) words['note:' + n.id] = wordsOf(noteFullText(n));
    const keys = Object.keys(words);
    let added = 0;
    for (let a = 0; a < keys.length && added < 8; a++) {
      for (let b = a + 1; b < keys.length && added < 8; b++) {
        if (sharedWords(words[keys[a]], words[keys[b]]).length >= 2) {
          links.push({ a: keys[a], b: keys[b] });
          added += 1;
        }
      }
    }
    return { nodes, links };
  }

  /* ───────────────────────────── dashboard ───────────────────────────── */

  function viewDashboard(main) {
    const s = state;
    const cs = commandState();
    const ts = cs.ts;
    const fs = cs.fs;
    const ds = cs.ds;
    const opps = opportunities(3);
    const recentDecisions = ds.open.concat(ds.decided, ds.rejected).slice(0, 4);
    const ideaPct = s.ideas.length ? Math.round((cs.analyzed.length / s.ideas.length) * 100) : 0;
    const linkedNotes = notesLinkedCount();
    const notePct = s.notes.length ? Math.round((linkedNotes / s.notes.length) * 100) : 0;
    const tokens = s.usage.input_tokens + s.usage.output_tokens;
    const statusCounts = IDEA_STATUSES.map(([k, label]) => ({ label, n: s.ideas.filter((i) => (i.status || 'seed') === k).length })).filter((x) => x.n > 0);
    const statusMax = Math.max(1, ...statusCounts.map((c) => c.n));
    const recentNotes = s.notes.slice().sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)).slice(0, 4);
    const aiEvents = s.activity.filter((a) => /^(ai\.|idea\.analyzed|idea\.studio|idea\.combined|project\.planned|brain\.chat|brain\.clear|briefing\.|simulation\.saved)/.test(a.action || '')).slice(0, 6);
    const dateStr = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    const brainSnap = brainData();
    main.innerHTML = `<header class="cmd-hero">
        <div>
          <span class="eyebrow">Command Center · ${esc(dateStr)}</span>
          <h1>Good to see you,<br><span>${esc(s.workspace.owner || 'there')}.</span></h1>
          <div class="cmd-tagline"><b>Think.</b> <b>Build.</b> <b>Execute.</b> <span>·</span> <span>${esc(s.workspace.name || 'Workspace')}</span></div>
        </div>
        <div class="cmd-side-info">
          <div class="cmd-actions"><a class="btn btn-primary" href="#/ideas">${svgIcon('plus', 15)} New idea</a><a class="btn" href="#/brain">${svgIcon('spark', 15)} Ask the Brain</a></div>
        </div>
      </header>
      <section class="glass brain-card" aria-label="Dreaming Brain">
        <div class="brain-layout">
          <div class="brain-stage">
            <div class="brain-hud"><span class="eyebrow">Dreaming Brain</span><h3>Your workspace, alive.</h3><p>Voxels react when you add ideas, analyze, plan or ask the Brain. Nodes are your real ideas, projects and notes.</p></div>
            <div class="brain-tools"><button class="btn btn-icon" type="button" data-brain-zoom="in" aria-label="Zoom in">${svgIcon('plus', 15)}</button><button class="btn btn-icon" type="button" data-brain-zoom="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button><button class="btn btn-icon" type="button" data-brain-zoom="reset" aria-label="Reset view">${svgIcon('fit', 14)}</button></div>
            <div id="dream-brain" class="brain-viz"></div>
            <div class="brain-foot">
              <div class="brain-chips" id="brain-chips" role="group" aria-label="Brain nodes">${brainSnap.nodes.length ? brainSnap.nodes.map((n) => `<button type="button" class="brain-chip" data-brain-node="${esc(n.id)}"><i style="background:${vizColor(n.kind)}"></i><span>${esc(n.label)}</span></button>`).join('') : '<span class="brain-hint">Add an idea, project or note to light up nodes.</span>'}</div>
              <span class="brain-hint">Drag to rotate · Click, then scroll to zoom · Click a node</span>
            </div>
          </div>
          <aside class="brain-inspector" id="brain-inspect" aria-live="polite"></aside>
        </div>
      </section>
      <div class="section-title"><span>Business performance</span><a class="section-link" href="#/business">Open Business →</a></div>
      <section class="kpi-strip biz-kpi" aria-label="Revenue, expenses, net profit and open decisions">
        <div class="glass metric"><div class="metric-orb rev" aria-hidden="true">${svgIcon('chart', 18)}</div><div class="metric-body"><div class="k">Revenue</div><div class="v">${esc(money(fs.revenue))}</div><div class="s">${fs.count ? `${esc(money(fs.mRevenue))} this month` : 'No entries yet'}</div></div></div>
        <div class="glass metric"><div class="metric-orb exp" aria-hidden="true">${svgIcon('wallet', 18)}</div><div class="metric-body"><div class="k">Expenses</div><div class="v">${esc(money(fs.expenses))}</div><div class="s">${fs.count ? `${esc(money(fs.mExpenses))} this month` : 'No entries yet'}</div></div></div>
        <div class="glass metric"><div class="metric-orb profit ${fs.profit < 0 ? 'neg' : ''}" aria-hidden="true">${svgIcon('pulse', 18)}</div><div class="metric-body"><div class="k">Net profit</div><div class="v">${esc(money(fs.profit))}</div><div class="s">${fs.margin != null ? `${fs.margin.toFixed(0)}% margin · all time` : 'Revenue minus expenses'}</div></div></div>
        <div class="glass metric"><div class="metric-orb dec" aria-hidden="true">${svgIcon('target', 18)}</div><div class="metric-body"><div class="k">Open decisions</div><div class="v">${ds.open.length}</div><div class="s">${ds.total ? `${ds.total} logged · ${ds.decided.length} decided` : 'None logged yet'}</div></div></div>
      </section>
      <div class="biz-overview">
        <section class="glass card">
          <div class="card-head"><div><h3>Performance by month</h3><div class="hint">Revenue and expenses from your ledger, last 6 months.</div></div><div class="card-tools"><button class="btn btn-sm" type="button" data-add-revenue>${svgIcon('plus', 13)} Revenue</button><button class="btn btn-sm" type="button" data-add-expense>${svgIcon('plus', 13)} Expense</button></div></div>
          ${fs.count ? bizChartHtml(fs) : `<div class="empty"><strong>No money entries yet.</strong>Add real revenue and expenses. The Command Center then shows performance from your own numbers.<div class="quick-actions" style="justify-content:center;margin-top:12px"><button class="btn btn-sm btn-primary" type="button" data-add-revenue>Add revenue</button><button class="btn btn-sm" type="button" data-add-expense>Add expense</button></div></div>`}
        </section>
        <section class="glass card">
          <div class="card-head"><div><h3>Decisions</h3><div class="hint">${ds.open.length ? `${ds.open.length} open · ${ds.decided.length} decided` : ds.total ? `${ds.total} logged · ${ds.decided.length} decided` : 'A real log of choices and why you made them.'}</div></div><button class="btn btn-sm" type="button" data-add-decision>${svgIcon('plus', 13)} Log decision</button></div>
          ${recentDecisions.length ? `<div class="biz-dec-list">${recentDecisions.map((d) => {
            const sub = (d.status === 'open' ? d.context || (d.choice ? `Previous choice: ${d.choice}` : '') : d.choice || d.context) || 'Open decision';
            return `<button type="button" class="biz-dec-mini" data-go-business><span class="chip ${DECISION_TONE[d.status] || ''}">${esc(decisionStatusLabel(d.status))}</span><span class="biz-dec-mini-main"><strong>${esc(d.title)}</strong><span>${esc(String(sub).replace(/\s+/g, ' ').slice(0, 90))} · ${esc(d.date)}</span></span></button>`;
          }).join('')}</div><div class="hint" style="margin-top:10px"><a class="link-btn" href="#/business">Open decision log →</a></div>` : `<div class="empty"><strong>No decisions logged yet.</strong>Log real choices with context and reason. Open decisions stay here until you decide.<div style="margin-top:12px"><button class="btn btn-sm btn-primary" type="button" data-add-decision>Log decision</button></div></div>`}
        </section>
      </div>
      <section class="kpi-strip" aria-label="Workspace vitals">
        <div class="glass metric"><div class="ring" style="${ringStyle(ideaPct)}"><b>${ideaPct}%</b></div><div class="metric-body"><div class="k">Ideas</div><div class="v">${s.ideas.length}</div><div class="s">${cs.analyzed.length} analyzed · ${ideaPct}% coverage</div></div></div>
        <div class="glass metric"><div class="ring" style="${ringStyle(ts.pct, '#8fd2ff')}"><b>${ts.total ? ts.pct + '%' : '—'}</b></div><div class="metric-body"><div class="k">Execution</div><div class="v">${ts.total ? ts.pct + '%' : '—'}</div><div class="s">${ts.done}/${ts.total} tasks done · ${ts.open} open</div></div></div>
        <div class="glass metric"><div class="ring" style="${ringStyle(notePct, '#67f0d0')}"><b>${notePct}%</b></div><div class="metric-body"><div class="k">Knowledge</div><div class="v">${s.notes.length}</div><div class="s">${linkedNotes} of ${s.notes.length} notes share words with ideas or projects</div></div></div>
        <div class="glass metric"><div class="metric-orb" aria-hidden="true">${svgIcon('spark', 18)}</div><div class="metric-body"><div class="k">AI requests</div><div class="v">${num(s.usage.requests)}</div><div class="s">${num(tokens)} tokens · ${esc(aiStatusLabel())}</div></div></div>
      </section>
      <div class="cmd-grid">
        <div class="cmd-col">
          <div class="glass briefing" id="briefing-card"></div>
          <div class="section-title">Priorities</div>
          <div class="glass card" style="margin-bottom:14px"><div class="priority-list">${cs.priorities.map((p) => `<a class="priority" href="${p.href}"><span class="priority-ic ${p.tone}">${svgIcon(p.icon, 15)}</span><span class="priority-main"><strong>${esc(p.title)}</strong><span>${esc(p.text)}</span></span><span class="priority-arrow">${svgIcon('chevron', 14)}</span></a>`).join('')}</div></div>
          <div class="section-title">Top AI scores</div>
          <div class="glass card" style="margin-bottom:14px">${cs.scored.length ? `<div class="idea-mini">${cs.scored.slice(0, 5).map((i) => `<div class="idea-mini-row"><span class="im-name" role="button" tabindex="0" data-open-idea="${esc(i.id)}">${esc(i.name)}</span><span class="im-score">${esc(String(i.analysis.overall_score))}/10</span><div class="im-bar"><i style="width:${clamp(Number(i.analysis.overall_score) * 10, 0, 100)}%"></i></div></div>`).join('')}</div><div class="hint" style="margin-top:10px">Sorted by the overall score from real AI analyses in this browser. Open an idea to read each dimension and its basis.</div>` : `<div class="empty" style="padding:18px"><strong>No AI scores yet.</strong>Open an idea and click “Analyze with AI” to see where it is strong and where it is risky.</div>`}</div>
          <div class="section-title">Momentum</div>
          <div class="glass card">${statusCounts.length ? `<div class="mini-bars">${statusCounts.map((c) => `<div class="mini-bar-row"><span class="bl">${esc(c.label)}</span><span class="bt"><i style="width:${Math.round((c.n / statusMax) * 100)}%"></i></span><span class="bv">${c.n}</span></div>`).join('')}</div>` : `<div class="hint">The idea pipeline appears when you add ideas.</div>`}<div class="hint" style="margin-top:12px">${s.projects.length} project${s.projects.length === 1 ? '' : 's'} · ${ts.open} open task${ts.open === 1 ? '' : 's'} · ${s.notes.length} note${s.notes.length === 1 ? '' : 's'} in memory.</div></div>
        </div>
        <div class="cmd-col">
          <div class="section-title">Opportunities</div>
          <div class="glass card" style="margin-bottom:14px">
            <div class="card-head"><div><h3>Top scored ideas</h3><div class="hint">From real AI analyses. Rule: score 5.5/10 or more, not parked or already building.</div></div><a class="link-btn" href="#/ideas">Ideas →</a></div>
            ${opps.length ? `<div class="opp-list">${opps.map((i) => { const step = i.analysis.next_steps && i.analysis.next_steps[0]; return `<button type="button" class="opp-item" data-open-idea="${esc(i.id)}"><span class="opp-top"><strong>${esc(i.name)}</strong><span class="im-score">${esc(String(i.analysis.overall_score))}/10</span></span><span class="opp-meta"><span class="chip ${Number(i.analysis.overall_score) >= 7 ? 'cyan' : 'blue'}">${esc(statusLabel(i.status))}</span><span class="chip">${esc(VERDICT_LABELS[i.analysis.verdict] || i.analysis.verdict)}</span></span>${step ? `<span class="opp-next">${esc(step)}</span>` : ''}</button>`; }).join('')}</div><div class="hint" style="margin-top:10px">Open an idea to read the full analysis, the basis for each score and next steps.</div>` : `<div class="empty" style="padding:18px"><strong>No scored opportunities yet.</strong>${cs.analyzed.length ? 'No analyzed idea reaches 5.5/10 outside parked or building ideas yet.' : 'Open an idea and click “Analyze with AI” to create a real score. Nothing is invented.'}</div>`}
          </div>
          <div class="section-title">Needs attention</div>
          <div class="glass card" style="margin-bottom:14px"><div class="alert-list">${cs.alerts.map((a) => `<div class="alert ${a.tone}"><i></i><span>${esc(a.text)}${a.href ? ' <a href="' + a.href + '">' + esc(a.cta) + ' →</a>' : ''}</span></div>`).join('')}</div></div>
          <div class="section-title">AI activity</div>
          <div class="glass card" style="margin-bottom:14px">${aiEvents.length ? `<div class="feed-list">${aiEvents.map((a) => `<div class="feed-item"><i class="feed-dot ${a.action === 'ai.error' ? 'err' : a.action.startsWith('ai.') ? 'ai' : ''}"></i><div class="feed-main"><div class="ft">${esc(a.summary)}</div><div class="fs">${esc(relTime(a.at))}</div></div></div>`).join('')}</div><div class="hint" style="margin-top:10px"><a href="#/activity" class="link-btn">Open AI Activity Universe →</a></div>` : `<div class="hint">No AI activity yet. Ask the Brain, analyze an idea or plan a project, and every step shows up here. <a href="#/activity" class="link-btn">Open AI Activity →</a></div>`}</div>
          <div class="section-title">Recent knowledge</div>
          <div class="glass card" style="margin-bottom:14px">${recentNotes.length ? recentNotes.map((n) => `<button type="button" class="insp-link" data-open-note="${esc(n.id)}" style="margin-bottom:7px"><span style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text)">${esc(n.title)}</span><span>${esc(relTime(n.updatedAt || n.createdAt))}</span></button>`).join('') : `<div class="hint">No notes yet. Save customer notes, market facts or decisions so the Brain can use them as context. <a href="#/knowledge" class="link-btn">Add note →</a></div>`}</div>
          <div class="section-title">Quick actions</div>
          <div class="glass card"><div class="quick-actions"><a class="btn btn-sm" href="#/ideas">${svgIcon('plus', 14)} New idea</a><a class="btn btn-sm" href="#/business">${svgIcon('wallet', 14)} Business</a><a class="btn btn-sm" href="#/projects">${svgIcon('folder', 14)} Projects</a><a class="btn btn-sm" href="#/knowledge">${svgIcon('book', 14)} Add note</a><a class="btn btn-sm" href="#/analytics">${svgIcon('pulse', 14)} Analytics</a></div><p class="tip-line">Tip: press <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> to search ideas, projects, notes, money entries and decisions from anywhere.</p><p class="tip-line">Revenue, expenses and decisions are stored in this browser and used by the Brain and daily briefing. The Simulator is for what-if scenarios.</p></div>
        </div>
      </div>`;

    mountBriefing(cs);

    const chipEls = $$('#brain-chips [data-brain-node]', main);
    const inspEl = $('#brain-inspect', main);
    function nodeById(id) {
      return brainSnap.nodes.find((n) => n.id === id) || null;
    }
    function drawInspector(node) {
      chipEls.forEach((c) => c.classList.toggle('active', !!node && c.dataset.brainNode === node.id));
      if (!inspEl) return;
      if (!node) {
        const latest = state.activity.slice(0, 3);
        inspEl.innerHTML = `<span class="insp-kicker">Live workspace</span><div class="insp-title">${esc(state.workspace.name || 'Workspace')}</div><p class="insp-sub">${brainSnap.nodes.length ? 'Select a glowing node on the brain, or a chip under it, to inspect a real idea, project or note.' : 'No nodes yet. Add an idea, project or note and it appears on the brain.'}</p><div class="insp-meta"><span class="chip blue">${state.ideas.length} ideas</span><span class="chip violet">${state.projects.length} projects</span><span class="chip cyan">${state.notes.length} notes</span></div><div class="insp-sep"></div><span class="insp-kicker">Recent activity</span><div class="insp-activity">${latest.length ? latest.map((a) => `<div><b>${esc(String(a.action || '').split('.')[0])}</b> · ${esc(a.summary)} <span style="color:var(--faint)">· ${esc(relTime(a.at))}</span></div>`).join('') : '<div>No activity yet. Your actions appear here.</div>'}</div>`;
        return;
      }
      const ref = node.kind === 'idea' ? state.ideas.find((i) => i.id === node.refId) : node.kind === 'project' ? state.projects.find((p) => p.id === node.refId) : state.notes.find((n) => n.id === node.refId);
      if (!ref) {
        drawInspector(null);
        return;
      }
      const rel = brainSnap.links
        .filter((l) => l.a === node.id || l.b === node.id)
        .map((l) => nodeById(l.a === node.id ? l.b : l.a))
        .filter(Boolean);
      const kicker = node.kind === 'idea' ? 'Idea' : node.kind === 'project' ? 'Project' : 'Knowledge note';
      let meta = '';
      let text = '';
      let action = '';
      let title = '';
      if (node.kind === 'idea') {
        title = ref.name;
        meta = `<span class="chip blue">${esc(ref.category || 'General')}</span><span class="chip">${esc(statusLabel(ref.status))}</span>${ref.analysis ? `<span class="chip cyan">${esc(String(ref.analysis.overall_score))}/10</span>` : '<span class="chip">Not analyzed</span>'}`;
        text = ref.description || 'No description yet.';
        action = `<button class="btn btn-primary btn-sm" type="button" data-open-idea="${esc(ref.id)}">Open idea</button>`;
      } else if (node.kind === 'project') {
        const pr = projectProgress(ref);
        title = ref.name;
        meta = `<span class="chip violet">${pr.done}/${pr.total} tasks</span>${ref.targetDate ? `<span class="chip">${esc(ref.targetDate)}</span>` : ''}`;
        text = ref.description || 'No description yet.';
        action = `<button class="btn btn-primary btn-sm" type="button" data-go-projects>Open project</button>`;
      } else {
        title = ref.title;
        meta = `<span class="chip cyan">${esc(num(String(ref.content || '').length))} chars</span><span class="chip">${esc(relTime(ref.updatedAt || ref.createdAt))}</span>`;
        text = String(ref.content || '').replace(/\s+/g, ' ').slice(0, 240);
        action = `<button class="btn btn-primary btn-sm" type="button" data-open-note="${esc(ref.id)}">Open note</button>`;
      }
      inspEl.innerHTML = `<span class="insp-kicker">${esc(kicker)}</span><div class="insp-title">${esc(title)}</div><div class="insp-meta">${meta}</div><p class="insp-sub">${esc(text)}</p>${rel.length ? `<div class="insp-sep"></div><span class="insp-kicker">Connected by shared words</span><div class="insp-list">${rel.map((r) => `<button type="button" class="insp-link" data-brain-node="${esc(r.id)}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.label)}</span><span>${esc(r.kind)}</span></button>`).join('')}</div>` : ''}<div class="insp-actions">${action}</div>`;
    }
    let brain = null;
    const startBrain = () => {
      const el = $('#dream-brain', main);
      if (!el || brain || !window.AvelViz || !document.body.contains(main)) return;
      brain = window.AvelViz.mountBrain(el, { nodes: brainSnap.nodes, links: brainSnap.links, onSelect: (node) => drawInspector(node) });
    };
    if (window.AvelViz) startBrain();
    else loadViz().then(startBrain);
    function selectBrainNode(id, face) {
      const n = nodeById(id);
      if (!n) return;
      if (brain) brain.select(id, face);
      else drawInspector(n);
    }
    chipEls.forEach((c) => c.addEventListener('click', () => selectBrainNode(c.dataset.brainNode, true)));
    inspEl.addEventListener('click', (e) => {
      const n = e.target.closest('[data-brain-node]');
      if (n) selectBrainNode(n.dataset.brainNode, true);
    });
    $$('[data-brain-zoom]', main).forEach((b) =>
      b.addEventListener('click', () => {
        if (!brain) return;
        if (b.dataset.brainZoom === 'in') brain.zoomBy(1.18);
        else if (b.dataset.brainZoom === 'out') brain.zoomBy(1 / 1.18);
        else brain.resetView();
      })
    );
    main.addEventListener('click', (e) => {
      const oi = e.target.closest('[data-open-idea]');
      if (oi) {
        ideaDetail(oi.dataset.openIdea, () => renderShell());
        return;
      }
      const on = e.target.closest('[data-open-note]');
      if (on) {
        noteReader(on.dataset.openNote, () => renderShell());
        return;
      }
      if (e.target.closest('[data-add-revenue]')) {
        financeForm('revenue', null, () => renderShell());
        return;
      }
      if (e.target.closest('[data-add-expense]')) {
        financeForm('expense', null, () => renderShell());
        return;
      }
      if (e.target.closest('[data-add-decision]')) {
        decisionForm(null, () => renderShell());
        return;
      }
      if (e.target.closest('[data-go-business]')) {
        go('business');
        return;
      }
      if (e.target.closest('[data-go-projects]')) go('projects');
    });
    main.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('[data-open-idea]')) {
        e.preventDefault();
        ideaDetail(e.target.dataset.openIdea, () => renderShell());
      }
    });
    drawInspector(null);
  }

  /* ───────────────────────────── ideas ───────────────────────────── */

  let ideasQuery = '';
  let ideasView = 'universe';
  let ideasCat = '';
  let ideasStatus = '';
  const VERDICT_LABELS = { promising: 'Promising', promising_with_risks: 'Promising with risks', weak: 'Weak', insufficient_info: 'Needs more info' };
  function hooksHash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function analysisHtml(a) {
    const list = (title, items) => (items && items.length ? `<div class="an-block"><div class="an-block-title">${esc(title)}</div><ul class="clean">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
    const dims = (a.dimensions || [])
      .map((d) => {
        const key = String(d.key).replace(/_/g, ' ');
        const basis = ['evidence', 'assumption', 'estimate'].includes(d.basis) ? d.basis : 'estimate';
        const score = clamp(Number(d.score) || 0, 0, 10);
        return `<div class="dim-row"><div class="dim"><span style="text-transform:capitalize;color:var(--muted)">${esc(key)}</span><span class="bar"><i style="width:${clamp(score * 10, 0, 100)}%"></i></span><span class="val">${esc(String(d.score))}</span></div>${d.assessment ? `<div class="dim-note"><span class="basis ${basis}">${basis}</span>${esc(d.assessment)}</div>` : ''}</div>`;
      })
      .join('');
    const radar = radarSvg(a.dimensions, 'Analysis radar');
    const bc = { evidence: 0, assumption: 0, estimate: 0 };
    for (const d of a.dimensions || []) if (d && bc[d.basis] != null) bc[d.basis] += 1;
    return `<div class="analysis">
      <div class="an-top">
        <div class="an-score"><span class="big">${esc(String(a.overall_score))}<small>/10</small></span><div><strong>AI analysis</strong><span class="verdict ${esc(a.verdict)}">${esc(VERDICT_LABELS[a.verdict] || a.verdict)}</span><div class="an-basis-sum"><span class="basis evidence">${bc.evidence} evidence</span><span class="basis assumption">${bc.assumption} assumption</span><span class="basis estimate">${bc.estimate} estimate</span></div></div></div>
        ${radar ? `<div class="an-radar">${radar}<div class="hint" style="text-align:center">The 9 dimension scores returned by the model. Overall score is their mean.</div></div>` : ''}
      </div>
      ${a.summary ? `<p class="an-summary">${esc(a.summary)}</p>` : ''}
      <div class="dims">${dims}</div>
      <div class="hint" style="margin-top:10px">Basis labels: <span class="basis evidence">evidence</span> stated in the idea · <span class="basis assumption">assumption</span> untested belief · <span class="basis estimate">estimate</span> from the model. Read each assessment for direction.</div>
      <div class="an-cols">${list('Strengths', a.strengths)}${list('Weaknesses', a.weaknesses)}${list('Next steps', a.next_steps)}</div>
      <div class="hint" style="margin-top:12px">Model: ${esc(a.model || 'unknown')} · ${esc(fmtDate(a.analyzed_at))} · Overall score = mean of ${(a.dimensions || []).length} dimension scores.</div>
    </div>`;
  }

  function ideaPayload(idea) {
    return {
      name: idea.name,
      description: idea.description || '',
      problem: idea.problem || '',
      solution: idea.solution || '',
      target_audience: idea.target_audience || '',
      business_model: idea.business_model || '',
      category: idea.category || '',
    };
  }
  function linkedProject(idea) {
    return state.projects.find((p) => p.ideaId === idea.id) || null;
  }
  function studioHtml(idea) {
    const outputs = Array.isArray(idea.studio) ? idea.studio : [];
    const labelFor = (k) => (STUDIO_KINDS.find((s) => s.key === k) || { label: k }).label;
    return `<div class="studio">
      <div class="studio-head"><strong style="font-family:var(--display);font-size:15px">Idea studio</strong><span class="hint">${aiConfigured() ? 'Each action makes one real AI call.' : 'Connect an AI provider in Settings to use the studio.'}</span></div>
      <div class="studio-btns">${STUDIO_KINDS.map((k) => `<button class="btn btn-sm" type="button" data-studio="${k.key}" ${aiConfigured() ? '' : 'disabled'}>${svgIcon('wand', 13)} ${esc(k.label)}</button>`).join('')}</div>
      ${outputs
        .map(
          (o) =>
            `<div class="studio-out"><div class="studio-out-head"><span class="chip violet">${esc(labelFor(o.kind))}</span><button class="btn btn-sm btn-ghost btn-icon" type="button" data-studio-del="${esc(o.id)}" aria-label="Delete studio result">${svgIcon('trash', 13)}</button></div>${mdToHtml(o.content)}<div class="studio-meta"><span>${esc(o.model || 'AI')}</span><span>${esc(fmtDate(o.at))}</span><button class="btn btn-sm btn-ghost" type="button" data-copy-studio="${esc(o.id)}">${svgIcon('copy', 12)} Copy</button></div></div>`
        )
        .join('')}
    </div>`;
  }
  async function runStudio(ideaId, kind, refresh, rerender) {
    const idea = state.ideas.find((i) => i.id === ideaId);
    const meta = STUDIO_KINDS.find((k) => k.key === kind);
    if (!idea || !meta) return;
    const errBox = $('#analysis-error');
    if (errBox) errBox.style.display = 'none';
    $$('[data-studio]', $('#modal-root')).forEach((b) => {
      b.disabled = true;
    });
    const btn = $(`[data-studio="${kind}"]`, $('#modal-root'));
    if (btn) btn.innerHTML = `<span class="spinner"></span> ${esc(meta.label)}…`;
    const openHere = () => $('#modal-root').dataset.ideaId === ideaId;
    try {
      const res = await aiRequest({
        system: meta.system,
        messages: [{ role: 'user', content: `Idea:\n${JSON.stringify(ideaPayload(idea), null, 2)}` }],
        temperature: 0.4,
        maxTokens: 1000,
      });
      const target = state.ideas.find((i) => i.id === ideaId);
      if (!target) {
        toast('This idea no longer exists.');
        return;
      }
      const snap = JSON.stringify(state);
      target.studio = Array.isArray(target.studio) ? target.studio : [];
      target.studio.unshift({ id: uid(), kind, content: res.text, model: res.model, at: now() });
      target.studio = target.studio.slice(0, 12);
      target.updatedAt = now();
      logActivity('idea.studio', `${meta.label} result saved for idea: ${target.name}`, ideaId);
      if (!save(snap)) {
        refresh();
        if (openHere()) rerender();
        return;
      }
      toast(`${meta.label} ready`);
      refresh();
      if (openHere()) rerender();
    } catch (err) {
      if (openHere()) {
        rerender();
        const box = $('#analysis-error');
        if (box) {
          box.textContent = err.message || 'The studio request failed.';
          box.style.display = '';
        } else {
          toast(err.message || 'The studio request failed.');
        }
      } else {
        toast(err.message || 'The studio request failed.');
      }
    }
  }
  function convertIdeaToProject(idea) {
    const existing = linkedProject(idea);
    if (existing) {
      closeModal();
      go('projects');
      toast('This idea is already linked to a project');
      return;
    }
    const target = state.ideas.find((i) => i.id === idea.id);
    if (!target) {
      toast('This idea no longer exists.');
      closeModal();
      return;
    }
    const snap = JSON.stringify(state);
    const newProject = {
      id: uid(),
      name: target.name.slice(0, 150),
      description: [target.description, target.solution ? 'Solution: ' + target.solution : ''].filter(Boolean).join('\n\n').slice(0, 3900),
      targetDate: '',
      ideaId: target.id,
      createdAt: now(),
    };
    state.projects.unshift(newProject);
    if (['seed', 'exploring', 'validated'].includes(target.status || 'seed')) target.status = 'building';
    target.updatedAt = now();
    logActivity('project.created', `Project created from idea: ${target.name}`, newProject.id);
    if (!save(snap)) return;
    closeModal();
    go('projects');
    toast('Project created from idea');
  }
  function combineIdeas(done) {
    if (state.ideas.length < 2) {
      toast('Add at least two ideas to combine.');
      return;
    }
    const opts = (sel) => state.ideas.map((i) => `<option value="${esc(i.id)}" ${sel === i.id ? 'selected' : ''}>${esc(i.name)}</option>`).join('');
    openModal(
      `<div class="modal-head"><h3>Combine two ideas</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <p class="hint" style="margin-bottom:14px">The AI looks for one stronger concept built from both ideas. Nothing is saved until you click “Save as new idea”.</p>
      <label class="field"><span class="lbl">Idea A</span><select class="input" id="combine-a">${opts(state.ideas[0].id)}</select></label>
      <label class="field"><span class="lbl">Idea B</span><select class="input" id="combine-b">${opts(state.ideas[1].id)}</select></label>
      <div id="combine-out"></div>
      <div class="modal-foot"><button class="btn" type="button" data-close>Close</button><button class="btn btn-primary" type="button" id="combine-run">${svgIcon('spark', 14)} Combine with AI</button></div>`,
      { wide: true }
    );
    let combined = null;
    $('#combine-run').addEventListener('click', async () => {
      const a = state.ideas.find((x) => x.id === $('#combine-a').value);
      const b = state.ideas.find((x) => x.id === $('#combine-b').value);
      if (!a || !b) return;
      if (a.id === b.id) {
        toast('Choose two different ideas.');
        return;
      }
      const out = $('#combine-out');
      if (!aiConfigured()) {
        out.innerHTML = `<div class="note info" style="margin-bottom:10px">Connect an AI provider in Settings to combine ideas.</div>`;
        return;
      }
      const btn = $('#combine-run');
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> Combining…`;
      out.innerHTML = `<div class="note" style="margin-bottom:10px">Thinking…</div>`;
      try {
        const res = await aiRequest({
          system:
            'You are a product strategist inside AVEL BRAIN. Combine two ideas into one stronger concept. Return concise markdown with exactly these sections: "## Combined concept" (a short name and one paragraph), "## How it works" (bullets), "## Why the combination is stronger" (bullets) and "## First validation step" (one short paragraph). Use only the information given. Label assumptions as assumptions and do not invent statistics.',
          messages: [{ role: 'user', content: `Idea A:\n${JSON.stringify(ideaPayload(a), null, 2)}\n\nIdea B:\n${JSON.stringify(ideaPayload(b), null, 2)}` }],
          temperature: 0.5,
          maxTokens: 1000,
        });
        if (!out.isConnected) return;
        combined = { a, b, text: res.text, model: res.model, at: now() };
        out.innerHTML = `<div class="studio-out">${mdToHtml(res.text)}<div class="studio-meta"><span>${esc(res.model)}</span><span>${esc(fmtDate(now()))}</span></div></div><div style="margin-top:10px"><button class="btn btn-primary" type="button" id="combine-save">${svgIcon('plus', 14)} Save as new idea</button></div>`;
        $('#combine-save').addEventListener('click', () => {
          if (!combined) return;
          const snap = JSON.stringify(state);
          const createdIdea = {
            id: uid(),
            name: `${combined.a.name} × ${combined.b.name}`.slice(0, 150),
            category: 'Combined',
            status: 'seed',
            description: combined.text.slice(0, 8000),
            problem: '',
            solution: '',
            target_audience: '',
            business_model: '',
            analysis: null,
            studio: [],
            combinedFrom: [combined.a.id, combined.b.id],
            createdAt: now(),
            updatedAt: now(),
          };
          state.ideas.unshift(createdIdea);
          logActivity('idea.combined', `Ideas combined: ${combined.a.name} + ${combined.b.name}`, createdIdea.id);
          if (!save(snap)) {
            done();
            return;
          }
          closeModal();
          toast('Combined idea saved');
          done();
        });
      } catch (err) {
        if (out.isConnected) out.innerHTML = `<div class="note err">${esc(err.message || 'The combination failed.')}</div>`;
        else toast(err.message || 'The combination failed.');
      }
      if (btn.isConnected) {
        btn.disabled = false;
        btn.innerHTML = `${svgIcon('spark', 14)} Combine with AI`;
      }
    });
  }

  function ideaCategories() {
    return Array.from(new Set(state.ideas.map((i) => (i.category || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
  }
  function ideaFilters() {
    const q = ideasQuery.trim().toLowerCase();
    return (i) => {
      if (ideasCat) {
        const c = (i.category || '').trim();
        if (ideasCat === '__none' ? c !== '' : c !== ideasCat) return false;
      }
      if (ideasStatus && (i.status || 'seed') !== ideasStatus) return false;
      if (q && ![i.name, i.description, i.category, i.problem, i.solution].some((v) => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    };
  }
  function universeData() {
    const pass = ideaFilters();
    const nodes = [];
    const links = [];
    const cats = ideaCategories();
    const uncat = state.ideas.some((i) => !(i.category || '').trim());
    const catNames = cats.concat(uncat ? ['General'] : []);
    const hubId = 'hub';
    nodes.push({ id: hubId, kind: 'hub', title: state.workspace.name || 'Workspace', label: true, pos: [0, 0, 0], size: 8.5, color: '#dfeaff' });
    const catPos = {};
    catNames.forEach((cat, idx) => {
      const th = (idx / Math.max(1, catNames.length)) * TAU + 0.5;
      const pos = [Math.cos(th) * 3.7, Math.sin(th * 2 + 0.7) * 0.85, Math.sin(th) * 3.7];
      const id = 'cat:' + cat;
      catPos[cat] = pos;
      const activeCount = state.ideas.filter((i) => ((i.category || '').trim() || 'General') === cat && pass(i)).length;
      nodes.push({ id, kind: 'concept', custom: 'category', refId: cat, title: cat, label: catNames.length <= 6, pos, size: 6.4, color: '#9cc4ff', dim: state.ideas.length > 0 && activeCount === 0 });
      links.push({ a: hubId, b: id });
    });
    const sorted = state.ideas
      .slice()
      .sort((a, b) => (Number(b.analysis && b.analysis.overall_score) || 0) - (Number(a.analysis && a.analysis.overall_score) || 0) || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    const listed = sorted.slice(0, 48);
    const perCat = {};
    const kwIdeas = {};
    listed.forEach((i) => {
      const cat = (i.category || '').trim() || 'General';
      const idx = (perCat[cat] = (perCat[cat] || 0) + 1) - 1;
      const base = catPos[cat] || [0, 0, 0];
      const u = idx * 2.399963 + (hooksHash(i.id) % 628) / 100;
      const rad = 0.7 + 0.42 * Math.sqrt(idx + 0.5);
      const pos = [base[0] + Math.cos(u) * rad, base[1] + (idx % 3 - 1) * 0.42 + Math.sin(u * 1.7) * 0.18, base[2] + Math.sin(u) * rad];
      const score = i.analysis ? Number(i.analysis.overall_score) || 0 : 0;
      nodes.push({ id: 'idea:' + i.id, kind: 'idea', refId: i.id, title: i.name, label: false, pos, size: 4.1 + (score / 10) * 3, color: '#8fd6ff', dim: !pass(i) });
      links.push({ a: 'cat:' + cat, b: 'idea:' + i.id, kind: 'curve' });
      for (const w of wordsOf(ideaFullText(i))) (kwIdeas[w] = kwIdeas[w] || []).push('idea:' + i.id);
    });
    const topKw = Object.entries(kwIdeas)
      .filter(([, ids]) => ids.length >= 2)
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .slice(0, 3);
    topKw.forEach(([w, ids], idx) => {
      const mean = [0, 1.45 + idx * 0.28, 0];
      for (const id of ids) {
        const n = nodes.find((x) => x.id === id);
        if (!n) continue;
        mean[0] += n.pos[0] / ids.length;
        mean[2] += n.pos[2] / ids.length;
      }
      mean[0] = mean[0] * 0.42 + Math.cos(idx * 2.1 + 0.5) * 2.5;
      mean[2] = mean[2] * 0.42 + Math.sin(idx * 2.1 + 0.5) * 2.5;
      nodes.push({ id: 'kw:' + w, kind: 'concept', custom: 'keyword', refId: w, title: w, label: true, pos: mean, size: 4.2 + Math.min(1.8, ids.length * 0.35), color: '#ffce7a', dim: false });
      ids.slice(0, 6).forEach((id) => links.push({ a: 'kw:' + w, b: id, kind: 'curve' }));
    });
    const ideaWordSets = listed.map((i) => ({ i, w: wordsOf(ideaFullText(i)) }));
    const pairs = [];
    for (let a = 0; a < ideaWordSets.length; a++) {
      for (let b = a + 1; b < ideaWordSets.length; b++) {
        const sw = sharedWords(ideaWordSets[a].w, ideaWordSets[b].w).length;
        if (sw >= 3) pairs.push({ a: 'idea:' + ideaWordSets[a].i.id, b: 'idea:' + ideaWordSets[b].i.id, w: sw });
      }
    }
    pairs.sort((x, y) => y.w - x.w).slice(0, 10).forEach((p) => links.push({ a: p.a, b: p.b, kind: 'curve' }));
    state.projects.forEach((p, idx) => {
      const ideaNode = p.ideaId ? nodes.find((n) => n.id === 'idea:' + p.ideaId) : null;
      let pos;
      if (ideaNode) pos = [ideaNode.pos[0] * 1.18, ideaNode.pos[1] + 0.55, ideaNode.pos[2] * 1.18 + 0.25];
      else {
        const th = (idx / Math.max(1, state.projects.length)) * TAU + 1.1;
        pos = [Math.cos(th) * 5.2, Math.sin(th * 1.6) * 0.7, Math.sin(th) * 5.2];
      }
      nodes.push({ id: 'proj:' + p.id, kind: 'project', refId: p.id, title: p.name, pos, size: 5, color: '#96a9ff', dim: false });
      if (ideaNode) links.push({ a: 'idea:' + p.ideaId, b: 'proj:' + p.id });
      else links.push({ a: hubId, b: 'proj:' + p.id, kind: 'curve' });
    });
    const noteList = state.notes.slice(0, 12);
    noteList.forEach((n, idx) => {
      const th = (idx / Math.max(1, noteList.length)) * TAU + 0.2;
      const rad = 1.75 + (idx % 2) * 0.5;
      const pos = [Math.cos(th) * rad, 0.35 + (idx % 3 - 1) * 0.35, Math.sin(th) * rad];
      nodes.push({ id: 'note:' + n.id, kind: 'note', refId: n.id, title: n.title, pos, size: 4.4, color: '#67f0d0', dim: false });
      const nw = wordsOf(noteFullText(n));
      let linked = 0;
      for (const x of ideaWordSets) {
        if (linked < 2 && sharedWords(nw, x.w).length >= 2) {
          links.push({ a: 'note:' + n.id, b: 'idea:' + x.i.id, kind: 'curve' });
          linked += 1;
        }
      }
      if (!linked) links.push({ a: hubId, b: 'note:' + n.id, kind: 'curve' });
    });
    return { nodes, links, radius: 5.5 };
  }
  function viewIdeas(main) {
    let graph = null;
    let snap = null;
    let selectedId = '';
    const cats = ideaCategories();
    if (ideasCat && ideasCat !== '__none' && !cats.includes(ideasCat)) ideasCat = '';
    main.innerHTML = `<div class="page-head"><div><h1>Ideas</h1><p>Explore your ideas as a living universe, or switch to a clean list. Connections come from shared words in your own workspace.</p></div><div class="page-actions"><div class="segmented" role="tablist" aria-label="Ideas view"><button type="button" role="tab" data-ideas-view="universe" class="${ideasView === 'universe' ? 'active' : ''}" aria-selected="${ideasView === 'universe'}">${svgIcon('orbit', 14)} Universe</button><button type="button" role="tab" data-ideas-view="list" class="${ideasView === 'list' ? 'active' : ''}" aria-selected="${ideasView === 'list'}">${svgIcon('list', 14)} List</button></div><button class="btn" id="combine-ideas-btn" ${state.ideas.length < 2 ? 'disabled' : ''}>${svgIcon('link', 15)} Combine</button><button class="btn btn-primary" id="new-idea-btn">${svgIcon('plus', 15)} New idea</button></div></div>
      <div class="toolbar ideas-toolbar"><input class="input" id="ideas-search" placeholder="Search ideas…" value="${esc(ideasQuery)}" aria-label="Search ideas"><select class="input" id="ideas-cat" aria-label="Filter by category"><option value="">All categories</option>${cats.map((c) => `<option value="${esc(c)}" ${ideasCat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}${state.ideas.some((i) => !(i.category || '').trim()) ? `<option value="__none" ${ideasCat === '__none' ? 'selected' : ''}>General</option>` : ''}</select><select class="input" id="ideas-status" aria-label="Filter by status"><option value="">All statuses</option>${IDEA_STATUSES.map(([k, label]) => `<option value="${k}" ${ideasStatus === k ? 'selected' : ''}>${label}</option>`).join('')}</select><span class="toolbar-count" id="ideas-count" aria-live="polite"></span></div>
      <div id="ideas-root"></div>`;
    const root = $('#ideas-root', main);
    const countEl = $('#ideas-count', main);
    const viewBtns = $$('[data-ideas-view]', main);
    const nodeTitle = (n) => n.title || n.refId || n.id;
    const updateCount = () => {
      const pass = ideaFilters();
      const n = state.ideas.filter(pass).length;
      countEl.textContent = `${n} of ${state.ideas.length} idea${state.ideas.length === 1 ? '' : 's'}`;
    };
    const refreshCatOptions = () => {
      const sel = $('#ideas-cat', main);
      if (!sel) return;
      const list = ideaCategories();
      if (ideasCat && ideasCat !== '__none' && !list.includes(ideasCat)) ideasCat = '';
      sel.innerHTML = `<option value="">All categories</option>${list.map((c) => `<option value="${esc(c)}" ${ideasCat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}${state.ideas.some((i) => !(i.category || '').trim()) ? `<option value="__none" ${ideasCat === '__none' ? 'selected' : ''}>General</option>` : ''}`;
    };
    const neighborsOf = (node) => {
      if (!snap) return [];
      return snap.links
        .filter((l) => l.a === node.id || l.b === node.id)
        .map((l) => snap.nodes.find((x) => x.id === (l.a === node.id ? l.b : l.a)))
        .filter(Boolean);
    };
    const linkBtn = (n) => `<button type="button" class="insp-link" data-node-id="${esc(n.id)}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text)">${esc(nodeTitle(n))}</span><span>${esc(n.custom === 'category' ? 'category' : n.kind)}</span></button>`;
    const openNode = (node) => {
      if (!node) return;
      const refresh = () => {
        if (ideasView === 'universe' && graph && document.body.contains(root)) syncUniverse();
        else if (ideasView === 'list' && document.body.contains(root)) renderAll();
      };
      if (node.kind === 'idea') ideaDetail(node.refId, refresh);
      else if (node.kind === 'project') go('projects');
      else if (node.kind === 'note') noteReader(node.refId, refresh);
    };
    const updateActiveNodeRows = () => {
      $$('.un-node', root).forEach((b) => b.classList.toggle('active', b.dataset.nodeId === selectedId));
    };
    const drawUniverseSide = (node) => {
      const box = $('#universe-inspect', root);
      if (!box || !snap) return;
      updateActiveNodeRows();
      if (!node) {
        const nIdeas = snap.nodes.filter((n) => n.kind === 'idea').length;
        const shown = state.ideas.filter(ideaFilters()).length;
        const top = snap.nodes
          .filter((n) => n.kind === 'idea')
          .map((n) => ({ n, idea: state.ideas.find((i) => i.id === n.refId) }))
          .filter((x) => x.idea && x.idea.analysis)
          .sort((a, b) => Number(b.idea.analysis.overall_score) - Number(a.idea.analysis.overall_score))
          .slice(0, 4);
        box.innerHTML = `<span class="insp-kicker">Idea Universe</span><div class="insp-title">${esc(state.workspace.name || 'Workspace')}</div><p class="insp-sub">${state.ideas.length} ideas · ${state.projects.length} projects · ${state.notes.length} notes. ${shown} idea${shown === 1 ? '' : 's'} match your filters; dimmed nodes are filtered out. Links show project links and ideas that share words (2 or more).</p><div class="insp-meta"><span class="chip blue">${nIdeas} idea nodes</span><span class="chip violet">${snap.nodes.length - nIdeas} linked nodes</span></div><div class="insp-sep"></div><span class="insp-kicker">Top AI scores</span><div class="insp-list">${top.length ? top.map((x) => linkBtn(x.n)).join('') : '<div class="hint">No AI analyses yet. Open an idea and analyze it to see scores here.</div>'}</div>`;
        return;
      }
      let title = nodeTitle(node);
      let kicker = 'Idea';
      let meta = '';
      let text = '';
      let action = '';
      let extra = '';
      if (node.kind === 'idea') {
        const i = state.ideas.find((x) => x.id === node.refId);
        if (!i) {
          drawUniverseSide(null);
          return;
        }
        title = i.name;
        meta = `<span class="chip blue">${esc(i.category || 'General')}</span><span class="chip">${esc(statusLabel(i.status))}</span>${i.analysis ? `<span class="chip cyan">${esc(String(i.analysis.overall_score))}/10</span>` : '<span class="chip">Not analyzed</span>'}`;
        text = i.description || 'No description yet.';
        const sim = similarIdeas(i, 3);
        extra = sim.length ? `<div class="insp-sep"></div><span class="insp-kicker">Similar ideas</span><div class="insp-note">${sim.map((x) => `${esc(x.idea.name)} <span style="color:var(--faint)">(${x.words.length} shared words)</span>`).join('<br>')}</div>` : '';
        action = `<button type="button" class="btn btn-primary btn-sm" data-open-node="${esc(node.id)}">Open idea</button>`;
      } else if (node.kind === 'project') {
        const p = state.projects.find((x) => x.id === node.refId);
        if (!p) {
          drawUniverseSide(null);
          return;
        }
        const pr = projectProgress(p);
        title = p.name;
        kicker = 'Project';
        meta = `<span class="chip violet">${pr.done}/${pr.total} tasks · ${pr.pct}%</span>${p.targetDate ? `<span class="chip">${esc(p.targetDate)}</span>` : ''}`;
        text = p.description || 'No description yet.';
        action = `<button type="button" class="btn btn-primary btn-sm" data-open-node="${esc(node.id)}">Open project</button>`;
      } else if (node.kind === 'note') {
        const n = state.notes.find((x) => x.id === node.refId);
        if (!n) {
          drawUniverseSide(null);
          return;
        }
        title = n.title;
        kicker = 'Knowledge note';
        meta = `<span class="chip cyan">${esc(num(String(n.content || '').length))} chars</span><span class="chip">${esc(relTime(n.updatedAt || n.createdAt))}</span>`;
        text = String(n.content || '').replace(/\s+/g, ' ').slice(0, 220);
        action = `<button type="button" class="btn btn-primary btn-sm" data-open-node="${esc(node.id)}">Open note</button>`;
      } else if (node.custom === 'category') {
        const members = state.ideas.filter((i) => ((i.category || '').trim() || 'General') === node.refId);
        title = node.refId;
        kicker = 'Category';
        meta = `<span class="chip blue">${members.length} idea${members.length === 1 ? '' : 's'}</span>`;
        text = members.length ? members.slice(0, 8).map((i) => i.name).join(' · ') : 'No ideas in this category.';
      } else if (node.custom === 'keyword') {
        const members = state.ideas.filter((i) => wordsOf(ideaFullText(i)).has(node.refId));
        title = node.refId;
        kicker = 'Concept · shared word';
        meta = `<span class="chip amber">${members.length} idea${members.length === 1 ? '' : 's'}</span>`;
        text = 'This word appears in several ideas. It is one reason those idea nodes are connected by shared words.';
        extra = members.length ? `<div class="insp-sep"></div><span class="insp-kicker">Ideas with this word</span><div class="insp-note">${members.slice(0, 8).map((i) => esc(i.name)).join('<br>')}</div>` : '';
      } else {
        title = state.workspace.name || 'Workspace';
        kicker = 'Workspace center';
        text = 'The center of your universe. Categories, ideas, projects and notes orbit it.';
        meta = `<span class="chip blue">${state.ideas.length} ideas</span><span class="chip violet">${state.projects.length} projects</span><span class="chip cyan">${state.notes.length} notes</span>`;
      }
      const rel = neighborsOf(node);
      box.innerHTML = `<span class="insp-kicker">${esc(kicker)}</span><div class="insp-title">${esc(title)}</div><div class="insp-meta">${meta}</div><p class="insp-sub">${esc(text)}</p>${extra}${rel.length ? `<div class="insp-sep"></div><span class="insp-kicker">Connections (${rel.length})</span><div class="insp-list">${rel.slice(0, 8).map(linkBtn).join('')}</div>` : ''}<div class="insp-actions">${action}</div>`;
    };
    const updateNodesList = () => {
      const el = $('#universe-nodes', root);
      if (!el || !snap) return;
      const order = { idea: 0, project: 1, note: 2, concept: 3, hub: 4 };
      const list = snap.nodes.slice().sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
      el.innerHTML =
        list
          .slice(0, 40)
          .map((n) => `<button type="button" class="un-node ${selectedId === n.id ? 'active' : ''} ${n.dim ? 'dim' : ''}" data-node-id="${esc(n.id)}"><i style="background:${esc(n.color || vizColor(n.kind))}"></i><span>${esc(nodeTitle(n))}</span><em>${esc(n.custom === 'category' ? 'category' : n.kind)}</em></button>`)
          .join('') + (list.length > 40 ? `<div class="hint">+ ${list.length - 40} more nodes in the graph.</div>` : '');
    };
    const selectNode = (id) => {
      const n = snap && snap.nodes.find((x) => x.id === id);
      if (!n) return;
      selectedId = id;
      if (graph) graph.select(id);
      drawUniverseSide(n);
    };
    function syncUniverse() {
      refreshCatOptions();
      if (!state.ideas.length && !state.projects.length && !state.notes.length) {
        mountUniverse();
        return;
      }
      if (!graph) {
        updateCount();
        return;
      }
      snap = universeData();
      graph.setData(snap);
      if (selectedId && !snap.nodes.some((n) => n.id === selectedId)) selectedId = '';
      graph.select(selectedId);
      drawUniverseSide(selectedId ? snap.nodes.find((n) => n.id === selectedId) : null);
      updateNodesList();
      updateCount();
      const omitted = $('#graph-omitted', root);
      if (omitted) omitted.textContent = state.ideas.length > 48 ? `Showing 48 of ${state.ideas.length} ideas` : state.notes.length > 12 ? `Showing 12 of ${state.notes.length} notes` : '';
    }
    function mountUniverse() {
      if (!state.ideas.length && !state.projects.length && !state.notes.length) {
        if (graph) {
          graph.destroy();
          graph = null;
        }
        snap = null;
        root.innerHTML = `<div class="glass empty universe-empty"><strong>Your universe is empty.</strong>Create your first idea. Categories, projects and notes will appear as connected nodes around it.<div style="margin-top:14px"><button class="btn btn-primary" id="empty-new-idea">${svgIcon('plus', 15)} New idea</button></div></div>`;
        const b = $('#empty-new-idea', root);
        if (b) b.addEventListener('click', () => ideaForm(null, () => renderAll()));
        updateCount();
        return;
      }
      root.innerHTML = `<div class="glass universe-card">
        <div class="universe-stage">
          <div class="universe-tools"><button class="btn btn-icon" type="button" data-idea-zoom="in" aria-label="Zoom in">${svgIcon('plus', 15)}</button><button class="btn btn-icon" type="button" data-idea-zoom="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button><button class="btn btn-icon" type="button" data-idea-zoom="reset" aria-label="Reset view">${svgIcon('fit', 14)}</button></div>
          <div id="idea-graph" class="idea-graph"></div>
          <div class="graph-legend" aria-hidden="true"><span><i style="background:${vizColor('hub')}"></i>Workspace</span><span><i style="background:${vizColor('concept')}"></i>Category / concept</span><span><i style="background:${vizColor('idea')}"></i>Idea</span><span><i style="background:${vizColor('project')}"></i>Project</span><span><i style="background:${vizColor('note')}"></i>Note</span></div>
          <div class="graph-foot-hint"><span>Drag to rotate · Click, then scroll to zoom · Double-click to open · Arrow keys and + / − work after focus</span><span id="graph-omitted"></span></div>
        </div>
        <aside class="universe-side"><div id="universe-inspect" aria-live="polite"></div><div class="side-sep"></div><span class="insp-kicker">All nodes</span><div id="universe-nodes" class="universe-nodes"></div></aside>
      </div>`;
      snap = universeData();
      const startGraph = () => {
        const el = $('#idea-graph', root);
        if (!el || graph || !window.AvelViz || !document.body.contains(root)) return;
        snap = universeData();
        graph = window.AvelViz.mountGraph(el, {
          data: snap,
          ariaLabel: 'Idea Universe: 3D map of ideas, projects and notes',
          zoom: 1.28,
          onSelect: (n) => {
            selectedId = n ? n.id : '';
            drawUniverseSide(n || null);
          },
          onOpen: (n) => openNode(n),
        });
        if (selectedId && !snap.nodes.some((n) => n.id === selectedId)) selectedId = '';
        graph.select(selectedId);
        drawUniverseSide(selectedId ? snap.nodes.find((n) => n.id === selectedId) || null : null);
        updateNodesList();
      };
      if (window.AvelViz) startGraph();
      else loadViz().then(() => {
        if (ideasView === 'universe' && document.body.contains(root)) startGraph();
      });
      $$('[data-idea-zoom]', root).forEach((b) =>
        b.addEventListener('click', () => {
          if (!graph) return;
          if (b.dataset.ideaZoom === 'in') graph.zoomBy(1.18);
          else if (b.dataset.ideaZoom === 'out') graph.zoomBy(1 / 1.18);
          else graph.resetView();
        })
      );
      drawUniverseSide(null);
      updateNodesList();
      updateCount();
      const omitted = $('#graph-omitted', root);
      if (omitted) omitted.textContent = state.ideas.length > 48 ? `Showing 48 of ${state.ideas.length} ideas` : state.notes.length > 12 ? `Showing 12 of ${state.notes.length} notes` : '';
    }
    function renderList() {
      refreshCatOptions();
      const pass = ideaFilters();
      const items = state.ideas.filter(pass).sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      updateCount();
      if (!items.length) {
        root.innerHTML = `<div class="empty"><strong>${state.ideas.length ? 'No ideas match your filters.' : 'No ideas yet.'}</strong>${state.ideas.length ? 'Try another word or clear a filter.' : 'Click “New idea” and describe it in your own words.'}</div>`;
        return;
      }
      root.innerHTML = `<div class="grid cards">${items
        .map((i) => {
          const a = i.analysis;
          return `<article class="glass idea-card" data-id="${esc(i.id)}" tabindex="0" role="button" aria-label="Open idea ${esc(i.name)}">
            <div class="idea-card-top"><span class="chip blue">${esc(i.category || 'General')}</span><span class="chip">${esc(statusLabel(i.status))}</span></div>
            <h3>${esc(i.name)}</h3>
            <div class="desc">${esc(i.description || 'No description yet.')}</div>
            ${a ? `<div class="idea-card-score"><span class="num">${esc(String(a.overall_score))}<small>/10</small></span><span class="bar"><i style="width:${clamp(Number(a.overall_score) * 10, 0, 100)}%"></i></span><span class="verdict ${esc(a.verdict)}">${esc(VERDICT_LABELS[a.verdict] || a.verdict)}</span></div>` : ''}
            <div class="meta"><span>${esc(relTime(i.updatedAt))}</span>${a ? '' : '<span>Not analyzed</span>'}</div>
          </article>`;
        })
        .join('')}</div>`;
      $$('.idea-card', root).forEach((card) => {
        card.addEventListener('click', () => ideaDetail(card.dataset.id, () => renderAll()));
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            ideaDetail(card.dataset.id, () => renderAll());
          }
        });
      });
    }
    function renderAll() {
      refreshCatOptions();
      const combineBtn = $('#combine-ideas-btn', main);
      if (combineBtn) combineBtn.disabled = state.ideas.length < 2;
      viewBtns.forEach((b) => {
        const on = b.dataset.ideasView === ideasView;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      if (ideasView === 'list') {
        if (graph) {
          graph.destroy();
          graph = null;
        }
        snap = null;
        renderList();
        return;
      }
      if (graph && $('#idea-graph', root) && (state.ideas.length || state.projects.length || state.notes.length)) {
        syncUniverse();
        return;
      }
      mountUniverse();
    }
    viewBtns.forEach((b) =>
      b.addEventListener('click', () => {
        if (ideasView === b.dataset.ideasView) return;
        ideasView = b.dataset.ideasView;
        selectedId = '';
        renderAll();
      })
    );
    $('#new-idea-btn', main).addEventListener('click', () => ideaForm(null, () => renderAll()));
    $('#combine-ideas-btn', main).addEventListener('click', () => combineIdeas(() => renderAll()));
    $('#ideas-search', main).addEventListener('input', (e) => {
      ideasQuery = e.target.value;
      if (ideasView === 'list') renderList();
      else syncUniverse();
    });
    $('#ideas-cat', main).addEventListener('change', (e) => {
      ideasCat = e.target.value;
      if (ideasView === 'list') renderList();
      else syncUniverse();
    });
    $('#ideas-status', main).addEventListener('change', (e) => {
      ideasStatus = e.target.value;
      if (ideasView === 'list') renderList();
      else syncUniverse();
    });
    main.addEventListener('click', (e) => {
      const nb = e.target.closest('[data-node-id]');
      if (nb) {
        selectNode(nb.dataset.nodeId);
        return;
      }
      const on = e.target.closest('[data-open-node]');
      if (on) {
        const n = snap && snap.nodes.find((x) => x.id === on.dataset.openNode);
        if (n) openNode(n);
      }
    });
    renderAll();
  }

  function ideaForm(id, done) {
    const existing = id ? state.ideas.find((i) => i.id === id) : null;
    const v = (k, d = '') => esc(existing ? existing[k] || d : d);
    openModal(
      `<div class="modal-head"><h3>${existing ? 'Edit idea' : 'New idea'}</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <form id="idea-form">
        <label class="field"><span class="lbl">Name *</span><input class="input" name="name" required maxlength="160" value="${v('name')}" placeholder="A short, clear name"></label>
        <div class="form-row">
          <label class="field"><span class="lbl">Category</span><input class="input" name="category" maxlength="60" value="${v('category')}" placeholder="e.g. Services, SaaS, Marketplace"></label>
          <label class="field"><span class="lbl">Status</span><select class="input" name="status">${IDEA_STATUSES.map(([k, label]) => `<option value="${k}" ${(existing ? existing.status : 'seed') === k ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        </div>
        <label class="field"><span class="lbl">Description</span><textarea class="input" name="description" maxlength="8000" placeholder="What is the idea in one or two paragraphs?">${v('description')}</textarea></label>
        <label class="field"><span class="lbl">Problem</span><textarea class="input" name="problem" maxlength="2000" placeholder="Which painful problem does it solve?">${v('problem')}</textarea></label>
        <label class="field"><span class="lbl">Solution</span><textarea class="input" name="solution" maxlength="2000" placeholder="How does it solve the problem?">${v('solution')}</textarea></label>
        <div class="form-row">
          <label class="field"><span class="lbl">Target audience</span><input class="input" name="target_audience" maxlength="300" value="${v('target_audience')}" placeholder="Who pays?"></label>
          <label class="field"><span class="lbl">Business model</span><input class="input" name="business_model" maxlength="300" value="${v('business_model')}" placeholder="How does it make money?"></label>
        </div>
        <div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${existing ? 'Save changes' : 'Create idea'}</button></div>
      </form>`
    );
    const form = $('#idea-form');
    form.querySelector('input[name="name"]').focus();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const name = String(fd.get('name') || '').trim();
      if (!name) return;
      const data = {
        name,
        category: String(fd.get('category') || '').trim(),
        status: String(fd.get('status') || 'seed'),
        description: String(fd.get('description') || '').trim(),
        problem: String(fd.get('problem') || '').trim(),
        solution: String(fd.get('solution') || '').trim(),
        target_audience: String(fd.get('target_audience') || '').trim(),
        business_model: String(fd.get('business_model') || '').trim(),
      };
      const cur = existing ? state.ideas.find((i) => i.id === id) : null;
      if (existing && !cur) {
        toast('This idea no longer exists.');
        return;
      }
      const snap = JSON.stringify(state);
      if (cur) {
        Object.assign(cur, data, { updatedAt: now() });
        logActivity('idea.updated', `Idea updated: ${name}`, cur.id);
      } else {
        const created = { id: uid(), ...data, analysis: null, createdAt: now(), updatedAt: now() };
        state.ideas.unshift(created);
        logActivity('idea.created', `Idea created: ${name}`, created.id);
      }
      if (!save(snap)) return;
      closeModal();
      toast(existing ? 'Idea saved' : 'Idea created');
      done();
    });
  }

  function ideaDetail(id, refresh) {
    let idea = state.ideas.find((i) => i.id === id);
    if (!idea) return;
    const rows = [
      ['Description', idea.description],
      ['Problem', idea.problem],
      ['Solution', idea.solution],
      ['Target audience', idea.target_audience],
      ['Business model', idea.business_model],
    ].filter(([, val]) => val);
    const render = () => {
      const fresh = state.ideas.find((i) => i.id === id);
      if (!fresh) return;
      idea = fresh;
      const a = idea.analysis;
      openModal(
        `<div class="modal-head"><div><h3>${esc(idea.name)}</h3><div style="display:flex;gap:6px;margin-top:7px;flex-wrap:wrap"><span class="chip blue">${esc(idea.category || 'General')}</span><span class="chip">${esc(statusLabel(idea.status))}</span><span class="chip">Updated ${esc(relTime(idea.updatedAt))}</span></div></div><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
        <div>${rows.length ? `<dl class="kv">${rows.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('')}</dl>` : '<div class="hint">No description yet. Click Edit to add details for a better analysis.</div>'}
        ${a ? analysisHtml(a) : `<div class="note info" style="margin-top:14px">No AI analysis yet. ${aiConfigured() ? 'Click “Analyze with AI” for a structured 9-dimension analysis.' : 'Connect an AI provider in Settings to analyze this idea.'}</div>`}
        ${(() => {
          const sim = similarIdeas(idea, 4);
          return sim.length
            ? `<div class="sim-wrap"><div class="an-block-title">Similar ideas <span class="hint" style="font-weight:400">found by shared words in your workspace</span></div><div class="sim-list">${sim.map((x) => `<button type="button" class="sim-item" data-open-idea="${esc(x.idea.id)}"><span class="sim-name">${esc(x.idea.name)}</span><span class="sim-words">${esc(x.words.slice(0, 3).join(', '))}${x.idea.analysis ? ' · ' + esc(String(x.idea.analysis.overall_score)) + '/10' : ''}</span></button>`).join('')}</div></div>`
            : '';
        })()}
        ${studioHtml(idea)}
        <div id="analysis-error" class="note err" style="display:none;margin-top:12px"></div></div>
        <div class="modal-foot"><button class="btn btn-danger" id="idea-del">${svgIcon('trash', 14)} Delete</button><span style="flex:1"></span><button class="btn" id="idea-project">${svgIcon('folder', 14)} ${linkedProject(idea) ? 'Open project' : 'Convert to project'}</button><button class="btn" id="idea-edit">Edit</button><button class="btn btn-primary" id="idea-analyze" ${aiConfigured() ? '' : 'disabled'}>${svgIcon('spark', 14)} ${a ? 'Analyze again' : 'Analyze with AI'}</button></div>`,
        { wide: true }
      );
      $('#modal-root').dataset.ideaId = id;
      $$('[data-open-idea]', $('#modal-root')).forEach((b) => b.addEventListener('click', () => ideaDetail(b.dataset.openIdea, refresh)));
      $('#idea-project').addEventListener('click', () => convertIdeaToProject(idea));
      $$('[data-studio]', $('#modal-root')).forEach((b) => b.addEventListener('click', () => runStudio(id, b.dataset.studio, refresh, render)));
      $$('[data-studio-del]', $('#modal-root')).forEach((b) =>
        b.addEventListener('click', () => {
          const cur = state.ideas.find((i) => i.id === id);
          if (!cur) return;
          const snap = JSON.stringify(state);
          cur.studio = (cur.studio || []).filter((o) => o.id !== b.dataset.studioDel);
          cur.updatedAt = now();
          logActivity('idea.studio', `Studio result removed for idea: ${cur.name}`, cur.id);
          if (!save(snap)) {
            refresh();
            if ($('#modal-root').dataset.ideaId === id) render();
            return;
          }
          refresh();
          render();
        })
      );
      $$('[data-copy-studio]', $('#modal-root')).forEach((b) =>
        b.addEventListener('click', () => {
          const cur = state.ideas.find((i) => i.id === id) || idea;
          const o = (cur.studio || []).find((x) => x.id === b.dataset.copyStudio);
          if (o) copyText(o.content);
        })
      );
      $('#idea-edit').addEventListener('click', () => {
        ideaForm(id, () => {
          refresh();
          ideaDetail(id, refresh);
        });
      });
      $('#idea-del').addEventListener('click', () => {
        const cur = state.ideas.find((i) => i.id === id) || idea;
        confirmModal('Delete this idea?', `“${cur.name}” will be removed from this browser.`, () => {
          const snap = JSON.stringify(state);
          state.ideas = state.ideas.filter((i) => i.id !== id);
          logActivity('idea.deleted', `Idea deleted: ${cur.name}`, cur.id);
          if (!save(snap)) {
            closeModal();
            refresh();
            return;
          }
          closeModal();
          toast('Idea deleted');
          refresh();
        });
      });
      $('#idea-analyze').addEventListener('click', async () => {
        const btn = $('#idea-analyze');
        const errBox = $('#analysis-error');
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner"></span> Analyzing…`;
        if (errBox) errBox.style.display = 'none';
        try {
          const res = await aiRequest({
            system:
              'You are a rigorous business analyst inside AVEL BRAIN. Evaluate the idea ONLY from the information given. Do not invent market sizes, customer names or statistics. Return ONLY valid JSON with this exact shape: {"summary": string, "verdict": "promising" | "promising_with_risks" | "weak" | "insufficient_info", "dimensions": [{"key": string, "score": number 0-10, "level": "low" | "medium" | "high", "assessment": string, "basis": "evidence" | "assumption" | "estimate"}], "strengths": string[], "weaknesses": string[], "next_steps": string[]}. Include exactly these dimension keys: market_opportunity, competition, differentiation, demand, profitability, scalability, capital_requirements, execution_complexity, risks. Use basis "evidence" only for facts stated in the idea, "assumption" for untested beliefs and "estimate" for your own estimates.',
            messages: [
              {
                role: 'user',
                content: `Idea to analyze:\n${JSON.stringify(
                  {
                    name: idea.name,
                    description: idea.description || '',
                    problem: idea.problem || '',
                    solution: idea.solution || '',
                    target_audience: idea.target_audience || '',
                    business_model: idea.business_model || '',
                    category: idea.category || '',
                  },
                  null,
                  2
                )}`,
              },
            ],
            temperature: 0.2,
            maxTokens: 1800,
          });
          const data = extractJson(res.text);
          if (!Array.isArray(data.dimensions) || !data.dimensions.length) throw new Error('The model reply was missing the dimensions list. Try again.');
          const dims = data.dimensions
            .filter((d) => d && typeof d.key === 'string')
            .map((d) => {
              const score = clamp(Number(d.score) || 0, 0, 10);
              return {
                key: d.key,
                score: Math.round(score * 10) / 10,
                level: ['low', 'medium', 'high'].includes(d.level) ? d.level : score >= 7 ? 'high' : score >= 4 ? 'medium' : 'low',
                assessment: String(d.assessment || '').slice(0, 600),
                basis: ['evidence', 'assumption', 'estimate'].includes(d.basis) ? d.basis : 'estimate',
              };
            });
          if (!dims.length) throw new Error('The model reply had no usable dimensions. Try again.');
          const overall = Math.round((dims.reduce((sum, d) => sum + d.score, 0) / dims.length) * 10) / 10;
          const verdict = ['promising', 'promising_with_risks', 'weak', 'insufficient_info'].includes(data.verdict) ? data.verdict : 'promising_with_risks';
          const arr = (val) => (Array.isArray(val) ? val.map((x) => String(x)).slice(0, 8) : []);
          const target = state.ideas.find((i) => i.id === id);
          if (!target) throw new Error('This idea no longer exists.');
          const snap = JSON.stringify(state);
          target.analysis = {
            overall_score: overall,
            verdict,
            summary: String(data.summary || '').slice(0, 1200),
            dimensions: dims,
            strengths: arr(data.strengths),
            weaknesses: arr(data.weaknesses),
            next_steps: arr(data.next_steps),
            model: res.model,
            analyzed_at: now(),
          };
          target.updatedAt = now();
          logActivity('idea.analyzed', `Idea analyzed: ${target.name} (${overall}/10)`, target.id);
          if (!save(snap)) {
            refresh();
            if ($('#modal-root').dataset.ideaId === id) render();
            return;
          }
          toast('Idea analyzed');
          refresh();
          if ($('#modal-root').dataset.ideaId === id) render();
        } catch (err) {
          if ($('#modal-root').dataset.ideaId === id && btn.isConnected) {
            btn.disabled = false;
            btn.innerHTML = `${svgIcon('spark', 14)} Analyze with AI`;
            if (errBox) {
              errBox.textContent = err.message || 'Analysis failed.';
              errBox.style.display = '';
            }
          } else {
            toast(err.message || 'Analysis failed.');
          }
        }
      });
    };
    render();
  }

  /* ───────────────────────────── projects ───────────────────────────── */

  function viewProjects(main) {
    main.innerHTML = `<div class="page-head"><div><h1>Projects</h1><p>Turn ideas into progress. Projects hold tasks you can finish.</p></div><div class="page-actions"><button class="btn btn-primary" id="new-project-btn">${svgIcon('plus', 15)} New project</button></div></div><div id="projects-list"></div>`;
    const list = $('#projects-list', main);
    const draw = () => {
      if (!state.projects.length) {
        list.innerHTML = `<div class="empty"><strong>No projects yet.</strong>Create a project and break it into small tasks.</div>`;
        return;
      }
      list.innerHTML = `<div class="project-grid">${state.projects
        .map((p) => {
          const pr = projectProgress(p);
          const tasks = pr.tasks;
          const done = pr.done;
          const pct = pr.pct;
          const due = dueInfo(p.targetDate);
          return `<article class="glass project-card" data-id="${esc(p.id)}">
            <div class="project-head">
              <div class="project-title-wrap"><div class="ring ring-sm" style="${ringStyle(pct, '#8fd2ff')}"><b>${tasks.length ? pct + '%' : '—'}</b></div><div><h3>${esc(p.name)}</h3>${p.description ? `<div style="font-size:13px;margin-top:4px;color:var(--muted)">${esc(p.description)}</div>` : ''}<div class="project-chips"><span class="chip">${tasks.length ? `${done}/${tasks.length} tasks` : 'No tasks'}</span>${due ? `<span class="chip ${due.overdue ? 'rose' : due.soon ? 'amber' : 'blue'}">${esc(due.label)}${p.targetDate ? ' · ' + esc(p.targetDate) : ''}</span>` : ''}${p.ideaId ? '<span class="chip violet">From idea</span>' : ''}</div></div></div>
              <div class="project-actions"><button class="btn btn-sm" data-plan-project="${esc(p.id)}" ${aiConfigured() ? '' : 'disabled title="Connect an AI provider in Settings to plan with AI"'}>${svgIcon('spark', 13)} Plan with AI</button><button class="btn btn-sm btn-danger" data-del-project="${esc(p.id)}">${svgIcon('trash', 13)} Delete</button></div>
            </div>
            <div class="progress"><i style="width:${pct}%"></i></div>
            <div style="font-size:12px;color:var(--faint);margin-bottom:8px">${tasks.length ? pct + '% complete' : 'No tasks yet'}</div>
            ${tasks
              .map(
                (t) =>
                  `<div class="task ${t.done ? 'done' : ''}"><input type="checkbox" data-toggle-task="${esc(t.id)}" ${t.done ? 'checked' : ''} aria-label="Toggle task ${esc(t.title)}"><span class="t">${esc(t.title)}</span><button class="btn btn-sm btn-ghost btn-icon" data-del-task="${esc(t.id)}" aria-label="Delete task">${svgIcon('trash', 13)}</button></div>`
              )
              .join('')}
            <form class="add-task" data-add-task="${esc(p.id)}"><input class="input" name="title" placeholder="Add a task…" maxlength="180" required autocomplete="off"><button class="btn btn-sm" type="submit">Add</button></form>
          </article>`;
        })
        .join('')}</div>`;
    };
    $('#new-project-btn', main).addEventListener('click', () => projectForm(draw));
    list.addEventListener('submit', (e) => {
      const f = e.target.closest('[data-add-task]');
      if (!f) return;
      e.preventDefault();
      const title = String(new FormData(f).get('title') || '').trim();
      if (!title) return;
      const snap = JSON.stringify(state);
      state.tasks.push({ id: uid(), projectId: f.dataset.addTask, title, done: false, createdAt: now() });
      logActivity('task.created', `Task added: ${title}`, f.dataset.addTask);
      if (!save(snap)) {
        draw();
        return;
      }
      draw();
    });
    list.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-toggle-task]');
      if (!cb) return;
      const t = state.tasks.find((x) => x.id === cb.dataset.toggleTask);
      if (!t) return;
      const snap = JSON.stringify(state);
      t.done = cb.checked;
      logActivity('task.updated', `Task ${cb.checked ? 'completed' : 'reopened'}: ${t.title}`, t.projectId);
      if (!save(snap)) {
        draw();
        return;
      }
      draw();
    });
    list.addEventListener('click', (e) => {
      const plan = e.target.closest('[data-plan-project]');
      if (plan) {
        planProject(plan.dataset.planProject, draw);
        return;
      }
      const delT = e.target.closest('[data-del-task]');
      if (delT) {
        const t = state.tasks.find((x) => x.id === delT.dataset.delTask);
        const snap = JSON.stringify(state);
        state.tasks = state.tasks.filter((x) => x.id !== delT.dataset.delTask);
        if (t) logActivity('task.deleted', `Task deleted: ${t.title}`, t.projectId);
        if (!save(snap)) {
          draw();
          return;
        }
        draw();
        return;
      }
      const delP = e.target.closest('[data-del-project]');
      if (delP) {
        const p = state.projects.find((x) => x.id === delP.dataset.delProject);
        if (!p) return;
        confirmModal('Delete this project?', `“${p.name}” and its tasks will be removed from this browser.`, () => {
          const snap = JSON.stringify(state);
          state.projects = state.projects.filter((x) => x.id !== p.id);
          state.tasks = state.tasks.filter((x) => x.projectId !== p.id);
          logActivity('project.deleted', `Project deleted: ${p.name}`, p.id);
          if (!save(snap)) {
            closeModal();
            draw();
            return;
          }
          closeModal();
          toast('Project deleted');
          draw();
        });
      }
    });
    draw();
  }
  function projectForm(done) {
    openModal(
      `<div class="modal-head"><h3>New project</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <form id="project-form">
        <label class="field"><span class="lbl">Project name *</span><input class="input" name="name" required maxlength="160" placeholder="e.g. Launch the maintenance subscription"></label>
        <label class="field"><span class="lbl">Description</span><textarea class="input" name="description" maxlength="4000" placeholder="What is the goal of this project?"></textarea></label>
        <label class="field"><span class="lbl">Target date (optional)</span><input class="input" name="targetDate" type="date"></label>
        <div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Create project</button></div>
      </form>`
    );
    const form = $('#project-form');
    form.querySelector('input[name="name"]').focus();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const name = String(fd.get('name') || '').trim();
      if (!name) return;
      const snap = JSON.stringify(state);
      const newProject = { id: uid(), name, description: String(fd.get('description') || '').trim(), targetDate: String(fd.get('targetDate') || ''), createdAt: now() };
      state.projects.unshift(newProject);
      logActivity('project.created', `Project created: ${name}`, newProject.id);
      if (!save(snap)) return;
      closeModal();
      toast('Project created');
      done();
    });
  }
  async function planProject(projectId, done) {
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) return;
    if (!aiConfigured()) {
      toast('Connect an AI provider in Settings to plan with AI.');
      return;
    }
    openModal(
      `<div class="modal-head"><h3>Plan project with AI</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div><p class="hint" style="margin-bottom:12px">“${esc(project.name)}” — the AI proposes concrete tasks. You choose which ones to add.</p><div id="plan-out"><div class="note"><span class="spinner"></span> Building a task plan…</div></div>`,
      { wide: true }
    );
    const out = $('#plan-out');
    try {
      const res = await aiRequest({
        system:
          'You are a pragmatic project planner inside AVEL BRAIN. Propose 5 to 8 small, concrete tasks for the project given by the user. Return ONLY valid JSON with this shape: {"tasks": [{"title": string, "reason": string}]}. Titles must start with a verb and must be doable in one sitting. Do not invent facts about the business. Return no other text.',
        messages: [
          {
            role: 'user',
            content: `Project: ${project.name}\nDescription: ${project.description || '(none)'}\nExisting tasks: ${state.tasks
              .filter((t) => t.projectId === project.id)
              .map((t) => t.title)
              .join('; ') || '(none)'}`,
          },
        ],
        temperature: 0.3,
        maxTokens: 900,
      });
      if (!out.isConnected) return;
      const data = extractJson(res.text);
      const existing = new Set(state.tasks.filter((t) => t.projectId === project.id).map((t) => String(t.title).toLowerCase().trim()));
      const proposals = (Array.isArray(data.tasks) ? data.tasks : [])
        .map((t) => ({ title: String((t && t.title) || '').trim().slice(0, 180), reason: String((t && t.reason) || '').trim().slice(0, 300) }))
        .filter((t) => t.title && !existing.has(t.title.toLowerCase()))
        .slice(0, 10);
      if (!proposals.length) {
        out.innerHTML = `<div class="note info">The model did not propose new tasks. Try again, or add more detail to the project description.</div>`;
        return;
      }
      out.innerHTML = `<form id="plan-form"><div style="display:grid;gap:8px;margin-bottom:12px">${proposals
        .map(
          (t, i) =>
            `<label class="glass-soft" style="display:flex;gap:10px;align-items:flex-start;padding:10px 12px;cursor:pointer"><input type="checkbox" name="task" value="${i}" checked style="margin-top:3px"><span><strong style="font-size:13.5px;font-weight:500">${esc(t.title)}</strong>${t.reason ? `<span class="hint" style="display:block">${esc(t.reason)}</span>` : ''}</span></label>`
        )
        .join('')}</div><div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Add selected tasks</button></div></form>`;
      $('#plan-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const chosen = fd
          .getAll('task')
          .map((v) => proposals[Number(v)])
          .filter(Boolean);
        if (!chosen.length) {
          toast('Select at least one task.');
          return;
        }
        const snap = JSON.stringify(state);
        for (const t of chosen) state.tasks.push({ id: uid(), projectId: project.id, title: t.title, done: false, createdAt: now() });
        logActivity('project.planned', `${chosen.length} AI-planned task${chosen.length === 1 ? '' : 's'} added to ${project.name}`, project.id);
        if (!save(snap)) {
          done();
          return;
        }
        closeModal();
        toast(`${chosen.length} task${chosen.length === 1 ? '' : 's'} added`);
        done();
      });
    } catch (err) {
      if (out.isConnected) out.innerHTML = `<div class="note err">${esc(err.message || 'The plan failed.')}</div>`;
      else toast(err.message || 'The plan failed.');
    }
  }

  /* ───────────────────────────── knowledge ───────────────────────────── */

  let notesQuery = '';
  let kgOpen = true;
  function knowledgeData() {
    const nodes = [];
    const links = [];
    const hubId = 'hub';
    nodes.push({ id: hubId, kind: 'hub', title: state.workspace.name || 'Workspace', label: true, pos: [0, 0, 0], size: 7.5, color: '#dfeaff' });
    const ideaList = state.ideas.slice(0, 16);
    const ideaPos = {};
    const ideaWords = {};
    ideaList.forEach((i, idx) => {
      const th = (idx / Math.max(1, ideaList.length)) * TAU + 0.3;
      const rad = 2.0 + (idx % 2) * 0.35;
      const pos = [Math.cos(th) * rad, Math.sin(idx * 1.3) * 0.35, Math.sin(th) * rad];
      ideaPos[i.id] = pos;
      ideaWords[i.id] = wordsOf(ideaFullText(i));
      nodes.push({ id: 'idea:' + i.id, kind: 'idea', refId: i.id, title: i.name, pos, size: 4.2, color: '#8fd6ff', dim: false });
      links.push({ a: hubId, b: 'idea:' + i.id, kind: 'curve' });
    });
    const noteList = state.notes.slice(0, 24);
    noteList.forEach((n, idx) => {
      const th = (idx / Math.max(1, noteList.length)) * TAU + 0.9;
      const rad = 3.9 + (idx % 2) * 0.35;
      const pos = [Math.cos(th) * rad, Math.sin(idx * 1.6 + 0.5) * 0.55, Math.sin(th) * rad];
      nodes.push({ id: 'note:' + n.id, kind: 'note', refId: n.id, title: n.title, label: noteList.length <= 8, pos, size: 4.6, color: '#67f0d0', dim: false });
      links.push({ a: hubId, b: 'note:' + n.id, kind: 'curve' });
      const nw = wordsOf(noteFullText(n));
      let linked = 0;
      for (const i of ideaList) {
        if (linked < 3 && sharedWords(nw, ideaWords[i.id]).length >= 2) {
          links.push({ a: 'note:' + n.id, b: 'idea:' + i.id, kind: 'curve' });
          linked += 1;
        }
      }
      for (const p of state.projects) {
        if (linked < 4 && sharedWords(nw, wordsOf(projectFullText(p))).length >= 2) {
          links.push({ a: 'note:' + n.id, b: 'proj:' + p.id, kind: 'curve' });
          linked += 1;
        }
      }
    });
    state.projects.forEach((p, idx) => {
      let pos;
      if (p.ideaId && ideaPos[p.ideaId]) pos = [ideaPos[p.ideaId][0] * 1.25, ideaPos[p.ideaId][1] + 0.6, ideaPos[p.ideaId][2] * 1.25];
      else {
        const th = (idx / Math.max(1, state.projects.length)) * TAU + 2.0;
        pos = [Math.cos(th) * 5.1, Math.sin(idx * 1.4) * 0.6, Math.sin(th) * 5.1];
      }
      nodes.push({ id: 'proj:' + p.id, kind: 'project', refId: p.id, title: p.name, pos, size: 4.8, color: '#96a9ff', dim: false });
      links.push({ a: hubId, b: 'proj:' + p.id, kind: 'curve' });
      if (p.ideaId && ideaPos[p.ideaId]) links.push({ a: 'idea:' + p.ideaId, b: 'proj:' + p.id });
    });
    return { nodes, links };
  }
  function viewKnowledge(main) {
    const hasData = () => !!(state.notes.length || state.ideas.length || state.projects.length);
    main.innerHTML = `<div class="page-head"><div><h1>Knowledge</h1><p>An interconnected memory. Notes, ideas and projects link by shared words and real project links. Stored only in this browser.</p></div><div class="page-actions"><button class="btn btn-primary" id="new-note-btn">${svgIcon('plus', 15)} Add note</button></div></div>
      <div class="glass knowledge-map" id="knowledge-map" ${hasData() && kgOpen ? '' : 'hidden'}>
        <div class="kg-stage">
          <div class="universe-tools"><button class="btn btn-icon" type="button" data-kg-zoom="in" aria-label="Zoom in">${svgIcon('plus', 15)}</button><button class="btn btn-icon" type="button" data-kg-zoom="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button><button class="btn btn-icon" type="button" data-kg-zoom="reset" aria-label="Reset view">${svgIcon('fit', 14)}</button></div>
          <div id="knowledge-graph" class="kg-graph"></div>
          <div class="kg-hint">Drag to rotate · Click, then scroll to zoom · Double-click to open · Links = shared words or project links</div>
        </div>
        <aside class="kg-side"><div id="kg-inspect" aria-live="polite"></div><div class="side-sep"></div><span class="insp-kicker">Nodes</span><div id="kg-nodes" class="universe-nodes"></div></aside>
      </div>
      <div class="toolbar"><input class="input" id="notes-search" placeholder="Search notes…" value="${esc(notesQuery)}" aria-label="Search notes"><span class="chip" id="notes-count-chip">${state.notes.length} note${state.notes.length === 1 ? '' : 's'}</span><span class="chip amber">Storage used ${esc(storageKb())} KB</span><button class="btn btn-sm" id="kg-toggle" type="button" aria-pressed="${kgOpen}">${svgIcon('orbit', 13)} <span>${kgOpen ? 'Hide map' : 'Show map'}</span></button></div>
      <div id="notes-list"></div>`;
    const list = $('#notes-list', main);
    let graph = null;
    let kgSnap = null;
    let selectedId = '';
    const openKgNode = (node) => {
      if (!node) return;
      const refresh = () => {
        if (!document.body.contains(main)) return;
        draw();
        syncKg();
      };
      if (node.kind === 'note') noteReader(node.refId, refresh);
      else if (node.kind === 'idea') ideaDetail(node.refId, refresh);
      else if (node.kind === 'project') go('projects');
    };
    const drawKg = (node) => {
      const box = $('#kg-inspect', main);
      if (!box || !kgSnap) return;
      updateKgList();
      if (!node) {
        const linked = notesLinkedCount();
        box.innerHTML = `<span class="insp-kicker">Knowledge network</span><div class="insp-title">How your knowledge connects</div><p class="insp-sub">Each note, idea and project is a node. Links show project links and shared words (2 or more) between notes and ideas or projects. Select a node to inspect it, or double-click to open it.</p><div class="insp-meta"><span class="chip cyan">${state.notes.length} notes</span><span class="chip blue">${state.ideas.length} ideas</span><span class="chip violet">${state.projects.length} projects</span></div><div class="hint" style="margin-top:10px">${state.notes.length ? `${linked} of ${state.notes.length} notes share words with an idea or project.` : 'Add notes so the Brain can use your business knowledge as context.'}</div>`;
        return;
      }
      const ref = node.kind === 'note' ? state.notes.find((n) => n.id === node.refId) : node.kind === 'idea' ? state.ideas.find((i) => i.id === node.refId) : state.projects.find((p) => p.id === node.refId);
      if (!ref) {
        drawKg(null);
        return;
      }
      const rel = kgSnap.links
        .filter((l) => l.a === node.id || l.b === node.id)
        .map((l) => kgSnap.nodes.find((n) => n.id === (l.a === node.id ? l.b : l.a)))
        .filter(Boolean);
      const title = node.kind === 'note' ? ref.title : ref.name;
      const kicker = node.kind === 'note' ? 'Knowledge note' : node.kind === 'idea' ? 'Idea' : 'Project';
      const snippet = node.kind === 'note' ? String(ref.content || '').replace(/\s+/g, ' ').slice(0, 180) : ref.description || 'No description yet.';
      const action = `<button type="button" class="btn btn-primary btn-sm" data-kg-open="${esc(node.id)}">Open ${node.kind === 'note' ? 'note' : node.kind === 'idea' ? 'idea' : 'project'}</button>`;
      box.innerHTML = `<span class="insp-kicker">${esc(kicker)}</span><div class="insp-title">${esc(title)}</div><p class="insp-sub">${esc(snippet)}</p>${rel.length ? `<div class="insp-sep"></div><span class="insp-kicker">Connections (${rel.length})</span><div class="insp-list">${rel.slice(0, 6).map((n) => `<button type="button" class="insp-link" data-kg-node="${esc(n.id)}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text)">${esc(n.title)}</span><span>${esc(n.kind)}</span></button>`).join('')}</div>` : ''}<div class="insp-actions">${action}</div>`;
    };
    const updateKgList = () => {
      const el = $('#kg-nodes', main);
      if (!el) return;
      if (!kgSnap) {
        el.innerHTML = '';
        return;
      }
      const order = { idea: 0, project: 1, note: 2, hub: 3 };
      const list = kgSnap.nodes.slice().sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
      el.innerHTML =
        list
          .slice(0, 40)
          .map((n) => `<button type="button" class="un-node ${selectedId === n.id ? 'active' : ''}" data-kg-node="${esc(n.id)}"><i style="background:${esc(n.color || vizColor(n.kind))}"></i><span>${esc(n.title || n.refId || n.id)}</span><em>${esc(n.kind)}</em></button>`)
          .join('') + (list.length > 40 ? `<div class="hint">+ ${list.length - 40} more nodes in the map.</div>` : '');
    };
    const mountKg = () => {
      const map = $('#knowledge-map', main);
      if (!map) return;
      const show = kgOpen && hasData();
      map.hidden = !show;
      if (!show) {
        if (graph) {
          graph.destroy();
          graph = null;
        }
        kgSnap = null;
        updateKgList();
        return;
      }
      if (graph && $('#knowledge-graph', main)) return;
      kgSnap = knowledgeData();
      const startKg = () => {
        const el = $('#knowledge-graph', main);
        if (!el || graph || !window.AvelViz || !document.body.contains(main)) return;
        if (!kgOpen || !hasData()) return;
        kgSnap = knowledgeData();
        graph = window.AvelViz.mountGraph(el, {
          data: kgSnap,
          ariaLabel: 'Knowledge network: map of notes, ideas and projects',
          yaw: -0.3,
          pitch: 0.34,
          zoom: 1.28,
          onSelect: (n) => {
            selectedId = n ? n.id : '';
            drawKg(n || null);
          },
          onOpen: (n) => openKgNode(n),
        });
        if (selectedId && !kgSnap.nodes.some((n) => n.id === selectedId)) selectedId = '';
        graph.select(selectedId);
        drawKg(selectedId ? kgSnap.nodes.find((n) => n.id === selectedId) || null : null);
      };
      drawKg(selectedId ? kgSnap.nodes.find((n) => n.id === selectedId) || null : null);
      if (window.AvelViz) startKg();
      else loadViz().then(() => {
        if (document.body.contains(main)) syncKg();
      });
    };
    const syncKg = () => {
      const map = $('#knowledge-map', main);
      if (!map) return;
      const chip = $('#notes-count-chip', main);
      if (chip) chip.textContent = `${state.notes.length} note${state.notes.length === 1 ? '' : 's'}`;
      if (!kgOpen || !hasData()) {
        mountKg();
        return;
      }
      if (!graph) {
        mountKg();
        return;
      }
      kgSnap = knowledgeData();
      graph.setData(kgSnap);
      if (selectedId && !kgSnap.nodes.some((n) => n.id === selectedId)) selectedId = '';
      graph.select(selectedId);
      drawKg(selectedId ? kgSnap.nodes.find((n) => n.id === selectedId) || null : null);
    };
    const draw = () => {
      const q = notesQuery.trim().toLowerCase();
      const items = state.notes
        .filter((n) => !q || String(n.title || '').toLowerCase().includes(q) || String(n.content || '').toLowerCase().includes(q))
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      if (!items.length) {
        list.innerHTML = `<div class="empty"><strong>${state.notes.length ? 'No notes match your search.' : 'No notes yet.'}</strong>${state.notes.length ? 'Try another word.' : 'Add a note or load a text file (.txt, .md, .csv, .json, .html).'}</div>`;
        return;
      }
      list.innerHTML = `<div class="grid cards">${items
        .map(
          (n) =>
            `<article class="glass note-card" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="Open note ${esc(n.title)}"><h3>${esc(n.title)}</h3><div class="snippet">${esc(String(n.content || '').slice(0, 420))}</div><div class="meta"><span>${esc(relTime(n.createdAt))}</span><span>${esc(num(String(n.content || '').length))} chars</span></div></article>`
        )
        .join('')}</div>`;
    };
    $('#new-note-btn', main).addEventListener('click', () => noteForm(() => {
      draw();
      syncKg();
    }));
    $('#notes-search', main).addEventListener('input', (e) => {
      notesQuery = e.target.value;
      draw();
    });
    const toggle = $('#kg-toggle', main);
    toggle.addEventListener('click', () => {
      kgOpen = !kgOpen;
      toggle.setAttribute('aria-pressed', String(kgOpen));
      toggle.innerHTML = `${svgIcon('orbit', 13)} <span>${kgOpen ? 'Hide map' : 'Show map'}</span>`;
      syncKg();
    });
    main.addEventListener('click', (e) => {
      const zn = e.target.closest('[data-kg-zoom]');
      if (zn) {
        if (!graph) return;
        if (zn.dataset.kgZoom === 'in') graph.zoomBy(1.18);
        else if (zn.dataset.kgZoom === 'out') graph.zoomBy(1 / 1.18);
        else graph.resetView();
        return;
      }
      const kn = e.target.closest('[data-kg-node]');
      if (kn) {
        const n = kgSnap && kgSnap.nodes.find((x) => x.id === kn.dataset.kgNode);
        if (n) {
          selectedId = n.id;
          if (graph) graph.select(n.id);
          drawKg(n);
        }
        return;
      }
      const ko = e.target.closest('[data-kg-open]');
      if (ko) {
        const n = kgSnap && kgSnap.nodes.find((x) => x.id === ko.dataset.kgOpen);
        if (n) openKgNode(n);
      }
    });
    const openFrom = (e) => {
      const card = e.target.closest('.note-card');
      if (card) noteReader(card.dataset.id, () => {
        draw();
        syncKg();
      });
    };
    list.addEventListener('click', openFrom);
    list.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openFrom(e);
      }
    });
    draw();
    mountKg();
  }
  function noteForm(done, editId) {
    const existing = editId ? state.notes.find((n) => n.id === editId) : null;
    openModal(
      `<div class="modal-head"><h3>${existing ? 'Edit note' : 'Add note'}</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <form id="note-form">
        <label class="field"><span class="lbl">Title *</span><input class="input" id="note-title" name="title" required maxlength="140" placeholder="e.g. Customer interview notes" value="${existing ? esc(existing.title) : ''}"></label>
        <label class="field"><span class="lbl">Load text files (optional)</span><input class="input" id="note-file" type="file" multiple accept=".txt,.md,.markdown,.csv,.json,.html,.htm,text/plain,text/markdown,text/csv,application/json"><span class="hint">Choose one file to edit it below. Choose several files to create one note per file directly.</span></label>
        <label class="field"><span class="lbl">Content *</span><textarea class="input" id="note-content" name="content" required maxlength="${MAX_NOTE_CHARS}" placeholder="Paste or write the text here…" style="min-height:180px">${existing ? esc(existing.content) : ''}</textarea><span class="hint">Text-based files only, up to ${num(MAX_NOTE_CHARS)} characters per note. PDF, Word and images are not read in the local edition. Everything is stored in this browser (about 5 MB total).</span></label>
        <div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${existing ? 'Save changes' : 'Save note'}</button></div>
      </form>`,
      { wide: true }
    );
    const form = $('#note-form');
    form.querySelector('#note-title').focus();
    $('#note-file').addEventListener('change', async (e) => {
      const files = Array.from((e.target.files && e.target.files) || []);
      if (!files.length) return;
      if (files.length === 1) {
        const f = files[0];
        if (f.size > 400 * 1024) {
          toast('File is larger than 400 KB. Paste the important part instead.');
          e.target.value = '';
          return;
        }
        try {
          const text = await f.text();
          $('#note-content').value = text.slice(0, MAX_NOTE_CHARS);
          const titleEl = $('#note-title');
          if (!titleEl.value.trim()) titleEl.value = f.name.replace(/\.[^.]+$/, '').slice(0, 120);
          toast('File loaded: ' + f.name);
        } catch {
          toast('Could not read this file.');
        }
        return;
      }
      if (existing) {
        toast('Save this note first, then add the other files.');
        e.target.value = '';
        return;
      }
      const batch = files.slice(0, MAX_NOTE_FILES);
      const snap = JSON.stringify(state);
      let added = 0;
      let skipped = 0;
      let lastNoteId = '';
      for (const f of batch) {
        if (f.size > 400 * 1024) {
          skipped += 1;
          continue;
        }
        try {
          const text = (await f.text()).trim();
          if (!text) {
            skipped += 1;
            continue;
          }
          const title = f.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Untitled note';
          const noteId = uid();
          state.notes.unshift({ id: noteId, title, content: text.slice(0, MAX_NOTE_CHARS), createdAt: now(), updatedAt: now() });
          lastNoteId = noteId;
          added += 1;
        } catch {
          skipped += 1;
        }
      }
      if (added) {
        logActivity('note.created', `${added} note${added === 1 ? '' : 's'} added from files`, lastNoteId);
        if (!save(snap)) {
          done();
          e.target.value = '';
          return;
        }
        closeModal();
        toast(`${added} note${added === 1 ? '' : 's'} added${skipped ? `, ${skipped} skipped` : ''}`);
        done();
      } else {
        toast('No files could be added. Files must be text and under 400 KB.');
        e.target.value = '';
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const title = String(fd.get('title') || '').trim();
      let content = String(fd.get('content') || '').trim();
      if (!title || !content) return;
      if (content.length > MAX_NOTE_CHARS) content = content.slice(0, MAX_NOTE_CHARS);
      const cur = existing ? state.notes.find((n) => n.id === editId) : null;
      if (existing && !cur) {
        toast('This note no longer exists.');
        return;
      }
      const snap = JSON.stringify(state);
      if (cur) {
        cur.title = title;
        cur.content = content;
        cur.updatedAt = now();
        logActivity('note.updated', `Note updated: ${title}`, cur.id);
      } else {
        const newNote = { id: uid(), title, content, createdAt: now(), updatedAt: now() };
        state.notes.unshift(newNote);
        logActivity('note.created', `Note added: ${title}`, newNote.id);
      }
      if (!save(snap)) return;
      closeModal();
      toast(existing ? 'Note saved' : 'Note added');
      done();
    });
  }
  function noteReader(id, refresh) {
    const n = state.notes.find((x) => x.id === id);
    if (!n) return;
    openModal(
      `<div class="modal-head"><div><h3>${esc(n.title)}</h3><div class="hint" style="margin-top:4px">${n.updatedAt ? 'Updated ' + esc(fmtDate(n.updatedAt)) : 'Added ' + esc(fmtDate(n.createdAt))} · ${esc(num(String(n.content || '').length))} chars</div></div><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <div class="reader">${esc(n.content)}</div>
      <div class="modal-foot"><button class="btn btn-danger" id="note-del">${svgIcon('trash', 14)} Delete</button><button class="btn" id="note-copy" type="button">${svgIcon('copy', 14)} Copy text</button><span style="flex:1"></span><button class="btn" id="note-edit" type="button">Edit</button><button class="btn" data-close type="button">Close</button></div>`,
      { wide: true }
    );
    $('#note-copy').addEventListener('click', () => copyText(n.content));
    $('#note-edit').addEventListener('click', () =>
      noteForm(() => {
        refresh();
        noteReader(id, refresh);
      }, id)
    );
    $('#note-del').addEventListener('click', () => {
      confirmModal('Delete this note?', `“${n.title}” will be removed from this browser.`, () => {
        const snap = JSON.stringify(state);
        state.notes = state.notes.filter((x) => x.id !== id);
        logActivity('note.deleted', `Note deleted: ${n.title}`, n.id);
        if (!save(snap)) {
          closeModal();
          refresh();
          return;
        }
        closeModal();
        toast('Note deleted');
        refresh();
      });
    });
  }

  /* ───────────────────────────── central brain chat ───────────────────────────── */

  let chatBusy = false;
  let activeChatAbort = null;
  function buildBrainContext() {
    const s = state;
    const ideas = s.ideas.slice(0, 12).map((i) => `- ${i.name} [${i.status || 'seed'}${i.category ? ', ' + i.category : ''}${i.analysis ? `, score ${i.analysis.overall_score}/10 (${i.analysis.verdict})` : ''}]${i.description ? ': ' + String(i.description).slice(0, 220) : ''}`);
    const projects = s.projects.slice(0, 8).map((p) => {
      const t = s.tasks.filter((x) => x.projectId === p.id);
      const open = t.filter((x) => !x.done).slice(0, 6).map((x) => x.title);
      return `- ${p.name}: ${t.filter((x) => x.done).length}/${t.length} tasks done${open.length ? '; open: ' + open.join('; ') : ''}`;
    });
    const notes = s.notes.slice(0, 6).map((n) => `- ${n.title}: ${String(n.content || '').replace(/\s+/g, ' ').slice(0, 300)}`);
    const fs = financeSummary();
    const ds = decisionSummary();
    const finLines = [];
    if (fs.count) {
      finLines.push(`All-time totals in ${s.workspace.currency}: revenue ${money2(fs.revenue)}, expenses ${money2(fs.expenses)}, net profit ${money2(fs.profit)}${fs.margin != null ? ` (margin ${fs.margin.toFixed(1)}%)` : ''}. This month: revenue ${money2(fs.mRevenue)}, expenses ${money2(fs.mExpenses)}.`);
      if (fs.revCats.length) finLines.push('Revenue by category: ' + fs.revCats.map((c) => `${c.name} ${money2(c.total)}`).join('; ') + '.');
      if (fs.expCats.length) finLines.push('Expenses by category: ' + fs.expCats.map((c) => `${c.name} ${money2(c.total)}`).join('; ') + '.');
      const rows = s.finance
        .slice()
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
        .slice(0, 8)
        .map((t) => `- ${t.date} ${t.kind === 'expense' ? 'Expense' : 'Revenue'} ${money2(t.amount)}: ${t.label}${t.category ? ` [${t.category}]` : ''}${t.projectId ? ` (project: ${(s.projects.find((p) => p.id === t.projectId) || {}).name || 'linked'})` : ''}`);
      if (rows.length) finLines.push('Recent entries:\n' + rows.join('\n'));
    }
    const financeBlock = `FINANCES (${fs.count} entries entered by the owner in ${s.workspace.currency}):\n${finLines.join('\n') || '(no entries yet)'}`;
    const decAll = ds.open.concat(ds.decided, ds.rejected);
    const decRows = decAll.slice(0, 12).map((d) => {
      const choice = String(d.choice || '').replace(/\s+/g, ' ').slice(0, 200);
      const why = choice ? (d.status === 'open' ? ` | previous choice (reopened): ${choice}` : d.status === 'rejected' ? `: reason ${choice}` : `: ${choice}`) : '';
      return `- [${decisionStatusLabel(d.status)}] ${d.title} (${d.date})${why}${d.context ? ' | context: ' + String(d.context).replace(/\s+/g, ' ').slice(0, 140) : ''}`;
    });
    const decMore = decAll.length - decRows.length;
    const decisionBlock = `DECISIONS (${ds.total}; ${ds.open.length} open, ${ds.decided.length} decided, ${ds.rejected.length} rejected):\n${decRows.join('\n') || '(none)'}${decMore > 0 ? `\n(+${decMore} more not shown)` : ''}`;
    return [
      `Workspace: "${s.workspace.name}" (owner: ${s.workspace.owner || 'unknown'}; currency: ${s.workspace.currency}; language: ${s.workspace.language === 'nb' ? 'Norwegian' : 'English'}). Today: ${new Date().toISOString().slice(0, 10)}.`,
      financeBlock,
      decisionBlock,
      `IDEAS (${s.ideas.length}):\n${ideas.join('\n') || '(none)'}`,
      `PROJECTS (${s.projects.length}):\n${projects.join('\n') || '(none)'}`,
      `NOTES (${s.notes.length}):\n${notes.join('\n') || '(none)'}`,
    ].join('\n\n');
  }
  function viewBrain(main) {
    const configured = aiConfigured();
    const prompts = ['What should I focus on today?', 'Review my ideas and pick the strongest one', 'How did revenue and expenses develop?', 'Which decisions are still open?'];
    main.innerHTML = `<div class="page-head"><div><h1>Central Brain</h1><p>Ask questions about your workspace. Answers use the ideas, projects, notes, money entries and decisions saved here.</p></div><div class="page-actions"><button class="btn btn-sm" id="clear-chat">Clear chat</button></div></div>
      <div class="glass chat-wrap">
        <div class="chat-top"><span class="chip cyan" id="chat-ai-chip">${svgIcon('spark', 13)} ${esc(configured ? aiStatusLabel() : 'No AI connection')}</span><span class="hint">${state.settings.auto !== false ? 'Auto-switch on · ' : ''}Context: ${state.ideas.length} ideas · ${state.projects.length} projects · ${state.notes.length} notes · ${state.finance.length} money entries · ${state.decisions.length} decisions</span></div>
        <div class="chat-log" id="chat-log"></div>
        ${
          configured
            ? `<div class="chat-prompts">${prompts.map((p) => `<button class="btn btn-sm" type="button" data-prompt="${esc(p)}">${esc(p)}</button>`).join('')}</div>
               <form class="chat-form" id="chat-form"><textarea class="input" id="chat-input" placeholder="Ask the Brain…" rows="1" maxlength="4000"></textarea><button class="btn chat-stop" type="button" id="chat-stop">${svgIcon('stop', 14)} Stop</button><button class="btn btn-primary" type="submit" id="chat-send">${svgIcon('send', 15)} Send</button></form>`
            : `<div class="chat-lock"><span>AI is off. Turn Auto on to use free AI, or paste a key in Settings. Ollama on localhost needs no key.</span><a class="btn btn-primary btn-sm" href="#/settings">Open settings</a></div>`
        }
      </div>`;
    const log = $('#chat-log', main);
    const drawChat = () => {
      if (!state.chat.length) {
        log.innerHTML = `<div class="empty" style="margin:auto 0"><strong>Ask your Business Brain anything.</strong>${configured ? 'It answers with the ideas, projects, notes, money entries and decisions saved in this browser.' : 'Turn AI on in Settings first.'}</div>`;
        return;
      }
      log.innerHTML = state.chat
        .map((m, idx) =>
          m.role === 'user'
            ? `<div class="msg user">${esc(m.content)}</div>`
            : `<div class="msg assistant">${mdToHtml(m.content)}<div class="msg-meta"><span>${esc(m.model || 'AI')}</span><span>${esc(m.at ? fmtDate(m.at) : '')}</span>${m.stopped ? '<span class="chip amber">stopped</span>' : ''}<button class="btn btn-sm btn-ghost" type="button" data-copy-msg="${idx}" aria-label="Copy reply">${svgIcon('copy', 12)} Copy</button></div></div>`
        )
        .join('');
      log.scrollTop = log.scrollHeight;
    };
    log.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-copy-msg]');
      if (!btn) return;
      const m = state.chat[Number(btn.dataset.copyMsg)];
      if (m) copyText(m.content);
    });
    drawChat();
    $('#clear-chat', main).addEventListener('click', () => {
      if (!state.chat.length) return;
      confirmModal('Clear chat?', 'The conversation in this browser will be deleted.', () => {
        const snap = JSON.stringify(state);
        state.chat = [];
        if (!save(snap)) {
          closeModal();
          drawChat();
          return;
        }
        closeModal();
        drawChat();
      });
    });
    if (!configured) return;
    const form = $('#chat-form', main);
    const input = $('#chat-input', main);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    $$('[data-prompt]', main).forEach((b) =>
      b.addEventListener('click', () => {
        input.value = b.dataset.prompt;
        form.requestSubmit();
      })
    );
    const stopBtn = $('#chat-stop', main);
    if (stopBtn)
      stopBtn.addEventListener('click', () => {
        if (activeChatAbort) activeChatAbort.abort();
      });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (chatBusy) return;
      const text = input.value.trim();
      if (!text) return;
      chatBusy = true;
      input.value = '';
      input.disabled = true;
      const sendBtn = $('#chat-send', main);
      if (sendBtn) sendBtn.disabled = true;
      if (stopBtn) stopBtn.classList.add('show');
      const snapUser = JSON.stringify(state);
      state.chat.push({ role: 'user', content: text, at: now() });
      state.chat = state.chat.slice(-24);
      if (!save(snapUser)) {
        chatBusy = false;
        input.disabled = false;
        input.value = text;
        if (sendBtn) sendBtn.disabled = false;
        if (stopBtn) stopBtn.classList.remove('show');
        drawChat();
        return;
      }
      drawChat();
      const bubble = document.createElement('div');
      bubble.className = 'msg assistant';
      bubble.innerHTML = `<span class="typing"><i></i><i></i><i></i>&nbsp;Thinking…</span>`;
      log.appendChild(bubble);
      log.scrollTop = log.scrollHeight;
      const controller = new AbortController();
      activeChatAbort = controller;
      let streamText = '';
      const finish = () => {
        chatBusy = false;
        activeChatAbort = null;
        input.disabled = false;
        if (sendBtn) sendBtn.disabled = false;
        if (stopBtn) stopBtn.classList.remove('show');
      };
      try {
        const system = `You are the Business Brain of AVEL BRAIN, a private business workspace. Answer in the workspace language (${state.workspace.language === 'nb' ? 'Norwegian' : 'English'}) unless the user writes in another language. Use ONLY the workspace data below when you make claims about the user's ideas, projects, tasks or notes. If data is missing, say so plainly. Never invent numbers, customers or market facts; label assumptions as assumptions. Be concise and concrete.\n\nWORKSPACE DATA:\n${buildBrainContext()}`;
        const msgs = state.chat.slice(-12).map((m) => ({ role: m.role, content: m.content }));
        const res = await aiStream({
          system,
          messages: msgs,
          temperature: 0.5,
          maxTokens: 1200,
          signal: controller.signal,
          onDelta: (_piece, full) => {
            streamText = full;
            if (bubble.isConnected) {
              bubble.innerHTML = mdToHtml(full) + '<span class="cursor"></span>';
              log.scrollTop = log.scrollHeight;
            }
          },
        });
        if (activeChatAbort !== controller) return;
        const snapReply = JSON.stringify(state);
        state.chat.push({ role: 'assistant', content: res.text, model: res.model, at: now() });
        logActivity('brain.chat', `Question to the Brain: ${text.replace(/\s+/g, ' ').slice(0, 80)}`);
        if (!save(snapReply)) {
          state.chat.push({ role: 'assistant', content: res.text, model: res.model, at: now() });
          finish();
          drawChat();
          toast('Reply is shown but could not be saved: browser storage is full.', 6000);
          return;
        }
        finish();
        drawChat();
        if (input.isConnected) input.focus();
      } catch (err) {
        if (activeChatAbort !== controller) return;
        const partialModel = (err && err.streamModel) || state.settings.model || 'AI';
        if (err && err.name === 'AbortError') {
          if (streamText.trim()) {
            const snapStop = JSON.stringify(state);
            state.chat.push({ role: 'assistant', content: streamText, model: partialModel, at: now(), stopped: true });
            if (!save(snapStop)) {
              state.chat.push({ role: 'assistant', content: streamText, model: partialModel, at: now(), stopped: true });
              toast('Partial answer shown but not saved: browser storage is full.', 6000);
            } else {
              toast('Reply stopped. Partial answer saved.');
            }
          } else {
            toast('Stopped');
          }
          finish();
          drawChat();
          if (input.isConnected) input.focus();
        } else {
          if (streamText.trim()) {
            const snapPart = JSON.stringify(state);
            state.chat.push({ role: 'assistant', content: streamText, model: partialModel, at: now() });
            if (!save(snapPart)) state.chat.push({ role: 'assistant', content: streamText, model: partialModel, at: now() });
          }
          finish();
          drawChat();
          const errEl = document.createElement('div');
          errEl.className = 'msg error';
          errEl.textContent = err.message || 'The request failed.';
          log.appendChild(errEl);
          log.scrollTop = log.scrollHeight;
          if (input.isConnected) input.focus();
        }
      }
    });
  }

  /* ───────────────────────────── analytics ───────────────────────────── */

  /* ───────────────────────────── AI activity ───────────────────────────── */

  function aiWorkerDefs() {
    return [
      { key: 'brain', name: 'Central Brain', role: 'Answers questions with your workspace as context. It also writes the daily briefing.', actions: ['brain.chat', 'briefing.created'], icon: 'brain', ai: true },
      { key: 'analyst', name: 'Idea Analyst', role: 'Runs the 9-dimension idea analysis and combines two ideas into one concept.', actions: ['idea.analyzed', 'idea.combined'], icon: 'spark', ai: true },
      { key: 'studio', name: 'Idea Studio', role: 'Writes improvements, alternatives, critiques and business models for an idea.', actions: ['idea.studio'], icon: 'wand', ai: true },
      { key: 'planner', name: 'Project Planner', role: 'Proposes a short task list for a project. You choose which tasks to add.', actions: ['project.planned'], icon: 'folder', ai: true },
      { key: 'pilot', name: 'AI Auto-Pilot', role: 'Routes every AI call: your main key first, backup keys next, free AI last.', actions: ['ai.failover', 'ai.recovered', 'ai.error', 'ai.connected', 'ai.auto'], icon: 'spark', ai: true },
      { key: 'memory', name: 'Knowledge Memory', role: 'Stores notes, revenue, expenses and decisions in this browser and gives them to the Brain as context.', actions: ['note.created', 'note.updated', 'note.deleted', 'finance.added', 'finance.updated', 'finance.deleted', 'decision.created', 'decision.updated', 'decision.deleted'], icon: 'book', ai: false },
      { key: 'simulator', name: 'Simulator', role: 'Deterministic subscription model. It never calls AI and never invents data.', actions: ['simulation.saved', 'simulation.deleted'], icon: 'chart', ai: false },
    ];
  }
  function workerEvents(def) {
    const set = new Set(def.actions || []);
    return state.activity.filter((a) => set.has(a.action));
  }
  function workerStatus(def) {
    const pool = connectionPool();
    const aiOn = aiConfigured();
    if (def.key === 'pilot') {
      if (!aiOn) return { key: 'off', label: 'AI off' };
      const cooling = pool.filter((c) => cooldownLeft(c.id) > 0);
      if (cooling.length && cooling.length === pool.length) return { key: 'cool', label: 'Cooling ' + Math.min(...cooling.map((c) => cooldownLeft(c.id))) + ' s' };
      if (cooling.length) return { key: 'cool', label: 'Backup active' };
      return { key: 'ready', label: pool.some((c) => !c.free) ? 'Auto · key first' : 'Auto · free AI' };
    }
    if (!def.ai) return { key: 'local', label: 'Local only' };
    return aiOn ? { key: 'ready', label: 'Ready' } : { key: 'off', label: 'AI off' };
  }
  function activityData() {
    const defs = aiWorkerDefs();
    const nodes = [];
    const links = [];
    const hubId = 'hub';
    nodes.push({ id: hubId, kind: 'hub', title: state.workspace.name || 'Workspace', label: true, pos: [0, 0, 0], size: 8, color: '#dfeaff' });
    const workerPos = {};
    defs.forEach((d, i) => {
      const th = (i / defs.length) * TAU + 0.45;
      const pos = [Math.cos(th) * 2.7, Math.sin(i * 1.7 + 0.4) * 0.65, Math.sin(th) * 2.7];
      const evs = workerEvents(d);
      const st = workerStatus(d);
      workerPos[d.key] = { pos, th };
      nodes.push({ id: 'w:' + d.key, kind: 'worker', refId: d.key, title: d.name, label: true, pos, size: 5.6 + Math.min(2.6, Math.sqrt(evs.length) * 0.7), color: st.key === 'off' ? '#7e8ca3' : st.key === 'cool' ? '#ffce7a' : st.key === 'local' ? '#67f0d0' : '#7fb6ff', dim: st.key === 'off' });
      links.push({ a: hubId, b: 'w:' + d.key });
    });
    const objects = {};
    const addObj = (node, workerKey, off) => {
      if (!objects[node.id]) {
        const wp = workerPos[workerKey];
        const idx = Object.keys(objects).length;
        const r = 4.35 + (idx % 3) * 0.38;
        const th = wp.th + off;
        node.pos = [Math.cos(th) * r, Math.max(-1.5, Math.min(1.5, Math.sin(th * 1.3) * 0.9)), Math.sin(th) * r];
        objects[node.id] = { node, workers: [workerKey] };
        nodes.push(node);
      } else if (!objects[node.id].workers.includes(workerKey)) objects[node.id].workers.push(workerKey);
      links.push({ a: 'w:' + workerKey, b: node.id, kind: 'curve' });
    };
    state.ideas.filter((i) => i.analysis).slice(0, 3).forEach((i, idx) => addObj({ id: 'idea:' + i.id, kind: 'idea', refId: i.id, title: i.name, sub: 'Analyzed · ' + i.analysis.overall_score + '/10', size: 4.4, color: '#8fd6ff' }, 'analyst', -0.35 + idx * 0.22));
    state.ideas.filter((i) => (i.studio || []).length).slice(0, 3).forEach((i, idx) => addObj({ id: 'idea:' + i.id, kind: 'idea', refId: i.id, title: i.name, sub: 'Studio results: ' + (i.studio || []).length, size: 4.4, color: '#8fd6ff' }, 'studio', 0.35 - idx * 0.2));
    state.projects.slice(0, 3).forEach((p, idx) => addObj({ id: 'proj:' + p.id, kind: 'project', refId: p.id, title: p.name, sub: 'Project', size: 4.4, color: '#96a9ff' }, 'planner', -0.3 + idx * 0.25));
    state.notes.slice(0, 4).forEach((n, idx) => addObj({ id: 'note:' + n.id, kind: 'note', refId: n.id, title: n.title, sub: 'Note · ' + num(String(n.content || '').length) + ' chars', size: 4.2, color: '#67f0d0' }, 'memory', -0.35 + idx * 0.22));
    state.simulations.slice(0, 2).forEach((sim, idx) => addObj({ id: 'sim:' + sim.id, kind: 'concept', refId: sim.id, title: sim.name, sub: 'Saved simulation', size: 4.2, color: '#ffce7a' }, 'simulator', -0.2 + idx * 0.4));
    if (state.chat.some((m) => m && m.role === 'assistant')) addObj({ id: 'chat', kind: 'note', custom: 'chat', title: 'Conversation', sub: state.chat.length + ' messages', size: 4.2, color: '#dfeaff' }, 'brain', 0);
    const pool = connectionPool();
    pool.forEach((c, idx) => {
      const cooling = cooldownLeft(c.id) > 0;
      const off = !aiConfigured();
      const wp = workerPos.pilot;
      const th = wp.th + 0.5 + idx * 0.25;
      const r = 4.3 + (idx % 2) * 0.35;
      nodes.push({ id: 'prov:' + c.id, kind: 'provider', refId: c.id, title: c.label, sub: cooling ? 'Cooling down' : off ? 'AI off' : c.free ? 'Free · shared' : 'Ready', size: 4, color: cooling ? '#ffce7a' : off ? '#7e8ca3' : c.free ? '#9fe9c9' : '#8fd6ff', dim: off, pos: [Math.cos(th) * r, Math.sin(th * 1.4) * 0.7, Math.sin(th) * r] });
      links.push({ a: 'w:pilot', b: 'prov:' + c.id, kind: 'curve' });
    });
    return { nodes, links };
  }
  function viewActivity(main) {
    const s = state;
    const pool = connectionPool();
    const defs = aiWorkerDefs();
    const snap = activityData();
    const failovers = s.activity.filter((a) => a.action === 'ai.failover').length;
    const errors = s.activity.filter((a) => a.action === 'ai.error');
    const cooling = pool.filter((c) => cooldownLeft(c.id) > 0);
    const tokens = s.usage.input_tokens + s.usage.output_tokens;
    const workerRows = defs.map((d) => ({ d, evs: workerEvents(d), st: workerStatus(d) }));
    const linkedCount = snap.nodes.filter((n) => n.kind !== 'hub' && n.kind !== 'worker').length;
    main.innerHTML = `<div class="page-head"><div><h1>AI Activity</h1><p>A live map of what the AI system did in this workspace. Every event is real, and every worker runs only when you click.</p></div><div class="page-actions"><a class="btn btn-primary" href="#/brain">${svgIcon('spark', 15)} Ask the Brain</a></div></div>
      <section class="kpi-strip" aria-label="AI system numbers">
        <div class="glass metric"><div class="metric-orb" aria-hidden="true">${svgIcon('spark', 18)}</div><div class="metric-body"><div class="k">AI requests</div><div class="v">${num(s.usage.requests)}</div><div class="s">${num(tokens)} tokens used</div></div></div>
        <div class="glass metric"><div class="metric-orb" aria-hidden="true">${svgIcon('orbit', 18)}</div><div class="metric-body"><div class="k">Failovers</div><div class="v">${failovers}</div><div class="s">automatic switches to a backup</div></div></div>
        <div class="glass metric"><div class="metric-orb" aria-hidden="true">${svgIcon('alert', 18)}</div><div class="metric-body"><div class="k">AI errors</div><div class="v">${errors.length}</div><div class="s">${errors.length ? 'last: ' + esc(relTime(errors[0].at)) : 'no failed AI requests'}</div></div></div>
        <div class="glass metric"><div class="metric-orb" aria-hidden="true">${svgIcon('clock', 18)}</div><div class="metric-body"><div class="k">Cooling down</div><div class="v">${cooling.length}</div><div class="s">${cooling.length ? esc(cooling.map((c) => c.label).join(', ')) : 'all connections ready'}</div></div></div>
      </section>
      <div class="glass universe-card activity-card">
        <div class="universe-stage">
          <div class="universe-tools"><button class="btn btn-icon" type="button" data-act-zoom="in" aria-label="Zoom in">${svgIcon('plus', 15)}</button><button class="btn btn-icon" type="button" data-act-zoom="out" aria-label="Zoom out"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button><button class="btn btn-icon" type="button" data-act-zoom="reset" aria-label="Reset view">${svgIcon('fit', 14)}</button></div>
          <div id="activity-graph" class="idea-graph"></div>
          <div class="graph-foot-hint"><span>Drag to rotate · Click, then scroll to zoom · Double-click opens the real object · Click a worker to see its limits and history</span></div>
        </div>
        <aside class="universe-side"><div id="activity-inspect" aria-live="polite"></div><div class="side-sep"></div><span class="insp-kicker">Workers</span><div class="worker-list" id="activity-workers">${workerRows.map(({ d, evs, st }) => `<button type="button" class="worker-row" data-worker="${d.key}"><span class="worker-ic ${st.key}">${svgIcon(d.icon, 15)}</span><span class="worker-main"><strong>${esc(d.name)}</strong><span>${evs.length} event${evs.length === 1 ? '' : 's'}${evs.length ? ' · ' + esc(relTime(evs[0].at)) : ''}</span></span><span class="wstatus ${st.key}">${esc(st.label)}</span></button>`).join('')}</div></aside>
      </div>
      <div class="grid two-col">
        <div><div class="section-title">Event stream</div><div class="glass card">${s.activity.length ? `<div class="feed-list">${s.activity.slice(0, 14).map((a) => `<div class="feed-item"><i class="feed-dot ${a.action === 'ai.error' ? 'err' : a.action.startsWith('ai.') || a.action.startsWith('idea') || a.action.startsWith('project') || a.action.startsWith('brain') || a.action.startsWith('briefing') ? 'ai' : ''}"></i><div class="feed-main"><div class="ft">${esc(a.summary)}</div><div class="fs">${esc(String(a.action || ''))} · ${esc(relTime(a.at))}</div></div></div>`).join('')}</div>` : '<div class="hint">No events yet. Every real action you take is recorded here with its time.</div>'}</div></div>
        <div><div class="section-title">Approvals & limits</div><div class="glass card"><div class="alert-list"><div class="alert green"><i></i><span><strong>Pending approvals: none.</strong> This local browser edition has no background agents, so nothing waits for approval and nothing runs unless you click.</span></div>${cooling.map((c) => `<div class="alert amber"><i></i><span>${esc(c.label)} is cooling down for ${cooldownLeft(c.id)} s after a rate limit or quota error.</span></div>`).join('')}${errors.slice(0, 3).map((er) => `<div class="alert rose"><i></i><span>${esc(er.summary)} <span style="color:var(--faint)">· ${esc(relTime(er.at))}</span></span></div>`).join('')}${!cooling.length && !errors.length ? '<div class="alert"><i></i><span>No cooling connections and no AI errors on record.</span></div>' : ''}</div><div class="hint" style="margin-top:10px">Each AI worker runs only on your click and sends its prompt to the active connection. AI Auto-Pilot can switch connection when one fails.</div></div>
          <div class="section-title">How to read this map</div><div class="glass card"><p class="hint">The center is your workspace. Each worker links to the real objects it worked on: analyzed ideas, studio results, planned projects, stored notes, saved simulations, your conversation and the AI connections under Auto-Pilot. Colours show status: blue is ready, amber is cooling down, grey is off, teal is local only.</p></div>
        </div>
      </div>`;

    const insp = $('#activity-inspect', main);
    let graph = null;
    const startActivityGraph = () => {
      const el = $('#activity-graph', main);
      if (!el || graph || !window.AvelViz || !document.body.contains(main)) return;
      graph = window.AvelViz.mountGraph(el, {
        data: snap,
        ariaLabel: 'AI Activity Universe: 3D map of workers and their real objects',
        live: true,
        yaw: -0.32,
        pitch: 0.34,
        zoom: 1.24,
        onSelect: (n) => drawInsp(n),
        onOpen: (n) => openInsp(n),
      });
    };
    if (window.AvelViz) startActivityGraph();
    else loadViz().then(() => {
      if (document.body.contains(main)) startActivityGraph();
    });
    const openInsp = (node) => {
      if (!node) return;
      const refresh = () => {
        if (document.body.contains(main)) renderRoute();
      };
      if (node.kind === 'idea') ideaDetail(node.refId, refresh);
      else if (node.kind === 'note' && node.custom !== 'chat') noteReader(node.refId, refresh);
      else if (node.kind === 'project') go('projects');
      else if (node.kind === 'concept') go('simulator');
      else if (node.custom === 'chat') go('brain');
    };
    function drawInsp(node) {
      $$('.worker-row', main).forEach((r) => r.classList.toggle('active', !!node && node.id === 'w:' + r.dataset.worker));
      if (!insp) return;
      if (!node) {
        insp.innerHTML = `<span class="insp-kicker">AI system</span><div class="insp-title">${esc(s.workspace.name || 'Workspace')}</div><p class="insp-sub">Select a worker or an object on the map to see its real role, limits and history. Double-click an object to open it.</p><div class="insp-meta"><span class="chip blue">${defs.length} workers</span><span class="chip">${linkedCount} linked objects</span></div>`;
        return;
      }
      if (node.kind === 'worker') {
        const d = defs.find((x) => x.key === node.refId);
        if (!d) return;
        const evs = workerEvents(d);
        const st = workerStatus(d);
        const linked = snap.links.filter((l) => l.a === node.id).map((l) => snap.nodes.find((x) => x.id === l.b)).filter(Boolean);
        const limits =
          d.key === 'pilot'
            ? 'Tries your main connection first, then backup keys, then free AI while Auto is on. A failed connection goes on a short cooldown so the next call skips it.'
            : !d.ai
              ? 'Runs in this browser only. It makes no AI request and sends no data anywhere.'
              : 'Runs only when you press a button. It has no background loop, so it cannot act on its own. Free AI is shared and may wait about 45 s between replies.';
        insp.innerHTML = `<span class="insp-kicker">Worker</span><div class="insp-title">${esc(d.name)}</div><div class="insp-meta"><span class="chip ${st.key === 'ready' ? 'blue' : st.key === 'cool' ? 'amber' : st.key === 'local' ? 'cyan' : ''}">${esc(st.label)}</span><span class="chip">${evs.length} event${evs.length === 1 ? '' : 's'}</span></div><p class="insp-sub">${esc(d.role)}</p><div class="insp-sep"></div><span class="insp-kicker">Permissions & limits</span><p class="insp-sub" style="margin-top:6px">${esc(limits)}</p>${linked.length ? `<div class="insp-sep"></div><span class="insp-kicker">Current linked objects (${linked.length})</span><div class="insp-list">${linked.slice(0, 8).map((n) => `<button type="button" class="insp-link" data-act-node="${esc(n.id)}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text)">${esc(n.title)}</span><span>${esc(n.kind)}</span></button>`).join('')}</div>` : ''}${evs.length ? `<div class="insp-sep"></div><span class="insp-kicker">Recent history</span><div class="insp-activity">${evs.slice(0, 5).map((a) => `<div>${esc(a.summary)} <span style="color:var(--faint)">· ${esc(relTime(a.at))}</span></div>`).join('')}</div>` : ''}`;
        return;
      }
      let text = node.sub || '';
      let action = '';
      const kicker = node.kind === 'provider' ? 'AI connection' : node.kind === 'idea' ? 'Idea' : node.kind === 'project' ? 'Project' : node.kind === 'note' ? (node.custom === 'chat' ? 'Conversation' : 'Knowledge note') : node.kind === 'concept' ? 'Simulation' : 'Object';
      if (node.kind === 'idea') action = `<button type="button" class="btn btn-primary btn-sm" data-act-open="${esc(node.refId)}" data-open-kind="idea">Open idea</button>`;
      else if (node.kind === 'note' && node.custom !== 'chat') action = `<button type="button" class="btn btn-primary btn-sm" data-act-open="${esc(node.refId)}" data-open-kind="note">Open note</button>`;
      else if (node.kind === 'project') action = '<a class="btn btn-primary btn-sm" href="#/projects">Open project</a>';
      else if (node.kind === 'concept') action = '<a class="btn btn-primary btn-sm" href="#/simulator">Open simulator</a>';
      else if (node.custom === 'chat') action = '<a class="btn btn-primary btn-sm" href="#/brain">Open Central Brain</a>';
      else if (node.kind === 'provider') {
        const c = pool.find((x) => x.id === node.refId);
        if (c) text = `${node.sub || ''}. ${c.free ? 'Shared public service: about 1 reply per 45 s, 100 a day.' : 'Your own key, stored only in this browser.'}`;
        action = '<a class="btn btn-sm" href="#/settings">AI settings</a>';
      }
      const linkedWorkers = snap.links.filter((l) => l.b === node.id).map((l) => snap.nodes.find((x) => x.id === l.a)).filter(Boolean);
      insp.innerHTML = `<span class="insp-kicker">${esc(kicker)}</span><div class="insp-title">${esc(node.title || node.id)}</div><p class="insp-sub">${esc(text)}</p>${linkedWorkers.length ? `<div class="insp-sep"></div><span class="insp-kicker">Used by</span><div class="insp-list">${linkedWorkers.map((w) => `<button type="button" class="insp-link" data-act-node="${esc(w.id)}"><span style="color:var(--text)">${esc(w.title)}</span><span>worker</span></button>`).join('')}</div>` : ''}<div class="insp-actions">${action}</div>`;
    }
    $$('[data-act-zoom]', main).forEach((b) =>
      b.addEventListener('click', () => {
        if (!graph) return;
        if (b.dataset.actZoom === 'in') graph.zoomBy(1.18);
        else if (b.dataset.actZoom === 'out') graph.zoomBy(1 / 1.18);
        else graph.resetView();
      })
    );
    $$('[data-worker]', main).forEach((r) =>
      r.addEventListener('click', () => {
        const n = snap.nodes.find((x) => x.id === 'w:' + r.dataset.worker);
        if (!n) return;
        if (graph) graph.select(n.id);
        drawInsp(n);
      })
    );
    main.addEventListener('click', (e) => {
      const an = e.target.closest('[data-act-node]');
      if (an) {
        const n = snap.nodes.find((x) => x.id === an.dataset.actNode);
        if (n) {
          if (graph) graph.select(n.id);
          drawInsp(n);
        }
        return;
      }
      const ao = e.target.closest('[data-act-open]');
      if (ao) {
        const n = snap.nodes.find((x) => x.id === (ao.dataset.openKind === 'idea' ? 'idea:' : 'note:') + ao.dataset.actOpen);
        if (n) openInsp(n);
      }
    });
    drawInsp(null);
  }

  function viewAnalytics(main) {
    const s = state;
    const analyzed = s.ideas.filter((i) => i.analysis);
    const avgScore = analyzed.length
      ? Math.round((analyzed.reduce((sum, i) => sum + Number(i.analysis.overall_score || 0), 0) / analyzed.length) * 10) / 10
      : null;
    const tasksTotal = s.tasks.length;
    const tasksDone = s.tasks.filter((t) => t.done).length;
    const taskPct = tasksTotal ? Math.round((tasksDone / tasksTotal) * 100) : 0;
    const tokens = s.usage.input_tokens + s.usage.output_tokens;
    const statusCounts = IDEA_STATUSES.map(([k, label]) => ({ label, n: s.ideas.filter((i) => (i.status || 'seed') === k).length })).filter((x) => x.n > 0);
    const statusMax = Math.max(1, ...statusCounts.map((c) => c.n));
    const scored = analyzed.slice().sort((a, b) => Number(b.analysis.overall_score) - Number(a.analysis.overall_score)).slice(0, 8);
    const days = [];
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    for (let i = 13; i >= 0; i--) {
      const d = new Date(start.getTime() - i * 86400000);
      const next = new Date(d.getTime() + 86400000);
      const count = s.activity.filter((a) => {
        const t = new Date(a.at).getTime();
        return t >= d.getTime() && t < next.getTime();
      }).length;
      days.push({ label: String(d.getDate()), count, iso: d.toISOString().slice(0, 10) });
    }
    const dayMax = Math.max(1, ...days.map((d) => d.count));
    const groups = {};
    for (const a of s.activity) {
      const g = String(a.action || 'other').split('.')[0];
      groups[g] = (groups[g] || 0) + 1;
    }
    const groupList = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const groupMax = Math.max(1, ...groupList.map((x) => x[1]));
    const donut = tasksTotal ? `conic-gradient(#7be2ff 0 ${taskPct}%, rgba(140, 178, 232, 0.14) ${taskPct}% 100%)` : 'rgba(140, 178, 232, 0.14)';
    main.innerHTML = `<div class="page-head"><div><h1>Analytics</h1><p>Real numbers from your local workspace. No estimates and no fake data.</p></div></div>
      <div class="kpi-row">
        ${statTile('Ideas', s.ideas.length, `${analyzed.length} analyzed`)}
        ${statTile('Average idea score', avgScore == null ? '—' : avgScore + '/10', analyzed.length ? `from ${analyzed.length} AI analyses` : 'run an AI analysis first')}
        ${statTile('Tasks completed', tasksTotal ? taskPct + '%' : '—', tasksTotal ? `${tasksDone} of ${tasksTotal} tasks` : 'no tasks yet')}
        ${statTile('AI tokens', num(tokens), `${s.usage.requests} request${s.usage.requests === 1 ? '' : 's'} · ${storageKb()} KB stored`)}
      </div>
      <div class="chart-grid">
        ${(() => {
          const avg = averageDims();
          const bc = basisCounts();
          const totalB = bc.evidence + bc.assumption + bc.estimate;
          if (!avg.length) return `<div class="glass chart-card span-2"><h3>Average analysis profile</h3><div class="empty" style="padding:18px">No AI analyses yet. Analyze ideas to see the average across the 9 dimensions and how each score is based.</div></div>`;
          return `<div class="glass chart-card span-2"><h3>Average analysis profile</h3><div class="hint" style="margin-bottom:14px">Mean of each dimension score across ${analyzed.length} AI-analyzed idea${analyzed.length === 1 ? '' : 's'}. The model rates each dimension 0–10. Read the assessment text in each idea for direction.</div><div class="analytics-radar-row"><div class="analysis-radar">${radarSvg(avg, 'Average dimension radar')}</div><div><div class="mini-bars">${[['evidence', 'Stated in the idea'], ['assumption', 'Untested belief'], ['estimate', 'From the model']].map(([k, label]) => `<div class="mini-bar-row"><span class="bl"><span class="basis ${k}" style="margin-right:0">${k}</span></span><span class="bt"><i style="width:${totalB ? Math.round((bc[k] / totalB) * 100) : 0}%;${k === 'evidence' ? 'background:linear-gradient(90deg,rgba(79,224,171,.55),#9fe9c9)' : k === 'assumption' ? 'background:linear-gradient(90deg,rgba(255,192,107,.55),#ffe3bd)' : ''}"></i></span><span class="bv">${bc[k]}</span></div>`).join('')}</div><p class="hint" style="margin-top:12px">How the ${totalB} dimension scores are based: <b>evidence</b> = stated in the idea, <b>assumption</b> = untested belief, <b>estimate</b> = model estimate.</p></div></div></div>`;
        })()}
        <div class="glass chart-card"><h3>Idea pipeline</h3>${
          statusCounts.length
            ? statusCounts.map((c) => `<div class="bar-row"><span class="bl">${esc(c.label)}</span><span class="bt"><i style="width:${Math.round((c.n / statusMax) * 100)}%"></i></span><span class="bv">${c.n}</span></div>`).join('')
            : '<div class="empty" style="padding:18px">Add ideas to see the pipeline.</div>'
        }</div>
        <div class="glass chart-card"><h3>Idea scores from AI analysis</h3>${
          scored.length
            ? scored
                .map(
                  (i) =>
                    `<div class="bar-row"><span class="bl" title="${esc(i.name)}">${esc(i.name)}</span><span class="bt"><i style="width:${clamp(Number(i.analysis.overall_score) * 10, 0, 100)}%"></i></span><span class="bv">${esc(String(i.analysis.overall_score))}/10</span></div>`
                )
                .join('')
            : '<div class="empty" style="padding:18px">No analyzed ideas yet. Open an idea and run “Analyze with AI”.</div>'
        }</div>
        <div class="glass chart-card"><h3>Task progress</h3>${
          tasksTotal
            ? `<div class="donut-wrap"><div class="donut" style="background:${donut}"><div class="dv">${taskPct}%<small>done</small></div></div><div class="donut-legend"><span><i style="background:#7be2ff"></i>${tasksDone} completed</span><span><i style="background:rgba(140,178,232,0.22)"></i>${tasksTotal - tasksDone} open</span>${s.projects
                .slice(0, 5)
                .map((p) => {
                  const t = s.tasks.filter((x) => x.projectId === p.id);
                  const d = t.filter((x) => x.done).length;
                  return `<span><i style="background:transparent"></i>${esc(p.name)}: ${d}/${t.length}</span>`;
                })
                .join('')}</div></div>`
            : '<div class="empty" style="padding:18px">Add a project and tasks to track progress.</div>'
        }</div>
        <div class="glass chart-card"><h3>Activity, last 14 days</h3>${
          s.activity.length
            ? `<div class="col-chart">${days
                .map(
                  (d) =>
                    `<div class="col" title="${esc(d.iso)}: ${d.count} event${d.count === 1 ? '' : 's'}"><div class="bar-track"><i style="height:${d.count ? Math.max(6, Math.round((d.count / dayMax) * 100)) : 0}%"></i></div><span class="cl">${esc(d.label)}</span></div>`
                )
                .join('')}</div><div class="hint" style="margin-top:8px">Each bar is the number of saved actions on that day. Today is on the right.</div>`
            : '<div class="empty" style="padding:18px">Activity appears here when you work in the workspace.</div>'
        }</div>
        <div class="glass chart-card" style="grid-column:1/-1"><h3>Where your activity comes from</h3>${
          groupList.length
            ? `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr))">${groupList
                .map(([g, n]) => `<div class="bar-row" style="margin-bottom:4px"><span class="bl" style="text-transform:capitalize">${esc(g)}</span><span class="bt"><i style="width:${Math.round((n / groupMax) * 100)}%"></i></span><span class="bv">${n}</span></div>`)
                .join('')}</div>`
            : '<div class="empty" style="padding:18px">No activity recorded yet.</div>'
        }</div>
      </div>`;
  }

  /* ───────────────────────────── simulator ───────────────────────────── */

  const SIM_DEFAULTS = { price: 49, startCustomers: 0, newPerMonth: 10, growth: 5, churn: 3, unitCost: 12, fixedCosts: 1500, startCash: 10000, months: 12 };
  const SIM_ADJ = {
    base: { volume: 1, growth: 1, price: 1, cost: 1, churn: 1 },
    best: { volume: 1.25, growth: 1.5, price: 1.1, cost: 0.95, churn: 0.8 },
    worst: { volume: 0.75, growth: 0.5, price: 0.9, cost: 1.1, churn: 1.3 },
  };
  let simInputs = { ...SIM_DEFAULTS, ideaId: '' };
  let simResult = null;

  function simulateScenario(inp, adj) {
    const months = Math.max(1, Math.min(60, Math.round(inp.months || 12)));
    const price = inp.price * adj.price;
    let customers = inp.startCustomers;
    let cash = inp.startCash;
    let totalRevenue = 0;
    let totalProfit = 0;
    const rows = [];
    for (let m = 1; m <= months; m++) {
      const acquired = inp.newPerMonth * adj.volume * Math.pow(1 + (inp.growth / 100) * adj.growth, m - 1);
      const churned = customers * (inp.churn / 100) * adj.churn;
      customers = Math.max(0, customers + acquired - churned);
      const revenue = customers * price;
      const costs = customers * inp.unitCost * adj.cost + inp.fixedCosts;
      const profit = revenue - costs;
      cash += profit;
      totalRevenue += revenue;
      totalProfit += profit;
      rows.push({ month: m, customers: Math.round(customers), revenue, costs, profit, cash });
    }
    return { rows, totals: { customers: Math.round(customers), revenue: totalRevenue, profit: totalProfit, cash } };
  }
  function runSimulation(inputs) {
    return {
      base: simulateScenario(inputs, SIM_ADJ.base),
      best: simulateScenario(inputs, SIM_ADJ.best),
      worst: simulateScenario(inputs, SIM_ADJ.worst),
    };
  }
  function readSimInputs(form) {
    const fd = new FormData(form);
    const out = {};
    for (const k of Object.keys(SIM_DEFAULTS)) {
      const v = Number(fd.get(k));
      out[k] = Number.isFinite(v) ? v : SIM_DEFAULTS[k];
    }
    out.months = Math.max(1, Math.min(60, Math.round(out.months)));
    out.ideaId = String(fd.get('ideaId') || '');
    return out;
  }
  function simChart(result) {
    const series = [
      ['base', '#dfe7f2', 'Base'],
      ['best', '#3ddc97', 'Best'],
      ['worst', '#ff6b7a', 'Worst'],
    ];
    const all = series.flatMap(([k]) => result[k].rows.map((r) => r.cash));
    let min = Math.min(0, ...all);
    let max = Math.max(0, ...all);
    if (min === max) max = min + 1;
    const W = 640;
    const H = 230;
    const padL = 8;
    const padR = 8;
    const padT = 14;
    const padB = 24;
    const x = (i, n) => padL + (n <= 1 ? 0 : (i / (n - 1)) * (W - padL - padR));
    const y = (v) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
    const zeroY = y(0);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cash balance by month">`;
    svg += `<line x1="${padL}" x2="${W - padR}" y1="${zeroY}" y2="${zeroY}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="4 4"/>`;
    for (const [k, color] of series) {
      const rows = result[k].rows;
      const pts = rows.map((r, i) => `${x(i, rows.length).toFixed(1)},${y(r.cash).toFixed(1)}`).join(' ');
      svg += `<polyline fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="${pts}"/>`;
    }
    svg += `<text x="${padL}" y="${H - 6}" fill="#74797c" font-size="11">Month 1</text><text x="${W - padR}" y="${H - 6}" text-anchor="end" fill="#74797c" font-size="11">Month ${result.base.rows.length}</text></svg>`;
    return svg + `<div class="legend">${series.map(([, c, l]) => `<span><i style="background:${c}"></i>${l} scenario</span>`).join('')}</div>`;
  }
  function simField(label, key, opts = {}) {
    return `<label class="field" style="${opts.full ? 'grid-column:1/-1' : ''}"><span class="lbl">${esc(label)}</span><input class="input" type="number" name="${key}" value="${esc(String(simInputs[key]))}" ${opts.min != null ? `min="${opts.min}"` : ''} ${opts.max != null ? `max="${opts.max}"` : ''} step="${opts.step || 'any'}" required></label>`;
  }
  function simInsights(result, inputs) {
    const rows = result.base.rows;
    const be = rows.find((r) => r.profit > 0);
    const bestBe = result.best.rows.find((r) => r.profit > 0);
    const worstBe = result.worst.rows.find((r) => r.profit > 0);
    const low = rows.reduce((m, r) => (r.cash < m.cash ? r : m), rows[0]);
    const rev = result.base.totals.revenue;
    const margin = rev > 0 ? Math.round((result.base.totals.profit / rev) * 1000) / 10 : null;
    const beText = be ? `Month ${be.month}` : `Not in ${rows.length} months`;
    const beSub = be ? `Best: ${bestBe ? 'month ' + bestBe.month : 'not reached'} · Worst: ${worstBe ? 'month ' + worstBe.month : 'not reached'}` : 'The base case never makes a monthly profit in this period.';
    return `<div class="sim-insights">
      <div class="glass sim-insight"><div class="k">Break-even (base)</div><div class="v">${esc(beText)}</div><div class="d">${esc(beSub)}</div></div>
      <div class="glass sim-insight"><div class="k">Lowest cash (base)</div><div class="v">${esc(money(low.cash))}</div><div class="d">in month ${low.month} · start ${esc(money(inputs.startCash))}</div></div>
      <div class="glass sim-insight"><div class="k">Profit margin (base)</div><div class="v">${margin == null ? '—' : esc(margin + '%')}</div><div class="d">${margin == null ? 'no revenue in this period' : `${esc(money(result.base.totals.profit))} profit on ${esc(money(rev))} revenue`}</div></div>
    </div>`;
  }
  function simCsv(inputs, result) {
    const csvCell = (v) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = ['scenario,month,customers,revenue,costs,profit,cash'];
    for (const key of ['base', 'best', 'worst']) {
      for (const r of result[key].rows) lines.push([key, r.month, r.customers, r.revenue.toFixed(2), r.costs.toFixed(2), r.profit.toFixed(2), r.cash.toFixed(2)].join(','));
    }
    lines.push('input,value');
    for (const k of Object.keys(SIM_DEFAULTS)) lines.push('input_' + k + ',' + csvCell(inputs[k]));
    return lines.join('\n');
  }
  function viewSimulator(main) {
    main.innerHTML = `<div class="page-head"><div><h1>Simulator</h1><p>A deterministic model for a subscription business with base, best and worst scenarios. No AI involved.</p></div></div>
      <div class="grid sim-grid">
        <form class="glass sim-form" id="sim-form">
          <div class="row">${simField('Monthly price', 'price', { min: 0 })}${simField('Starting customers', 'startCustomers', { min: 0 })}</div>
          <div class="row">${simField('New customers / month', 'newPerMonth', { min: 0 })}${simField('Monthly growth %', 'growth', { min: -100, max: 200 })}</div>
          <div class="row">${simField('Monthly churn %', 'churn', { min: 0, max: 100 })}${simField('Cost to serve / customer', 'unitCost', { min: 0 })}</div>
          <div class="row">${simField('Fixed costs / month', 'fixedCosts', { min: 0 })}${simField('Starting cash', 'startCash')}</div>
          ${simField('Months (1–60)', 'months', { min: 1, max: 60, step: '1', full: true })}
          <label class="field"><span class="lbl">Link to an idea (optional)</span><select class="input" name="ideaId" id="sim-idea"><option value="">No linked idea</option>${state.ideas.map((i) => `<option value="${esc(i.id)}" ${simInputs.ideaId === i.id ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
          <div class="actions"><button class="btn btn-primary" type="submit">Run simulation</button><button class="btn" type="button" id="sim-save" disabled>Save</button></div>
          <p class="hint" style="margin-top:10px">Best: volume +25%, growth +50%, price +10%, cost −5%, churn −20%. Worst: volume −25%, growth −50%, price −10%, cost +10%, churn +30%.</p>
        </form>
        <div id="sim-out"></div>
      </div>
      <div class="section-title" style="margin-top:24px">Saved simulations</div>
      <div id="sim-saved"></div>`;
    const form = $('#sim-form', main);
    const out = $('#sim-out', main);
    const savedWrap = $('#sim-saved', main);
    const saveBtn = $('#sim-save', main);
    const renderOut = () => {
      if (!simResult) {
        out.innerHTML = `<div class="glass card"><div class="empty" style="border:0;padding:20px"><strong>No results yet.</strong>Set your numbers and click “Run simulation”.</div></div>`;
        saveBtn.disabled = true;
        return;
      }
      const r = simResult;
      const tile = (cls, name, res) =>
        `<div class="glass scenario ${cls}"><div class="name">${name}</div><div class="big">${esc(money(res.totals.profit))}</div><div class="sub">Total profit · ${esc(money(res.totals.cash))} ending cash · ${esc(num(res.totals.customers))} customers</div></div>`;
      const linked = simInputs.ideaId ? state.ideas.find((i) => i.id === simInputs.ideaId) : null;
      out.innerHTML = `<div class="grid scenarios">${tile('base', 'Base', r.base)}${tile('best', 'Best', r.best)}${tile('worst', 'Worst', r.worst)}</div>
        ${simInsights(r, simInputs)}
        <div class="glass chart-box">${simChart(r)}</div>
        <div class="sim-actions" style="margin:0 0 12px"><button class="btn" type="button" id="sim-csv">${svgIcon('download', 14)} Export CSV</button>${linked ? `<span class="chip violet">${svgIcon('link', 12)} ${esc(linked.name)}</span>` : ''}</div>
        <div class="glass card"><div class="section-title" style="margin:0 0 8px">Base scenario by month</div><div style="overflow-x:auto"><table class="data"><thead><tr><th>Month</th><th>Customers</th><th>Revenue</th><th>Costs</th><th>Profit</th><th>Cash</th></tr></thead><tbody>${r.base.rows.map((row) => `<tr><td>${row.month}</td><td>${esc(num(row.customers))}</td><td>${esc(money(row.revenue))}</td><td>${esc(money(row.costs))}</td><td>${esc(money(row.profit))}</td><td>${esc(money(row.cash))}</td></tr>`).join('')}</tbody></table></div></div>`;
      saveBtn.disabled = false;
      const csvBtn = $('#sim-csv', out);
      if (csvBtn)
        csvBtn.addEventListener('click', () => {
          if (!simResult) return;
          downloadBlob(`avel-brain-simulation-${new Date().toISOString().slice(0, 10)}.csv`, simCsv(simInputs, simResult), 'text/csv');
          toast('CSV file downloaded');
        });
    };
    const drawSaved = () => {
      if (!state.simulations.length) {
        savedWrap.innerHTML = `<div class="empty">No saved simulations yet. Run one and click “Save”.</div>`;
        return;
      }
      savedWrap.innerHTML = state.simulations
        .map((s) => {
          const linked = s.ideaId ? state.ideas.find((i) => i.id === s.ideaId) : null;
          return `<div class="glass card" style="margin-bottom:10px;display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;padding:14px 16px"><div><strong style="font-family:var(--display)">${esc(s.name)}</strong><div class="hint">${esc(fmtDate(s.at))} · Base profit ${esc(money(s.results?.base?.totals?.profit ?? 0))} · Ending cash ${esc(money(s.results?.base?.totals?.cash ?? 0))}</div></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${linked ? `<span class="chip violet">${svgIcon('link', 12)} ${esc(linked.name)}</span>` : ''}<button class="btn btn-sm" data-load-sim="${esc(s.id)}">Load</button><button class="btn btn-sm btn-danger" data-del-sim="${esc(s.id)}" aria-label="Delete simulation">${svgIcon('trash', 13)}</button></div></div>`;
        })
        .join('');
    };
    const applyInputsToForm = () => {
      for (const k of Object.keys(SIM_DEFAULTS)) {
        const el = form.elements.namedItem(k);
        if (el) el.value = simInputs[k];
      }
      const ideaSel = form.elements.namedItem('ideaId');
      if (ideaSel) ideaSel.value = simInputs.ideaId || '';
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      simInputs = readSimInputs(form);
      simResult = runSimulation(simInputs);
      saveBtn.disabled = false;
      renderOut();
    });
    saveBtn.addEventListener('click', () => {
      if (!simResult) return;
      promptModal('Save simulation', 'Name', 'e.g. Base plan 2027', `Simulation ${state.simulations.length + 1}`, (name) => {
        const snap = JSON.stringify(state);
        const newSim = { id: uid(), name, inputs: { ...simInputs }, ideaId: simInputs.ideaId || '', results: simResult, at: now() };
        state.simulations.unshift(newSim);
        logActivity('simulation.saved', `Simulation saved: ${name}`, newSim.id);
        if (!save(snap)) {
          closeModal();
          drawSaved();
          return;
        }
        closeModal();
        toast('Simulation saved');
        drawSaved();
      });
    });
    savedWrap.addEventListener('click', (e) => {
      const load = e.target.closest('[data-load-sim]');
      if (load) {
        const s = state.simulations.find((x) => x.id === load.dataset.loadSim);
        if (!s) return;
        simInputs = { ...SIM_DEFAULTS, ...s.inputs, ideaId: s.ideaId || '' };
        simResult = s.results || runSimulation(simInputs);
        applyInputsToForm();
        renderOut();
        toast('Simulation loaded');
        return;
      }
      const del = e.target.closest('[data-del-sim]');
      if (del) {
        const s = state.simulations.find((x) => x.id === del.dataset.delSim);
        if (!s) return;
        confirmModal('Delete this simulation?', `“${s.name}” will be removed from this browser.`, () => {
          const snap = JSON.stringify(state);
          state.simulations = state.simulations.filter((x) => x.id !== s.id);
          logActivity('simulation.deleted', `Simulation deleted: ${s.name}`, s.id);
          if (!save(snap)) {
            closeModal();
            drawSaved();
            return;
          }
          closeModal();
          drawSaved();
        });
      }
    });
    renderOut();
    drawSaved();
  }

  /* ───────────────────────────── business ───────────────────────────── */

  function financeForm(kind, id, done) {
    const existing = id ? state.finance.find((t) => t.id === id) : null;
    if (id && !existing) {
      toast('This entry no longer exists.');
      return;
    }
    const k = existing ? existing.kind : kind === 'expense' ? 'expense' : 'revenue';
    const projects = state.projects.map((p) => `<option value="${esc(p.id)}" ${existing && existing.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    const cats = k === 'expense' ? ['Software', 'Contractors', 'Marketing', 'Hosting', 'Office', 'Travel'] : ['Client work', 'Subscriptions', 'Consulting', 'Product sales', 'Retainer'];
    openModal(
      `<div class="modal-head"><h3>${existing ? 'Edit' : 'Add'} ${k === 'revenue' ? 'revenue' : 'expense'}</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <form id="finance-form">
        <div class="form-row">
          <label class="field"><span class="lbl">Type</span><select class="input" name="kind">${FINANCE_KINDS.map(([val, label]) => `<option value="${val}" ${k === val ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
          <label class="field"><span class="lbl">Amount (${esc(state.workspace.currency)}) *</span><input class="input" name="amount" type="number" required min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" value="${existing ? esc(String(existing.amount)) : ''}"></label>
        </div>
        <label class="field"><span class="lbl">Label *</span><input class="input" name="label" required maxlength="120" value="${existing ? esc(existing.label) : ''}" placeholder="${k === 'expense' ? 'e.g. Cloud hosting for client app' : 'e.g. Onboarding pilot invoice'}"></label>
        <div class="form-row">
          <label class="field"><span class="lbl">Category</span><input class="input" name="category" maxlength="60" list="fin-cats" value="${existing ? esc(existing.category) : ''}" placeholder="Pick or type"><datalist id="fin-cats">${cats.map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist></label>
          <label class="field"><span class="lbl">Date *</span><input class="input" name="date" type="date" required value="${existing ? esc(existing.date) : ymd(new Date())}"></label>
        </div>
        <div class="form-row">
          <label class="field"><span class="lbl">Linked project (optional)</span><select class="input" name="projectId"><option value="">None</option>${projects}</select></label>
          <label class="field"><span class="lbl">Note (optional)</span><input class="input" name="note" maxlength="400" value="${existing ? esc(existing.note) : ''}" placeholder="Invoice number, source or context"></label>
        </div>
        <div class="hint" style="margin-bottom:10px">Enter real amounts yourself in ${esc(state.workspace.currency)}. Nothing is fetched from a bank or estimated.</div>
        <div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${existing ? 'Save changes' : 'Add entry'}</button></div>
      </form>`
    );
    const form = $('#finance-form', $('#modal-root'));
    if (!form) return;
    form.querySelector('input[name="amount"]').focus();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const label = String(fd.get('label') || '').trim();
      if (!label) return;
      const rawAmount = Number(String(fd.get('amount') || '').replace(',', '.'));
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        toast('Enter an amount above 0.');
        return;
      }
      if (rawAmount > 1e12) {
        toast('Enter an amount of 1 trillion or less.');
        return;
      }
      const amount = Math.round(rawAmount * 100) / 100;
      const kindVal = fd.get('kind') === 'expense' ? 'expense' : 'revenue';
      const data = {
        kind: kindVal,
        label,
        amount,
        category: String(fd.get('category') || '').trim().slice(0, 60),
        date: cleanDay(fd.get('date')),
        projectId: String(fd.get('projectId') || ''),
        note: String(fd.get('note') || '').trim().slice(0, 400),
      };
      if (data.projectId && !state.projects.some((p) => p.id === data.projectId)) data.projectId = '';
      const cur = existing ? state.finance.find((t) => t.id === id) : null;
      if (existing && !cur) {
        toast('This entry no longer exists.');
        return;
      }
      const snap = JSON.stringify(state);
      if (cur) {
        Object.assign(cur, data, { updatedAt: now() });
        logActivity('finance.updated', `${kindVal === 'expense' ? 'Expense' : 'Revenue'} updated: ${label} (${money2(amount)})`, cur.projectId);
      } else {
        const created = { id: uid(), ...data, createdAt: now(), updatedAt: now() };
        state.finance.unshift(created);
        logActivity('finance.added', `${kindVal === 'expense' ? 'Expense' : 'Revenue'} added: ${label} (${money2(amount)})`, created.projectId);
      }
      if (!save(snap)) return;
      closeModal();
      toast(existing ? 'Entry saved' : 'Entry added');
      done();
    });
  }

  function decisionForm(id, done, presetStatus) {
    const existing = id ? state.decisions.find((d) => d.id === id) : null;
    if (id && !existing) {
      toast('This decision no longer exists.');
      return;
    }
    const presetOk = DECISION_STATUSES.some(([k]) => k === presetStatus) ? presetStatus : '';
    const curStatus = existing ? presetOk || existing.status : presetOk || 'open';
    const projects = state.projects.map((p) => `<option value="${esc(p.id)}" ${existing && existing.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    const ideas = state.ideas.map((i) => `<option value="${esc(i.id)}" ${existing && existing.ideaId === i.id ? 'selected' : ''}>${esc(i.name)}</option>`).join('');
    openModal(
      `<div class="modal-head"><h3>${existing ? 'Edit decision' : 'Log decision'}</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <form id="decision-form">
        <label class="field"><span class="lbl">Decision title *</span><input class="input" name="title" required maxlength="160" value="${existing ? esc(existing.title) : ''}" placeholder="e.g. Focus the pilot on onboarding"></label>
        <div class="form-row">
          <label class="field"><span class="lbl">Status</span><select class="input" name="status">${DECISION_STATUSES.map(([k, label]) => `<option value="${k}" ${curStatus === k ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
          <label class="field"><span class="lbl">Date *</span><input class="input" name="date" type="date" required value="${existing ? esc(existing.date) : ymd(new Date())}"></label>
        </div>
        <label class="field"><span class="lbl">Context</span><textarea class="input" name="context" maxlength="2000" placeholder="What is the situation? Which options did you weigh?">${existing ? esc(existing.context) : ''}</textarea></label>
        <label class="field"><span class="lbl">Decision or reason</span><textarea class="input" name="choice" maxlength="2000" placeholder="What did you decide? For a rejected option, write why.">${existing ? esc(existing.choice) : ''}</textarea></label>
        <div class="form-row">
          <label class="field"><span class="lbl">Linked project (optional)</span><select class="input" name="projectId"><option value="">None</option>${projects}</select></label>
          <label class="field"><span class="lbl">Linked idea (optional)</span><select class="input" name="ideaId"><option value="">None</option>${ideas}</select></label>
        </div>
        <div class="hint" style="margin-bottom:10px">Open decisions can wait. Decided and rejected decisions need a written choice or reason. A reopened decision keeps its earlier text as the previous choice.</div>
        <div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">${existing ? 'Save changes' : 'Log decision'}</button></div>
      </form>`
    );
    const form = $('#decision-form', $('#modal-root'));
    if (!form) return;
    form.querySelector('input[name="title"]').focus();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const title = String(fd.get('title') || '').trim();
      if (!title) return;
      const status = DECISION_STATUSES.some(([k]) => k === fd.get('status')) ? fd.get('status') : 'open';
      const choice = String(fd.get('choice') || '').trim().slice(0, 2000);
      if (status !== 'open' && !choice) {
        const ta = form.querySelector('textarea[name="choice"]');
        toast('Write the decision or reason, or keep the status as Open.');
        if (ta) ta.focus();
        return;
      }
      const data = {
        title,
        status,
        context: String(fd.get('context') || '').trim().slice(0, 2000),
        choice,
        date: cleanDay(fd.get('date')),
        projectId: String(fd.get('projectId') || ''),
        ideaId: String(fd.get('ideaId') || ''),
      };
      if (data.projectId && !state.projects.some((p) => p.id === data.projectId)) data.projectId = '';
      if (data.ideaId && !state.ideas.some((i) => i.id === data.ideaId)) data.ideaId = '';
      const cur = existing ? state.decisions.find((d) => d.id === id) : null;
      if (existing && !cur) {
        toast('This decision no longer exists.');
        return;
      }
      const snap = JSON.stringify(state);
      if (cur) {
        Object.assign(cur, data, { updatedAt: now() });
        logActivity('decision.updated', `Decision updated: ${title} (${decisionStatusLabel(status)})`, cur.ideaId || cur.projectId);
      } else {
        const created = { id: uid(), ...data, createdAt: now(), updatedAt: now() };
        state.decisions.unshift(created);
        logActivity('decision.created', `Decision logged (${decisionStatusLabel(status)}): ${title}`, created.ideaId || created.projectId);
      }
      if (!save(snap)) return;
      closeModal();
      toast(existing ? 'Decision saved' : 'Decision logged');
      done();
    });
  }

  function viewBusiness(main) {
    let finFilter = 'all';
    let decFilter = 'all';
    const cur = state.workspace.currency || 'USD';
    main.innerHTML = `<header class="page-head biz-head"><div><span class="eyebrow">Business · Local ledger</span><h1>Revenue, expenses & decisions</h1><p>Real numbers and choices you enter yourself. They stay in this browser and feed the Command Center, the Brain and the daily briefing. Amounts use ${esc(cur)}. Change the currency in Settings.</p></div><div class="page-actions"><button class="btn btn-primary" type="button" id="biz-add-revenue">${svgIcon('plus', 15)} Add revenue</button><button class="btn" type="button" id="biz-add-expense">${svgIcon('plus', 15)} Add expense</button><button class="btn" type="button" id="biz-add-decision">${svgIcon('target', 15)} Log decision</button></div></header><div id="biz-body"></div>`;
    const body = $('#biz-body', main);
    const draw = () => {
      const fs = financeSummary();
      const ds = decisionSummary();
      const byDate = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      const ledger = state.finance.slice().sort(byDate).filter((t) => finFilter === 'all' || t.kind === finFilter);
      const decSorted = (list) => list.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      const decList = decFilter === 'all' ? ds.recent : decSorted(state.decisions.filter((d) => d.status === decFilter));
      const projName = (pid) => (state.projects.find((p) => p.id === pid) || {}).name || '';
      const ideaName = (iid) => (state.ideas.find((i) => i.id === iid) || {}).name || '';
      const catBlock = (title, rows, total, cls) => `<div class="biz-cat-col"><span class="insp-kicker">${esc(title)}</span>${rows.length ? `<div class="biz-cats">${rows.map((c) => `<div class="biz-cat"><div class="biz-cat-top"><span>${esc(c.name)}</span><b>${esc(money(c.total))}</b></div><div class="biz-cat-bar"><i class="${cls}" style="width:${total > 0 ? Math.max(3, Math.round((c.total / total) * 100)) : 0}%"></i></div></div>`).join('')}</div>` : `<div class="hint" style="margin-top:7px">No ${cls === 'rev' ? 'revenue' : 'expense'} categories yet.</div>`}</div>`;
      body.innerHTML = `
        <section class="kpi-strip" aria-label="Money summary">
          <div class="glass metric"><div class="metric-orb rev" aria-hidden="true">${svgIcon('chart', 18)}</div><div class="metric-body"><div class="k">Revenue</div><div class="v">${esc(money(fs.revenue))}</div><div class="s">${esc(money(fs.mRevenue))} this month</div></div></div>
          <div class="glass metric"><div class="metric-orb exp" aria-hidden="true">${svgIcon('wallet', 18)}</div><div class="metric-body"><div class="k">Expenses</div><div class="v">${esc(money(fs.expenses))}</div><div class="s">${esc(money(fs.mExpenses))} this month</div></div></div>
          <div class="glass metric"><div class="metric-orb profit ${fs.profit < 0 ? 'neg' : ''}" aria-hidden="true">${svgIcon('pulse', 18)}</div><div class="metric-body"><div class="k">Net profit</div><div class="v">${esc(money(fs.profit))}</div><div class="s">${fs.margin != null ? `${fs.margin.toFixed(0)}% margin` : 'No revenue yet'} · all time</div></div></div>
          <div class="glass metric"><div class="metric-orb dec" aria-hidden="true">${svgIcon('target', 18)}</div><div class="metric-body"><div class="k">Open decisions</div><div class="v">${ds.open.length}</div><div class="s">${ds.total ? `${ds.total} logged · ${ds.decided.length} decided` : 'None logged yet'}</div></div></div>
        </section>
        <div class="biz-overview">
          <section class="glass card">
            <div class="card-head"><div><h3>Cash flow by month</h3><div class="hint">Last 6 months from your own entries.</div></div></div>
            ${fs.count ? bizChartHtml(fs) : `<div class="empty"><strong>No money entries yet.</strong>Add real revenue and expenses to see your performance. Nothing is estimated.</div>`}
          </section>
          <section class="glass card">
            <div class="card-head"><div><h3>Money mix</h3><div class="hint">All-time totals by category.</div></div></div>
            <div class="biz-mix">${catBlock('Revenue sources', fs.revCats, fs.revenue, 'rev')}${catBlock('Expense categories', fs.expCats, fs.expenses, 'exp')}</div>
          </section>
        </div>
        <div class="section-title"><span>Ledger</span><span class="hint">${state.finance.length} entr${state.finance.length === 1 ? 'y' : 'ies'} · ${esc(cur)}</span></div>
        <div class="glass card biz-ledger-card">
          <div class="biz-filters" role="group" aria-label="Filter ledger">${[['all', 'All'], ['revenue', 'Revenue'], ['expense', 'Expenses']].map(([k, label]) => `<button type="button" class="btn btn-sm ${finFilter === k ? 'btn-primary' : ''}" data-fin-filter="${k}" aria-pressed="${finFilter === k}">${label}</button>`).join('')}<span class="hint" style="margin-left:auto">Newest first</span></div>
          ${ledger.length ? `<div class="biz-rows">${ledger.map((t) => { const pn = projName(t.projectId); return `<div class="biz-row"><span class="biz-kind ${t.kind}">${t.kind === 'revenue' ? 'Revenue' : 'Expense'}</span><div class="biz-row-main"><div class="biz-row-title">${esc(t.label)}${t.category ? `<span class="chip">${esc(t.category)}</span>` : ''}</div><div class="biz-row-sub">${esc(t.date)}${pn ? ` · ${esc(pn)}` : ''}${t.note ? ` · ${esc(t.note)}` : ''}</div></div><span class="biz-row-amt ${t.kind}">${t.kind === 'revenue' ? '+' : '−'}${esc(money2(t.amount))}</span><div class="biz-row-actions"><button type="button" class="btn btn-sm btn-ghost" data-edit-finance="${esc(t.id)}">Edit</button><button type="button" class="btn btn-sm btn-ghost btn-icon" data-del-finance="${esc(t.id)}" aria-label="Delete ${esc(t.label)}">${svgIcon('trash', 13)}</button></div></div>`; }).join('')}</div>` : `<div class="empty"><strong>${state.finance.length ? 'No entries match this filter.' : 'No money entries yet.'}</strong>${state.finance.length ? 'Choose another filter.' : 'Add revenue or an expense to start the ledger.'}</div>`}
        </div>
        <div class="section-title"><span>Decision log</span><span class="hint">${ds.total} logged · ${ds.open.length} open</span></div>
        <div class="glass card">
          <div class="biz-filters" role="group" aria-label="Filter decisions">${[['all', 'All'], ['open', 'Open'], ['decided', 'Decided'], ['rejected', 'Rejected']].map(([k, label]) => `<button type="button" class="btn btn-sm ${decFilter === k ? 'btn-primary' : ''}" data-dec-filter="${k}" aria-pressed="${decFilter === k}">${label}${k === 'open' ? ` (${ds.open.length})` : ''}</button>`).join('')}</div>
          ${decList.length ? `<div class="biz-dec-list">${decList.map((d) => {
            const pn = projName(d.projectId);
            const iname = ideaName(d.ideaId);
            return `<article class="biz-dec ${d.status}">
              <div class="biz-dec-head"><div class="biz-dec-title"><span class="chip ${DECISION_TONE[d.status] || ''}">${esc(decisionStatusLabel(d.status))}</span><h4>${esc(d.title)}</h4></div><div class="biz-row-actions">${d.status === 'open' ? `<button type="button" class="btn btn-sm btn-primary" data-decide="${esc(d.id)}">Decide</button>` : `<button type="button" class="btn btn-sm btn-ghost" data-reopen="${esc(d.id)}">Reopen</button>`}<button type="button" class="btn btn-sm btn-ghost" data-edit-decision="${esc(d.id)}">Edit</button><button type="button" class="btn btn-sm btn-ghost btn-icon" data-del-decision="${esc(d.id)}" aria-label="Delete decision ${esc(d.title)}">${svgIcon('trash', 13)}</button></div></div>
              ${d.context ? `<p class="biz-dec-text"><b>Context:</b> ${esc(d.context)}</p>` : ''}
              ${d.choice ? `<p class="biz-dec-text"><b>${d.status === 'open' ? 'Previous choice:' : d.status === 'rejected' ? 'Reason:' : 'Decision:'}</b> ${esc(d.choice)}</p>` : ''}
              <div class="biz-dec-meta"><span>${esc(d.date)}</span>${pn ? `<span>· Project: ${esc(pn)}</span>` : ''}${iname ? `<span>· Idea: ${esc(iname)}</span>` : ''}</div>
            </article>`;
          }).join('')}</div>` : `<div class="empty"><strong>${state.decisions.length ? 'No decisions match this filter.' : 'No decisions logged yet.'}</strong>${state.decisions.length ? 'Choose another filter.' : 'Log a real choice with its context. Open decisions stay on the Command Center until you decide.'}</div>`}
        </div>`;
    };
    $('#biz-add-revenue', main).addEventListener('click', () => financeForm('revenue', null, draw));
    $('#biz-add-expense', main).addEventListener('click', () => financeForm('expense', null, draw));
    $('#biz-add-decision', main).addEventListener('click', () => decisionForm(null, draw));
    body.addEventListener('click', (e) => {
      const ff = e.target.closest('[data-fin-filter]');
      if (ff) {
        finFilter = ff.dataset.finFilter;
        draw();
        return;
      }
      const df = e.target.closest('[data-dec-filter]');
      if (df) {
        decFilter = df.dataset.decFilter;
        draw();
        return;
      }
      const ef = e.target.closest('[data-edit-finance]');
      if (ef) {
        financeForm(null, ef.dataset.editFinance, draw);
        return;
      }
      const dfin = e.target.closest('[data-del-finance]');
      if (dfin) {
        const t = state.finance.find((x) => x.id === dfin.dataset.delFinance);
        if (!t) return;
        confirmModal(`Delete this ${t.kind} entry?`, `“${t.label}” (${money2(t.amount)}, ${t.date}) will be removed from this browser.`, () => {
          const snap = JSON.stringify(state);
          state.finance = state.finance.filter((x) => x.id !== t.id);
          logActivity('finance.deleted', `${t.kind === 'expense' ? 'Expense' : 'Revenue'} deleted: ${t.label} (${money2(t.amount)})`, t.projectId);
          if (!save(snap)) {
            closeModal();
            draw();
            return;
          }
          closeModal();
          toast('Entry deleted');
          draw();
        });
        return;
      }
      const ed = e.target.closest('[data-edit-decision]');
      if (ed) {
        decisionForm(ed.dataset.editDecision, draw);
        return;
      }
      const decide = e.target.closest('[data-decide]');
      if (decide) {
        decisionForm(decide.dataset.decide, draw, 'decided');
        return;
      }
      const reopen = e.target.closest('[data-reopen]');
      if (reopen) {
        const d = state.decisions.find((x) => x.id === reopen.dataset.reopen);
        if (!d) return;
        const snap = JSON.stringify(state);
        d.status = 'open';
        d.updatedAt = now();
        logActivity('decision.updated', `Decision reopened: ${d.title}`, d.ideaId || d.projectId);
        if (!save(snap)) {
          draw();
          return;
        }
        toast('Decision reopened');
        draw();
        return;
      }
      const dd = e.target.closest('[data-del-decision]');
      if (dd) {
        const d = state.decisions.find((x) => x.id === dd.dataset.delDecision);
        if (!d) return;
        confirmModal('Delete this decision?', `“${d.title}” will be removed from this browser.`, () => {
          const snap = JSON.stringify(state);
          state.decisions = state.decisions.filter((x) => x.id !== d.id);
          logActivity('decision.deleted', `Decision deleted: ${d.title}`, d.ideaId || d.projectId);
          if (!save(snap)) {
            closeModal();
            draw();
            return;
          }
          closeModal();
          toast('Decision deleted');
          draw();
        });
      }
    });
    draw();
  }

  /* ───────────────────────────── settings ───────────────────────────── */

  function exportWorkspace() {
    try {
      const safe = JSON.parse(JSON.stringify(state));
      safe.settings = {
        ...safe.settings,
        apiKey: '',
        connections: (Array.isArray(safe.settings.connections) ? safe.settings.connections : []).map((c) => ({ ...c, apiKey: '' })),
      };
      const payload = JSON.stringify({ ...safe, exportedAt: now(), exportedFrom: 'avel-brain-local-edition', includesApiKey: false }, null, 2);
      downloadBlob(`avel-brain-local-${new Date().toISOString().slice(0, 10)}.json`, payload, 'application/json');
      toast('Export file downloaded. Your API keys are not included.');
    } catch {
      toast('Could not export the data.');
    }
  }
  async function importWorkspaceFile(file) {
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !parsed.workspace || typeof parsed.workspace !== 'object') {
        throw new Error('This file does not look like an AVEL BRAIN export.');
      }
      const incoming = normalizeState(parsed);
      incoming.workspace.onboarded = true;
      const oldSettings = state.settings;
      const parsedSettings = parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings) ? parsed.settings : {};
      // Reuse a local key only for the same provider and endpoint. Never send a key from this browser to a base URL that came from the file.
      const incomingKey = String(parsedSettings.apiKey || '').trim();
      if (incomingKey) incoming.settings.apiKey = incomingKey;
      else if (oldSettings.apiKey && endpointKey(oldSettings) === endpointKey(incoming.settings)) incoming.settings.apiKey = oldSettings.apiKey;
      else incoming.settings.apiKey = '';
      if (!parsed.settings || typeof parsed.settings !== 'object' || parsed.settings.auto === undefined) incoming.settings.auto = oldSettings.auto !== false;
      if (!incoming.settings.connections.length) {
        incoming.settings.connections = Array.isArray(oldSettings.connections) ? oldSettings.connections : [];
      } else {
        incoming.settings.connections = incoming.settings.connections
          .map((c) => {
            const key = String((c && c.apiKey) || '').trim();
            if (key) return c;
            const ep = endpointKey(c);
            const prev = (oldSettings.connections || []).find((o) => o.apiKey && endpointKey(o) === ep && o.model === c.model);
            return prev ? { ...c, apiKey: prev.apiKey } : null;
          })
          .filter(Boolean);
        if (!incoming.settings.connections.length) incoming.settings.connections = Array.isArray(oldSettings.connections) ? oldSettings.connections : [];
      }
      incoming.settings.activeId = '';
      incoming.settings.cooldowns = {};
      incoming.settings.fallback = false;
      const apply = () => {
        const snap = JSON.stringify(state);
        state = incoming;
        logActivity('data.imported', 'Data imported from a JSON backup');
        if (!save(snap)) {
          closeModal();
          renderShell();
          return;
        }
        closeModal();
        toast('Data imported');
        renderShell();
      };
      const hasData = [state.ideas, state.projects, state.tasks, state.notes, state.finance, state.decisions, state.simulations, state.chat].some((list) => list.length > 0);
      if (!hasData) {
        apply();
        return;
      }
      confirmModal(
        'Replace current data?',
        `This backup has ${incoming.ideas.length} idea${incoming.ideas.length === 1 ? '' : 's'}, ${incoming.projects.length} project${incoming.projects.length === 1 ? '' : 's'}, ${incoming.notes.length} note${incoming.notes.length === 1 ? '' : 's'}, ${incoming.finance.length} money entr${incoming.finance.length === 1 ? 'y' : 'ies'} and ${incoming.decisions.length} decision${incoming.decisions.length === 1 ? '' : 's'}. Importing replaces everything currently in this browser. Export first if you want to keep a copy.`,
        apply,
        'Replace data'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not import this file.');
    }
  }
  function collectPaletteItems() {
    const items = [];
    for (const i of state.ideas)
      items.push({ group: 'Ideas', icon: 'bulb', title: i.name, sub: `Idea · ${statusLabel(i.status)}${i.analysis ? ' · ' + i.analysis.overall_score + '/10' : ''}`, run: () => ideaDetail(i.id, () => renderShell()) });
    for (const p of state.projects) items.push({ group: 'Projects', icon: 'folder', title: p.name, sub: 'Project', run: () => go('projects') });
    for (const t of state.tasks) items.push({ group: 'Tasks', icon: 'folder', title: t.title, sub: t.done ? 'Done task' : 'Open task', run: () => go('projects') });
    for (const n of state.notes) items.push({ group: 'Notes', icon: 'book', title: n.title, sub: 'Note · ' + String(n.content || '').replace(/\s+/g, ' ').slice(0, 60), run: () => noteReader(n.id, () => renderShell()) });
    for (const s of state.simulations) items.push({ group: 'Simulations', icon: 'chart', title: s.name, sub: 'Saved simulation', run: () => go('simulator') });
    for (const t of state.finance)
      items.push({ group: 'Money', icon: 'wallet', title: `${t.label} · ${t.kind === 'expense' ? '−' : '+'}${money2(t.amount)}`, sub: `${t.kind === 'expense' ? 'Expense' : 'Revenue'} · ${t.date}${t.category ? ' · ' + t.category : ''}`, run: () => go('business') });
    for (const d of state.decisions)
      items.push({ group: 'Decisions', icon: 'target', title: d.title, sub: `Decision · ${decisionStatusLabel(d.status)} · ${d.date}`, run: () => go('business') });
    return items;
  }
  function openPalette() {
    if (!isAccessUnlocked() || !state.workspace.onboarded || $('#modal-root').innerHTML.trim()) return;
    const actions = [
      { group: 'Actions', icon: 'plus', title: 'New idea', sub: 'Capture an idea', run: () => ideaForm(null, () => renderShell()) },
      { group: 'Actions', icon: 'plus', title: 'New project', sub: 'Plan work with tasks', run: () => projectForm(() => renderShell()) },
      { group: 'Actions', icon: 'plus', title: 'Add note', sub: 'Save knowledge for the Brain', run: () => noteForm(() => renderShell()) },
      { group: 'Actions', icon: 'wallet', title: 'Add revenue', sub: 'Log real income in the Business ledger', run: () => financeForm('revenue', null, () => go('business')) },
      { group: 'Actions', icon: 'wallet', title: 'Add expense', sub: 'Log a real cost in the Business ledger', run: () => financeForm('expense', null, () => go('business')) },
      { group: 'Actions', icon: 'target', title: 'Log decision', sub: 'Record a choice, its context and reason', run: () => decisionForm(null, () => go('business')) },
      { group: 'Actions', icon: 'wallet', title: 'Open Business', sub: 'Revenue, expenses and decision log', run: () => go('business') },
      { group: 'Actions', icon: 'brain', title: 'Open Central Brain', sub: 'Chat with your workspace', run: () => go('brain') },
      { group: 'Actions', icon: 'orbit', title: 'Open Idea Universe', sub: '3D map of ideas, projects and notes', run: () => { ideasView = 'universe'; go('ideas'); } },
      { group: 'Actions', icon: 'spark', title: 'Open AI Activity', sub: 'See what AI did in this workspace', run: () => go('activity') },
      { group: 'Actions', icon: 'pulse', title: 'Open Analytics', sub: 'See real workspace numbers', run: () => go('analytics') },
      { group: 'Actions', icon: 'chart', title: 'Open Simulator', sub: 'Run a business scenario', run: () => go('simulator') },
      { group: 'Actions', icon: 'gear', title: 'Open Settings', sub: 'AI Auto-Pilot and data', run: () => go('settings') },
      { group: 'Actions', icon: 'download', title: 'Export workspace JSON', sub: 'Backup without your API key', run: () => exportWorkspace() },
    ];
    const data = collectPaletteItems();
    openModal(
      `<div class="palette"><div class="palette-search">${svgIcon('search', 18)}<input id="palette-input" placeholder="Search ideas, projects, notes, tasks, money, decisions…" autocomplete="off" spellcheck="false" role="combobox" aria-label="Search workspace" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"><kbd>Esc</kbd></div><div class="palette-list" id="palette-list" role="listbox" aria-label="Search results"></div><div class="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> open search</span></div></div>`
    );
    const input = $('#palette-input');
    const list = $('#palette-list');
    let results = [];
    let active = 0;
    const renderList = () => {
      const q = input.value.trim().toLowerCase();
      const pool = data.concat(actions);
      results = !q ? actions.concat(data.slice(0, 6)) : pool.filter((it) => (it.title + ' ' + (it.sub || '') + ' ' + (it.group || '')).toLowerCase().includes(q)).slice(0, 14);
      active = 0;
      if (!results.length) {
        list.innerHTML = `<div class="palette-empty">No match for “${esc(input.value.trim())}”.</div>`;
        input.setAttribute('aria-activedescendant', '');
        return;
      }
      let html = '';
      let lastGroup = '';
      results.forEach((it, idx) => {
        if (it.group !== lastGroup) {
          html += `<div class="palette-group" role="presentation">${esc(it.group)}</div>`;
          lastGroup = it.group;
        }
        html += `<button type="button" role="option" id="palette-opt-${idx}" aria-selected="${idx === active}" class="palette-item ${idx === active ? 'active' : ''}" data-idx="${idx}">${svgIcon(it.icon || 'spark', 16)}<span class="pi-main"><span class="pi-title">${esc(it.title)}</span><span class="pi-sub">${esc(it.sub || '')}</span></span></button>`;
      });
      list.innerHTML = html;
      input.setAttribute('aria-activedescendant', 'palette-opt-0');
    };
    const setActive = (idx) => {
      active = idx;
      $$('.palette-item', list).forEach((el, i) => {
        const on = i === active;
        el.classList.toggle('active', on);
        el.setAttribute('aria-selected', String(on));
      });
      input.setAttribute('aria-activedescendant', 'palette-opt-' + active);
      const cur = list.querySelector('.palette-item.active');
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
    };
    const runItem = (idx) => {
      const it = results[idx];
      if (!it) return;
      closeModal();
      it.run();
    };
    input.addEventListener('input', renderList);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (results.length) setActive((active + 1) % results.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (results.length) setActive((active - 1 + results.length) % results.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runItem(active);
      }
    });
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-idx]');
      if (btn) runItem(Number(btn.dataset.idx));
    });
    renderList();
    input.focus();
  }
  function aiPoolHtml() {
    const rows = [];
    const activeId = state.settings.activeId;
    const status = (id) => {
      const left = cooldownLeft(id);
      if (left) return `<span class="chip amber">Ready in ${left} s</span>`;
      if (activeId === id) return '<span class="chip green">Active</span>';
      return '<span class="chip">Ready</span>';
    };
    const main = mainConnection();
    if (main) {
      rows.push(
        `<div class="ai-row"><span class="ai-dot on"></span><div class="ai-row-main"><strong>${esc(main.label)} <span class="chip">Primary</span></strong><span class="hint">${esc(main.model)}${isLocalBase(main.baseUrl) ? ' · local' : ''}</span></div>${status('main')}${activeId !== 'main' ? '<button class="btn btn-sm" type="button" data-use-ai="main">Use</button>' : ''}</div>`
      );
    }
    for (const c of backupConnections()) {
      rows.push(
        `<div class="ai-row"><span class="ai-dot on"></span><div class="ai-row-main"><strong>${esc(c.label)} <span class="chip">Backup</span></strong><span class="hint">${esc(c.model)}</span></div>${status(c.id)}${activeId !== c.id ? `<button class="btn btn-sm" type="button" data-use-ai="${esc(c.id)}">Use</button>` : ''}<button class="btn btn-sm btn-ghost btn-icon" type="button" data-del-ai="${esc(c.id)}" aria-label="Remove backup AI ${esc(c.label)}">${svgIcon('trash', 13)}</button></div>`
      );
    }
    if (state.settings.auto !== false) {
      rows.push(
        `<div class="ai-row"><span class="ai-dot on"></span><div class="ai-row-main"><strong>Free AI <span class="chip cyan">Fallback</span></strong><span class="hint">${esc(FREE_AI.model)} · no key · shared public service, about 1 reply per 45 s and 100 a day</span></div>${status('free')}</div>`
      );
    }
    if (!rows.length) {
      rows.push('<div class="ai-row"><div class="ai-row-main"><strong>No AI connection</strong><span class="hint">Paste a key below, or turn Auto on to use free AI.</span></div></div>');
    }
    return rows.join('');
  }
  function viewSettings(main) {
    const s = state;
    main.innerHTML = `<div class="page-head"><div><h1>Settings</h1><p>Workspace, AI Auto-Pilot and your local data. Nothing leaves this browser unless you call AI or export it.</p></div></div>
      <div class="grid two-col">
        <div>
          <div class="section-title">Workspace</div>
          <form class="glass card" id="ws-form">
            <div class="form-row">
              <label class="field"><span class="lbl">Workspace name</span><input class="input" name="name" required maxlength="80" value="${esc(s.workspace.name || '')}"></label>
              <label class="field"><span class="lbl">Your name</span><input class="input" name="owner" maxlength="80" value="${esc(s.workspace.owner || '')}"></label>
            </div>
            <div class="form-row">
              <label class="field"><span class="lbl">Currency</span><select class="input" name="currency">${CURRENCIES.map((c) => `<option value="${c}" ${s.workspace.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
              <label class="field"><span class="lbl">Language</span><select class="input" name="language"><option value="en" ${s.workspace.language === 'en' ? 'selected' : ''}>English</option><option value="nb" ${s.workspace.language === 'nb' ? 'selected' : ''}>Norsk</option></select></label>
            </div>
            <button class="btn btn-primary" type="submit">Save workspace</button>
          </form>
          <div class="section-title">AI</div>
          <div class="glass card ai-panel">
            <div class="ai-panel-head">
              <div class="ai-orb ${aiConfigured() ? 'on' : ''}" aria-hidden="true"><span></span></div>
              <div class="ai-panel-title"><strong>AI Auto-Pilot</strong><span class="hint">${aiConfigured() ? (state.settings.auto !== false ? 'On. The app picks a working AI and switches by itself when one runs out of tokens.' : 'Auto mode is off. One connection is used, with no switching and no free AI.') : 'Off. Turn Auto on or add a key.'}</span></div>
              <label class="switch" title="Auto mode"><input type="checkbox" id="ai-auto" ${state.settings.auto !== false ? 'checked' : ''}><span class="switch-ui" aria-hidden="true"></span><span class="switch-lbl">Auto</span></label>
            </div>
            <div class="ai-pool" id="ai-pool">${aiPoolHtml()}</div>
            <form id="ai-key-form" novalidate>
              <label class="field" style="margin:0">
                <span class="lbl">${mainConnection() ? 'Add a backup key (optional)' : 'Paste an API key — any provider'}</span>
                <div class="key-row"><input class="input" type="password" name="apiKey" id="ai-key-input" placeholder="sk-… / sk-ant-… / AIza… / sk-or-… / gsk_…" autocomplete="off" spellcheck="false"><button class="btn btn-primary" type="submit" id="ai-connect-btn">Connect</button></div>
                <span class="hint">${mainConnection() ? (state.settings.auto === false ? 'The new key is tested, then kept as a backup. Turn Auto on to switch between connections.' : 'The new key is tested, then kept as a backup. It takes over automatically when your primary AI runs out of tokens.') : 'The app reads the key, detects the provider and picks a working model. One paste and you are done.'} <button type="button" class="link-btn" id="ai-guide-btn">How to get a free key</button></span>
              </label>
            </form>
            <div id="ai-test-out" class="note" style="display:none;margin-top:10px"></div>
            <details class="advanced">
              <summary>Advanced: provider, model and base URL</summary>
              <form id="ai-form" style="margin-top:12px">
                <div class="studio-btns" style="margin-bottom:10px" id="ai-presets">
                  <button class="btn btn-sm" type="button" data-preset="openai">OpenAI</button>
                  <button class="btn btn-sm" type="button" data-preset="anthropic">Anthropic</button>
                  <button class="btn btn-sm" type="button" data-preset="gemini">Google Gemini</button>
                  <button class="btn btn-sm" type="button" data-preset="openrouter">OpenRouter</button>
                  <button class="btn btn-sm" type="button" data-preset="groq">Groq</button>
                  <button class="btn btn-sm" type="button" data-preset="ollama">Ollama (local)</button>
                </div>
                <p class="hint" style="margin:0 0 12px">Presets fill the provider, base URL and a model. Change them if you like. Then enter your API key (not needed for local Ollama) and save.</p>
                <label class="field"><span class="lbl">Provider</span><select class="input" name="provider" id="ai-provider">
                  <option value="openai" ${s.settings.provider === 'openai' ? 'selected' : ''}>OpenAI or OpenAI-compatible (OpenRouter, Groq, Ollama…)</option>
                  <option value="anthropic" ${s.settings.provider === 'anthropic' ? 'selected' : ''}>Anthropic (Claude)</option>
                  <option value="gemini" ${s.settings.provider === 'gemini' ? 'selected' : ''}>Google Gemini</option>
                </select></label>
                <label class="field"><span class="lbl">Base URL (OpenAI-compatible only)</span><input class="input" name="baseUrl" value="${esc(s.settings.provider === 'openai' ? s.settings.baseUrl || '' : '')}" placeholder="https://api.openai.com/v1"><span class="hint">OpenAI: https://api.openai.com/v1 · Ollama: http://localhost:11434/v1 (start Ollama with OLLAMA_ORIGINS=*; no API key needed on localhost). Used only for OpenAI-compatible providers; Anthropic and Gemini use their official endpoints.</span></label>
                <label class="field"><span class="lbl">Model</span><input class="input" name="model" value="${esc(s.settings.model || '')}" placeholder="e.g. gpt-6-luna, claude-haiku-5-5, gemini-3.5-flash-lite"></label>
                <label class="field"><span class="lbl">API key</span><input class="input" type="password" name="apiKey" value="${esc(s.settings.apiKey || '')}" placeholder="Paste your key" autocomplete="off"><span class="hint">Not needed for Ollama on localhost. Stored only in this browser's local storage. Requests go directly from your browser to the provider. Anyone with access to this browser profile can read it, so use a limited key.</span></label>
                <div class="actions"><button class="btn btn-primary" type="submit">Save advanced settings</button><button class="btn" type="button" id="ai-test">Test this connection</button></div>
              </form>
            </details>
          </div>
        </div>
        <div>
          <div class="section-title">Your data</div>
          <div class="glass card">
            <p class="hint" style="margin-bottom:12px">Everything lives in localStorage of this browser: ${esc(storageKb())} KB used. Export a JSON file to keep a backup or move to another browser. Exports never include your AI API keys.</p>
            <div class="actions"><button class="btn" id="export-btn">${svgIcon('download', 14)} Export JSON</button><button class="btn" id="import-btn">${svgIcon('upload', 14)} Import JSON</button><input type="file" id="import-file" accept="application/json,.json" hidden></div>
            <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
            <div class="actions"><button class="btn" id="lock-btn">${svgIcon('lock', 14)} Lock this browser</button><button class="btn btn-danger" id="reset-btn">${svgIcon('trash', 14)} Reset all local data</button></div>
          </div>
          <div class="section-title">About this edition</div>
          <div class="glass card"><p class="hint">This is the static local edition of AVEL BRAIN: a 2030-styled AI business workspace in your browser with a Command Center, a voxel Dreaming Brain, the Idea Universe, AI Activity and a knowledge map. It runs fully on GitHub Pages with no server and no database. Ideas, projects, tasks, notes, chat and simulations are real and stored in localStorage. AI answers come from AI Auto-Pilot: your own key when you add one, with free AI as the automatic fallback. Free AI is a shared public service and receives your prompts when it is used. There are no background agents: every AI action starts from your click. The access code is checked in this browser, and each browser remembers a correct code. Cloud sync, multi-user roles, PDF/Word uploads and email are not part of this static edition; the full self-hosted version in the GitHub repository adds them.</p></div>
        </div>
      </div>`;

    const wsForm = $('#ws-form', main);
    wsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(wsForm);
      const snap = JSON.stringify(state);
      state.workspace.name = String(fd.get('name') || '').trim() || state.workspace.name;
      state.workspace.owner = String(fd.get('owner') || '').trim();
      state.workspace.currency = String(fd.get('currency') || 'USD');
      state.workspace.language = String(fd.get('language') || 'en');
      logActivity('workspace.updated', 'Workspace settings updated');
      if (!save(snap)) {
        renderShell();
        return;
      }
      toast('Workspace saved');
      renderShell();
    });

    const aiForm = $('#ai-form', main);
    syncProviderFields(aiForm);
    aiForm.querySelector('[name="provider"]').addEventListener('change', () => syncProviderFields(aiForm));
    aiForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const cfg = aiConfigFromForm(aiForm);
      if (!connectionConfigured(cfg)) {
        toast('Add a model, the base URL and an API key (Ollama on localhost needs no key).', 4500);
        return;
      }
      const snap = JSON.stringify(state);
      state.settings.provider = cfg.provider;
      state.settings.baseUrl = cfg.baseUrl;
      state.settings.model = cfg.model;
      state.settings.apiKey = cfg.apiKey;
      state.settings.activeId = 'main';
      state.settings.fallback = false;
      if (state.settings.cooldowns) delete state.settings.cooldowns.main;
      logActivity('ai.connected', `AI connected: ${brandOf(state.settings)} (${cfg.model})`);
      if (!save(snap)) {
        renderShell();
        return;
      }
      toast(`Main AI saved: ${brandOf(state.settings)} · ${cfg.model}`);
      renderShell();
    });
    $('#ai-test', main).addEventListener('click', () => runConnectionTest(aiConfigFromForm(aiForm), $('#ai-test-out', main), $('#ai-test', main)));
    const presets = {
      openai: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', placeholder: 'gpt-6-luna' },
      anthropic: { provider: 'anthropic', baseUrl: '', placeholder: 'claude-haiku-5-5' },
      gemini: { provider: 'gemini', baseUrl: '', placeholder: 'gemini-3.5-flash-lite' },
      openrouter: { provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', placeholder: 'openrouter/free' },
      groq: { provider: 'openai', baseUrl: 'https://api.groq.com/openai/v1', placeholder: 'openai/gpt-oss-20b' },
      ollama: { provider: 'openai', baseUrl: 'http://localhost:11434/v1', placeholder: 'llama3.1' },
    };
    $$('#ai-presets [data-preset]', main).forEach((b) =>
      b.addEventListener('click', () => {
        const p = presets[b.dataset.preset];
        if (!p) return;
        aiForm.querySelector('[name="provider"]').value = p.provider;
        aiForm.querySelector('[name="baseUrl"]').value = p.baseUrl;
        aiForm.querySelector('[name="model"]').value = p.placeholder;
        syncProviderFields(aiForm);
        toast(`${b.textContent} preset filled: ${p.placeholder}. Enter your API key and save.`, 4000);
      })
    );
    $('#ai-auto', main).addEventListener('change', (e) => {
      const snap = JSON.stringify(state);
      state.settings.auto = e.target.checked;
      state.settings.activeId = '';
      state.settings.fallback = false;
      logActivity('ai.auto', `AI auto mode ${e.target.checked ? 'on' : 'off'}`);
      if (!save(snap)) {
        renderShell();
        return;
      }
      toast(e.target.checked ? 'Auto mode on: AI switches by itself' : 'Auto mode off');
      renderShell();
    });
    $('#ai-pool', main).addEventListener('click', (e) => {
      const use = e.target.closest('[data-use-ai]');
      if (use) {
        const snap = JSON.stringify(state);
        state.settings.activeId = use.dataset.useAi;
        state.settings.fallback = false;
        if (state.settings.cooldowns) delete state.settings.cooldowns[use.dataset.useAi];
        if (!save(snap)) {
          renderShell();
          return;
        }
        toast('AI connection selected');
        renderShell();
        return;
      }
      const del = e.target.closest('[data-del-ai]');
      if (del) {
        const snap = JSON.stringify(state);
        const id = del.dataset.delAi;
        state.settings.connections = (state.settings.connections || []).filter((c) => c.id !== id);
        if (state.settings.activeId === id) {
          state.settings.activeId = '';
          state.settings.fallback = false;
        }
        if (state.settings.cooldowns) delete state.settings.cooldowns[id];
        if (!save(snap)) {
          renderShell();
          return;
        }
        toast('Backup AI removed');
        renderShell();
      }
    });
    $('#ai-key-form', main).addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#ai-key-input', main);
      const out = $('#ai-test-out', main);
      const btn = $('#ai-connect-btn', main);
      const found = await connectKeyWithUI(input.value, out, btn);
      if (found) {
        renderShell();
        toast(`Connected to ${found.label} · ${found.cfg.model}`);
      }
    });
    $('#ai-guide-btn', main).addEventListener('click', openKeyGuide);

    $('#export-btn', main).addEventListener('click', exportWorkspace);
    $('#import-btn', main).addEventListener('click', () => $('#import-file', main).click());
    $('#import-file', main).addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importWorkspaceFile(f);
      e.target.value = '';
    });
    $('#lock-btn', main).addEventListener('click', () => {
      lockAccess();
      renderRoute();
      toast('Browser locked');
    });
    $('#reset-btn', main).addEventListener('click', () => {
      confirmModal(
        'Reset all local data?',
        'Every idea, project, task, note, chat message and simulation in this browser will be deleted. Export first if you want a copy.',
        () => {
          try {
            localStorage.removeItem(STORAGE_KEY);
          } catch {
            /* ignore */
          }
          if (activeChatAbort) {
            try {
              activeChatAbort.abort();
            } catch {
              /* ignore */
            }
          }
          activeChatAbort = null;
          chatBusy = false;
          state = defaultState();
          ideasQuery = '';
          ideasCat = '';
          ideasStatus = '';
          ideasView = 'universe';
          kgOpen = true;
          notesQuery = '';
          simInputs = { ...SIM_DEFAULTS, ideaId: '' };
          simResult = null;
          pendingStorageRefresh = false;
          onboardStep = 1;
          onboardDraft.owner = '';
          onboardDraft.workspace = '';
          onboardDraft.language = 'en';
          onboardDraft.currency = 'USD';
          closeModal();
          history.replaceState(null, '', location.pathname + location.search);
          renderOnboarding();
          toast('Local data cleared');
        },
        'Reset everything'
      );
    });
  }

  /* ───────────────────────────── space backdrop ───────────────────────────── */

  function initSpace() {
    const canvas = $('#space-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const view = { w: 0, h: 0, dpr: 1, stars: [], layer: null, horizon: null, px: 0, py: 0, tx: 0, ty: 0, scroll: 0, tscroll: 0, raf: 0, on: true };
    const rnd = (i) => {
      const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    const wrap = (v, m) => ((v % m) + m) % m;
    function build() {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      view.w = w;
      view.h = h;
      view.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);

      // Nebula clouds, drawn once per size.
      const blob = document.createElement('canvas');
      blob.width = canvas.width;
      blob.height = canvas.height;
      const bc = blob.getContext('2d');
      bc.scale(dpr, dpr);
      const clouds = [
        [w * 0.34, h * 0.28, Math.max(w, h) * 0.44, 'rgba(158,178,208,0.11)'],
        [w * 0.62, h * 0.42, Math.max(w, h) * 0.36, 'rgba(108,128,164,0.10)'],
        [w * 0.48, h * 0.14, Math.max(w, h) * 0.3, 'rgba(214,224,240,0.07)'],
        [w * 0.84, h * 0.58, Math.max(w, h) * 0.32, 'rgba(88,104,140,0.08)'],
        [w * 0.12, h * 0.62, Math.max(w, h) * 0.26, 'rgba(70,84,116,0.07)'],
      ];
      for (const [cx, cy, rad, col] of clouds) {
        const g = bc.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        bc.fillStyle = g;
        bc.fillRect(0, 0, w, h);
      }
      view.layer = blob;

      // Horizon: glow, light beam, planet limb and a bright point.
      const hz = document.createElement('canvas');
      hz.width = canvas.width;
      hz.height = canvas.height;
      const hc = hz.getContext('2d');
      hc.scale(dpr, dpr);
      const hx = w * 0.5;
      const hy = h * 0.7;
      const hrx = Math.max(w * 0.68, 560);
      const hry = Math.max(h * 0.3, 220);
      const glow = hc.createRadialGradient(hx, hy + hry * 0.1, 0, hx, hy + hry * 0.1, Math.max(w * 0.46, 460));
      glow.addColorStop(0, 'rgba(226,236,255,0.34)');
      glow.addColorStop(0.28, 'rgba(170,192,230,0.14)');
      glow.addColorStop(0.62, 'rgba(90,110,150,0.05)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      hc.fillStyle = glow;
      hc.fillRect(0, 0, w, h);
      const beam = (width, alpha) => {
        const g = hc.createLinearGradient(0, hy - h * 0.42, 0, hy + 4);
        g.addColorStop(0, 'rgba(214,228,255,0)');
        g.addColorStop(0.55, `rgba(214,228,255,${(alpha * 0.32).toFixed(3)})`);
        g.addColorStop(0.92, `rgba(240,246,255,${alpha})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        hc.fillStyle = g;
        hc.beginPath();
        hc.moveTo(hx - 3, hy + 2);
        hc.lineTo(hx - width, hy - h * 0.42);
        hc.lineTo(hx + width, hy - h * 0.42);
        hc.lineTo(hx + 3, hy + 2);
        hc.closePath();
        hc.fill();
      };
      beam(Math.max(120, w * 0.14), 0.22);
      beam(Math.max(36, w * 0.045), 0.4);
      const body = hc.createLinearGradient(0, hy, 0, h);
      body.addColorStop(0, '#0b0d11');
      body.addColorStop(0.35, '#040507');
      body.addColorStop(1, '#000000');
      hc.fillStyle = body;
      hc.beginPath();
      hc.ellipse(hx, hy + hry, hrx, hry, 0, 0, Math.PI * 2);
      hc.fill();
      const limb = hc.createLinearGradient(hx - hrx, 0, hx + hrx, 0);
      limb.addColorStop(0, 'rgba(210,224,246,0)');
      limb.addColorStop(0.28, 'rgba(210,224,246,0.35)');
      limb.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      limb.addColorStop(0.72, 'rgba(210,224,246,0.35)');
      limb.addColorStop(1, 'rgba(210,224,246,0)');
      hc.strokeStyle = limb;
      hc.lineWidth = 1.4;
      hc.beginPath();
      hc.ellipse(hx, hy + hry, hrx, hry, 0, Math.PI * 1.02, Math.PI * 1.98);
      hc.stroke();
      hc.strokeStyle = 'rgba(200,220,255,0.12)';
      hc.lineWidth = 9;
      hc.beginPath();
      hc.ellipse(hx, hy + hry + 5, hrx, hry, 0, Math.PI * 1.04, Math.PI * 1.96);
      hc.stroke();
      const flareR = Math.max(46, w * 0.05);
      const flare = hc.createRadialGradient(hx, hy, 0, hx, hy, flareR);
      flare.addColorStop(0, 'rgba(255,255,255,0.95)');
      flare.addColorStop(0.25, 'rgba(230,240,255,0.5)');
      flare.addColorStop(1, 'rgba(230,240,255,0)');
      hc.fillStyle = flare;
      hc.beginPath();
      hc.arc(hx, hy, flareR, 0, Math.PI * 2);
      hc.fill();
      view.horizon = hz;

      const count = Math.round(clamp((w * h) / 6200, 90, 300));
      const stars = [];
      for (let i = 0; i < count; i++) {
        const depth = 0.25 + rnd(i * 3.1 + 1) * 0.75;
        stars.push({
          x: rnd(i * 1.7 + 2) * w,
          y: rnd(i * 2.3 + 7) * h,
          r: (0.35 + rnd(i * 4.9 + 3) * 1.2) * (0.55 + depth * 0.55),
          a: 0.22 + rnd(i * 5.3 + 4) * 0.68,
          sp: 0.3 + rnd(i * 6.7 + 5) * 0.9,
          ph: rnd(i * 7.9 + 6) * Math.PI * 2,
          depth,
          big: rnd(i * 8.1 + 8) > 0.93,
        });
      }
      view.stars = stars;
    }
    function paint(t) {
      const { w, h, dpr, layer, horizon, stars } = view;
      if (!w || !layer || !horizon) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(layer, 0, 0);
      ctx.save();
      ctx.scale(dpr, dpr);
      for (const s of stars) {
        const x = wrap(s.x - view.px * 22 * s.depth, w + 40) - 20;
        const y = wrap(s.y - view.scroll * 0.05 * s.depth - view.py * 14 * s.depth, h + 40) - 20;
        const tw = reduce ? 0.85 : 0.62 + 0.38 * Math.sin(t * 0.0011 * s.sp + s.ph);
        const alpha = clamp(s.a * tw, 0, 1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.big ? '#eef4ff' : '#dfe6f2';
        ctx.beginPath();
        ctx.arc(x, y, s.r, 0, Math.PI * 2);
        ctx.fill();
        if (s.big) {
          ctx.globalAlpha = alpha * 0.55;
          ctx.strokeStyle = '#eef4ff';
          ctx.lineWidth = 0.7;
          const L = s.r * 4.2;
          ctx.beginPath();
          ctx.moveTo(x - L, y);
          ctx.lineTo(x + L, y);
          ctx.moveTo(x, y - L);
          ctx.lineTo(x, y + L);
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.drawImage(horizon, 0, 0);
    }
    function loop(t) {
      if (!view.on) return;
      view.px += (view.tx - view.px) * 0.045;
      view.py += (view.ty - view.py) * 0.045;
      view.scroll += (view.tscroll - view.scroll) * 0.08;
      paint(t);
      view.raf = requestAnimationFrame(loop);
    }
    function start() {
      if (reduce) {
        paint(0);
        return;
      }
      cancelAnimationFrame(view.raf);
      view.on = true;
      view.raf = requestAnimationFrame(loop);
    }
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        build();
        if (reduce) paint(0);
      }, 120);
    });
    window.addEventListener('scroll', () => {
      view.tscroll = window.scrollY || 0;
    }, { passive: true });
    if (!reduce) {
      window.addEventListener('pointermove', (e) => {
        view.tx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        view.ty = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      }, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          view.on = false;
          cancelAnimationFrame(view.raf);
        } else {
          start();
        }
      });
    }
    build();
    start();
  }

  /* ───────────────────────────── boot ───────────────────────────── */

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('[data-close]')) {
      closeModal();
      return;
    }
    if (t.matches('[data-backdrop]')) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.body.classList.contains('nav-open')) document.body.classList.remove('nav-open');
      closeModal();
      return;
    }
    if (e.key === 'Tab') {
      const modal = $('#modal-root .modal');
      if (!modal) return;
      const focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', modal).filter((el) => !el.disabled && el.getClientRects().length > 0);
      if (!focusables.length) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!modal.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === 'k') {
      e.preventDefault();
      if ($('#modal-root').innerHTML.trim()) return;
      if (!isAccessUnlocked()) return;
      if (!state.workspace.onboarded) return;
      openPalette();
    }
  });
  window.addEventListener('storage', (e) => {
    if (e.key === ACCESS_STORAGE_KEY) {
      renderRoute();
      return;
    }
    if (e.key !== STORAGE_KEY) return;
    state = loadState();
    if ($('#modal-root').innerHTML.trim()) {
      pendingStorageRefresh = true;
      toast('Workspace changed in another tab. Close this dialog to refresh.', 5000);
      return;
    }
    renderRoute();
    toast('Workspace updated from another tab');
  });
  window.addEventListener('hashchange', renderRoute);
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
  initSpace();
  renderRoute();
})();
