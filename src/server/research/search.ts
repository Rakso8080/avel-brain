import dns from 'node:dns/promises';
import net from 'node:net';
import { db, queryOne } from '../db';
import { decryptSecret, encryptSecret } from '../crypto';
import { ApiError } from '../http';

export class IntegrationMissingError extends ApiError {
  constructor(message: string, code = 'integration_missing') {
    super(412, message, code);
  }
}

export type WebSearchKind = 'tavily' | 'brave' | 'serper';

export interface IntegrationRow {
  id: string;
  workspace_id: string;
  kind: string;
  status: string;
  config: Record<string, any>;
  secret_enc: string | null;
  last_error: string | null;
  last_tested_at: string | null;
}

export interface SearchResult {
  title: string;
  url: string;
  content: string;
}

const WEB_KINDS = ['tavily', 'brave', 'serper'] as const;
const WEB_NAMES: Record<WebSearchKind, string> = { tavily: 'Tavily', brave: 'Brave Search', serper: 'Serper' };
const WEB_DEFAULT_BASE: Record<WebSearchKind, string> = {
  tavily: 'https://api.tavily.com',
  brave: 'https://api.search.brave.com',
  serper: 'https://google.serper.dev',
};

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1';
}

/** Validate an optional search API base URL (for example a self-hosted proxy or a local mock provider). */
export function normalizeSearchBaseUrl(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const value = String(raw).trim();
  if (!value) return undefined;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new ApiError(422, 'Search API base URL must be a valid http(s) URL.', 'invalid_base_url');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new ApiError(422, 'Search API base URL must use http or https.', 'invalid_base_url');
  }
  if (u.protocol === 'http:' && !isLoopbackHostname(u.hostname)) {
    throw new ApiError(422, 'Search API base URL must use https outside loopback addresses.', 'invalid_base_url');
  }
  if (u.username || u.password) {
    throw new ApiError(422, 'Search API base URL must not contain a username or password.', 'invalid_base_url');
  }
  if (u.search || u.hash) {
    throw new ApiError(422, 'Search API base URL must not contain a query or fragment.', 'invalid_base_url');
  }
  return u.toString().replace(/\/+$/, '');
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 25_000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function searchError(kind: WebSearchKind, status: number, body: string): ApiError {
  const name = WEB_NAMES[kind];
  const lower = body.toLowerCase();
  if (status === 401 || status === 403) return new ApiError(502, `${name} rejected the API key. Update the key in Settings → Integrations.`, 'integration_auth');
  if (status === 429 || lower.includes('quota') || lower.includes('rate limit')) return new ApiError(502, `${name} rate limit or quota reached. Try again later or check your plan with ${name}.`, 'integration_quota');
  let detail = '';
  try {
    const j = JSON.parse(body);
    detail = j?.message || j?.error?.message || j?.detail || j?.error || '';
  } catch {
    detail = body.replace(/<[^>]+>/g, ' ').slice(0, 200);
  }
  return new ApiError(502, `${name} search failed (HTTP ${status})${detail ? `: ${String(detail).slice(0, 200)}` : ''}`, 'search_failed');
}

export async function runSearch(kind: WebSearchKind, apiKey: string, query: string, maxResults = 6, baseUrl?: string): Promise<SearchResult[]> {
  if (!apiKey) throw new ApiError(422, `Enter the ${WEB_NAMES[kind]} API key first.`, 'missing_key');
  const q = query.slice(0, 380);
  const base = (baseUrl || WEB_DEFAULT_BASE[kind]).replace(/\/+$/, '');
  try {
    if (kind === 'tavily') {
      const res = await fetchWithTimeout(`${base}/search`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ api_key: apiKey, query: q, max_results: Math.min(10, maxResults), search_depth: 'basic' }),
      });
      if (!res.ok) throw searchError(kind, res.status, await res.text());
      const data: any = await res.json();
      return (data.results ?? []).map((r: any) => ({ title: String(r.title ?? ''), url: String(r.url ?? ''), content: String(r.content ?? '') })).filter((r: SearchResult) => r.url);
    }
    if (kind === 'brave') {
      const res = await fetchWithTimeout(`${base}/res/v1/web/search?q=${encodeURIComponent(q)}&count=${Math.min(10, maxResults)}`, {
        headers: { accept: 'application/json', 'x-subscription-token': apiKey },
      });
      if (!res.ok) throw searchError(kind, res.status, await res.text());
      const data: any = await res.json();
      return (data.web?.results ?? []).map((r: any) => ({ title: String(r.title ?? ''), url: String(r.url ?? ''), content: String(r.description ?? '') })).filter((r: SearchResult) => r.url);
    }
    const res = await fetchWithTimeout(`${base}/search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify({ q, num: Math.min(10, maxResults) }),
    });
    if (!res.ok) throw searchError(kind, res.status, await res.text());
    const data: any = await res.json();
    return (data.organic ?? []).map((r: any) => ({ title: String(r.title ?? ''), link: r.link, url: String(r.link ?? ''), content: String(r.snippet ?? '') })).filter((r: SearchResult) => r.url);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const msg = err instanceof Error ? err.message : 'unknown error';
    if (/abort/i.test(msg)) throw new ApiError(502, `${WEB_NAMES[kind]} did not answer in time. Try again.`, 'search_timeout');
    throw new ApiError(502, `Could not reach ${WEB_NAMES[kind]}: ${msg}`, 'search_failed');
  }
}

export async function getWebSearchIntegration(workspaceId: string): Promise<{ kind: WebSearchKind; name: string; apiKey: string; status: string; baseUrl?: string } | null> {
  for (const kind of WEB_KINDS) {
    const row = await queryOne<IntegrationRow>(`SELECT * FROM integrations WHERE workspace_id = $1 AND kind = $2`, [workspaceId, kind]);
    if (!row) continue;
    const secret = decryptSecret(row.secret_enc) ?? '';
    try {
      const parsed = JSON.parse(secret);
      if (parsed.api_key) {
        let baseUrl: string | undefined;
        try {
          baseUrl = normalizeSearchBaseUrl(row.config?.base_url);
        } catch {
          baseUrl = undefined;
        }
        return { kind, name: WEB_NAMES[kind], apiKey: String(parsed.api_key), status: row.status, baseUrl };
      }
    } catch {
      /* ignore malformed secret */
    }
  }
  return null;
}

/** Real web search. Throws IntegrationMissingError when no search provider is configured. */
export async function webSearch(workspaceId: string, query: string, maxResults = 6): Promise<SearchResult[]> {
  const integ = await getWebSearchIntegration(workspaceId);
  if (!integ) {
    throw new IntegrationMissingError(
      'Web search is not configured. Add a Tavily, Brave Search or Serper API key in Settings → Integrations to enable real web research.',
      'web_search_not_configured'
    );
  }
  return runSearch(integ.kind, integ.apiKey, query, maxResults, integ.baseUrl);
}

export async function testWebSearchIntegration(kind: WebSearchKind, apiKey: string, baseUrl?: string): Promise<{ sample: number }> {
  const results = await runSearch(kind, apiKey, 'small business software trends', 3, baseUrl);
  if (!results.length) throw new ApiError(502, `${WEB_NAMES[kind]} returned no results for a test query. Check your plan and API key.`, 'search_empty');
  return { sample: results.length };
}

// ─────────────────────────── SMTP (optional, for approvals) ───────────────────────────

export interface SmtpPublicConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  from: string;
}

export async function getSmtpIntegration(workspaceId: string): Promise<{ config: SmtpPublicConfig; pass: string } | null> {
  const row = await queryOne<IntegrationRow>(`SELECT * FROM integrations WHERE workspace_id = $1 AND kind = 'smtp'`, [workspaceId]);
  if (!row) return null;
  const cfg = row.config ?? {};
  if (!cfg.host || !cfg.from) return null;
  let pass = '';
  const secret = decryptSecret(row.secret_enc);
  if (secret) {
    try {
      pass = JSON.parse(secret).pass ?? '';
    } catch {
      pass = secret;
    }
  }
  return {
    config: { host: String(cfg.host), port: Number(cfg.port) || 587, secure: !!cfg.secure, user: String(cfg.user ?? ''), from: String(cfg.from) },
    pass,
  };
}

export async function sendSmtpTest(smtp: SmtpPublicConfig, pass: string): Promise<void> {
  const nodemailer = await import('nodemailer');
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transport.verify();
  } catch (err) {
    throw new ApiError(502, `SMTP connection failed: ${err instanceof Error ? err.message : 'unknown error'}`, 'smtp_failed');
  } finally {
    transport.close();
  }
}

export async function sendEmailViaIntegration(workspaceId: string, msg: { to: string; subject: string; text: string }): Promise<void> {
  const smtp = await getSmtpIntegration(workspaceId);
  if (!smtp) {
    throw new IntegrationMissingError('Email sending is not configured. Add an SMTP server in Settings → Integrations first.', 'smtp_not_configured');
  }
  const nodemailer = await import('nodemailer');
  const transport = nodemailer.createTransport({
    host: smtp.config.host,
    port: smtp.config.port,
    secure: smtp.config.secure,
    auth: smtp.config.user ? { user: smtp.config.user, pass: smtp.pass } : undefined,
    connectionTimeout: 10_000,
  });
  try {
    await transport.sendMail({ from: smtp.config.from, to: msg.to, subject: msg.subject, text: msg.text });
  } catch (err) {
    throw new ApiError(502, `Sending the email failed: ${err instanceof Error ? err.message : 'unknown error'}`, 'smtp_failed');
  } finally {
    transport.close();
  }
}

// ─────────────────────────── Safe page fetching (untrusted web content) ───────────────────────────

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true; // carrier-grade NAT
    if (p[0] >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80')) return true;
    const mapped = low.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }
  return true;
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('Invalid URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http and https URLs are allowed');
  const host = u.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host === 'metadata.google.internal') {
    throw new Error('Private hosts are not allowed');
  }
  if (net.isIP(host) && isPrivateIp(host)) throw new Error('Private IP addresses are not allowed');
  if (!net.isIP(host)) {
    const addrs = await dns.lookup(host, { all: true }).catch(() => []);
    if (!addrs.length) throw new Error('Host could not be resolved');
    if (addrs.some((a) => isPrivateIp(a.address))) throw new Error('The host resolves to a private address');
  }
  return u;
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Optional offline research gateway. When RESEARCH_FETCH_GATEWAY is set to a plain http loopback origin,
 * research page fetches go to that origin (with the original URL in x-avel-target-url) instead of the
 * internet. The source URL stays unchanged, so official-domain checks still use the real host.
 * This is for local tests and offline fixtures; leave it unset in normal deployments.
 */
let researchGatewayWarned = false;

function researchFetchGateway(): URL | null {
  const raw = (process.env.RESEARCH_FETCH_GATEWAY || '').trim();
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error('RESEARCH_FETCH_GATEWAY is not a valid URL.');
  }
  if (u.protocol !== 'http:' || !isLoopbackHostname(u.hostname) || u.username || u.password) {
    throw new Error('RESEARCH_FETCH_GATEWAY must be a plain http loopback origin (for example http://127.0.0.1:43117).');
  }
  if (!researchGatewayWarned) {
    researchGatewayWarned = true;
    console.warn(`[research] RESEARCH_FETCH_GATEWAY is set (${u.origin}). Research page fetches use this local gateway instead of the public internet.`);
  }
  return new URL(u.origin);
}

/** Fetch a public web page as plain text. Blocks private network targets (SSRF protection). */
export async function fetchPageText(rawUrl: string, maxChars = 6000): Promise<string> {
  const gateway = researchFetchGateway();
  let current = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    let target: URL;
    let requestUrl: URL;
    if (gateway) {
      try {
        target = new URL(current);
      } catch {
        throw new Error('Invalid URL');
      }
      if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error('Only http and https URLs are allowed');
      // Keep the gateway host and path even when the original path starts with "//".
      requestUrl = new URL(gateway.origin);
      requestUrl.pathname = target.pathname;
      requestUrl.search = target.search;
    } else {
      target = await assertPublicUrl(current);
      requestUrl = target;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(requestUrl.toString(), {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          'user-agent': 'AVELBRAIN-Research/1.0 (+self-hosted)',
          accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          ...(gateway ? { 'x-avel-target-url': current } : {}),
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error('Redirect without location');
        current = new URL(loc, target).toString();
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = res.headers.get('content-type') ?? '';
      if (!/text\/html|text\/plain|application\/xhtml/i.test(ct)) return '';
      const reader = res.body?.getReader();
      if (!reader) return '';
      const decoder = new TextDecoder();
      let out = '';
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        out += decoder.decode(value, { stream: true });
        if (size > 700_000) {
          try {
            await reader.cancel();
          } catch {
            /* ignore */
          }
          break;
        }
      }
      const text = /text\/plain/i.test(ct) ? out.replace(/\s+/g, ' ').trim() : htmlToText(out);
      return text.slice(0, maxChars);
    } finally {
      clearTimeout(timer);
    }
  }
  return '';
}

export interface GatheredSource {
  title: string;
  url: string;
  snippet: string;
  page_text: string;
  fetched: boolean;
}

/** Run searches and optionally fetch the top pages. Never throws for missing integration. */
export async function gatherWebSources(
  workspaceId: string,
  queries: string[],
  opts: { perQuery?: number; fetchPages?: number } = {}
): Promise<{ available: boolean; error?: string; sources: GatheredSource[] }> {
  let results: SearchResult[] = [];
  try {
    for (const q of queries) {
      const r = await webSearch(workspaceId, q, opts.perQuery ?? 5);
      results.push(...r);
    }
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : 'Web search failed.';
    return { available: false, error: msg, sources: [] };
  }
  const seen = new Set<string>();
  const unique: SearchResult[] = [];
  for (const r of results) {
    if (!r.url || seen.has(r.url)) continue;
    seen.add(r.url);
    unique.push(r);
    if (unique.length >= 10) break;
  }
  const fetchPages = opts.fetchPages ?? 3;
  const sources: GatheredSource[] = [];
  for (let i = 0; i < unique.length; i++) {
    const r = unique[i];
    let text = '';
    let fetched = false;
    if (i < fetchPages) {
      try {
        text = await fetchPageText(r.url, 5000);
        fetched = text.length > 200;
      } catch {
        fetched = false;
      }
    }
    sources.push({ title: r.title, url: r.url, snippet: r.content.slice(0, 1200), page_text: text, fetched });
  }
  return { available: true, sources };
}

export function storeIntegrationSecret(secret: Record<string, string>): string {
  return encryptSecret(JSON.stringify(secret));
}

export { db as _db };
