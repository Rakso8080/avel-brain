/* AVEL BRAIN — Local Edition
 * Static, browser-only workspace. All data is saved in localStorage.
 * AI features call the provider the user configures, directly from the browser.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'avel-brain-local-v1';
  const CURRENCIES = ['USD', 'EUR', 'NOK', 'GBP', 'SEK', 'DKK', 'CAD', 'AUD'];
  const IDEA_STATUSES = [
    ['seed', 'Seed'],
    ['exploring', 'Exploring'],
    ['validated', 'Validated'],
    ['building', 'Building'],
    ['parked', 'Parked'],
  ];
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
  };
  function svgIcon(name, size = 17) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }
  function statusLabel(v) {
    const f = IDEA_STATUSES.find(([k]) => k === v);
    return f ? f[1] : 'Seed';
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
      settings: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: '', apiKey: '' },
      ideas: [],
      projects: [],
      tasks: [],
      notes: [],
      simulations: [],
      activity: [],
      chat: [],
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
    const settings = {
      provider,
      baseUrl: provider === 'openai' ? txt(st.baseUrl, 500).trim() : '',
      model: txt(st.model, 200).trim(),
      apiKey: txt(st.apiKey, 1000).trim(),
    };
    const usage = {
      requests: Math.max(0, Math.round(numOr(us.requests, 0))),
      input_tokens: Math.max(0, Math.round(numOr(us.input_tokens, 0))),
      output_tokens: Math.max(0, Math.round(numOr(us.output_tokens, 0))),
    };
    return { version: 1, workspace, settings, ideas, projects, tasks, notes, simulations, activity, chat, usage };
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
  function logActivity(action, summary) {
    state.activity.unshift({ id: uid(), action, summary, at: now() });
    state.activity = state.activity.slice(0, 200);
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
      if (state.workspace.onboarded) renderShell();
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
  function aiConfigured(cfg = state.settings) {
    if (!cfg || !String(cfg.model || '').trim()) return false;
    const provider = cfg.provider || 'openai';
    if (provider === 'openai') {
      const base = String(cfg.baseUrl || '').trim();
      if (!base) return false;
      if (!String(cfg.apiKey || '').trim() && !isLocalBase(base)) return false;
      return true;
    }
    return !!String(cfg.apiKey || '').trim();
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
  function apiError(data, status) {
    const d = data || {};
    const msg =
      (d.error && d.error.message) ||
      d.message ||
      (typeof d.error === 'string' ? d.error : '') ||
      (typeof d.raw === 'string' ? d.raw.slice(0, 200) : '') ||
      `HTTP ${status}`;
    return `AI provider error (${status}): ${String(msg).slice(0, 300)}`;
  }
  async function aiRequest(cfg, { system = '', messages = [], temperature = 0.4, maxTokens = 1800, count = true } = {}) {
    if (!aiConfigured(cfg)) throw new Error('No AI provider is configured. Add a provider, model and API key in Settings (Ollama on localhost needs no key).');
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
        if (!res.ok) throw new Error(apiError(data, res.status));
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
        if (!res.ok) throw new Error(apiError(data, res.status));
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
        if (!res.ok) throw new Error(apiError(data, res.status));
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
  async function aiStream(cfg, { system = '', messages = [], temperature = 0.4, maxTokens = 1200, onDelta, signal } = {}) {
    if (!aiConfigured(cfg)) throw new Error('No AI provider is configured. Add a provider, model and API key in Settings (Ollama on localhost needs no key).');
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
          throw new Error(apiError(data, res.status));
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
          throw new Error(apiError(data, res.status));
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
          throw new Error(apiError(data, res.status));
        }
        const ctype = String(res.headers.get('content-type') || '').toLowerCase();
        if (ctype.includes('application/json')) {
          const data = await readJson(res);
          if (data.error) throw new Error(apiError(data, 200));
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
        throw new Error(
          'Could not reach the AI provider. Check the base URL, your internet connection, and whether the provider allows direct browser requests (CORS). For Ollama, start it with OLLAMA_ORIGINS=*.'
        );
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
      const res = await aiRequest(cfg, {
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

  /* ───────────────────────────── onboarding ───────────────────────────── */

  let onboardStep = 1;
  const onboardDraft = { owner: '', workspace: '', language: 'en', currency: 'USD' };

  function renderOnboarding() {
    const app = $('#app');
    const brand = `<div class="brand"><div class="brand-mark">${svgIcon('spark', 19)}</div><div><div class="brand-name">AVEL BRAIN</div><div class="brand-sub">Local Edition</div></div></div>`;
    if (onboardStep === 1) {
      app.innerHTML = `<div class="onboard"><div class="onboard-card glass">${brand}<div class="steps"><i class="on"></i><i></i></div>
        <h1>Welcome to your new Business Brain.</h1>
        <p class="lead">Set up your private workspace. Everything you add stays in this browser (local storage) — no server and no account needed.</p>
        <form id="ob1">
          <label class="field"><span class="lbl">Your name</span><input class="input" name="owner" required maxlength="80" placeholder="e.g. Alex" value="${esc(onboardDraft.owner)}" autocomplete="name"></label>
          <label class="field"><span class="lbl">Workspace name</span><input class="input" name="workspace" required maxlength="80" placeholder="e.g. Avel Agency" value="${esc(onboardDraft.workspace)}"></label>
          <div class="form-row">
            <label class="field"><span class="lbl">Currency</span><select class="input" name="currency">${CURRENCIES.map((c) => `<option value="${c}" ${onboardDraft.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
            <label class="field"><span class="lbl">Language</span><select class="input" name="language"><option value="en" ${onboardDraft.language === 'en' ? 'selected' : ''}>English</option><option value="nb" ${onboardDraft.language === 'nb' ? 'selected' : ''}>Norsk</option></select></label>
          </div>
          <div class="actions"><button class="btn btn-primary" type="submit">Continue →</button></div>
        </form>
        <p class="hint" style="margin-top:16px">Your data is saved only in this browser. Use Settings → Export to keep a copy.</p>
      </div></div>`;
      $('#ob1').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        onboardDraft.owner = String(fd.get('owner') || '').trim();
        onboardDraft.workspace = String(fd.get('workspace') || '').trim();
        onboardDraft.currency = String(fd.get('currency') || 'USD');
        onboardDraft.language = String(fd.get('language') || 'en');
        if (!onboardDraft.owner || !onboardDraft.workspace) return;
        onboardStep = 2;
        renderOnboarding();
      });
      return;
    }
    const s = state.settings;
    app.innerHTML = `<div class="onboard"><div class="onboard-card glass">${brand}<div class="steps"><i class="on"></i><i class="on"></i></div>
      <h1>Connect your AI provider</h1>
      <p class="lead">Optional but recommended. The Brain chat and idea analysis use your own AI key. The key stays in this browser and is sent only to the provider you choose.</p>
      <form id="ob2">
        <label class="field"><span class="lbl">Provider</span><select class="input" name="provider" id="ob-provider">
          <option value="openai" ${s.provider === 'openai' ? 'selected' : ''}>OpenAI or OpenAI-compatible (OpenRouter, Groq, Ollama…)</option>
          <option value="anthropic" ${s.provider === 'anthropic' ? 'selected' : ''}>Anthropic (Claude)</option>
          <option value="gemini" ${s.provider === 'gemini' ? 'selected' : ''}>Google Gemini</option>
        </select></label>
        <label class="field"><span class="lbl">Base URL (OpenAI-compatible only)</span><input class="input" name="baseUrl" value="${esc(s.provider === 'openai' ? s.baseUrl || 'https://api.openai.com/v1' : '')}" placeholder="https://api.openai.com/v1"><span class="hint">OpenAI: https://api.openai.com/v1 · Ollama: http://localhost:11434/v1 (start Ollama with OLLAMA_ORIGINS=*; no API key needed on localhost). Used only for OpenAI-compatible providers; Anthropic and Gemini use their official endpoints.</span></label>
        <label class="field"><span class="lbl">Model</span><input class="input" name="model" value="${esc(s.model || '')}" placeholder="e.g. gpt-4o-mini, claude-3-5-haiku-latest, gemini-2.0-flash"></label>
        <label class="field"><span class="lbl">API key</span><input class="input" type="password" name="apiKey" value="${esc(s.apiKey || '')}" placeholder="Paste your key" autocomplete="off"><span class="hint">Not needed for Ollama on localhost.</span></label>
        <div id="ob-test-out" class="note" style="display:none;margin-bottom:12px"></div>
        <div class="actions"><button class="btn btn-primary" type="submit">Finish setup</button><button class="btn" type="button" id="ob-test">Test connection</button><button class="btn btn-ghost" type="button" id="ob-skip">Skip for now</button></div>
      </form>
      <p class="hint" style="margin-top:16px">You can change this later in Settings. This static edition has no server: AI requests go straight from your browser to the provider.</p>
    </div></div>`;
    const form = $('#ob2');
    syncProviderFields(form);
    $('#ob-provider').addEventListener('change', () => syncProviderFields(form));
    const finish = (cfg) => {
      const snap = JSON.stringify(state);
      if (cfg) state.settings = cfg;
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
    $('#ob-test').addEventListener('click', () => runConnectionTest(aiConfigFromForm(form), $('#ob-test-out'), $('#ob-test')));
    $('#ob-skip').addEventListener('click', () => finish(aiConfigFromForm(form)));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const cfg = aiConfigFromForm(form);
      const hasAny = !!(cfg.model || cfg.apiKey || (cfg.provider === 'openai' && cfg.baseUrl && cfg.baseUrl !== 'https://api.openai.com/v1'));
      if (hasAny && !aiConfigured(cfg)) {
        toast('Add the model, base URL and API key (Ollama on localhost needs no key), or click “Skip for now”.', 5000);
        return;
      }
      finish(aiConfigured(cfg) ? cfg : null);
    });
  }

  /* ───────────────────────────── shell & router ───────────────────────────── */

  const NAV = [
    ['', 'Dashboard', 'home'],
    ['brain', 'Central Brain', 'brain'],
    ['ideas', 'Ideas', 'bulb'],
    ['projects', 'Projects', 'folder'],
    ['knowledge', 'Knowledge', 'book'],
    ['analytics', 'Analytics', 'pulse'],
    ['simulator', 'Simulator', 'chart'],
    ['settings', 'Settings', 'gear'],
  ];
  const VIEW_TITLES = {
    '': 'Dashboard',
    brain: 'Central Brain',
    ideas: 'Ideas',
    projects: 'Projects',
    knowledge: 'Knowledge',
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
    const active = currentRoute();
    const app = $('#app');
    app.innerHTML = `<div class="layout">
      <aside class="sidebar" id="sidebar">
        <div class="brand"><div class="brand-mark">${svgIcon('spark', 19)}</div><div><div class="brand-name">AVEL BRAIN</div><div class="brand-sub">Local Edition</div></div></div>
        <div class="nav-label">Workspace</div>
        ${NAV.map(([key, label, ic]) => `<a class="nav-item ${active === key ? 'active' : ''}" href="#/${key}">${svgIcon(ic)}<span>${label}</span></a>`).join('')}
        <div class="sidebar-foot">Data stays in this browser.<br>AI calls go from your browser to your provider.</div>
      </aside>
      <div class="nav-backdrop" id="nav-backdrop"></div>
      <div class="content">
        <header class="topbar">
          <div style="display:flex;align-items:center;gap:8px">
            <button class="btn btn-icon menu-btn" id="menu-btn" aria-label="Menu">${svgIcon('menu')}</button>
            <h2>${esc(VIEW_TITLES[active] || 'Dashboard')}</h2>
          </div>
          <div class="topbar-right"><button class="btn btn-sm search-btn" id="open-palette" aria-label="Search workspace">${svgIcon('search', 14)}<span class="sb-label">Search…</span><kbd>⌘K</kbd></button><span class="chip">${esc(state.workspace.name || 'Workspace')}</span><span class="chip blue">Local browser storage</span></div>
        </header>
        <main class="main" id="main"></main>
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
      brain: viewBrain,
      ideas: viewIdeas,
      projects: viewProjects,
      knowledge: viewKnowledge,
      analytics: viewAnalytics,
      simulator: viewSimulator,
      settings: viewSettings,
    };
    (views[active] || viewDashboard)(main);
  }
  function renderRoute() {
    closeModal();
    document.body.classList.remove('nav-open');
    if (!state.workspace.onboarded) {
      renderOnboarding();
      return;
    }
    renderShell();
  }

  /* ───────────────────────────── dashboard ───────────────────────────── */

  function statTile(label, value, sub) {
    return `<div class="glass stat"><div class="k">${esc(label)}</div><div class="v">${esc(String(value))}</div><div class="s">${esc(sub)}</div></div>`;
  }
  function insightBars() {
    if (!state.ideas.length && !state.tasks.length) return `<div class="hint">Insights appear when you add ideas and projects.</div>`;
    const counts = IDEA_STATUSES.map(([k, label]) => ({ label, n: state.ideas.filter((i) => (i.status || 'seed') === k).length })).filter((x) => x.n > 0);
    const max = Math.max(1, ...counts.map((c) => c.n));
    const done = state.tasks.filter((t) => t.done).length;
    const open = state.tasks.length - done;
    return (
      counts
        .map(
          (c) =>
            `<div class="dim" style="grid-template-columns:96px 1fr 28px;margin-bottom:7px"><span>${esc(c.label)}</span><span class="bar"><i style="width:${Math.round((c.n / max) * 100)}%"></i></span><span class="val">${c.n}</span></div>`
        )
        .join('') + (state.tasks.length ? `<div class="hint" style="margin-top:8px">Tasks: ${done} done, ${open} open.</div>` : '')
    );
  }
  function viewDashboard(main) {
    const s = state;
    const openTasks = s.tasks.filter((t) => !t.done).length;
    const analyzed = s.ideas.filter((i) => i.analysis).length;
    const suggestions = [];
    if (!aiConfigured()) {
      suggestions.push({ title: 'Connect an AI provider', text: 'Chat and idea analysis need your own AI key. It stays in this browser.', link: '#/settings', cta: 'Open settings' });
    }
    if (s.ideas.length === 0) {
      suggestions.push({ title: 'Capture your first idea', text: 'Write down one idea. You can analyze it with AI afterwards.', link: '#/ideas', cta: 'New idea' });
    } else if (analyzed < s.ideas.length) {
      suggestions.push({
        title: `Analyze ${s.ideas.length - analyzed} idea${s.ideas.length - analyzed === 1 ? '' : 's'}`,
        text: 'Structured analysis shows strengths, risks and next steps. It needs a connected AI provider.',
        link: '#/ideas',
        cta: 'Open ideas',
      });
    }
    if (s.projects.length === 0) {
      suggestions.push({ title: 'Plan your first project', text: 'Create a project and break it into small tasks.', link: '#/projects', cta: 'Open projects' });
    }
    if (s.notes.length === 0) {
      suggestions.push({ title: 'Add business knowledge', text: 'Save notes or text files. The Brain uses them as context.', link: '#/knowledge', cta: 'Add note' });
    }
    if (!suggestions.length) {
      suggestions.push({ title: 'Ask the Brain what to focus on', text: 'It reads your ideas, projects and notes to answer with your own context.', link: '#/brain', cta: 'Open Brain' });
    }
    main.innerHTML = `
      <section class="hero glass">
        <div>
          <span class="chip cyan" style="margin-bottom:10px">${esc(s.workspace.currency)} · ${s.workspace.language === 'nb' ? 'Norsk' : 'English'}</span>
          <h1>Good to see you, ${esc(s.workspace.owner || 'there')}.</h1>
          <p>This is your private business workspace in this browser. AI features use your own provider; nothing is sent anywhere else.</p>
        </div>
        <canvas id="brain-canvas" aria-hidden="true"></canvas>
      </section>
      <div class="grid stats">
        ${statTile('Ideas', s.ideas.length, `${analyzed} analyzed`)}
        ${statTile('Projects', s.projects.length, `${openTasks} open task${openTasks === 1 ? '' : 's'}`)}
        ${statTile('Knowledge', s.notes.length, 'saved notes')}
        ${statTile('AI requests', s.usage.requests, `${num(s.usage.input_tokens + s.usage.output_tokens)} tokens`)}
      </div>
      <div class="grid two-col">
        <div>
          <div class="section-title">Suggested next steps</div>
          <div class="glass card">
            ${suggestions
              .map(
                (sg) =>
                  `<div class="suggestion"><div><strong>${esc(sg.title)}</strong><span>${esc(sg.text)}</span></div><a class="btn btn-sm" href="${sg.link}">${esc(sg.cta)}</a></div>`
              )
              .join('')}
          </div>
          <div class="section-title">Quick actions</div>
          <div class="glass card" style="display:flex;gap:9px;flex-wrap:wrap">
            <a class="btn btn-primary" href="#/ideas">${svgIcon('plus', 15)} New idea</a>
            <a class="btn" href="#/projects">${svgIcon('plus', 15)} New project</a>
            <a class="btn" href="#/knowledge">${svgIcon('plus', 15)} Add note</a>
            <a class="btn" href="#/brain">${svgIcon('spark', 15)} Ask Brain</a>
            <a class="btn" href="#/analytics">${svgIcon('pulse', 15)} Analytics</a>
          </div>
          <p class="hint" style="margin-top:10px">Tip: press <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> to search ideas, projects, notes and tasks from anywhere.</p>
        </div>
        <div>
          <div class="section-title">Recent activity</div>
          <div class="glass card">
            ${
              s.activity.length
                ? s.activity
                    .slice(0, 8)
                    .map(
                      (a) =>
                        `<div class="list-item"><div><div style="font-size:13.5px">${esc(a.summary)}</div><div class="hint">${esc(relTime(a.at))}</div></div><span class="chip">${esc(String(a.action || '').split('.')[0])}</span></div>`
                    )
                    .join('')
                : `<div class="hint">No activity yet. Your actions appear here.</div>`
            }
          </div>
          <div class="section-title">Workspace insights</div>
          <div class="glass card">${insightBars()}</div>
        </div>
      </div>`;
    drawBrainCanvas($('#brain-canvas'));
  }

  function drawBrainCanvas(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
    };
    resize();
    const nodes = [];
    state.ideas.slice(0, 7).forEach((i) => nodes.push({ id: i.id, type: 'idea' }));
    state.projects.slice(0, 5).forEach((p) => nodes.push({ id: p.id, type: 'project' }));
    state.notes.slice(0, 4).forEach((n) => nodes.push({ id: n.id, type: 'note' }));
    const colors = { idea: '#7fe3ff', project: '#5b9dff', note: '#a78bfa' };
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hash = (s) => {
      let h = 0;
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
      return h;
    };
    let raf = 0;
    const draw = (t) => {
      if (!canvas.isConnected) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      const base = Math.min(w, h) * 0.36;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, base * 1.35);
      g.addColorStop(0, 'rgba(127,227,255,0.85)');
      g.addColorStop(0.35, 'rgba(91,157,255,0.32)');
      g.addColorStop(1, 'rgba(91,157,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, base * 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eaf6ff';
      ctx.beginPath();
      ctx.arc(cx, cy, base * 0.12, 0, Math.PI * 2);
      ctx.fill();
      const n = nodes.length;
      nodes.forEach((node, i) => {
        const hv = hash(node.id);
        const ang = (i / Math.max(1, n)) * Math.PI * 2 + ((hv % 100) / 100) * 0.9 + t * 0.00004 * ((hv % 5) + 1);
        const rad = base * (0.72 + ((hv >> 3) % 35) / 100);
        const x = cx + Math.cos(ang) * rad;
        const y = cy + Math.sin(ang) * rad * 0.82;
        ctx.strokeStyle = 'rgba(140,180,255,0.22)';
        ctx.lineWidth = Math.max(1, dpr * 0.7);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(x, y);
        ctx.stroke();
        const r = Math.max(2.5 * dpr, base * 0.055 + (hv % 3) * dpr);
        const pulse = reduce ? 0.9 : 0.72 + 0.28 * Math.sin(t * 0.0016 + i);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.beginPath();
        ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = colors[node.type];
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      });
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    if (reduce) {
      draw(0);
    } else {
      raf = requestAnimationFrame(draw);
      const watch = setInterval(() => {
        if (!canvas.isConnected) {
          clearInterval(watch);
          cancelAnimationFrame(raf);
        }
      }, 1500);
    }
  }

  /* ───────────────────────────── ideas ───────────────────────────── */

  let ideasQuery = '';
  function analysisHtml(a) {
    const verdictLabel = {
      promising: 'Promising',
      promising_with_risks: 'Promising with risks',
      weak: 'Weak',
      insufficient_info: 'Needs more info',
    };
    const list = (title, items) => (items && items.length ? `<div class="section-title" style="margin:14px 0 4px">${esc(title)}</div><ul class="clean">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
    return `<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line)">
      <div class="score-hero"><span class="big">${esc(String(a.overall_score))}<small>/10</small></span><div><strong style="font-family:var(--display);font-size:15px;display:block">AI analysis</strong><span class="verdict ${esc(a.verdict)}">${esc(verdictLabel[a.verdict] || a.verdict)}</span></div></div>
      ${a.summary ? `<p style="font-size:13.5px;color:#dbe5f3">${esc(a.summary)}</p>` : ''}
      <div class="dims">
        ${(a.dimensions || [])
          .map((d) => {
            const key = String(d.key).replace(/_/g, ' ');
            const basis = ['evidence', 'assumption', 'estimate'].includes(d.basis) ? d.basis : 'estimate';
            const score = clamp(Number(d.score) || 0, 0, 10);
            return `<div class="dim-row"><div class="dim"><span style="text-transform:capitalize;color:var(--muted)">${esc(key)}</span><span class="bar"><i style="width:${clamp(score * 10, 0, 100)}%"></i></span><span class="val">${esc(String(d.score))}</span></div>${d.assessment ? `<div class="dim-note"><span class="basis ${basis}">${basis}</span>${esc(d.assessment)}</div>` : ''}</div>`;
          })
          .join('')}
      </div>
      <div class="hint" style="margin-top:10px">Basis labels: <span class="basis evidence">evidence</span> stated in the idea · <span class="basis assumption">assumption</span> untested belief · <span class="basis estimate">estimate</span> model estimate.</div>
      ${list('Strengths', a.strengths)}
      ${list('Weaknesses', a.weaknesses)}
      ${list('Next steps', a.next_steps)}
      <div class="hint" style="margin-top:12px">Model: ${esc(a.model || 'unknown')} · ${esc(fmtDate(a.analyzed_at))}</div>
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
      const res = await aiRequest(state.settings, {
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
      logActivity('idea.studio', `${meta.label} result saved for idea: ${target.name}`);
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
    state.projects.unshift({
      id: uid(),
      name: target.name.slice(0, 150),
      description: [target.description, target.solution ? 'Solution: ' + target.solution : ''].filter(Boolean).join('\n\n').slice(0, 3900),
      targetDate: '',
      ideaId: target.id,
      createdAt: now(),
    });
    if (['seed', 'exploring', 'validated'].includes(target.status || 'seed')) target.status = 'building';
    target.updatedAt = now();
    logActivity('project.created', `Project created from idea: ${target.name}`);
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
        const res = await aiRequest(state.settings, {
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
          state.ideas.unshift({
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
          });
          logActivity('idea.combined', `Ideas combined: ${combined.a.name} + ${combined.b.name}`);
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

  function viewIdeas(main) {
    main.innerHTML = `<div class="page-head"><div><h1>Ideas</h1><p>Capture ideas, analyze them with AI, run the idea studio and combine two ideas.</p></div><div class="page-actions"><button class="btn" id="combine-ideas-btn" ${state.ideas.length < 2 ? 'disabled' : ''}>${svgIcon('link', 15)} Combine</button><button class="btn btn-primary" id="new-idea-btn">${svgIcon('plus', 15)} New idea</button></div></div><div class="toolbar"><input class="input" id="ideas-search" placeholder="Search ideas…" value="${esc(ideasQuery)}" aria-label="Search ideas"></div><div id="ideas-list"></div>`;
    const list = $('#ideas-list', main);
    const draw = () => {
      const combineBtn = $('#combine-ideas-btn', main);
      if (combineBtn) combineBtn.disabled = state.ideas.length < 2;
      const q = ideasQuery.trim().toLowerCase();
      const items = state.ideas
        .filter((i) => !q || [i.name, i.description, i.category, i.problem, i.solution].some((v) => String(v || '').toLowerCase().includes(q)))
        .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      if (!items.length) {
        list.innerHTML = `<div class="empty"><strong>${state.ideas.length ? 'No ideas match your search.' : 'No ideas yet.'}</strong>${state.ideas.length ? 'Try another word.' : 'Click “New idea” and describe it in your own words.'}</div>`;
        return;
      }
      list.innerHTML = `<div class="grid cards">${items
        .map((i) => {
          const a = i.analysis;
          return `<article class="glass idea-card" data-id="${esc(i.id)}" tabindex="0" role="button" aria-label="Open idea ${esc(i.name)}">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="chip blue">${esc(i.category || 'General')}</span><span class="chip">${esc(statusLabel(i.status))}</span></div>
            <h3>${esc(i.name)}</h3>
            <div class="desc">${esc(i.description || 'No description yet.')}</div>
            <div class="meta"><span>${esc(relTime(i.updatedAt))}</span>${a ? `<span class="score">${esc(String(a.overall_score))}/10</span>` : '<span>Not analyzed</span>'}</div>
          </article>`;
        })
        .join('')}</div>`;
    };
    $('#new-idea-btn', main).addEventListener('click', () => ideaForm(null, draw));
    $('#combine-ideas-btn', main).addEventListener('click', () => combineIdeas(draw));
    $('#ideas-search', main).addEventListener('input', (e) => {
      ideasQuery = e.target.value;
      draw();
    });
    list.addEventListener('click', (e) => {
      const card = e.target.closest('.idea-card');
      if (card) ideaDetail(card.dataset.id, draw);
    });
    list.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('.idea-card');
        if (card) {
          e.preventDefault();
          ideaDetail(card.dataset.id, draw);
        }
      }
    });
    draw();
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
        logActivity('idea.updated', `Idea updated: ${name}`);
      } else {
        state.ideas.unshift({ id: uid(), ...data, analysis: null, createdAt: now(), updatedAt: now() });
        logActivity('idea.created', `Idea created: ${name}`);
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
        ${studioHtml(idea)}
        <div id="analysis-error" class="note err" style="display:none;margin-top:12px"></div></div>
        <div class="modal-foot"><button class="btn btn-danger" id="idea-del">${svgIcon('trash', 14)} Delete</button><span style="flex:1"></span><button class="btn" id="idea-project">${svgIcon('folder', 14)} ${linkedProject(idea) ? 'Open project' : 'Convert to project'}</button><button class="btn" id="idea-edit">Edit</button><button class="btn btn-primary" id="idea-analyze" ${aiConfigured() ? '' : 'disabled'}>${svgIcon('spark', 14)} ${a ? 'Analyze again' : 'Analyze with AI'}</button></div>`,
        { wide: true }
      );
      $('#modal-root').dataset.ideaId = id;
      $('#idea-project').addEventListener('click', () => convertIdeaToProject(idea));
      $$('[data-studio]', $('#modal-root')).forEach((b) => b.addEventListener('click', () => runStudio(id, b.dataset.studio, refresh, render)));
      $$('[data-studio-del]', $('#modal-root')).forEach((b) =>
        b.addEventListener('click', () => {
          const cur = state.ideas.find((i) => i.id === id);
          if (!cur) return;
          const snap = JSON.stringify(state);
          cur.studio = (cur.studio || []).filter((o) => o.id !== b.dataset.studioDel);
          cur.updatedAt = now();
          logActivity('idea.studio', `Studio result removed for idea: ${cur.name}`);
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
          logActivity('idea.deleted', `Idea deleted: ${cur.name}`);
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
          const res = await aiRequest(state.settings, {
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
          logActivity('idea.analyzed', `Idea analyzed: ${target.name} (${overall}/10)`);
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
      list.innerHTML = state.projects
        .map((p) => {
          const tasks = state.tasks.filter((t) => t.projectId === p.id);
          const done = tasks.filter((t) => t.done).length;
          const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
          return `<article class="glass project-card" data-id="${esc(p.id)}">
            <div class="project-head">
              <div><h3>${esc(p.name)}</h3>${p.description ? `<div style="font-size:13px;margin-top:4px;color:var(--muted)">${esc(p.description)}</div>` : ''}</div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <span class="chip">${tasks.length ? `${done}/${tasks.length} tasks` : 'No tasks'}</span>
                ${p.targetDate ? `<span class="chip blue">Target ${esc(p.targetDate)}</span>` : ''}
                ${p.ideaId ? '<span class="chip violet">From idea</span>' : ''}
                <button class="btn btn-sm" data-plan-project="${esc(p.id)}" ${aiConfigured() ? '' : 'disabled title="Connect an AI provider in Settings to plan with AI"'}>${svgIcon('spark', 13)} Plan with AI</button>
                <button class="btn btn-sm btn-danger" data-del-project="${esc(p.id)}">${svgIcon('trash', 13)} Delete</button>
              </div>
            </div>
            <div class="progress"><i style="width:${pct}%"></i></div>
            <div style="font-size:12px;color:var(--faint);margin-bottom:8px">${pct}% complete</div>
            ${tasks
              .map(
                (t) =>
                  `<div class="task ${t.done ? 'done' : ''}"><input type="checkbox" data-toggle-task="${esc(t.id)}" ${t.done ? 'checked' : ''} aria-label="Toggle task ${esc(t.title)}"><span class="t">${esc(t.title)}</span><button class="btn btn-sm btn-ghost btn-icon" data-del-task="${esc(t.id)}" aria-label="Delete task">${svgIcon('trash', 13)}</button></div>`
              )
              .join('')}
            <form class="add-task" data-add-task="${esc(p.id)}"><input class="input" name="title" placeholder="Add a task…" maxlength="180" required autocomplete="off"><button class="btn btn-sm" type="submit">Add</button></form>
          </article>`;
        })
        .join('');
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
      logActivity('task.created', `Task added: ${title}`);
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
      logActivity('task.updated', `Task ${cb.checked ? 'completed' : 'reopened'}: ${t.title}`);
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
        if (t) logActivity('task.deleted', `Task deleted: ${t.title}`);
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
          logActivity('project.deleted', `Project deleted: ${p.name}`);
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
      state.projects.unshift({
        id: uid(),
        name,
        description: String(fd.get('description') || '').trim(),
        targetDate: String(fd.get('targetDate') || ''),
        createdAt: now(),
      });
      logActivity('project.created', `Project created: ${name}`);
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
      const res = await aiRequest(state.settings, {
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
        logActivity('project.planned', `${chosen.length} AI-planned task${chosen.length === 1 ? '' : 's'} added to ${project.name}`);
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
  function viewKnowledge(main) {
    main.innerHTML = `<div class="page-head"><div><h1>Knowledge</h1><p>Notes and text files the Brain uses as context. Stored only in this browser.</p></div><div class="page-actions"><button class="btn btn-primary" id="new-note-btn">${svgIcon('plus', 15)} Add note</button></div></div>
      <div class="toolbar"><input class="input" id="notes-search" placeholder="Search notes…" value="${esc(notesQuery)}" aria-label="Search notes"><span class="chip">${state.notes.length} note${state.notes.length === 1 ? '' : 's'}</span><span class="chip amber">Storage used ${esc(storageKb())} KB</span></div>
      <div id="notes-list"></div>`;
    const list = $('#notes-list', main);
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
    $('#new-note-btn', main).addEventListener('click', () => noteForm(draw));
    $('#notes-search', main).addEventListener('input', (e) => {
      notesQuery = e.target.value;
      draw();
    });
    const openFrom = (e) => {
      const card = e.target.closest('.note-card');
      if (card) noteReader(card.dataset.id, draw);
    };
    list.addEventListener('click', openFrom);
    list.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openFrom(e);
      }
    });
    draw();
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
          state.notes.unshift({ id: uid(), title, content: text.slice(0, MAX_NOTE_CHARS), createdAt: now(), updatedAt: now() });
          added += 1;
        } catch {
          skipped += 1;
        }
      }
      if (added) {
        logActivity('note.created', `${added} note${added === 1 ? '' : 's'} added from files`);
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
        logActivity('note.updated', `Note updated: ${title}`);
      } else {
        state.notes.unshift({ id: uid(), title, content, createdAt: now(), updatedAt: now() });
        logActivity('note.created', `Note added: ${title}`);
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
        logActivity('note.deleted', `Note deleted: ${n.title}`);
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
    return [
      `Workspace: "${s.workspace.name}" (owner: ${s.workspace.owner || 'unknown'}; currency: ${s.workspace.currency}; language: ${s.workspace.language === 'nb' ? 'Norwegian' : 'English'}). Today: ${new Date().toISOString().slice(0, 10)}.`,
      `IDEAS (${s.ideas.length}):\n${ideas.join('\n') || '(none)'}`,
      `PROJECTS (${s.projects.length}):\n${projects.join('\n') || '(none)'}`,
      `NOTES (${s.notes.length}):\n${notes.join('\n') || '(none)'}`,
    ].join('\n\n');
  }
  function viewBrain(main) {
    const configured = aiConfigured();
    const prompts = ['What should I focus on today?', 'Review my ideas and pick the strongest one', 'What are my open tasks?'];
    main.innerHTML = `<div class="page-head"><div><h1>Central Brain</h1><p>Ask questions about your workspace. Answers use the ideas, projects and notes saved here.</p></div><div class="page-actions"><button class="btn btn-sm" id="clear-chat">Clear chat</button></div></div>
      <div class="glass chat-wrap">
        <div class="chat-top"><span class="chip cyan">${svgIcon('spark', 13)} ${configured ? esc(state.settings.model) : 'No AI provider'}</span><span class="hint">Context: ${state.ideas.length} ideas · ${state.projects.length} projects · ${state.notes.length} notes</span></div>
        <div class="chat-log" id="chat-log"></div>
        ${
          configured
            ? `<div class="chat-prompts">${prompts.map((p) => `<button class="btn btn-sm" type="button" data-prompt="${esc(p)}">${esc(p)}</button>`).join('')}</div>
               <form class="chat-form" id="chat-form"><textarea class="input" id="chat-input" placeholder="Ask the Brain…" rows="1" maxlength="4000"></textarea><button class="btn chat-stop" type="button" id="chat-stop">${svgIcon('stop', 14)} Stop</button><button class="btn btn-primary" type="submit" id="chat-send">${svgIcon('send', 15)} Send</button></form>`
            : `<div class="chat-lock"><span>Connect your own AI provider in Settings to chat with the Brain. Your key stays in this browser. Ollama on localhost needs no key.</span><a class="btn btn-primary btn-sm" href="#/settings">Open settings</a></div>`
        }
      </div>`;
    const log = $('#chat-log', main);
    const drawChat = () => {
      if (!state.chat.length) {
        log.innerHTML = `<div class="empty" style="margin:auto 0"><strong>Ask your Business Brain anything.</strong>${configured ? 'It answers with the ideas, projects and notes saved in this browser.' : 'Add an AI provider in Settings first.'}</div>`;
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
        const res = await aiStream(state.settings, {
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
        if (err && err.name === 'AbortError') {
          if (streamText.trim()) {
            const snapStop = JSON.stringify(state);
            state.chat.push({ role: 'assistant', content: streamText, model: state.settings.model, at: now(), stopped: true });
            if (!save(snapStop)) {
              state.chat.push({ role: 'assistant', content: streamText, model: state.settings.model, at: now(), stopped: true });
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
            state.chat.push({ role: 'assistant', content: streamText, model: state.settings.model, at: now(), stopped: true });
            if (!save(snapPart)) state.chat.push({ role: 'assistant', content: streamText, model: state.settings.model, at: now(), stopped: true });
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
    const donut = tasksTotal ? `conic-gradient(#4f8dff 0 ${taskPct}%, rgba(255,255,255,0.08) ${taskPct}% 100%)` : 'rgba(255,255,255,0.08)';
    main.innerHTML = `<div class="page-head"><div><h1>Analytics</h1><p>Real numbers from your local workspace. No estimates and no fake data.</p></div></div>
      <div class="kpi-row">
        ${statTile('Ideas', s.ideas.length, `${analyzed.length} analyzed`)}
        ${statTile('Average idea score', avgScore == null ? '—' : avgScore + '/10', analyzed.length ? `from ${analyzed.length} AI analyses` : 'run an AI analysis first')}
        ${statTile('Tasks completed', tasksTotal ? taskPct + '%' : '—', tasksTotal ? `${tasksDone} of ${tasksTotal} tasks` : 'no tasks yet')}
        ${statTile('AI tokens', num(tokens), `${s.usage.requests} request${s.usage.requests === 1 ? '' : 's'} · ${storageKb()} KB stored`)}
      </div>
      <div class="chart-grid">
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
            ? `<div class="donut-wrap"><div class="donut" style="background:${donut}"><div class="dv">${taskPct}%<small>done</small></div></div><div class="donut-legend"><span><i style="background:#4f8dff"></i>${tasksDone} completed</span><span><i style="background:rgba(255,255,255,0.18)"></i>${tasksTotal - tasksDone} open</span>${s.projects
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
      ['base', '#5b9dff', 'Base'],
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
    svg += `<text x="${padL}" y="${H - 6}" fill="#8493a8" font-size="11">Month 1</text><text x="${W - padR}" y="${H - 6}" text-anchor="end" fill="#8493a8" font-size="11">Month ${result.base.rows.length}</text></svg>`;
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
        state.simulations.unshift({ id: uid(), name, inputs: { ...simInputs }, ideaId: simInputs.ideaId || '', results: simResult, at: now() });
        logActivity('simulation.saved', `Simulation saved: ${name}`);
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
          logActivity('simulation.deleted', `Simulation deleted: ${s.name}`);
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

  /* ───────────────────────────── settings ───────────────────────────── */

  function exportWorkspace() {
    try {
      const safe = JSON.parse(JSON.stringify(state));
      safe.settings = { ...safe.settings, apiKey: '' };
      const payload = JSON.stringify({ ...safe, exportedAt: now(), exportedFrom: 'avel-brain-local-edition', includesApiKey: false }, null, 2);
      downloadBlob(`avel-brain-local-${new Date().toISOString().slice(0, 10)}.json`, payload, 'application/json');
      toast('Export file downloaded. Your API key is not included.');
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
      incoming.settings.apiKey = String((parsed.settings && parsed.settings.apiKey) || '').trim() || state.settings.apiKey || '';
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
      const hasData = [state.ideas, state.projects, state.tasks, state.notes, state.simulations, state.chat].some((list) => list.length > 0);
      if (!hasData) {
        apply();
        return;
      }
      confirmModal(
        'Replace current data?',
        `This backup has ${incoming.ideas.length} idea${incoming.ideas.length === 1 ? '' : 's'}, ${incoming.projects.length} project${incoming.projects.length === 1 ? '' : 's'} and ${incoming.notes.length} note${incoming.notes.length === 1 ? '' : 's'}. Importing replaces everything currently in this browser. Export first if you want to keep a copy.`,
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
    return items;
  }
  function openPalette() {
    if (!state.workspace.onboarded || $('#modal-root').innerHTML.trim()) return;
    const actions = [
      { group: 'Actions', icon: 'plus', title: 'New idea', sub: 'Capture an idea', run: () => ideaForm(null, () => renderShell()) },
      { group: 'Actions', icon: 'plus', title: 'New project', sub: 'Plan work with tasks', run: () => projectForm(() => renderShell()) },
      { group: 'Actions', icon: 'plus', title: 'Add note', sub: 'Save knowledge for the Brain', run: () => noteForm(() => renderShell()) },
      { group: 'Actions', icon: 'brain', title: 'Open Central Brain', sub: 'Chat with your workspace', run: () => go('brain') },
      { group: 'Actions', icon: 'pulse', title: 'Open Analytics', sub: 'See real workspace numbers', run: () => go('analytics') },
      { group: 'Actions', icon: 'chart', title: 'Open Simulator', sub: 'Run a business scenario', run: () => go('simulator') },
      { group: 'Actions', icon: 'gear', title: 'Open Settings', sub: 'AI provider and data', run: () => go('settings') },
      { group: 'Actions', icon: 'download', title: 'Export workspace JSON', sub: 'Backup without your API key', run: () => exportWorkspace() },
    ];
    const data = collectPaletteItems();
    openModal(
      `<div class="palette"><div class="palette-search">${svgIcon('search', 18)}<input id="palette-input" placeholder="Search ideas, projects, notes, tasks, simulations…" autocomplete="off" spellcheck="false" role="combobox" aria-label="Search workspace" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"><kbd>Esc</kbd></div><div class="palette-list" id="palette-list" role="listbox" aria-label="Search results"></div><div class="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> open search</span></div></div>`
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
  function viewSettings(main) {
    const s = state;
    main.innerHTML = `<div class="page-head"><div><h1>Settings</h1><p>Workspace, AI provider and your local data. Nothing leaves this browser unless you call AI or export it.</p></div></div>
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
          <div class="section-title">AI provider</div>
          <form class="glass card" id="ai-form">
            <div class="studio-btns" style="margin-bottom:10px" id="ai-presets">
              <button class="btn btn-sm" type="button" data-preset="openai">OpenAI</button>
              <button class="btn btn-sm" type="button" data-preset="anthropic">Anthropic</button>
              <button class="btn btn-sm" type="button" data-preset="gemini">Google Gemini</button>
              <button class="btn btn-sm" type="button" data-preset="openrouter">OpenRouter</button>
              <button class="btn btn-sm" type="button" data-preset="groq">Groq</button>
              <button class="btn btn-sm" type="button" data-preset="ollama">Ollama (local)</button>
            </div>
            <p class="hint" style="margin:0 0 12px">Presets fill the provider and base URL. After that, enter the model and your API key (not needed for local Ollama).</p>
            <label class="field"><span class="lbl">Provider</span><select class="input" name="provider" id="ai-provider">
              <option value="openai" ${s.settings.provider === 'openai' ? 'selected' : ''}>OpenAI or OpenAI-compatible (OpenRouter, Groq, Ollama…)</option>
              <option value="anthropic" ${s.settings.provider === 'anthropic' ? 'selected' : ''}>Anthropic (Claude)</option>
              <option value="gemini" ${s.settings.provider === 'gemini' ? 'selected' : ''}>Google Gemini</option>
            </select></label>
            <label class="field"><span class="lbl">Base URL (OpenAI-compatible only)</span><input class="input" name="baseUrl" value="${esc(s.settings.provider === 'openai' ? s.settings.baseUrl || '' : '')}" placeholder="https://api.openai.com/v1"><span class="hint">OpenAI: https://api.openai.com/v1 · Ollama: http://localhost:11434/v1 (start Ollama with OLLAMA_ORIGINS=*; no API key needed on localhost). Used only for OpenAI-compatible providers; Anthropic and Gemini use their official endpoints.</span></label>
            <label class="field"><span class="lbl">Model</span><input class="input" name="model" value="${esc(s.settings.model || '')}" placeholder="e.g. gpt-4o-mini, claude-3-5-haiku-latest, gemini-2.0-flash"></label>
            <label class="field"><span class="lbl">API key</span><input class="input" type="password" name="apiKey" value="${esc(s.settings.apiKey || '')}" placeholder="Paste your key" autocomplete="off"><span class="hint">Not needed for Ollama on localhost. Stored only in this browser's local storage. Requests go directly from your browser to the provider. Anyone with access to this browser profile can read it, so use a limited key.</span></label>
            <div id="ai-test-out" class="note" style="display:none;margin-bottom:12px"></div>
            <div class="actions"><button class="btn btn-primary" type="submit">Save AI settings</button><button class="btn" type="button" id="ai-test">Test connection</button></div>
          </form>
        </div>
        <div>
          <div class="section-title">Your data</div>
          <div class="glass card">
            <p class="hint" style="margin-bottom:12px">Everything lives in localStorage of this browser: ${esc(storageKb())} KB used. Export a JSON file to keep a backup or move to another browser. Exports never include your AI API key.</p>
            <div class="actions"><button class="btn" id="export-btn">${svgIcon('download', 14)} Export JSON</button><button class="btn" id="import-btn">${svgIcon('upload', 14)} Import JSON</button><input type="file" id="import-file" accept="application/json,.json" hidden></div>
            <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
            <button class="btn btn-danger" id="reset-btn">${svgIcon('trash', 14)} Reset all local data</button>
          </div>
          <div class="section-title">About this edition</div>
          <div class="glass card"><p class="hint">This is the static local edition of AVEL BRAIN. It runs fully in your browser on GitHub Pages with no server and no database. Ideas, projects, tasks, notes, chat and simulations are real and stored in localStorage. AI answers come from the provider you connect above. Cloud sync, multi-user roles, PDF/Word uploads, email and background agents are not part of this static edition; the full self-hosted version in the GitHub repository adds them.</p></div>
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
      const snap = JSON.stringify(state);
      state.settings = aiConfigFromForm(aiForm);
      if (!save(snap)) return;
      toast('AI settings saved');
    });
    $('#ai-test', main).addEventListener('click', () => runConnectionTest(aiConfigFromForm(aiForm), $('#ai-test-out', main), $('#ai-test', main)));
    const presets = {
      openai: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', placeholder: 'gpt-4o-mini' },
      anthropic: { provider: 'anthropic', baseUrl: '', placeholder: 'claude-3-5-haiku-latest' },
      gemini: { provider: 'gemini', baseUrl: '', placeholder: 'gemini-2.0-flash' },
      openrouter: { provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', placeholder: 'openai/gpt-4o-mini' },
      groq: { provider: 'openai', baseUrl: 'https://api.groq.com/openai/v1', placeholder: 'llama-3.1-8b-instant' },
      ollama: { provider: 'openai', baseUrl: 'http://localhost:11434/v1', placeholder: 'llama3.1' },
    };
    $$('#ai-presets [data-preset]', main).forEach((b) =>
      b.addEventListener('click', () => {
        const p = presets[b.dataset.preset];
        if (!p) return;
        aiForm.querySelector('[name="provider"]').value = p.provider;
        aiForm.querySelector('[name="baseUrl"]').value = p.baseUrl;
        syncProviderFields(aiForm);
        const modelEl = aiForm.querySelector('[name="model"]');
        modelEl.placeholder = 'e.g. ' + p.placeholder;
        modelEl.focus();
        toast(`${b.textContent} preset filled. Enter the model${b.dataset.preset === 'ollama' ? ' (no API key needed for local Ollama)' : ' and your API key'}.`);
      })
    );

    $('#export-btn', main).addEventListener('click', exportWorkspace);
    $('#import-btn', main).addEventListener('click', () => $('#import-file', main).click());
    $('#import-file', main).addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importWorkspaceFile(f);
      e.target.value = '';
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
      if (!state.workspace.onboarded) return;
      openPalette();
    }
  });
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = loadState();
    if ($('#modal-root').innerHTML.trim()) {
      pendingStorageRefresh = true;
      toast('Workspace changed in another tab. Close this dialog to refresh.', 5000);
      return;
    }
    if (state.workspace.onboarded) renderShell();
    else renderOnboarding();
    toast('Workspace updated from another tab');
  });
  window.addEventListener('hashchange', renderRoute);
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
  renderRoute();
})();
