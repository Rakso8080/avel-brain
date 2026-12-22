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
  };
  function svgIcon(name, size = 17) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }
  function statusLabel(v) {
    const f = IDEA_STATUSES.find(([k]) => k === v);
    return f ? f[1] : 'Seed';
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
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const d = defaultState();
      return {
        ...d,
        ...parsed,
        workspace: { ...d.workspace, ...(parsed.workspace || {}) },
        settings: { ...d.settings, ...(parsed.settings || {}) },
        usage: { ...d.usage, ...(parsed.usage || {}) },
        ideas: Array.isArray(parsed.ideas) ? parsed.ideas : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        simulations: Array.isArray(parsed.simulations) ? parsed.simulations : [],
        activity: Array.isArray(parsed.activity) ? parsed.activity : [],
        chat: Array.isArray(parsed.chat) ? parsed.chat : [],
      };
    } catch {
      return defaultState();
    }
  }
  let state = loadState();

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      toast('Browser storage is full. Export your data and remove old items.');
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
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }
  function openModal(html, opts = {}) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-backdrop" data-backdrop><div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
    document.body.classList.add('modal-open');
  }
  function closeModal() {
    $('#modal-root').innerHTML = '';
    document.body.classList.remove('modal-open');
  }
  function confirmModal(title, text, onConfirm, confirmLabel = 'Delete') {
    openModal(
      `<div class="modal-head"><h3>${esc(title)}</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>` +
        `<p style="font-size:13.5px;color:var(--muted)">${esc(text)}</p>` +
        `<div class="modal-foot"><button class="btn" data-close type="button">Cancel</button><button class="btn btn-danger" id="confirm-yes" type="button">${esc(confirmLabel)}</button></div>`
    );
    $('#confirm-yes').addEventListener('click', onConfirm);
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

  function aiConfigured(cfg = state.settings) {
    if (!cfg || !String(cfg.model || '').trim() || !String(cfg.apiKey || '').trim()) return false;
    if ((cfg.provider || 'openai') === 'openai' && !String(cfg.baseUrl || '').trim()) return false;
    return true;
  }
  function aiConfigFromForm(form) {
    const fd = new FormData(form);
    return {
      provider: String(fd.get('provider') || 'openai'),
      baseUrl: String(fd.get('baseUrl') || '').trim(),
      model: String(fd.get('model') || '').trim(),
      apiKey: String(fd.get('apiKey') || '').trim(),
    };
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
    if (!aiConfigured(cfg)) throw new Error('No AI provider is configured. Add a provider, model and API key in Settings.');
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
        const base = String(cfg.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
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
        <label class="field"><span class="lbl">Base URL (OpenAI-compatible only)</span><input class="input" name="baseUrl" value="${esc(s.baseUrl || 'https://api.openai.com/v1')}" placeholder="https://api.openai.com/v1"><span class="hint">OpenAI: https://api.openai.com/v1 · Ollama: http://localhost:11434/v1 (start Ollama with OLLAMA_ORIGINS=*). Ignored for Anthropic and Gemini.</span></label>
        <label class="field"><span class="lbl">Model</span><input class="input" name="model" value="${esc(s.model || '')}" placeholder="e.g. gpt-4o-mini, claude-3-5-haiku-latest, gemini-2.0-flash"></label>
        <label class="field"><span class="lbl">API key</span><input class="input" type="password" name="apiKey" value="${esc(s.apiKey || '')}" placeholder="Paste your key" autocomplete="off"></label>
        <div id="ob-test-out" class="note" style="display:none;margin-bottom:12px"></div>
        <div class="actions"><button class="btn btn-primary" type="submit">Finish setup</button><button class="btn" type="button" id="ob-test">Test connection</button><button class="btn btn-ghost" type="button" id="ob-skip">Skip for now</button></div>
      </form>
      <p class="hint" style="margin-top:16px">You can change this later in Settings. This static edition has no server: AI requests go straight from your browser to the provider.</p>
    </div></div>`;
    const form = $('#ob2');
    const finish = () => {
      state.workspace = {
        name: onboardDraft.workspace,
        owner: onboardDraft.owner,
        language: onboardDraft.language,
        currency: onboardDraft.currency,
        onboarded: true,
        createdAt: now(),
      };
      logActivity('workspace.created', `Workspace created: ${onboardDraft.workspace}`);
      save();
    };
    $('#ob-test').addEventListener('click', () => runConnectionTest(aiConfigFromForm(form), $('#ob-test-out'), $('#ob-test')));
    $('#ob-skip').addEventListener('click', () => {
      state.settings = aiConfigFromForm(form);
      finish();
      if (location.hash !== '#/') history.replaceState(null, '', location.pathname + location.search + '#/');
      renderRoute();
      toast('Welcome to AVEL BRAIN');
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const cfg = aiConfigFromForm(form);
      if (cfg.model && cfg.apiKey) {
        state.settings = cfg;
      } else if (cfg.model || cfg.apiKey) {
        toast('Add both the model and the API key, or click “Skip for now”.');
        return;
      }
      finish();
      if (location.hash !== '#/') history.replaceState(null, '', location.pathname + location.search + '#/');
      renderRoute();
      toast('Welcome to AVEL BRAIN');
    });
  }

  /* ───────────────────────────── shell & router ───────────────────────────── */

  const NAV = [
    ['', 'Dashboard', 'home'],
    ['brain', 'Central Brain', 'brain'],
    ['ideas', 'Ideas', 'bulb'],
    ['projects', 'Projects', 'folder'],
    ['knowledge', 'Knowledge', 'book'],
    ['simulator', 'Simulator', 'chart'],
    ['settings', 'Settings', 'gear'],
  ];
  const VIEW_TITLES = {
    '': 'Dashboard',
    brain: 'Central Brain',
    ideas: 'Ideas',
    projects: 'Projects',
    knowledge: 'Knowledge',
    simulator: 'Simulator',
    settings: 'Settings',
  };
  function currentRoute() {
    const h = location.hash.replace(/^#\/?/, '');
    return h.split('?')[0].split('/')[0] || '';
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
      <div class="content">
        <header class="topbar">
          <div style="display:flex;align-items:center;gap:8px">
            <button class="btn btn-icon menu-btn" id="menu-btn" aria-label="Menu">${svgIcon('menu')}</button>
            <h2>${esc(VIEW_TITLES[active] || 'Dashboard')}</h2>
          </div>
          <div class="topbar-right"><span class="chip">${esc(state.workspace.name || 'Workspace')}</span><span class="chip blue">Local browser storage</span></div>
        </header>
        <main class="main" id="main"></main>
      </div>
    </div>`;
    $('#menu-btn').addEventListener('click', () => document.body.classList.toggle('nav-open'));
    $$('#sidebar .nav-item').forEach((a) => a.addEventListener('click', () => document.body.classList.remove('nav-open')));
    const main = $('#main');
    const views = {
      '': viewDashboard,
      brain: viewBrain,
      ideas: viewIdeas,
      projects: viewProjects,
      knowledge: viewKnowledge,
      simulator: viewSimulator,
      settings: viewSettings,
    };
    (views[active] || viewDashboard)(main);
  }
  function renderRoute() {
    closeModal();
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
          </div>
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
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <strong style="font-family:var(--display);font-size:15px">AI analysis</strong>
        <span class="verdict ${esc(a.verdict)}">${esc(verdictLabel[a.verdict] || a.verdict)}</span>
        <span class="chip blue">${esc(String(a.overall_score))}/10 overall</span>
      </div>
      ${a.summary ? `<p style="font-size:13.5px;color:#dbe5f3">${esc(a.summary)}</p>` : ''}
      <div class="dims">
        ${(a.dimensions || [])
          .map(
            (d) =>
              `<div class="dim"><span style="text-transform:capitalize;color:var(--muted)">${esc(String(d.key).replace(/_/g, ' '))}</span><span class="bar"><i style="width:${clamp(Number(d.score) * 10, 0, 100)}%"></i></span><span class="val" title="basis: ${esc(d.basis)}">${esc(String(d.score))} · ${esc(String(d.basis || '').slice(0, 4))}</span></div>`
          )
          .join('')}
      </div>
      ${list('Strengths', a.strengths)}
      ${list('Weaknesses', a.weaknesses)}
      ${list('Next steps', a.next_steps)}
      <div class="hint" style="margin-top:12px">Model: ${esc(a.model || 'unknown')} · ${esc(fmtDate(a.analyzed_at))} · basis labels: evidence = stated in the idea, assumption = untested belief, estimate = model estimate.</div>
    </div>`;
  }

  function viewIdeas(main) {
    main.innerHTML = `<div class="page-head"><div><h1>Ideas</h1><p>Capture ideas, analyze them with AI and move the best ones forward.</p></div><div class="page-actions"><button class="btn btn-primary" id="new-idea-btn">${svgIcon('plus', 15)} New idea</button></div></div><div class="toolbar"><input class="input" id="ideas-search" placeholder="Search ideas…" value="${esc(ideasQuery)}" aria-label="Search ideas"></div><div id="ideas-list"></div>`;
    const list = $('#ideas-list', main);
    const draw = () => {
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
          return `<article class="glass idea-card" data-id="${i.id}" tabindex="0" role="button" aria-label="Open idea ${esc(i.name)}">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="chip blue">${esc(i.category || 'General')}</span><span class="chip">${esc(statusLabel(i.status))}</span></div>
            <h3>${esc(i.name)}</h3>
            <div class="desc">${esc(i.description || 'No description yet.')}</div>
            <div class="meta"><span>${esc(relTime(i.updatedAt))}</span>${a ? `<span class="score">${esc(String(a.overall_score))}/10</span>` : '<span>Not analyzed</span>'}</div>
          </article>`;
        })
        .join('')}</div>`;
    };
    $('#new-idea-btn', main).addEventListener('click', () => ideaForm(null, draw));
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
      if (existing) {
        Object.assign(existing, data, { updatedAt: now() });
        logActivity('idea.updated', `Idea updated: ${name}`);
      } else {
        state.ideas.unshift({ id: uid(), ...data, analysis: null, createdAt: now(), updatedAt: now() });
        logActivity('idea.created', `Idea created: ${name}`);
      }
      save();
      closeModal();
      toast(existing ? 'Idea saved' : 'Idea created');
      done();
    });
  }

  function ideaDetail(id, refresh) {
    const idea = state.ideas.find((i) => i.id === id);
    if (!idea) return;
    const rows = [
      ['Description', idea.description],
      ['Problem', idea.problem],
      ['Solution', idea.solution],
      ['Target audience', idea.target_audience],
      ['Business model', idea.business_model],
    ].filter(([, val]) => val);
    const render = () => {
      const a = idea.analysis;
      openModal(
        `<div class="modal-head"><div><h3>${esc(idea.name)}</h3><div style="display:flex;gap:6px;margin-top:7px;flex-wrap:wrap"><span class="chip blue">${esc(idea.category || 'General')}</span><span class="chip">${esc(statusLabel(idea.status))}</span><span class="chip">Updated ${esc(relTime(idea.updatedAt))}</span></div></div><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
        <div>${rows.length ? `<dl class="kv">${rows.map(([k, val]) => `<dt>${esc(k)}</dt><dd>${esc(val)}</dd>`).join('')}</dl>` : '<div class="hint">No description yet. Click Edit to add details for a better analysis.</div>'}
        ${a ? analysisHtml(a) : `<div class="note info" style="margin-top:14px">No AI analysis yet. ${aiConfigured() ? 'Click “Analyze with AI” for a structured 9-dimension analysis.' : 'Connect an AI provider in Settings to analyze this idea.'}</div>`}
        <div id="analysis-error" class="note err" style="display:none;margin-top:12px"></div></div>
        <div class="modal-foot"><button class="btn btn-danger" id="idea-del">${svgIcon('trash', 14)} Delete</button><span style="flex:1"></span><button class="btn" id="idea-edit">Edit</button><button class="btn btn-primary" id="idea-analyze" ${aiConfigured() ? '' : 'disabled'}>${svgIcon('spark', 14)} ${a ? 'Analyze again' : 'Analyze with AI'}</button></div>`,
        { wide: true }
      );
      $('#idea-edit').addEventListener('click', () => {
        ideaForm(id, () => {
          refresh();
          ideaDetail(id, refresh);
        });
      });
      $('#idea-del').addEventListener('click', () => {
        confirmModal('Delete this idea?', `“${idea.name}” will be removed from this browser.`, () => {
          state.ideas = state.ideas.filter((i) => i.id !== id);
          logActivity('idea.deleted', `Idea deleted: ${idea.name}`);
          save();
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
          idea.analysis = {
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
          idea.updatedAt = now();
          logActivity('idea.analyzed', `Idea analyzed: ${idea.name} (${overall}/10)`);
          save();
          toast('Idea analyzed');
          refresh();
          render();
        } catch (err) {
          btn.disabled = false;
          btn.innerHTML = `${svgIcon('spark', 14)} Analyze with AI`;
          if (errBox) {
            errBox.textContent = err.message || 'Analysis failed.';
            errBox.style.display = '';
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
          return `<article class="glass project-card" data-id="${p.id}">
            <div class="project-head">
              <div><h3>${esc(p.name)}</h3>${p.description ? `<div style="font-size:13px;margin-top:4px;color:var(--muted)">${esc(p.description)}</div>` : ''}</div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <span class="chip">${tasks.length ? `${done}/${tasks.length} tasks` : 'No tasks'}</span>
                ${p.targetDate ? `<span class="chip blue">Target ${esc(p.targetDate)}</span>` : ''}
                <button class="btn btn-sm btn-danger" data-del-project="${p.id}">${svgIcon('trash', 13)} Delete</button>
              </div>
            </div>
            <div class="progress"><i style="width:${pct}%"></i></div>
            <div style="font-size:12px;color:var(--faint);margin-bottom:8px">${pct}% complete</div>
            ${tasks
              .map(
                (t) =>
                  `<div class="task ${t.done ? 'done' : ''}"><input type="checkbox" data-toggle-task="${t.id}" ${t.done ? 'checked' : ''} aria-label="Toggle task ${esc(t.title)}"><span class="t">${esc(t.title)}</span><button class="btn btn-sm btn-ghost btn-icon" data-del-task="${t.id}" aria-label="Delete task">${svgIcon('trash', 13)}</button></div>`
              )
              .join('')}
            <form class="add-task" data-add-task="${p.id}"><input class="input" name="title" placeholder="Add a task…" maxlength="180" required autocomplete="off"><button class="btn btn-sm" type="submit">Add</button></form>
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
      state.tasks.push({ id: uid(), projectId: f.dataset.addTask, title, done: false, createdAt: now() });
      logActivity('task.created', `Task added: ${title}`);
      save();
      draw();
    });
    list.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-toggle-task]');
      if (!cb) return;
      const t = state.tasks.find((x) => x.id === cb.dataset.toggleTask);
      if (!t) return;
      t.done = cb.checked;
      logActivity('task.updated', `Task ${cb.checked ? 'completed' : 'reopened'}: ${t.title}`);
      save();
      draw();
    });
    list.addEventListener('click', (e) => {
      const delT = e.target.closest('[data-del-task]');
      if (delT) {
        const t = state.tasks.find((x) => x.id === delT.dataset.delTask);
        state.tasks = state.tasks.filter((x) => x.id !== delT.dataset.delTask);
        if (t) logActivity('task.deleted', `Task deleted: ${t.title}`);
        save();
        draw();
        return;
      }
      const delP = e.target.closest('[data-del-project]');
      if (delP) {
        const p = state.projects.find((x) => x.id === delP.dataset.delProject);
        if (!p) return;
        confirmModal('Delete this project?', `“${p.name}” and its tasks will be removed from this browser.`, () => {
          state.projects = state.projects.filter((x) => x.id !== p.id);
          state.tasks = state.tasks.filter((x) => x.projectId !== p.id);
          logActivity('project.deleted', `Project deleted: ${p.name}`);
          save();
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
      state.projects.unshift({
        id: uid(),
        name,
        description: String(fd.get('description') || '').trim(),
        targetDate: String(fd.get('targetDate') || ''),
        createdAt: now(),
      });
      logActivity('project.created', `Project created: ${name}`);
      save();
      closeModal();
      toast('Project created');
      done();
    });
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
            `<article class="glass note-card" data-id="${n.id}" tabindex="0" role="button" aria-label="Open note ${esc(n.title)}"><h3>${esc(n.title)}</h3><div class="snippet">${esc(String(n.content || '').slice(0, 420))}</div><div class="meta"><span>${esc(relTime(n.createdAt))}</span><span>${esc(num(String(n.content || '').length))} chars</span></div></article>`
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
  function noteForm(done) {
    openModal(
      `<div class="modal-head"><h3>Add note</h3><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <form id="note-form">
        <label class="field"><span class="lbl">Title *</span><input class="input" id="note-title" name="title" required maxlength="140" placeholder="e.g. Customer interview notes"></label>
        <label class="field"><span class="lbl">Load a text file (optional)</span><input class="input" id="note-file" type="file" accept=".txt,.md,.markdown,.csv,.json,.html,.htm,text/plain,text/markdown,text/csv,application/json"></label>
        <label class="field"><span class="lbl">Content *</span><textarea class="input" id="note-content" name="content" required maxlength="${MAX_NOTE_CHARS}" placeholder="Paste or write the text here…" style="min-height:180px"></textarea><span class="hint">Text-based files only, up to ${num(MAX_NOTE_CHARS)} characters. PDF, Word and images are not read in the local edition. Everything is stored in this browser (about 5 MB total).</span></label>
        <div class="modal-foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save note</button></div>
      </form>`,
      { wide: true }
    );
    const form = $('#note-form');
    form.querySelector('#note-title').focus();
    $('#note-file').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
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
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const title = String(fd.get('title') || '').trim();
      let content = String(fd.get('content') || '').trim();
      if (!title || !content) return;
      if (content.length > MAX_NOTE_CHARS) content = content.slice(0, MAX_NOTE_CHARS);
      state.notes.unshift({ id: uid(), title, content, createdAt: now() });
      logActivity('note.created', `Note added: ${title}`);
      save();
      closeModal();
      toast('Note saved');
      done();
    });
  }
  function noteReader(id, refresh) {
    const n = state.notes.find((x) => x.id === id);
    if (!n) return;
    openModal(
      `<div class="modal-head"><div><h3>${esc(n.title)}</h3><div class="hint" style="margin-top:4px">${esc(fmtDate(n.createdAt))} · ${esc(num(String(n.content || '').length))} chars</div></div><button class="btn btn-icon btn-ghost" data-close aria-label="Close">${svgIcon('x', 16)}</button></div>
      <div class="reader">${esc(n.content)}</div>
      <div class="modal-foot"><button class="btn btn-danger" id="note-del">${svgIcon('trash', 14)} Delete</button><span style="flex:1"></span><button class="btn" data-close type="button">Close</button></div>`,
      { wide: true }
    );
    $('#note-del').addEventListener('click', () => {
      confirmModal('Delete this note?', `“${n.title}” will be removed from this browser.`, () => {
        state.notes = state.notes.filter((x) => x.id !== id);
        logActivity('note.deleted', `Note deleted: ${n.title}`);
        save();
        closeModal();
        toast('Note deleted');
        refresh();
      });
    });
  }

  /* ───────────────────────────── central brain chat ───────────────────────────── */

  let chatBusy = false;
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
               <form class="chat-form" id="chat-form"><textarea class="input" id="chat-input" placeholder="Ask the Brain…" rows="1" maxlength="4000"></textarea><button class="btn btn-primary" type="submit" id="chat-send">${svgIcon('send', 15)} Send</button></form>`
            : `<div class="chat-lock"><span>Connect your own AI provider in Settings to chat with the Brain. Your key stays in this browser.</span><a class="btn btn-primary btn-sm" href="#/settings">Open settings</a></div>`
        }
      </div>`;
    const log = $('#chat-log', main);
    const drawChat = () => {
      if (!state.chat.length) {
        log.innerHTML = `<div class="empty" style="margin:auto 0"><strong>Ask your Business Brain anything.</strong>${configured ? 'It answers with the ideas, projects and notes saved in this browser.' : 'Add an AI provider in Settings first.'}</div>`;
        return;
      }
      log.innerHTML = state.chat
        .map((m) =>
          m.role === 'user'
            ? `<div class="msg user">${esc(m.content)}</div>`
            : `<div class="msg assistant">${mdToHtml(m.content)}<div class="msg-meta"><span>${esc(m.model || 'AI')}</span><span>${esc(m.at ? fmtDate(m.at) : '')}</span></div></div>`
        )
        .join('');
      log.scrollTop = log.scrollHeight;
    };
    drawChat();
    $('#clear-chat', main).addEventListener('click', () => {
      if (!state.chat.length) return;
      confirmModal('Clear chat?', 'The conversation in this browser will be deleted.', () => {
        state.chat = [];
        save();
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
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (chatBusy) return;
      const text = input.value.trim();
      if (!text) return;
      chatBusy = true;
      input.value = '';
      input.disabled = true;
      const sendBtn = $('#chat-send', main);
      sendBtn.disabled = true;
      state.chat.push({ role: 'user', content: text, at: now() });
      state.chat = state.chat.slice(-24);
      save();
      drawChat();
      const thinking = document.createElement('div');
      thinking.className = 'msg assistant';
      thinking.innerHTML = `<span class="typing"><i></i><i></i><i></i>&nbsp;Thinking…</span>`;
      log.appendChild(thinking);
      log.scrollTop = log.scrollHeight;
      try {
        const system = `You are the Business Brain of AVEL BRAIN, a private business workspace. Answer in the workspace language (${state.workspace.language === 'nb' ? 'Norwegian' : 'English'}) unless the user writes in another language. Use ONLY the workspace data below when you make claims about the user's ideas, projects, tasks or notes. If data is missing, say so plainly. Never invent numbers, customers or market facts; label assumptions as assumptions. Be concise and concrete.\n\nWORKSPACE DATA:\n${buildBrainContext()}`;
        const msgs = state.chat.slice(-12).map((m) => ({ role: m.role, content: m.content }));
        const res = await aiRequest(state.settings, { system, messages: msgs, temperature: 0.5, maxTokens: 1200 });
        state.chat.push({ role: 'assistant', content: res.text, model: res.model, at: now() });
        logActivity('brain.chat', `Question to the Brain: ${text.replace(/\s+/g, ' ').slice(0, 80)}`);
        save();
        chatBusy = false;
        input.disabled = false;
        sendBtn.disabled = false;
        drawChat();
        input.focus();
      } catch (err) {
        chatBusy = false;
        input.disabled = false;
        sendBtn.disabled = false;
        thinking.remove();
        const errEl = document.createElement('div');
        errEl.className = 'msg error';
        errEl.textContent = err.message || 'The request failed.';
        log.appendChild(errEl);
        log.scrollTop = log.scrollHeight;
        input.focus();
      }
    });
  }

  /* ───────────────────────────── simulator ───────────────────────────── */

  const SIM_DEFAULTS = { price: 49, startCustomers: 0, newPerMonth: 10, growth: 5, churn: 3, unitCost: 12, fixedCosts: 1500, startCash: 10000, months: 12 };
  const SIM_ADJ = {
    base: { volume: 1, growth: 1, price: 1, cost: 1, churn: 1 },
    best: { volume: 1.25, growth: 1.5, price: 1.1, cost: 0.95, churn: 0.8 },
    worst: { volume: 0.75, growth: 0.5, price: 0.9, cost: 1.1, churn: 1.3 },
  };
  let simInputs = { ...SIM_DEFAULTS };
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
    svg += `<text x="${padL}" y="${H - 6}" fill="#6b7a90" font-size="11">Month 1</text><text x="${W - padR}" y="${H - 6}" text-anchor="end" fill="#6b7a90" font-size="11">Month ${result.base.rows.length}</text></svg>`;
    return svg + `<div class="legend">${series.map(([, c, l]) => `<span><i style="background:${c}"></i>${l} scenario</span>`).join('')}</div>`;
  }
  function simField(label, key, opts = {}) {
    return `<label class="field" style="${opts.full ? 'grid-column:1/-1' : ''}"><span class="lbl">${esc(label)}</span><input class="input" type="number" name="${key}" value="${esc(String(simInputs[key]))}" ${opts.min != null ? `min="${opts.min}"` : ''} ${opts.max != null ? `max="${opts.max}"` : ''} step="${opts.step || 'any'}" required></label>`;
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
      out.innerHTML = `<div class="grid scenarios">${tile('base', 'Base', r.base)}${tile('best', 'Best', r.best)}${tile('worst', 'Worst', r.worst)}</div>
        <div class="glass chart-box">${simChart(r)}</div>
        <div class="glass card"><div class="section-title" style="margin:0 0 8px">Base scenario by month</div><div style="overflow-x:auto"><table class="data"><thead><tr><th>Month</th><th>Customers</th><th>Revenue</th><th>Costs</th><th>Profit</th><th>Cash</th></tr></thead><tbody>${r.base.rows.map((row) => `<tr><td>${row.month}</td><td>${esc(num(row.customers))}</td><td>${esc(money(row.revenue))}</td><td>${esc(money(row.costs))}</td><td>${esc(money(row.profit))}</td><td>${esc(money(row.cash))}</td></tr>`).join('')}</tbody></table></div></div>`;
      saveBtn.disabled = false;
    };
    const drawSaved = () => {
      if (!state.simulations.length) {
        savedWrap.innerHTML = `<div class="empty">No saved simulations yet. Run one and click “Save”.</div>`;
        return;
      }
      savedWrap.innerHTML = state.simulations
        .map(
          (s) =>
            `<div class="glass card" style="margin-bottom:10px;display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;padding:14px 16px"><div><strong style="font-family:var(--display)">${esc(s.name)}</strong><div class="hint">${esc(fmtDate(s.at))} · Base profit ${esc(money(s.results?.base?.totals?.profit ?? 0))} · Ending cash ${esc(money(s.results?.base?.totals?.cash ?? 0))}</div></div><div style="display:flex;gap:8px"><button class="btn btn-sm" data-load-sim="${s.id}">Load</button><button class="btn btn-sm btn-danger" data-del-sim="${s.id}">${svgIcon('trash', 13)}</button></div></div>`
        )
        .join('');
    };
    const applyInputsToForm = () => {
      for (const k of Object.keys(SIM_DEFAULTS)) {
        const el = form.elements.namedItem(k);
        if (el) el.value = simInputs[k];
      }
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
        state.simulations.unshift({ id: uid(), name, inputs: { ...simInputs }, results: simResult, at: now() });
        logActivity('simulation.saved', `Simulation saved: ${name}`);
        save();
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
        simInputs = { ...SIM_DEFAULTS, ...s.inputs };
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
          state.simulations = state.simulations.filter((x) => x.id !== s.id);
          logActivity('simulation.deleted', `Simulation deleted: ${s.name}`);
          save();
          closeModal();
          drawSaved();
        });
      }
    });
    renderOut();
    drawSaved();
  }

  /* ───────────────────────────── settings ───────────────────────────── */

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
            <label class="field"><span class="lbl">Provider</span><select class="input" name="provider" id="ai-provider">
              <option value="openai" ${s.settings.provider === 'openai' ? 'selected' : ''}>OpenAI or OpenAI-compatible (OpenRouter, Groq, Ollama…)</option>
              <option value="anthropic" ${s.settings.provider === 'anthropic' ? 'selected' : ''}>Anthropic (Claude)</option>
              <option value="gemini" ${s.settings.provider === 'gemini' ? 'selected' : ''}>Google Gemini</option>
            </select></label>
            <label class="field"><span class="lbl">Base URL (OpenAI-compatible only)</span><input class="input" name="baseUrl" value="${esc(s.settings.baseUrl || '')}" placeholder="https://api.openai.com/v1"><span class="hint">OpenAI: https://api.openai.com/v1 · Ollama: http://localhost:11434/v1 (start Ollama with OLLAMA_ORIGINS=*). Ignored for Anthropic and Gemini.</span></label>
            <label class="field"><span class="lbl">Model</span><input class="input" name="model" value="${esc(s.settings.model || '')}" placeholder="e.g. gpt-4o-mini, claude-3-5-haiku-latest, gemini-2.0-flash"></label>
            <label class="field"><span class="lbl">API key</span><input class="input" type="password" name="apiKey" value="${esc(s.settings.apiKey || '')}" placeholder="Paste your key" autocomplete="off"><span class="hint">Stored only in this browser's local storage. Requests go directly from your browser to the provider. Anyone with access to this browser profile can read it, so use a limited key.</span></label>
            <div id="ai-test-out" class="note" style="display:none;margin-bottom:12px"></div>
            <div class="actions"><button class="btn btn-primary" type="submit">Save AI settings</button><button class="btn" type="button" id="ai-test">Test connection</button></div>
          </form>
        </div>
        <div>
          <div class="section-title">Your data</div>
          <div class="glass card">
            <p class="hint" style="margin-bottom:12px">Everything lives in localStorage of this browser: ${esc(storageKb())} KB used. Export a JSON file to keep a backup or move to another browser.</p>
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
      state.workspace.name = String(fd.get('name') || '').trim() || state.workspace.name;
      state.workspace.owner = String(fd.get('owner') || '').trim();
      state.workspace.currency = String(fd.get('currency') || 'USD');
      state.workspace.language = String(fd.get('language') || 'en');
      logActivity('workspace.updated', 'Workspace settings updated');
      save();
      toast('Workspace saved');
      renderShell();
    });

    const aiForm = $('#ai-form', main);
    aiForm.addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings = aiConfigFromForm(aiForm);
      save();
      toast('AI settings saved');
    });
    $('#ai-test', main).addEventListener('click', () => runConnectionTest(aiConfigFromForm(aiForm), $('#ai-test-out', main), $('#ai-test', main)));

    $('#export-btn', main).addEventListener('click', () => {
      try {
        const payload = JSON.stringify({ ...state, exportedAt: now(), exportedFrom: 'avel-brain-local-edition' }, null, 2);
        const blob = new Blob([payload], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `avel-brain-local-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast('Export file downloaded');
      } catch {
        toast('Could not export the data.');
      }
    });
    $('#import-btn', main).addEventListener('click', () => $('#import-file', main).click());
    $('#import-file', main).addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        if (!parsed || typeof parsed !== 'object' || !parsed.workspace || typeof parsed.workspace !== 'object') {
          throw new Error('This file does not look like an AVEL BRAIN export.');
        }
        const d = defaultState();
        state = {
          ...d,
          ...parsed,
          workspace: { ...d.workspace, ...(parsed.workspace || {}), onboarded: true },
          settings: { ...d.settings, ...(parsed.settings || {}) },
          usage: { ...d.usage, ...(parsed.usage || {}) },
          ideas: Array.isArray(parsed.ideas) ? parsed.ideas : [],
          projects: Array.isArray(parsed.projects) ? parsed.projects : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          notes: Array.isArray(parsed.notes) ? parsed.notes : [],
          simulations: Array.isArray(parsed.simulations) ? parsed.simulations : [],
          activity: Array.isArray(parsed.activity) ? parsed.activity : [],
          chat: Array.isArray(parsed.chat) ? parsed.chat : [],
        };
        logActivity('data.imported', 'Data imported from a JSON backup');
        save();
        toast('Data imported');
        renderShell();
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not import this file.');
      }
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
          state = defaultState();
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
    if (e.key === 'Escape') closeModal();
  });
  window.addEventListener('hashchange', renderRoute);
  renderRoute();
})();
