/**
 * AVEL BRAIN — end-to-end smoke test.
 *
 * Runs against a FRESH installation (no users yet). It starts three local mock services:
 *   - an OpenAI-compatible mock LLM server on 127.0.0.1 with a random port (/v1/models, /v1/chat/completions, /v1/embeddings)
 *   - a minimal SMTP server that records outgoing mail on 127.0.0.1 with a random port
 *   - a Tavily-compatible mock search provider plus mock source pages on 127.0.0.1:43117
 *     (override with SMOKE_SEARCH_PORT; start the app with RESEARCH_FETCH_GATEWAY=http://127.0.0.1:43117)
 *
 * Then it drives the real HTTP API the same way the UI does: onboarding, provider validation,
 * model routing, Brain chat (streaming + tool call), memories, ideas + AI analysis + AI studio +
 * combine, project + tasks + AI plan, document upload/indexing with citations data, daily briefing,
 * agent runs (tool call, email approval flow, emergency stop, team review), simulations,
 * AVEL Launch legal research end-to-end (country-matched official sources, invalid-country
 * rejection, deadlines, rerun deduplication and source recheck baselines), invitations + role
 * permissions + private items, analytics, search and activity log.
 *
 * No real AI provider keys, search keys or external network access are needed.
 *
 * Usage:
 *   SMOKE_BASE_URL=http://127.0.0.1:3100 SMOKE_ACCESS_CODE=<test code> npm run test:smoke
 *
 * The access gate is always on, so the server needs an extra test code from the environment
 * and the smoke test must receive the same code. For a safe run without touching your normal
 * data directory, start the app with:
 *   DATA_DIR=/tmp/avel-smoke-data UPLOAD_DIR=/tmp/avel-smoke-uploads APP_SECRET=smoke-test-secret-0123456789 \
 *     COOKIE_SECURE=false ACCESS_CODE=smoke-access-code-12345 RESEARCH_FETCH_GATEWAY=http://127.0.0.1:43117 \
 *     PORT=3100 npm start
 */
import http from 'node:http';
import net from 'node:net';

type Json = any;

const BASE = (process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const VERBOSE = process.env.SMOKE_VERBOSE === '1';

const results: { name: string; ok: boolean; detail?: string }[] = [];
let failures = 0;

function check(name: string, ok: boolean, detail?: string): boolean {
  results.push({ name, ok, detail });
  if (ok) {
    console.log(`  \u2713 ${name}`);
  } else {
    failures += 1;
    console.log(`  \u2717 ${name}${detail ? ` — ${detail}` : ''}`);
  }
  return ok;
}

function section(title: string): void {
  console.log(`\n\u25B8 ${title}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor<T>(label: string, fn: () => Promise<T>, done: (value: T) => boolean, timeoutMs = 30_000, intervalMs = 700): Promise<T> {
  const start = Date.now();
  let last: T = await fn();
  while (!done(last) && Date.now() - start < timeoutMs) {
    await sleep(intervalMs);
    last = await fn();
  }
  if (!done(last) && VERBOSE) console.log(`    (waitFor ${label} timed out after ${timeoutMs}ms)`);
  return last;
}

/* ────────────────────────────── Mock search provider (AVEL Launch legal research) ────────────────────────────── */

const SMOKE_SEARCH_PORT = Number(process.env.SMOKE_SEARCH_PORT || 43117);
const SMOKE_SEARCH_KEY = 'tvly-smoke-key-123';
const SMOKE_LEGAL_URLS = {
  reg: 'https://www.regjeringen.no/no/dokumenter/avel-smoke-registration',
  tax: 'https://www.skatteetaten.no/bedrift-og-organisasjon/avel-smoke-tax',
  blog: 'https://www.norway-business-blog.example/avel-smoke-registration',
  seTax: 'https://www.skatteverket.se/foretag/avel-smoke-se',
  seAgency: 'https://www.verksamt.se/avel-smoke-se',
} as const;
type LegalSourceKey = keyof typeof SMOKE_LEGAL_URLS;
const SMOKE_LEGAL_PATHS: Record<LegalSourceKey, string> = {
  reg: '/no/dokumenter/avel-smoke-registration',
  tax: '/bedrift-og-organisasjon/avel-smoke-tax',
  blog: '/avel-smoke-registration',
  seTax: '/foretag/avel-smoke-se',
  seAgency: '/avel-smoke-se',
};
const SMOKE_LEGAL_INITIAL_PAGES: Record<LegalSourceKey, string> = {
  reg: 'Official guidance for registering a business in Norway. This smoke-test page describes the registration steps for a limited company, the documents a founder must prepare and the official registry where the company is recorded. Companies must submit an annual report each year. The annual report filing deadline is 2027-06-30 for companies with a December year end. The draft schedule also lists 2027-02-30 as a placeholder date that is not a real calendar date. Always confirm current rules and dates with the official registry before you file.',
  tax: 'Official guidance from the Norwegian tax authority for small businesses. This smoke-test page explains VAT registration, bookkeeping duties and how to submit tax returns through the official portal. Businesses must keep records for the period set by law. The first VAT return for new registrations is due by 2027-02-15. Contact the tax authority to confirm how the rules apply to your company and your reporting period.',
  blog: 'Independent blog post about starting an online shop in Norway. The author shares personal tips about naming a company, choosing a bank and setting up a website. This page is not an official government source and the author is not a lawyer. It does not state a verified filing date. Always check the rules with the official registry and tax authority before you act.',
  seTax: 'Official Swedish guidance for foreign online sellers. This smoke-test page covers VAT registration, consumer protection and record keeping for businesses that sell to customers in Sweden. Sellers must show clear prices and follow distance selling rules. There is no fixed filing deadline mentioned on this page. Confirm the current rules with the Swedish authorities.',
  seAgency: 'Official Swedish business agency guidance for companies selling online. This smoke-test page summarises permits, reporting and consumer rules for small companies. It explains where to register and how to find local advice. Check the agency website for current details before you launch your online store.',
};

interface MockSearch {
  port: number;
  stats: { queries: string[]; fetches: { path: string; target: string | null }[]; badAuth: number };
  appendPage: (key: LegalSourceKey, text: string) => void;
  close: () => Promise<void>;
}

/** Local Tavily-compatible search API plus source pages, served on the port the app's research gateway expects. */
function startMockSearch(): Promise<MockSearch> {
  const pages: Record<LegalSourceKey, string> = { ...SMOKE_LEGAL_INITIAL_PAGES };
  const pathToKey = new Map<string, LegalSourceKey>(
    (Object.keys(SMOKE_LEGAL_PATHS) as LegalSourceKey[]).map((key) => [SMOKE_LEGAL_PATHS[key], key])
  );
  const stats: MockSearch['stats'] = { queries: [], fetches: [], badAuth: 0 };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const send = (status: number, contentType: string, body: string) => {
      res.writeHead(status, { 'content-type': contentType });
      res.end(body);
    };

    if (req.method === 'POST' && url.pathname === '/tavily/search') {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        let body: Json = {};
        try {
          body = JSON.parse(raw || '{}');
        } catch {
          return send(400, 'application/json', JSON.stringify({ detail: 'Invalid JSON body' }));
        }
        const auth = String(req.headers.authorization || '');
        if (auth !== `Bearer ${SMOKE_SEARCH_KEY}` || body.api_key !== SMOKE_SEARCH_KEY) {
          stats.badAuth += 1;
          return send(401, 'application/json', JSON.stringify({ detail: 'Invalid API key' }));
        }
        const query = String(body.query || '');
        stats.queries.push(query);
        const results = /\bsweden\b/i.test(query)
          ? [
              {
                title: 'Swedish Tax Agency guidance for online sellers',
                url: SMOKE_LEGAL_URLS.seTax,
                content: 'Official Swedish guidance for foreign online sellers covering VAT, consumer protection and record keeping. Confirm current rules with the Swedish authorities.',
              },
              {
                title: 'Swedish business agency guidance',
                url: SMOKE_LEGAL_URLS.seAgency,
                content: 'Official Swedish business agency guidance for companies selling online, covering permits, reporting and consumer rules.',
              },
            ]
          : /\bnorway\b/i.test(query)
            ? [
                {
                  title: 'Register a business in Norway',
                  url: SMOKE_LEGAL_URLS.reg,
                  content: 'Official Norwegian guidance for registering a business and filing annual reports. Confirm current rules with the official registry.',
                },
                {
                  title: 'Business tax and VAT in Norway',
                  url: SMOKE_LEGAL_URLS.tax,
                  content: 'Official Norwegian tax authority guidance on VAT registration and bookkeeping for small businesses.',
                },
                {
                  title: 'Independent blog about starting an online shop in Norway',
                  url: SMOKE_LEGAL_URLS.blog,
                  content: 'An independent blog post with personal tips about starting an online shop in Norway. Not an official source.',
                },
              ]
            : [
                {
                  title: 'Small business software trends (mock)',
                  url: 'https://example.test/mock-search-provider-test',
                  content: 'Mock result for the search provider connection test only.',
                },
              ];
        const max = Math.max(1, Math.min(10, Number(body.max_results) || 5));
        return send(200, 'application/json', JSON.stringify({ results: results.slice(0, max) }));
      });
      return;
    }

    if (req.method === 'GET') {
      const targetHeader = req.headers['x-avel-target-url'];
      stats.fetches.push({ path: url.pathname, target: typeof targetHeader === 'string' ? targetHeader : null });
      const key = pathToKey.get(url.pathname);
      if (key) return send(200, 'text/plain; charset=utf-8', pages[key]);
      return send(404, 'text/plain; charset=utf-8', 'Not found');
    }
    return send(404, 'application/json', JSON.stringify({ detail: 'Not found' }));
  });

  return new Promise((resolve, reject) => {
    server.once('error', (err: NodeJS.ErrnoException) => {
      reject(
        new Error(
          err.code === 'EADDRINUSE'
            ? `Mock search port ${SMOKE_SEARCH_PORT} is in use. Start the app with RESEARCH_FETCH_GATEWAY=http://127.0.0.1:<port> and run the smoke test with SMOKE_SEARCH_PORT=<the same free port>.`
            : `Mock search server failed to start: ${err.message}`
        )
      );
    });
    server.listen(SMOKE_SEARCH_PORT, '127.0.0.1', () => {
      resolve({
        port: SMOKE_SEARCH_PORT,
        stats,
        appendPage: (key, text) => {
          pages[key] = `${pages[key]} ${text}`;
        },
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

/** Legal research extraction used by the mock LLM. Phase 2 is the rerun scenario. */
function mockLegalResearch(lastUser: string, phase: number): Json {
  const sourceIndex = new Map<string, number>();
  for (const match of lastUser.matchAll(/\[S(\d+)\] [^\n]*? — (https?:\/\/[^\s\\]+)/g)) {
    sourceIndex.set(match[2], Number(match[1]));
  }
  const requirements: Json[] = [];
  const add = (r: Json, keys: LegalSourceKey[]) => {
    const indices = keys.map((k) => sourceIndex.get(SMOKE_LEGAL_URLS[k])).filter((n): n is number => typeof n === 'number');
    if (!indices.length) return;
    requirements.push({
      summary: 'Smoke test mapping grounded in the cited source.',
      applies_reason: 'This may apply to the launch because of its country and business type.',
      action: 'Confirm the rule with the official authority before relying on it.',
      deadline: null,
      confidence: 'low',
      unresolved_questions: '',
      requirement_type: 'unverified',
      ...r,
      source_indices: indices,
    });
  };
  if (phase === 1) {
    add(
      {
        country: 'NO',
        area: 'company_registration',
        title: 'Register a business in Norway',
        summary: 'A company must be registered in the official registry before it starts trading.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: '2027-06-30',
      },
      ['reg']
    );
    // Same title, country and area again in one run must not create a second row.
    add(
      {
        country: 'NO',
        area: 'company_registration',
        title: ' register a business in norway ',
        summary: 'Duplicate finding from the same run that must be ignored.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: null,
      },
      ['reg']
    );
    add(
      {
        country: 'NO',
        area: 'tax_accounting',
        title: 'Report business tax and VAT',
        summary: 'Businesses above the VAT threshold must register and keep accounting records.',
        requirement_type: 'conditional',
        confidence: 'medium',
        deadline: '2027-02-15',
        unresolved_questions: 'Check whether taxable turnover passes the VAT registration threshold.',
      },
      ['tax']
    );
    add(
      {
        country: 'SE',
        area: 'consumer_protection',
        title: 'Swedish consumer protection for online sales',
        summary: 'Distance selling rules may apply to consumers in Sweden.',
        requirement_type: 'conditional',
        confidence: 'high',
        deadline: '2028-01-01',
        unresolved_questions: 'Confirm whether business buyers are excluded from the distance selling rules.',
      },
      ['seTax', 'seAgency']
    );
    add(
      {
        country: 'NO',
        area: 'marketing_sales',
        title: 'Marketing rules with a foreign official source',
        summary: 'A Swedish official source does not confirm a Norwegian marketing rule.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: null,
      },
      ['seTax']
    );
    add(
      {
        country: 'NO',
        area: 'privacy_data',
        title: 'Privacy notice from a blog',
        summary: 'A blog post is not an official source for privacy obligations.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: null,
      },
      ['blog']
    );
    add(
      {
        country: 'NO',
        area: 'employment',
        title: 'Employment registration guidance',
        summary: 'Hiring duties may apply when the company takes on staff.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: '2027-02-15',
      },
      ['reg']
    );
    add(
      {
        country: 'NO',
        area: 'intellectual_property',
        title: 'Trademark renewal date check',
        summary: 'The registry page is checked for trademark guidance.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: '2027-02-30',
      },
      ['reg']
    );
    add(
      {
        country: 'Atlantis',
        area: 'company_registration',
        title: 'Invalid-country finding must be dropped',
        summary: 'Country code does not exist.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: null,
      },
      ['reg']
    );
    add(
      {
        country: 'US',
        area: 'company_registration',
        title: 'Out-of-jurisdiction finding must be dropped',
        summary: 'The United States is not a jurisdiction for this launch.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: null,
      },
      ['reg']
    );
    add(
      {
        country: '',
        area: 'tax_accounting',
        title: 'Missing-country finding must be dropped',
        summary: 'No country was supplied for this finding.',
        requirement_type: 'unverified',
        confidence: 'low',
        deadline: null,
      },
      ['tax']
    );
  } else if (phase === 2) {
    add(
      {
        country: 'NO',
        area: 'company_registration',
        title: 'Register a business in Norway',
        summary: 'Updated: the registry still requires registration before trading starts.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: '2027-06-30',
      },
      ['reg']
    );
    add(
      {
        country: 'NO',
        area: 'tax_accounting',
        title: 'Report business tax and VAT',
        summary: 'Updated: VAT returns and bookkeeping duties apply to taxable businesses.',
        requirement_type: 'conditional',
        confidence: 'medium',
        deadline: '2027-02-15',
        unresolved_questions: 'Check whether taxable turnover passes the VAT registration threshold.',
      },
      ['tax']
    );
    add(
      {
        country: 'NO',
        area: 'marketing_sales',
        title: 'Marketing rules with a foreign official source',
        summary: 'A Swedish official source does not confirm a Norwegian marketing rule.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: null,
      },
      ['seTax']
    );
    add(
      {
        country: 'NO',
        area: 'privacy_data',
        title: 'Privacy notice from a blog',
        summary: 'A blog post is not an official source for privacy obligations.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: null,
      },
      ['blog']
    );
    add(
      {
        country: 'NO',
        area: 'employment',
        title: 'Employment registration guidance',
        summary: 'Hiring duties may apply when the company takes on staff.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: '2027-02-15',
      },
      ['reg']
    );
    add(
      {
        country: 'NO',
        area: 'intellectual_property',
        title: 'Trademark renewal date check',
        summary: 'The registry page is checked for trademark guidance.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: '2027-02-30',
      },
      ['reg']
    );
    add(
      {
        country: 'NO',
        area: 'payments_finance',
        title: 'Payment provider record keeping',
        summary: 'A payment provider must keep records of transactions for the business.',
        requirement_type: 'confirmed',
        confidence: 'high',
        deadline: null,
      },
      ['tax']
    );
  }
  return { summary: 'Mock legal research summary grounded only in supplied sources.', requirements };
}

/* ────────────────────────────── Mock LLM (OpenAI-compatible) ────────────────────────────── */

const DIMENSION_KEYS = [
  'market_opportunity',
  'competition',
  'differentiation',
  'demand',
  'profitability',
  'scalability',
  'capital_requirements',
  'execution_complexity',
  'risks',
];

function mockAnalysis(): Json {
  return {
    summary: 'A focused service for a clear customer group with a realistic path to first revenue. Demand still needs validation.',
    verdict: 'promising',
    dimensions: DIMENSION_KEYS.map((key) => ({
      key,
      score: key === 'risks' ? 5.5 : 6.5,
      level: 'medium',
      assessment: `Mock assessment for ${key.replace(/_/g, ' ')} based only on the idea description.`,
      basis: 'estimate',
    })),
    strengths: ['Clear customer segment', 'Recurring revenue potential'],
    weaknesses: ['Demand is not yet validated', 'Sales cycle may be slow'],
    next_steps: ['Interview five potential customers', 'Run a small paid pilot', 'Benchmark pricing against two alternatives'],
    assumptions: ['Customers accept a monthly fee', 'Serving cost stays below 30% of revenue'],
    evidence_note: 'Smoke test mock model: no external market data was used.',
  };
}

function embedText(text: string): number[] {
  const dims = 24;
  const vec = new Array<number>(dims).fill(0);
  const words = String(text || '').toLowerCase().match(/[a-z0-9\u00c0-\u024f]{3,}/g) || [];
  for (const w of words) {
    let h = 2166136261;
    for (let i = 0; i < w.length; i++) {
      h ^= w.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    vec[Math.abs(h) % dims] += 1;
  }
  const norm = Math.sqrt(vec.reduce((n, v) => n + v * v, 0)) || 1;
  return vec.map((v) => Math.round((v / norm) * 1e6) / 1e6);
}

interface MockLlm {
  port: number;
  stats: { chat: number; embeddings: number; models: number };
  state: { legalPhase: number };
  close: () => Promise<void>;
}

function startMockLlm(): Promise<MockLlm> {
  const stats = { chat: 0, embeddings: 0, models: 0 };
  const state = { legalPhase: 1 };

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const send = (status: number, obj: unknown) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      const url = req.url || '';
      if (req.method === 'GET' && url.endsWith('/models')) {
        stats.models += 1;
        return send(200, {
          object: 'list',
          data: [
            { id: 'mock-brain', object: 'model' },
            { id: 'mock-fast', object: 'model' },
            { id: 'mock-embed', object: 'model' },
          ],
        });
      }
      let body: Json = {};
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        return send(400, { error: { message: 'Invalid JSON body' } });
      }

      if (url.endsWith('/embeddings')) {
        stats.embeddings += 1;
        const inputs: string[] = Array.isArray(body.input) ? body.input.map(String) : [String(body.input ?? '')];
        return send(200, {
          object: 'list',
          model: body.model || 'mock-embed',
          data: inputs.map((text, index) => ({ object: 'embedding', index, embedding: embedText(text) })),
          usage: { prompt_tokens: inputs.reduce((n, t) => n + Math.ceil(t.length / 4), 0), total_tokens: 10 },
        });
      }

      if (!url.endsWith('/chat/completions')) return send(404, { error: { message: `Unknown mock path: ${url}` } });

      stats.chat += 1;
      const model: string = body.model || 'mock-brain';
      const messages: Json[] = Array.isArray(body.messages) ? body.messages : [];
      const sys = messages
        .filter((m) => m.role === 'system')
        .map((m) => String(m.content || ''))
        .join('\n');
      const userMessages = messages.filter((m) => m.role === 'user');
      const firstUser = String(userMessages[0]?.content || '');
      const lastUser = String(userMessages[userMessages.length - 1]?.content || '');
      const hasToolResult = messages.some((m) => m.role === 'tool');
      const stream = !!body.stream;

      const completion = (content: string | null, toolCalls?: { name: string; args: Json }[]) => {
        const message: Json = { role: 'assistant', content };
        if (toolCalls?.length) {
          message.tool_calls = toolCalls.map((tc, i) => ({
            id: `call_mock_${Date.now()}_${i}`,
            type: 'function',
            function: { name: tc.name, arguments: JSON.stringify(tc.args) },
          }));
        }
        return {
          id: `chatcmpl-mock-${Date.now()}`,
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model,
          choices: [{ index: 0, message, finish_reason: toolCalls?.length ? 'tool_calls' : 'stop' }],
          usage: { prompt_tokens: 180, completion_tokens: 40, total_tokens: 220 },
        };
      };

      const writeStream = (text: string, toolCall?: { name: string; args: Json }) => {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        const frame = (delta: Json, finish: string | null = null, usage?: Json) => {
          const payload: Json = {
            id: `chatcmpl-mock-${Date.now()}`,
            object: 'chat.completion.chunk',
            created: Math.floor(Date.now() / 1000),
            model,
            choices: [{ index: 0, delta, finish_reason: finish }],
          };
          if (usage) {
            payload.choices = [];
            payload.usage = usage;
          }
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        };
        if (toolCall) {
          frame({ role: 'assistant', content: null, tool_calls: [{ index: 0, id: `call_chat_${Date.now()}`, type: 'function', function: { name: toolCall.name, arguments: '' } }] });
          frame({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(toolCall.args) } }] });
          frame({}, 'tool_calls');
        } else {
          const words = text.match(/\S+\s*/g) || [text];
          frame({ role: 'assistant', content: '' });
          for (const w of words) frame({ content: w });
          frame({}, 'stop');
        }
        frame({}, null, { prompt_tokens: 200, completion_tokens: 30, total_tokens: 230 });
        res.write('data: [DONE]\n\n');
        res.end();
      };

      // ── Category 1: non-streaming JSON / text tasks (completeJson & chatRole) ──
      let text: string | null = null;
      if (sys.includes('connection test. Follow the instruction exactly')) {
        text = 'OK';
      } else if (sys.includes('You maintain the long-term memory')) {
        text = JSON.stringify({ memories: [] });
      } else if (sys.includes('You are a rigorous business analyst inside AVEL BRAIN')) {
        text = JSON.stringify(mockAnalysis());
      } else if (sys.includes('You are the Opportunity Radar of AVEL BRAIN')) {
        text = JSON.stringify({
          summary: 'Mock radar summary grounded in one source.',
          opportunities: [
            {
              title: 'Automated compliance reporting for small clinics',
              description: 'Small clinics need simpler recurring reporting. Sources describe manual reporting burden.',
              why_it_matters: 'Saves staff time in a recurring workflow.',
              applications: 'A lightweight reporting subscription for clinics.',
              risks: 'Regulated data handling.',
              market_relevance: 'high',
              confidence: 'medium',
              source_indices: [1],
            },
          ],
        });
      } else if (sys.includes('You summarise business documents')) {
        text = 'Mock document summary: this smoke test document describes coffee machine maintenance needs at dental clinics in Norway.';
      } else if (sys.includes('writing a short daily briefing for')) {
        text = '**Focus today**\n- Advance **Smoke Test Idea** with customer interviews.\n- Review the tasks in **Smoke Project**.\n\n**Watch out**\n- Demand for the idea is not validated yet.\n\n**Suggested next step**\nBook two customer calls today.';
      } else if (sys.includes('pragmatic delivery lead')) {
        text = JSON.stringify({
          summary: 'A short validation plan: talk to customers, shape the offer, run a paid pilot.',
          tasks: [
            { title: 'Interview five target customers', description: 'Ask about current costs and willingness to pay.', priority: 'high', due_in_days: 3 },
            { title: 'Draft a one-page offer', description: 'Describe the service, price and guarantee.', priority: 'medium', due_in_days: 1 },
            { title: 'Run a paid pilot with one office', description: 'Test delivery and measure the cost to serve.', priority: 'medium', due_in_days: 10 },
          ],
          milestones: [
            { title: 'Validation complete', due_in_days: 7 },
            { title: 'Pilot signed', due_in_days: 14 },
          ],
        });
      } else if (sys.includes('You are a senior startup operator')) {
        text = JSON.stringify({
          name: 'Improved Smoke Test Idea',
          description: 'An improved description focused on small offices with a monthly maintenance plan.',
          problem: 'Offices lack time for machine maintenance.',
          solution: 'A monthly maintenance subscription with scheduled visits.',
          target_audience: 'Office managers at small companies',
          business_model: 'Monthly subscription per machine',
          revenue_potential: 'Recurring monthly revenue',
          category: 'Services',
          changes: ['Narrowed the niche to small offices', 'Added a monthly plan with a fixed price'],
          rationale: 'A narrow focus makes sales conversations and pricing simpler.',
        });
      } else if (sys.includes('You are a creative business strategist')) {
        text = JSON.stringify({
          alternatives: [1, 2, 3].map((i) => ({
            name: `Alternative direction ${i}`,
            description: `A genuinely different direction number ${i} for the same underlying customer need.`,
            problem: 'The underlying customer need stays the same.',
            solution: `A different solution shape for direction ${i}.`,
            target_audience: i === 1 ? 'Property managers' : i === 2 ? 'Franchise chains' : 'Coworking spaces',
            business_model: i === 1 ? 'Per-location licence' : i === 2 ? 'Annual contract' : 'Pay per use',
            category: 'Services',
            angle: `Angle ${i}: different buyer and pricing`,
          })),
        });
      } else if (sys.includes('You are a candid red-team reviewer')) {
        text = JSON.stringify({
          weaknesses: [
            { weakness: 'Demand is unproven', why_it_matters: 'Revenue depends on it.', cheap_test: 'Call five target customers this week and ask for a pre-order.' },
            { weakness: 'Serving cost is unknown', why_it_matters: 'Margins may be thin.', cheap_test: 'Run one paid job and time every step.' },
            { weakness: 'Sales cycle may be long', why_it_matters: 'Cash runs out before revenue.', cheap_test: 'Ask two customers how long a purchase decision takes.' },
          ],
          killer_question: 'Will customers pay monthly before they see results?',
          verdict: 'Promising but unvalidated. Test willingness to pay first.',
        });
      } else if (sys.includes('You are a business model designer')) {
        text = JSON.stringify({
          models: [
            { name: 'Monthly subscription', how_it_makes_money: 'A fixed monthly fee per machine or location.', pricing: '49 USD per machine per month', pros: ['Recurring revenue'], cons: ['Churn risk'], best_for: 'Small offices' },
            { name: 'Usage-based', how_it_makes_money: 'A fee per completed job.', pricing: '25 USD per job', pros: ['Low entry barrier'], cons: ['Unpredictable revenue'], best_for: 'Low-volume customers' },
            { name: 'Annual contract', how_it_makes_money: 'A yearly prepaid plan with a discount.', pricing: '490 USD per year', pros: ['Cash upfront'], cons: ['Harder first sale'], best_for: 'Multi-site customers' },
          ],
          recommendation: 'Start with the monthly subscription and test the price with five customers.',
        });
      } else if (sys.includes('You are a product strategist')) {
        text = JSON.stringify({
          name: 'Combined Smoke Concept',
          description: 'A combined concept built from two ideas with shared customers and shared delivery.',
          problem: 'Customers need both jobs handled by one trusted provider.',
          solution: 'One subscription that covers both needs.',
          target_audience: 'Small offices that buy both services',
          business_model: 'One bundled monthly subscription',
          category: 'Services',
          synergy: 'Shared customers and one delivery route reduce cost.',
          risks: ['Scope creep', 'Mixed quality'],
          next_step: 'Interview three customers who would buy both.',
        });
      } else if (sys.includes('leading a cross-functional team review inside AVEL BRAIN')) {
        text =
          '## Executive summary\n- The team sees a workable but unvalidated opportunity.\n- A small paid pilot is the agreed next step.\n\n## Key findings\n- Research (Research Agent): demand signals need first-hand verification.\n- Finance (Finance Agent): the recurring revenue model looks sound with labelled assumptions.\n- Critical (Critical Agent): willingness to pay is the main risk.\n\n## Risks and open questions\n- Will customers pay before seeing results?\n\n## Recommended decisions\n1. Approve a small paid pilot with five interviews.\n\n## Next steps\n- Interview five target customers and ask for a pre-order.';
      } else if (sys.includes('You are the Decision Intelligence analyst inside AVEL BRAIN')) {
        const opts = Array.from(lastUser.matchAll(/^\d+\.\s+(.+?)\s+—/gm)).map((m) => m[1].trim());
        const labels = opts.length >= 2 ? opts : ['Option A', 'Option B'];
        text = JSON.stringify({
          situation: 'Mock situation grounded in the supplied decision context.',
          options: labels.map((label) => ({
            label,
            benefits: ['Clear next step'],
            disadvantages: ['Requires follow-through'],
            costs_and_consequences: 'Qualitative mock consequence; run the Simulator for numbers.',
            risks: ['Execution risk'],
            evidence: ['Supplied decision context'],
          })),
          key_risks: [{ risk: 'Execution risk', likelihood: 'medium', impact: 'medium', mitigation: 'Review progress in 30 days' }],
          recommendation: { option: labels[0], rationale: 'Best fit for the stated constraints in the mock evaluation.', conditions: ['Validate demand first'], confidence: 'medium' },
          supporting_evidence: ['Decision context provided by the user'],
          open_questions: ['What is the cash runway?'],
          assumptions: ['Demand exists'],
          limitations: 'Mock evaluation for the smoke test; not a guarantee.',
        });
      } else if (sys.includes('You are the Legal Research Agent of AVEL BRAIN')) {
        text = JSON.stringify(mockLegalResearch(lastUser, state.legalPhase));
      } else if (sys.includes('You write practical, clearly labelled documents for AVEL BRAIN')) {
        const docTitle = (lastUser.match(/Document requested: (.+)/) || [])[1] || 'Document';
        text = `# ${docTitle.trim()}\n\n## Mock draft\n\nThis mock document is for **Smoke Launch** and uses only supplied launch data.\n\n- Assumption: demand must be validated.\n- The owner must review every claim before use.\n`;
      } else if (sys.includes('You are the AVEL Launch Business Builder inside AVEL BRAIN')) {
        text = 'Mock Launch Builder answer for **Smoke Launch**: finish the open validation tasks and verify each legal item from its official source. This is general guidance, not legal advice.';
      } else if (sys.includes('inside AVEL BRAIN, the AI business operating system of')) {
        // ── Agent runner ──
        const task = firstUser;
        const toolCallFor = (): { name: string; args: Json } | null => {
          if (task.includes('AGENT_EMAIL')) {
            return hasToolResult ? null : { name: 'send_email', args: { to: 'approvals@example.test', subject: 'Weekly update', body: 'All systems are running.' } };
          }
          if (task.includes('AGENT_IDEA')) {
            return hasToolResult
              ? null
              : {
                  name: 'create_idea',
                  args: {
                    name: 'Agent Generated Idea',
                    description: 'An automated laundry service for busy professionals with pickup and delivery.',
                    category: 'Services',
                    problem: 'Busy professionals lose time on laundry.',
                    solution: 'Scheduled pickup, washing and delivery.',
                  },
                };
          }
          return null;
        };
        const tc = toolCallFor();
        if (tc) {
          return send(200, completion(null, [tc]));
        }
        if (task.includes('AGENT_EMAIL')) {
          text = 'The email to approvals@example.test was approved and sent. I recorded the outcome and finished the task.';
        } else if (task.includes('AGENT_IDEA')) {
          text = 'I created the idea “Agent Generated Idea” and finished the task.';
        } else if (task.startsWith('Team review — subject:')) {
          const role = sys.includes('Research Agent')
            ? 'Research Agent: demand signals need first-hand verification; a short interview plan is proposed.'
            : sys.includes('Finance Agent')
              ? 'Finance Agent: recurring revenue looks sound. Illustrative assumptions: 20 customers at 49 USD per month.'
              : 'Critical Agent: the biggest risks are willingness to pay and delivery cost. Cheapest test: five customer calls.';
          text = `Mock team report — ${role}`;
        } else {
          text = 'Mock agent report: I reviewed the workspace information and completed the requested task with no further actions needed.';
        }
      } else {
        // ── Brain chat (streaming) ──
        if (firstUser.trim().startsWith('TOOLTEST')) {
          const tc = hasToolResult
            ? undefined
            : {
                name: 'create_idea',
                args: {
                  name: 'Brain Tool Idea',
                  description: 'A local delivery cooperative that lets neighbours share routes and cut delivery costs.',
                  category: 'Marketplace',
                },
              };
          return writeStream(tc ? '' : 'I created the idea “Brain Tool Idea” for you. It is now in your idea library with the category Marketplace.', tc);
        }
        text = `Mock Brain answer: focus on validating **Smoke Test Idea** with five customer interviews this week. This reply comes from the local mock model used by the smoke test.`;
      }

      // Non-streaming response for the text tasks above.
      if (stream && text !== null) {
        return writeStream(text);
      }
      return send(200, completion(text ?? 'OK'));
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        port: addr.port,
        stats,
        state,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

/* ────────────────────────────── Mock SMTP ��────────────────────────────── */

interface MockSmtp {
  port: number;
  messages: { from: string; to: string[]; raw: string }[];
  close: () => Promise<void>;
}

function startMockSmtp(): Promise<MockSmtp> {
  const messages: { from: string; to: string[]; raw: string }[] = [];

  const server = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    let dataLines: string[] = [];
    let envelope: { from: string; to: string[] } = { from: '', to: [] };
    let expectAuthUser = false;
    let expectAuthPass = false;

    const write = (line: string) => {
      try {
        socket.write(`${line}\r\n`);
      } catch {
        /* socket closed */
      }
    };
    write('220 smoke.local ESMTP MockSMTP');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let idx: number;
      while ((idx = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);

        if (expectAuthUser) {
          expectAuthUser = false;
          expectAuthPass = true;
          write('334 UGFzc3dvcmQ6');
          continue;
        }
        if (expectAuthPass) {
          expectAuthPass = false;
          write('235 2.7.0 Authentication successful');
          continue;
        }
        if (inData) {
          if (line === '.') {
            inData = false;
            messages.push({ ...envelope, raw: dataLines.join('\n') });
            dataLines = [];
            envelope = { from: '', to: [] };
            write('250 2.0.0 OK queued');
          } else {
            dataLines.push(line.startsWith('..') ? line.slice(1) : line);
          }
          continue;
        }
        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          write('250-smoke.local');
          write('250-AUTH PLAIN LOGIN');
          write('250-8BITMIME');
          write('250 SIZE 10485760');
        } else if (upper.startsWith('AUTH PLAIN')) {
          write('235 2.7.0 Authentication successful');
        } else if (upper.startsWith('AUTH LOGIN')) {
          expectAuthUser = true;
          write('334 VXNlcm5hbWU6');
        } else if (upper.startsWith('AUTH')) {
          write('235 2.7.0 Authentication successful');
        } else if (upper.startsWith('MAIL FROM')) {
          envelope.from = line.slice(10).trim();
          write('250 2.1.0 OK');
        } else if (upper.startsWith('RCPT TO')) {
          envelope.to.push(line.slice(8).trim());
          write('250 2.1.5 OK');
        } else if (upper === 'DATA') {
          inData = true;
          write('354 End data with <CR><LF>.<CR><LF>');
        } else if (upper === 'RSET') {
          envelope = { from: '', to: [] };
          write('250 OK');
        } else if (upper === 'NOOP') {
          write('250 OK');
        } else if (upper === 'QUIT') {
          write('221 Bye');
          socket.end();
        } else if (upper === 'STARTTLS') {
          write('454 TLS not available');
        } else {
          write('250 OK');
        }
      }
    });
    socket.on('error', () => {
      /* ignore client resets */
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        port: addr.port,
        messages,
        close: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}

/* ────────────────────────────── HTTP client with cookie jar ────────────────────────────── */

class Client {
  cookies: Record<string, string> = {};

  get cookie(): string {
    return this.cookies.avel_session ? `avel_session=${this.cookies.avel_session}` : '';
  }

  private storeCookies(setCookies: string[]): void {
    for (const sc of setCookies) {
      const m = /^([^=]+)=([^;]*)/.exec(sc);
      if (!m) continue;
      const name = m[1].trim();
      const value = m[2];
      if (!value || /max-age=0/i.test(sc)) delete this.cookies[name];
      else this.cookies[name] = value;
    }
  }

  private cookieHeader(): string {
    return Object.entries(this.cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async request(
    path: string,
    opts: { method?: string; body?: Json; form?: FormData; headers?: Record<string, string>; rawText?: boolean } = {}
  ): Promise<{ status: number; json: Json; text: string; headers: Headers; bytes: Uint8Array | null }> {
    const headers: Record<string, string> = { origin: BASE, ...(opts.headers || {}) };
    const cookieHeader = this.cookieHeader();
    if (cookieHeader) headers.cookie = cookieHeader;
    let body: BodyInit | undefined;
    if (opts.form) {
      body = opts.form;
    } else if (opts.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    const method = opts.method || (body !== undefined ? 'POST' : 'GET');
    const res = await fetch(`${BASE}${path}`, { method, headers, body, redirect: 'manual' });
    const h = res.headers as Headers & { getSetCookie?: () => string[] };
    const setCookies = h.getSetCookie ? h.getSetCookie() : h.get('set-cookie') ? [h.get('set-cookie') as string] : [];
    this.storeCookies(setCookies);
    if (opts.rawText) {
      const buf = new Uint8Array(await res.arrayBuffer());
      return { status: res.status, json: null, text: new TextDecoder().decode(buf), headers: h, bytes: buf };
    }
    const text = await res.text();
    let json: Json = null;
    if ((h.get('content-type') || '').includes('application/json')) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: res.status, json, text, headers: h, bytes: null };
  }

  get(path: string) {
    return this.request(path);
  }
  post(path: string, body?: Json) {
    return this.request(path, { method: 'POST', body: body ?? {} });
  }
  put(path: string, body: Json) {
    return this.request(path, { method: 'PUT', body });
  }
  patch(path: string, body: Json) {
    return this.request(path, { method: 'PATCH', body });
  }
  del(path: string, body?: Json) {
    return this.request(path, { method: 'DELETE', body });
  }

  /** POST /api/chat and parse the server-sent events. */
  async chat(body: Json): Promise<{ status: number; events: { event: string; data: Json }[]; raw: string; json: Json }> {
    // Use a fresh AbortController with generous timeout; stream completes quickly with the mock model.
    const headers: Record<string, string> = { origin: BASE, 'content-type': 'application/json' };
    const cookieHeader = this.cookieHeader();
    if (cookieHeader) headers.cookie = cookieHeader;
    const res = await fetch(`${BASE}/api/chat`, { method: 'POST', headers, body: JSON.stringify(body) });
    const text = await res.text();
    if (!(res.headers.get('content-type') || '').includes('text/event-stream')) {
      let json: Json = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
      return { status: res.status, events: [], raw: text, json };
    }
    const events: { event: string; data: Json }[] = [];
    for (const block of text.split('\n\n')) {
      let event = 'message';
      const dataLines: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      }
      if (dataLines.length) {
        const rawData = dataLines.join('\n');
        let data: Json = rawData;
        try {
          data = JSON.parse(rawData);
        } catch {
          /* keep raw string */
        }
        events.push({ event, data });
      }
    }
    return { status: res.status, events, raw: text, json: null };
  }
}

/* ────────────────────────────── Test data ────────────────────────────── */

const OWNER = {
  owner_name: 'Smoke Owner',
  email: `owner-${Date.now()}@smoke.test`,
  password: 'SmokeTest!Pass123',
  workspace_name: 'Smoke Workspace',
  kind: 'team',
  language: 'en',
  timezone: 'UTC',
  currency: 'USD',
};

const VIEWER_EMAIL = `viewer-${Date.now()}@smoke.test`;
const VIEWER_PASSWORD = 'ViewerPass!12345';

/* ────────────────────────────── Main ────────────────────────────── */

async function main(): Promise<void> {
  console.log(`AVEL BRAIN smoke test against ${BASE}`);
  const smokeAccessCode = (process.env.SMOKE_ACCESS_CODE || '').trim();
  if (!smokeAccessCode) {
    throw new Error(
      'SMOKE_ACCESS_CODE is required because the access gate is always on. Start the app with ACCESS_CODE=<test code> and run the smoke test with SMOKE_ACCESS_CODE=<the same code>.'
    );
  }
  const llm = await startMockLlm();
  const smtp = await startMockSmtp();
  const searchMock = await startMockSearch();
  console.log(`Mock LLM on http://127.0.0.1:${llm.port}/v1 · Mock SMTP on 127.0.0.1:${smtp.port} · Mock search on http://127.0.0.1:${searchMock.port} (app server needs RESEARCH_FETCH_GATEWAY=http://127.0.0.1:${searchMock.port})`);

  const owner = new Client();
  const viewer = new Client();

  try {
    /* 1 ─ Health & setup state ─ */
    section('Health and setup');
    const health = await owner.get('/api/health');
    check('GET /api/health responds ok', health.status === 200 && health.json?.status === 'ok', `status ${health.status}`);
    check('Database and background worker are reported healthy', health.json?.worker === true && !!health.json?.db, JSON.stringify(health.json));
    section('Installation access gate (one code entry per user)');
    const anon = new Client();
    const blockedSetup = await anon.get('/api/setup');
    check('API is blocked before the access code is entered', blockedSetup.status === 401 && blockedSetup.json?.code === 'access_required', `status ${blockedSetup.status}`);
    const page = await anon.request('/onboarding', { rawText: true });
    check('Pages redirect to /access before the code is entered', [307, 308, 302, 303].includes(page.status) && (page.headers.get('location') || '').includes('/access'), `status ${page.status} location=${page.headers.get('location')}`);
    const accessPage = await anon.request('/access', { rawText: true });
    check('Access page is public', accessPage.status === 200 && accessPage.text.includes('Enter the access code'), `status ${accessPage.status}`);
    const info = await anon.get('/api/access');
    check('Access endpoint reports the gate as enabled and locked', info.status === 200 && info.json?.enabled === true && info.json?.unlocked === false, JSON.stringify(info.json));
    check('Access status is not cacheable and varies by cookie', (info.headers.get('cache-control') || '').includes('no-store') && (info.headers.get('vary') || '').toLowerCase().includes('cookie'), `cache-control=${info.headers.get('cache-control')} vary=${info.headers.get('vary')}`);
    const extPage = await anon.request('/ideas/x.png', { rawText: true });
    check('Extension-suffixed page paths redirect to /access', [307, 308, 302, 303].includes(extPage.status) && (extPage.headers.get('location') || '').includes('/access'), `status ${extPage.status} location=${extPage.headers.get('location')}`);
    const extInvite = await anon.request('/invite/x.png', { rawText: true });
    check('Extension-suffixed invite pages redirect to /access', [307, 308, 302, 303].includes(extInvite.status) && (extInvite.headers.get('location') || '').includes('/access'), `status ${extInvite.status} location=${extInvite.headers.get('location')}`);
    const extApi = await anon.get('/api/ideas/x.png');
    check('Extension-suffixed API paths are blocked before the access code is entered', extApi.status === 401 && extApi.json?.code === 'access_required', `status ${extApi.status}`);
    const wrong = await anon.post('/api/access', { code: 'definitely-wrong-code' });
    check('Wrong access code is rejected', wrong.status === 401 && wrong.json?.code === 'invalid_access_code', `status ${wrong.status}`);
    const stillBlocked = await anon.get('/api/setup');
    check('Wrong code does not unlock access', stillBlocked.status === 401 && stillBlocked.json?.code === 'access_required');
    const okAccess = await anon.post('/api/access', { code: smokeAccessCode });
    check('Correct access code is accepted and stored in a cookie', okAccess.status === 200 && okAccess.json?.ok === true && !!anon.cookies.avel_access, `status ${okAccess.status}`);
    const opened = await anon.get('/api/setup');
    check('Access cookie unlocks API calls without entering the code again', opened.status === 200 && opened.json?.setup_complete === false, `status ${opened.status}`);
    const again = await anon.request('/access', { rawText: true });
    check('Unlocked visitor is sent past the access page', [307, 308, 302, 303].includes(again.status) && !(again.headers.get('location') || '').includes('/access'), `status ${again.status} location=${again.headers.get('location')}`);
    const healthOpen = await new Client().get('/api/health');
    check('Health endpoint stays public for monitoring', healthOpen.status === 200);
    owner.cookies = { ...anon.cookies };
    const setup = await owner.get('/api/setup');
    if (!check('Installation is fresh (setup_complete = false)', setup.status === 200 && setup.json?.setup_complete === false, 'Point SMOKE_BASE_URL at a fresh installation with a new DATA_DIR.')) {
      throw new Error('Smoke test needs a fresh installation. Create a new DATA_DIR and restart the app.');
    }

    /* 2 ─ Onboarding ─ */
    section('Onboarding: account, workspace, AI provider, routing, test');
    const ws = await owner.post('/api/onboarding/workspace', OWNER);
    check('Onboarding creates the first account and workspace', ws.status === 201 && ws.json?.ok === true, `status ${ws.status} ${ws.text.slice(0, 180)}`);
    check('Session cookie was set', owner.cookie.startsWith('avel_session='));
    const me = await owner.get('/api/auth/me');
    check('GET /api/auth/me returns the owner session', me.status === 200 && me.json?.user?.email === OWNER.email && me.json?.role === 'owner', `status ${me.status}`);
    const aiDefaults = await owner.get('/api/ai');
    check(
      'Built-in Free AI backup is connected by default',
      Array.isArray(aiDefaults.json?.providers) && aiDefaults.json.providers.some((p: Json) => p.kind === 'free' && p.status === 'connected' && p.label === 'Free AI'),
      JSON.stringify((aiDefaults.json?.providers || []).map((p: Json) => `${p.kind}:${p.label}`))
    );

    // Provider validation must fail for an unreachable endpoint and must not store anything.
    const bad = await owner.post('/api/ai/providers', { kind: 'custom', label: 'Bad Endpoint', base_url: 'http://127.0.0.1:1/v1', api_key: 'sk-bad' });
    check('Unreachable provider is rejected with a clear error', bad.status >= 400 && bad.status < 600 && typeof bad.json?.error === 'string', `status ${bad.status}`);

    const added = await owner.post('/api/ai/providers', {
      kind: 'custom',
      label: 'Mock LLM',
      base_url: `http://127.0.0.1:${llm.port}/v1`,
      api_key: 'sk-mock-secret-key-123',
    });
    const provider = added.json?.provider;
    check('Custom provider is validated and saved', added.status === 201 && !!provider?.id && provider.status === 'connected', `status ${added.status} ${added.text.slice(0, 200)}`);
    check('API key is never returned in responses', !added.text.includes('sk-mock-secret-key-123') && provider?.api_key_hint !== 'sk-mock-secret-key-123', `hint=${provider?.api_key_hint}`);
    const providersAfterAdd = await owner.get('/api/ai');
    const savedProvider = (providersAfterAdd.json?.providers || []).find((p: Json) => p.id === provider?.id);
    check('Provider models are discovered from /models', Array.isArray(savedProvider?.models) && savedProvider.models.some((m: Json) => m.model_id === 'mock-brain'), JSON.stringify((savedProvider?.models || []).map((m: Json) => m.model_id)));
    const defaultFreeProvider = (providersAfterAdd.json?.providers || []).find((p: Json) => p.kind === 'free');
    check(
      'Failed provider attempt stored nothing (only Free AI and the mock provider exist)',
      Array.isArray(providersAfterAdd.json?.providers) &&
        providersAfterAdd.json.providers.length === 2 &&
        defaultFreeProvider?.label === 'Free AI' &&
        savedProvider?.label === 'Mock LLM',
      JSON.stringify((providersAfterAdd.json?.providers || []).map((p: Json) => `${p.kind}:${p.label}`))
    );

    const routePlan: [string, string, string, string | null, string | null][] = [
      ['brain', 'mock-brain', 'mock-fast', null, null],
      ['reasoning', 'mock-brain', '', 'mock-fast', 'mock-fast'],
      ['research', 'mock-brain', '', null, null],
      ['fast', 'mock-fast', '', null, null],
      ['documents', 'mock-fast', '', null, null],
      ['agents', 'mock-brain', '', null, null],
      ['embeddings', 'mock-embed', '', null, null],
    ];
    let routesOk = true;
    for (const [role, model, fbProviderModel, fbModel, fb2] of routePlan) {
      void fbProviderModel;
      const r = await owner.put('/api/ai/routes', {
        role,
        provider_id: provider.id,
        model_id: model,
        fallback_provider_id: fbModel ? provider.id : null,
        fallback_model_id: fbModel ? fb2 : null,
      });
      if (r.status !== 200) {
        routesOk = false;
        console.log(`    route ${role} failed: ${r.status} ${r.text.slice(0, 160)}`);
      }
    }
    check('All seven model routes are saved', routesOk);
    const ai = await owner.get('/api/ai');
    check('Brain route is configured and resolved', ai.json?.routes?.brain?.configured === true && ai.json?.routes?.brain?.resolved?.model_id === 'mock-brain');
    check('Reasoning route has a fallback configured', ai.json?.routes?.reasoning?.fallback_configured === true && ai.json?.routes?.reasoning?.fallback_resolved?.model_id === 'mock-fast');
    check('Semantic memory reports active after embeddings route', ai.json?.semantic?.configured === true, JSON.stringify(ai.json?.semantic));

    const aiTest = await owner.post('/api/ai/test', {});
    check('Connection test returns a real model reply (OK)', aiTest.status === 200 && aiTest.json?.ok === true && aiTest.json?.reply === 'OK' && aiTest.json?.model === 'mock-brain', `status ${aiTest.status} ${aiTest.text.slice(0, 160)}`);

    const complete = await owner.post('/api/onboarding/complete', {});
    check('Onboarding completion is saved', complete.status === 200 && (await owner.get('/api/auth/me')).json?.workspace?.settings?.onboarding_done === true);

    /* 3 ─ Brain chat ─ */
    section('Central Brain: streaming chat, memory, tool call');
    const chat1 = await owner.chat({ message: 'What should I focus on today?' });
    const deltas1 = chat1.events.filter((e) => e.event === 'delta').map((e) => e.data?.text || '').join('');
    const done1 = chat1.events.find((e) => e.event === 'done');
    const meta1 = chat1.events.find((e) => e.event === 'meta');
    check('Chat streams SSE events and completes', chat1.status === 200 && chat1.events.length > 0 && !!done1, `status ${chat1.status} ${chat1.raw.slice(0, 160)}`);
    check('Streamed answer text is returned', deltas1.includes('Mock Brain answer'), deltas1.slice(0, 120));
    check('Meta event reports provider, model and retrieval mode', !!meta1?.data?.conversation_id && !!meta1?.data?.provider?.model && typeof meta1?.data?.retrieval_mode === 'string');
    check('Usage event reports tokens and cost', chat1.events.some((e) => e.event === 'usage' && typeof e.data?.input_tokens === 'number'));
    const convs = await owner.get('/api/conversations');
    check('Conversation and messages are persisted', convs.status === 200 && convs.json?.conversations?.length >= 1, `status ${convs.status}`);

    const memCreate = await owner.post('/api/memories', {
      category: 'business',
      title: 'Ideal customer profile',
      content: 'We sell maintenance subscriptions to independent dental clinics in Norway. The buyer is the clinic manager.',
      visibility: 'workspace',
      importance: 4,
    });
    const memId: string | undefined = memCreate.json?.memory?.id;
    check('Workspace memory is created', memCreate.status === 201 && !!memId, `status ${memCreate.status} ${memCreate.text.slice(0, 160)}`);
    const memSearch = await owner.get('/api/memories?q=dental');
    check('Memory is found by keyword search', memSearch.status === 200 && memSearch.json?.memories?.some((m: Json) => m.id === memId), `status ${memSearch.status}`);

    const chat2 = await owner.chat({ message: 'TOOLTEST: Create an idea called Brain Tool Idea about a local delivery cooperative.' });
    const toolStart = chat2.events.find((e) => e.event === 'tool_start');
    const toolDone = chat2.events.find((e) => e.event === 'tool');
    const done2 = chat2.events.find((e) => e.event === 'done');
    check('Brain can call a tool during a streamed answer', toolStart?.data?.name === 'create_idea' && toolDone?.data?.ok === true, `tool_start=${JSON.stringify(toolStart?.data)} tool=${JSON.stringify(toolDone?.data)}`);
    check('Streamed tool loop finishes with a final answer', !!done2 && chat2.events.filter((e) => e.event === 'delta').map((e) => e.data?.text || '').join('').includes('Brain Tool Idea'));
    const ideasAfterTool = await owner.get('/api/ideas');
    const brainToolIdea = (ideasAfterTool.json?.ideas || []).find((i: Json) => i.name === 'Brain Tool Idea');
    check('Tool-created idea exists in the workspace', !!brainToolIdea, JSON.stringify((ideasAfterTool.json?.ideas || []).map((i: Json) => i.name)));
    check('Idea from a tool call is retrievable through the API', !!brainToolIdea?.id && (await owner.get(`/api/ideas/${brainToolIdea.id}`)).status === 200);

    /* 4 ─ Ideas ─ */
    section('Ideas: CRUD, structured analysis, AI studio, combine');
    const idea1Res = await owner.post('/api/ideas', {
      name: 'Smoke Test Idea',
      description: 'A subscription service that cleans and maintains coffee machines for small offices.',
      category: 'Services',
      problem: 'Small offices struggle to keep coffee machines clean and working.',
      solution: 'A monthly maintenance subscription with scheduled visits and emergency support.',
      target_audience: 'Office managers at small companies',
      business_model: 'Monthly subscription per machine',
      visibility: 'workspace',
    });
    const idea1 = idea1Res.json?.idea;
    check('Idea is created', idea1Res.status === 201 && !!idea1?.id, `status ${idea1Res.status} ${idea1Res.text.slice(0, 160)}`);

    const idea2Res = await owner.post('/api/ideas', {
      name: 'Office Pantry Restock',
      description: 'Automatic restocking of coffee, tea and snacks for small offices.',
      category: 'Services',
      visibility: 'workspace',
    });
    const idea2 = idea2Res.json?.idea;
    check('Second idea is created', idea2Res.status === 201 && !!idea2?.id);

    const patched = await owner.patch(`/api/ideas/${idea1.id}`, { status: 'validated', risks: 'Customer acquisition cost is unknown.' });
    check('Idea can be edited', patched.status === 200 && patched.json?.idea?.status === 'validated', `status ${patched.status} ${patched.text.slice(0, 160)}`);

    const analysisRes = await owner.post(`/api/ideas/${idea1.id}/analyze`, { depth: 'quick' });
    const analysis = analysisRes.json?.analysis;
    check('Structured idea analysis is generated by the model', analysisRes.status === 200 && typeof analysis?.overall_score === 'number' && Array.isArray(analysis?.dimensions) && analysis.dimensions.length === 9, `status ${analysisRes.status} ${analysisRes.text.slice(0, 160)}`);
    check('Analysis keeps basis labels (evidence/assumption/estimate)', Array.isArray(analysis?.dimensions) && analysis.dimensions.every((d: Json) => ['evidence', 'assumption', 'estimate'].includes(d.basis)));
    check('Analysis verdict and next steps are stored', !!analysis?.verdict && Array.isArray(analysis?.next_steps) && analysis.next_steps.length > 0);
    const ideaAfterAnalysis = await owner.get(`/api/ideas/${idea1.id}`);
    check('Analysis is persisted on the idea', !!ideaAfterAnalysis.json?.idea?.analysis?.overall_score, `status ${ideaAfterAnalysis.status}`);

    for (const [action, pick] of [
      ['improve', (j: Json) => !!j?.proposal?.name],
      ['alternatives', (j: Json) => Array.isArray(j?.alternatives) && j.alternatives.length === 3],
      ['critique', (j: Json) => Array.isArray(j?.critique?.weaknesses) && !!j?.critique?.killer_question],
      ['business_models', (j: Json) => Array.isArray(j?.result?.models) && j.result.models.length === 3],
    ] as [string, (j: Json) => boolean][]) {
      const r = await owner.post(`/api/ideas/${idea1.id}/ai`, { action });
      check(`AI studio action “${action}” returns structured output`, r.status === 200 && pick(r.json), `status ${r.status} ${r.text.slice(0, 160)}`);
    }

    const combine = await owner.post('/api/ideas/combine', { idea_ids: [idea1.id, idea2.id] });
    const combination = combine.json?.combination;
    check('Two ideas can be combined by AI', combine.status === 200 && !!combination?.name && !!combination?.synergy, `status ${combine.status} ${combine.text.slice(0, 160)}`);
    const combinedSave = await owner.post('/api/ideas/combine/save', { idea_ids: [idea1.id, idea2.id], combination });
    check('Combined concept can be saved as a new idea', combinedSave.status === 201 && !!combinedSave.json?.idea?.id, `status ${combinedSave.status} ${combinedSave.text.slice(0, 160)}`);

    /* 5 ─ Projects, tasks, AI plan ─ */
    section('Projects, tasks and AI plan');
    const projRes = await owner.post('/api/projects', { name: 'Smoke Project', description: 'Validate the coffee machine maintenance idea.', target_date: '2027-06-30', budget: 5000 });
    const project = projRes.json?.project;
    check('Project is created', projRes.status === 201 && !!project?.id, `status ${projRes.status} ${projRes.text.slice(0, 160)}`);
    const taskRes = await owner.post('/api/tasks', { project_id: project.id, title: 'Write a customer interview script', priority: 'high' });
    const task = taskRes.json?.task;
    check('Task is created in the project', taskRes.status === 201 && !!task?.id, `status ${taskRes.status}`);
    const taskDone = await owner.patch(`/api/tasks/${task.id}`, { status: 'done' });
    check('Task status can be changed', taskDone.status === 200 && taskDone.json?.task?.status === 'done');

    const planRes = await owner.post(`/api/projects/${project.id}/plan`, { goal: 'Validate the idea with five customer interviews in two weeks.' });
    const plan = planRes.json?.plan;
    check('AI planner proposes concrete tasks and milestones', planRes.status === 200 && Array.isArray(plan?.tasks) && plan.tasks.length === 3 && Array.isArray(plan?.milestones) && plan.milestones.length === 2, `status ${planRes.status} ${planRes.text.slice(0, 160)}`);
    const acceptRes = await owner.post(`/api/projects/${project.id}/plan/accept`, { tasks: plan.tasks.slice(0, 2), milestones: plan.milestones });
    check('Selected plan items are accepted into the project', acceptRes.status === 201 && acceptRes.json?.tasks_created === 2 && acceptRes.json?.milestones_created === 2, `status ${acceptRes.status} ${acceptRes.text.slice(0, 160)}`);
    const projectDetail = await owner.get(`/api/projects/${project.id}`);
    check('Project detail lists the accepted tasks and milestones', projectDetail.json?.tasks?.length === 3 && projectDetail.json?.milestones?.length === 2, `tasks=${projectDetail.json?.tasks?.length} milestones=${projectDetail.json?.milestones?.length}`);

    /* 6 ─ Knowledge Center ─ */
    section('Knowledge Center: upload, extraction, indexing, summary');
    const docText = [
      'AVEL BRAIN smoke test document.',
      '',
      'Dental clinics in Norway report that coffee machine maintenance costs about 4,200 NOK per year per office.',
      'Clinic managers say they forget to book service until a machine breaks down.',
      'A monthly maintenance subscription removes that planning burden and keeps machines reliable.',
      '',
      'Key facts:',
      '- About 1,100 independent dental clinics operate in Norway.',
      '- The average clinic has 4 to 7 staff members.',
      '- Clinics prefer fixed monthly costs over one-off repair bills.',
      '- Reference code for this document is QZ-SMOKE-7421.',
    ].join('\n');
    const form = new FormData();
    form.append('file', new File([docText], 'smoke-knowledge.txt', { type: 'text/plain' }));
    form.append('folder', 'Smoke Tests');
    form.append('project_id', project.id);
    form.append('visibility', 'workspace');
    const upRes = await owner.request('/api/documents', { method: 'POST', form });
    const docId: string | undefined = upRes.json?.document?.id;
    check('Document upload is accepted', upRes.status === 201 && !!docId, `status ${upRes.status} ${upRes.text.slice(0, 200)}`);

    const docDetail = await waitFor(
      'document indexing',
      () => owner.get(`/api/documents/${docId}`),
      (r) => r.status === 200 && r.json?.document?.status !== 'processing',
      30_000,
      800
    );
    const doc = docDetail.json?.document;
    check('Document is processed and indexed', doc?.status === 'ready', `status=${doc?.status} error=${doc?.error}`);
    check('Document summary is generated by the model', typeof doc?.summary === 'string' && doc.summary.includes('Mock document summary'), String(doc?.summary).slice(0, 100));
    const chunks: Json[] = docDetail.json?.chunks || [];
    check('Extracted text is chunked for retrieval', chunks.length >= 1 && chunks.some((c) => String(c.content || '').includes('QZ-SMOKE-7421')), `chunks=${chunks.length}`);
    check('Chunks are embedded because an embeddings route is configured', chunks.length >= 1 && chunks.every((c) => c.embedded === true), JSON.stringify(chunks.map((c) => c.embedded)));
    check('Document creates a linked document memory', !!docDetail.json?.memory?.id, JSON.stringify(docDetail.json?.memory || null));
    check('Document is linked to its project', doc?.project_id === project.id);

    /* 7 ─ Daily briefing ─ */
    section('Daily briefing');
    const brief = await owner.post('/api/briefing', { force: true });
    check('Daily briefing is generated from workspace data', brief.status === 200 && typeof brief.json?.briefing?.text === 'string' && brief.json.briefing.text.includes('Focus today'), `status ${brief.status} ${brief.text.slice(0, 160)}`);
    const brief2 = await owner.post('/api/briefing', {});
    check('Briefing is cached for the rest of the day', brief2.status === 200 && brief2.json?.cached === true);

    /* 8 ─ Agents ─ */
    section('Agents: team, tool run, approval flow, emergency stop, team review');
    const agentsRes = await owner.get('/api/agents');
    const agents: Json[] = agentsRes.json?.agents || [];
    const ceo = agents.find((a) => a.key === 'ceo');
    const innovation = agents.find((a) => a.key === 'innovation');
    const growth = agents.find((a) => a.key === 'growth');
    check('Default agent team exists (7 agents)', agentsRes.status === 200 && agents.length === 7, `found ${agents.length}`);
    check('Agent tools and autonomy levels are exposed', Array.isArray(agentsRes.json?.tools) && agentsRes.json.tools.length > 5 && Array.isArray(agentsRes.json?.autonomy_levels) && agentsRes.json.autonomy_levels.length === 4);
    check('AI provider is reported as configured for agents', agentsRes.json?.ai_configured === true);

    const run1Res = await owner.post(`/api/agents/${innovation.id}/run`, { task: 'AGENT_IDEA: Create an idea named Agent Generated Idea about an automated laundry service.' });
    const run1Id: string | undefined = run1Res.json?.run?.id;
    check('Agent run is queued', run1Res.status === 202 && !!run1Id, `status ${run1Res.status} ${run1Res.text.slice(0, 160)}`);
    const run1 = await waitFor('agent run 1', () => owner.get(`/api/agents/runs/${run1Id}`), (r) => ['completed', 'failed', 'cancelled', 'stopped'].includes(r.json?.run?.status), 30_000, 700);
    check('Agent run completes', run1.json?.run?.status === 'completed', `status=${run1.json?.run?.status} error=${run1.json?.run?.error}`);
    const run1Steps: Json[] = run1.json?.steps || [];
    check('Agent run records real steps including the tool call', run1Steps.some((s) => s.tool === 'create_idea') && run1Steps.some((s) => s.type === 'final'), JSON.stringify(run1Steps.map((s) => s.type)));
    check('Agent run stores a final result', typeof run1.json?.run?.result === 'string' && run1.json.run.result.includes('Agent Generated Idea'), String(run1.json?.run?.result).slice(0, 120));
    const ideasAfterAgent = await owner.get('/api/ideas');
    check('Agent tool created the idea in the workspace', (ideasAfterAgent.json?.ideas || []).some((i: Json) => i.name === 'Agent Generated Idea'));

    // SMTP integration is required before the email approval flow.
    const smtpPut = await owner.put('/api/integrations/smtp', { host: '127.0.0.1', port: smtp.port, secure: false, user: '', pass: '', from: 'brain@smoke.test' });
    check('SMTP integration is verified with a live connection test', smtpPut.status === 200, `status ${smtpPut.status} ${smtpPut.text.slice(0, 160)}`);
    const integ = await owner.get('/api/integrations');
    check('Integrations show SMTP as connected', integ.status === 200 && integ.json?.smtp?.configured === true && integ.json?.smtp?.status === 'connected');

    const run2Res = await owner.post(`/api/agents/${growth.id}/run`, { task: 'AGENT_EMAIL: Send an email to approvals@example.test with the weekly update.' });
    const run2Id: string | undefined = run2Res.json?.run?.id;
    check('Email task starts a run', run2Res.status === 202 && !!run2Id, `status ${run2Res.status}`);
    const run2Waiting = await waitFor('run waiting for approval', () => owner.get(`/api/agents/runs/${run2Id}`), (r) => ['waiting_approval', 'completed', 'failed'].includes(r.json?.run?.status), 25_000, 600);
    check('Sensitive send_email pauses the run for approval', run2Waiting.json?.run?.status === 'waiting_approval', `status=${run2Waiting.json?.run?.status} error=${run2Waiting.json?.run?.error}`);
    check('No email is sent before approval', smtp.messages.length === 0, `messages=${smtp.messages.length}`);

    const approvals = await owner.get('/api/approvals');
    const pending: Json[] = approvals.json?.pending || [];
    const approval = pending.find((a) => a.action === 'send_email');
    check('Approval request appears in the Approvals queue', approvals.status === 200 && !!approval?.id && String(approval.summary).includes('approvals@example.test'), `status ${approvals.status} pending=${pending.length}`);
    const decided = await owner.patch(`/api/approvals/${approval.id}`, { decision: 'approved', note: 'Approved by smoke test' });
    check('Approval decision is recorded (admin)', decided.status === 200, `status ${decided.status} ${decided.text.slice(0, 160)}`);
    const run2Done = await waitFor('run after approval', () => owner.get(`/api/agents/runs/${run2Id}`), (r) => ['completed', 'failed', 'cancelled'].includes(r.json?.run?.status), 25_000, 700);
    check('Run continues and completes after approval', run2Done.json?.run?.status === 'completed', `status=${run2Done.json?.run?.status} error=${run2Done.json?.run?.error}`);
    check('Approved email was really sent through SMTP', smtp.messages.some((m) => m.to.some((t) => t.includes('approvals@example.test')) && /Subject: Weekly update/i.test(m.raw)), `messages=${JSON.stringify(smtp.messages.map((m) => ({ to: m.to, raw: m.raw.slice(0, 120) })))}`);
    const approvalsAfter = await owner.get('/api/approvals');
    check('Decided approval moves to the decided list', (approvalsAfter.json?.decided || []).some((a: Json) => a.id === approval.id && a.status === 'approved'));

    // Emergency stop.
    const halt = await owner.post('/api/agents/halt', { reason: 'Smoke test halt' });
    check('Emergency stop is activated', halt.status === 200 && halt.json?.halted === true, `status ${halt.status}`);
    const blocked = await owner.post(`/api/agents/${ceo.id}/run`, { task: 'This run must be blocked by the emergency stop.' });
    check('New agent runs are blocked while halted', blocked.status === 409 && blocked.json?.code === 'agents_halted', `status ${blocked.status} code=${blocked.json?.code}`);
    const agentsHalted = await owner.get('/api/agents');
    check('Agents endpoint reports the halted state', agentsHalted.json?.halted === true && agentsHalted.json?.halt_reason === 'Smoke test halt');
    const resume = await owner.post('/api/agents/resume-halt', {});
    check('Emergency stop can be lifted by an admin', resume.status === 200 && (await owner.get('/api/agents')).json?.halted === false);

    // Team review workflow (Research + Finance + Critical → CEO synthesis).
    const review = await owner.post('/api/agents/team-review', { subject: 'Should we launch the coffee machine maintenance subscription in Norway?' });
    const parentId: string | undefined = review.json?.parent_run_id;
    check('Team review workflow is started', review.status === 202 && !!parentId && Array.isArray(review.json?.children) && review.json.children.length === 3, `status ${review.status} ${review.text.slice(0, 200)}`);
    const parent = await waitFor('team review synthesis', () => owner.get(`/api/agents/runs/${parentId}`), (r) => ['completed', 'failed', 'cancelled', 'stopped'].includes(r.json?.run?.status), 75_000, 1500);
    check('Team review completes with a synthesised executive review', parent.json?.run?.status === 'completed' && typeof parent.json?.run?.result === 'string' && parent.json.run.result.includes('Executive summary'), `status=${parent.json?.run?.status} error=${parent.json?.run?.error}`);
    check('All three delegated agent runs completed', Array.isArray(parent.json?.children) && parent.json.children.length === 3 && parent.json.children.every((c: Json) => c.status === 'completed'), JSON.stringify((parent.json?.children || []).map((c: Json) => c.status)));

    /* 9 ─ Simulations ─ */
    section('Business Simulator');
    const simInputs: Json = {
      model: 'subscription',
      months: 12,
      starting_cash: 10000,
      monthly_price: 49,
      starting_customers: 0,
      new_customers_per_month: 10,
      monthly_growth_rate: 5,
      monthly_churn_rate: 3,
      cogs_per_customer_month: 5,
      unit_price: 200,
      units_per_month: 15,
      unit_growth_rate: 3,
      cogs_per_unit: 60,
      fixed_costs_month: 1500,
      marketing_spend_month: 1000,
      scenario_adjustments: {
        best: { volume_multiplier: 1.25, growth_multiplier: 1.5, price_multiplier: 1.1, cost_multiplier: 0.95, churn_multiplier: 0.8 },
        worst: { volume_multiplier: 0.75, growth_multiplier: 0.5, price_multiplier: 0.9, cost_multiplier: 1.1, churn_multiplier: 1.3 },
      },
    };
    const preview1 = await owner.post('/api/simulations/preview', { inputs: simInputs });
    const preview2 = await owner.post('/api/simulations/preview', { inputs: simInputs });
    const sc = preview1.json?.results?.scenarios;
    check('Simulator preview returns base, best and worst scenarios', preview1.status === 200 && Array.isArray(sc) && sc.length === 3 && sc.map((s: Json) => s.scenario).join(',') === 'base,best,worst', `status ${preview1.status}`);
    check('Simulator math is deterministic', preview1.json?.results?.scenarios?.[0]?.totals?.profit === preview2.json?.results?.scenarios?.[0]?.totals?.profit && typeof sc?.[0]?.totals?.profit === 'number');
    check('Scenario ordering is sensible (best profit ≥ base ≥ worst)', sc?.[1]?.totals?.profit >= sc?.[0]?.totals?.profit && sc?.[0]?.totals?.profit >= sc?.[2]?.totals?.profit, `${sc?.[1]?.totals?.profit} / ${sc?.[0]?.totals?.profit} / ${sc?.[2]?.totals?.profit}`);
    const simSave = await owner.post('/api/simulations', { name: 'Smoke simulation', idea_id: idea1.id, currency: 'USD', inputs: simInputs });
    const simId: string | undefined = simSave.json?.simulation?.id;
    check('Simulation can be saved and linked to an idea', simSave.status === 201 && !!simId && simSave.json?.simulation?.idea_id === idea1.id, `status ${simSave.status}`);
    const simList = await owner.get('/api/simulations');
    check('Saved simulation is listed with base totals', (simList.json?.simulations || []).some((s: Json) => s.id === simId && typeof s.base_totals?.profit === 'number'));

    /* 9b ─ AVEL Launch, compliance, decision room and digital twin ─ */
    section('AVEL Launch: jurisdiction setup, roadmap, compliance safety and documents');
    const launchCreate = await owner.post('/api/launch', {
      name: 'Smoke Launch',
      concept: 'An online workwear shop selling to small business owners in Europe.',
      idea_id: idea1.id,
      business_type: 'ecommerce',
      legal_structure: 'limited_company',
      founder_country: 'NO',
      registration_country: 'NO',
      sales_countries: ['SE', 'DK'],
      operating_countries: ['NO'],
      sells_worldwide: false,
      remote: true,
      budget: 25000,
      currency: 'USD',
      customer_type: 'Small business owners',
      experience: 'First business',
      industry: 'Fashion',
    });
    const launch = launchCreate.json?.launch;
    const launchId: string | undefined = launch?.id;
    check(
      'Launch project is created with separated founder, establishment and sales jurisdictions',
      launchCreate.status === 201 && !!launchId && launch.founder_country === 'NO' && launch.registration_country === 'NO' && Array.isArray(launch.sales_countries) && launch.sales_countries.join(',') === 'SE,DK',
      `status ${launchCreate.status} ${launchCreate.text.slice(0, 180)}`
    );
    const launchTasksInit: Json[] = launchCreate.json?.tasks || [];
    check(
      'Tailored 10-stage roadmap is generated with country and market context',
      Array.isArray(launchCreate.json?.stage_progress) && launchCreate.json.stage_progress.length === 10 && launchTasksInit.length >= 25 && launchTasksInit.some((t) => String(t.detail).includes('Norway')) && launchTasksInit.some((t) => String(t.detail).includes('Sweden')),
      `tasks=${launchTasksInit.length} stages=${launchCreate.json?.stage_progress?.length}`
    );
    check(
      'Cross-border market context appears in the tailored plan',
      launchTasksInit.some((t) => String(t.detail).includes('Denmark') && /cross-border|tax, consumer, privacy/i.test(String(t.title + ' ' + t.detail))),
      JSON.stringify(launchTasksInit.filter((t) => String(t.detail).includes('Denmark')).map((t) => t.title))
    );
    const firstTask = launchTasksInit[0];
    const taskDoneRes = await owner.patch(`/api/launch/${launchId}/tasks`, { task_id: firstTask.id, status: 'done' });
    check('Launch task can be completed by the user', taskDoneRes.status === 200 && taskDoneRes.json?.task?.status === 'done' && !!taskDoneRes.json?.task?.completed_at, `status ${taskDoneRes.status}`);
    const customTaskRes = await owner.post(`/api/launch/${launchId}/tasks`, { stage: 4, title: 'Ask an accountant about VAT registration', required: true });
    const customTaskId: string | undefined = customTaskRes.json?.task?.id;
    check('Custom launch task can be added', customTaskRes.status === 201 && !!customTaskId, `status ${customTaskRes.status}`);
    const taskDelRes = await owner.del(`/api/launch/${launchId}/tasks`, { task_id: customTaskId });
    check('Custom launch task can be deleted', taskDelRes.status === 200 && taskDelRes.json?.ok === true, `status ${taskDelRes.status}`);

    const reqAdd = await owner.post(`/api/launch/${launchId}/compliance`, {
      title: 'Check business registration with the official registry',
      country: 'NO',
      area: 'company_registration',
      requirement_type: 'unverified',
      summary: 'Confirm the registration steps and documents directly with the registry.',
      applies_reason: 'A limited company is being registered in Norway.',
      action: 'Open the official registry and confirm the checklist.',
      unresolved_questions: 'Which entity form applies?',
      source_title: 'Official registry (test link)',
      source_url: 'https://example.test/registry',
      source_official: false,
      confidence: 'low',
      status: 'awaiting_professional_review',
    });
    const req1 = reqAdd.json?.requirement;
    const reqId: string | undefined = req1?.id;
    check('Manual compliance item is stored with source and certainty label', reqAdd.status === 201 && !!reqId && req1.requirement_type === 'unverified' && req1.source_url === 'https://example.test/registry', `status ${reqAdd.status}`);
    const reqCreateCompleted = await owner.post(`/api/launch/${launchId}/compliance`, {
      title: 'Must not be created completed',
      country: 'NO',
      requirement_type: 'unverified',
      source_url: 'https://example.test/completed',
      status: 'completed',
    });
    check('Compliance item cannot be created already verified or completed without evidence', reqCreateCompleted.status === 422 && reqCreateCompleted.json?.code === 'evidence_required', `status ${reqCreateCompleted.status} code=${reqCreateCompleted.json?.code}`);
    const reqCreateFakeOfficial = await owner.post(`/api/launch/${launchId}/compliance`, {
      title: 'Self-attested confirmed item',
      country: 'NO',
      requirement_type: 'confirmed',
      source_url: 'https://example.test/blog',
      source_title: 'Blog post',
      source_official: true,
      status: 'action_required',
    });
    check('Confirmed label cannot be self-attested with a non-official URL', reqCreateFakeOfficial.status === 422 && reqCreateFakeOfficial.json?.code === 'official_source_required', `status ${reqCreateFakeOfficial.status} code=${reqCreateFakeOfficial.json?.code}`);
    const reqCreateOfficial = await owner.post(`/api/launch/${launchId}/compliance`, {
      title: 'Official registration test item',
      country: 'NO',
      area: 'company_registration',
      requirement_type: 'confirmed',
      source_url: 'https://www.regjeringen.no/no/dokumenter/id123/',
      source_title: 'Regjeringen (test link)',
      source_official: false,
      status: 'action_required',
    });
    const officialReq = reqCreateOfficial.json?.requirement;
    check('Official source status is derived on the server (client flag ignored)', reqCreateOfficial.status === 201 && officialReq?.source_official === true && officialReq?.requirement_type === 'confirmed', `status ${reqCreateOfficial.status} ${reqCreateOfficial.text.slice(0, 140)}`);
    const officialDel = await owner.del(`/api/launch/${launchId}/compliance`, { requirement_id: officialReq?.id });
    check('Official test compliance item can be deleted', officialDel.status === 200 && officialDel.json?.ok === true, `status ${officialDel.status}`);
    const verifyNoEvidence = await owner.patch(`/api/launch/${launchId}/compliance`, { requirement_id: reqId, status: 'verified_by_user' });
    check('Compliance item cannot be marked verified without user evidence', verifyNoEvidence.status === 422, `status ${verifyNoEvidence.status} ${verifyNoEvidence.text.slice(0, 120)}`);
    const verifyOk = await owner.patch(`/api/launch/${launchId}/compliance`, { requirement_id: reqId, status: 'verified_by_user', evidence: 'Confirmed with the registry portal on 2026-12-20; reference REG-SMOKE-1.', responsible: 'Founder' });
    check('User can verify a compliance item with evidence', verifyOk.status === 200 && verifyOk.json?.requirement?.status === 'verified_by_user' && !!verifyOk.json?.requirement?.verified_at && verifyOk.json?.requirement?.responsible === 'Founder', `status ${verifyOk.status}`);
    const completeOk = await owner.patch(`/api/launch/${launchId}/compliance`, { requirement_id: reqId, status: 'completed' });
    check('Verified item can be completed with its stored evidence', completeOk.status === 200 && completeOk.json?.requirement?.status === 'completed' && !!completeOk.json?.requirement?.completed_at, `status ${completeOk.status}`);
    const reqAdd2 = await owner.post(`/api/launch/${launchId}/compliance`, {
      title: 'Confirm consumer withdrawal rules for online sales in Sweden',
      country: 'SE',
      area: 'consumer_protection',
      requirement_type: 'unverified',
      summary: 'Distance-selling rules may apply to consumers in Sweden.',
      applies_reason: 'Selling online to Swedish customers.',
      action: 'Check the official consumer authority guidance.',
      unresolved_questions: 'Are customers consumers or businesses?',
      source_title: 'Consumer authority (test link)',
      source_url: 'https://example.test/consumer',
      source_official: false,
      confidence: 'low',
      status: 'action_required',
    });
    check('Second compliance item can be added', reqAdd2.status === 201 && !!reqAdd2.json?.requirement?.id, `status ${reqAdd2.status}`);
    const escalateType = await owner.patch(`/api/launch/${launchId}/compliance`, { requirement_id: reqAdd2.json?.requirement?.id, requirement_type: 'confirmed' });
    check('Item cannot be upgraded to confirmed or conditional without a matching official source', escalateType.status === 422 && escalateType.json?.code === 'official_source_required', `status ${escalateType.status} code=${escalateType.json?.code}`);

    const researchNoSearch = await owner.post(`/api/launch/${launchId}/research`, {});
    check('Legal research refuses to run without a configured web search provider', researchNoSearch.status === 412 && researchNoSearch.json?.code === 'web_search_not_configured', `status ${researchNoSearch.status} code=${researchNoSearch.json?.code}`);
    const launchAfterResearchFail = await owner.get(`/api/launch/${launchId}`);
    check(
      'No fake legal findings or research state are created when search is missing',
      launchAfterResearchFail.json?.launch?.legal_research_status === 'not_started' && (launchAfterResearchFail.json?.requirements || []).length === 2,
      `status=${launchAfterResearchFail.json?.launch?.legal_research_status} reqs=${launchAfterResearchFail.json?.requirements?.length}`
    );

    const docFinMissing = await owner.post(`/api/launch/${launchId}/documents`, { kind: 'financial_plan' });
    check('Financial plan needs saved assumptions and does not invent numbers', docFinMissing.status === 422 && docFinMissing.json?.code === 'finance_missing', `status ${docFinMissing.status} code=${docFinMissing.json?.code}`);
    const saveFin = await owner.patch(`/api/launch/${launchId}`, { answers: { finance: simInputs } });
    check('Financial assumptions can be saved on the launch', saveFin.status === 200 && saveFin.json?.launch?.answers?.finance?.monthly_price === 49, `status ${saveFin.status}`);
    const docFin = await owner.post(`/api/launch/${launchId}/documents`, { kind: 'financial_plan' });
    const finDoc = docFin.json?.document;
    check(
      'Financial plan is generated deterministically from saved assumptions',
      docFin.status === 201 && finDoc?.model === 'deterministic' && String(finDoc?.content).includes('Base case (realistic)') && String(finDoc?.content).includes('USD 10000'),
      `status ${docFin.status} ${docFin.text.slice(0, 160)}`
    );
    const docCompliance = await owner.post(`/api/launch/${launchId}/documents`, { kind: 'compliance_action_plan' });
    const complianceDoc = docCompliance.json?.document;
    check(
      'Compliance action plan summarises only tracked items and keeps disclaimers',
      docCompliance.status === 201 && String(complianceDoc?.content).includes('not legal advice') && String(complianceDoc?.content).includes('Check business registration with the official registry') && String(complianceDoc?.content).includes('Confirm consumer withdrawal rules') && String(complianceDoc?.content).includes('Unverified issues'),
      `status ${docCompliance.status}`
    );
    const docRoadmap = await owner.post(`/api/launch/${launchId}/documents`, { kind: 'project_roadmap' });
    check('Roadmap document is generated from real tasks and progress', docRoadmap.status === 201 && String(docRoadmap.json?.document?.content).includes(firstTask.title) && String(docRoadmap.json?.document?.content).includes('Idea validation'), `status ${docRoadmap.status}`);
    const docAi = await owner.post(`/api/launch/${launchId}/documents`, { kind: 'business_model_canvas' });
    const aiDoc = docAi.json?.document;
    check('AI document generation is saved as a draft with its model', docAi.status === 201 && aiDoc?.status === 'draft' && aiDoc?.model === 'mock-brain' && String(aiDoc?.content).includes('Mock draft'), `status ${docAi.status} ${docAi.text.slice(0, 160)}`);
    const docPatch = await owner.patch(`/api/launch/${launchId}/documents`, { document_id: aiDoc.id, status: 'final', title: 'Reviewed business model canvas' });
    check('Generated document can be edited and marked final by the user', docPatch.status === 200 && docPatch.json?.document?.status === 'final' && docPatch.json?.document?.title === 'Reviewed business model canvas', `status ${docPatch.status}`);
    const assistant = await owner.post(`/api/launch/${launchId}/assistant`, { message: 'What should I do next?', history: [], stage: 4 });
    check('Launch AI Business Builder answers with launch context', assistant.status === 200 && String(assistant.json?.reply).includes('Smoke Launch') && assistant.json?.model === 'mock-brain', `status ${assistant.status} ${assistant.text.slice(0, 140)}`);

    section('Decision Room: AI analysis, user approval and outcome tracking');
    const dupDecision = await owner.post('/api/decisions', { title: 'Duplicate options check', options: [{ label: 'Proceed' }, { label: ' proceed ' }] });
    check('Duplicate decision option labels are rejected', dupDecision.status === 422 && dupDecision.json?.code === 'duplicate_option', `status ${dupDecision.status} code=${dupDecision.json?.code}`);
    const decCreate = await owner.post('/api/decisions', {
      title: 'Use a contractor or hire an employee for launch?',
      context: 'We need help with marketing for the first six months and have limited cash.',
      options: [
        { label: 'Start with a contractor', description: 'Flexible, lower commitment.' },
        { label: 'Hire an employee', description: 'More control, higher fixed cost.' },
      ],
      linked_launch_id: launchId,
      linked_project_id: project.id,
    });
    const decision = decCreate.json?.decision;
    const decisionId: string | undefined = decision?.id;
    check('Decision is created with options and linked records', decCreate.status === 201 && !!decisionId && decision.options.length === 2 && decision.status === 'open' && decision.linked_launch_id === launchId, `status ${decCreate.status}`);
    const evalRes = await owner.post(`/api/decisions/${decisionId}/evaluate`, {});
    const evalDec = evalRes.json?.decision;
    check(
      'AI evaluation returns option analysis, risks and a recommendation',
      evalRes.status === 200 && Array.isArray(evalDec?.analysis?.options) && evalDec.analysis.options.length === 2 && evalDec.analysis.recommendation?.option === 'Start with a contractor' && Array.isArray(evalDec.analysis.key_risks) && evalDec.analysis.key_risks.length > 0,
      `status ${evalRes.status} ${evalRes.text.slice(0, 180)}`
    );
    check('AI evaluation never records the decision for the user', evalDec?.status === 'open' && !evalDec?.chosen_option && !evalDec?.decided_at, `status=${evalDec?.status} chosen=${evalDec?.chosen_option}`);
    const outcomeTooEarly = await owner.patch(`/api/decisions/${decisionId}`, { outcome_status: 'positive' });
    check('Decision outcome cannot be tracked while the decision is still open', outcomeTooEarly.status === 422 && outcomeTooEarly.json?.code === 'decision_open', `status ${outcomeTooEarly.status} code=${outcomeTooEarly.json?.code}`);
    const decideNoNote = await owner.patch(`/api/decisions/${decisionId}`, { status: 'decided', chosen_option: 'Start with a contractor' });
    check('Decision cannot be recorded without a user note', decideNoNote.status === 422, `status ${decideNoNote.status}`);
    const decideRes = await owner.patch(`/api/decisions/${decisionId}`, { status: 'decided', chosen_option: 'Start with a contractor', decision_note: 'A six-month pilot keeps fixed costs low while we validate demand.' });
    check('User can record the chosen option and reasoning', decideRes.status === 200 && decideRes.json?.decision?.status === 'decided' && decideRes.json?.decision?.chosen_option === 'Start with a contractor' && !!decideRes.json?.decision?.decided_at && !!decideRes.json?.decision?.decided_by, `status ${decideRes.status}`);
    const optionsLocked = await owner.patch(`/api/decisions/${decisionId}`, { options: [{ label: 'Option X' }, { label: 'Option Y' }] });
    check('Decided decision options cannot be edited until reopened', optionsLocked.status === 422 && optionsLocked.json?.code === 'decision_decided', `status ${optionsLocked.status} code=${optionsLocked.json?.code}`);
    const badReviewDate = await owner.patch(`/api/decisions/${decisionId}`, { outcome_review_at: '2026-02-30' });
    check('Impossible outcome review date is rejected', badReviewDate.status === 422 && badReviewDate.json?.code === 'invalid_date', `status ${badReviewDate.status} code=${badReviewDate.json?.code}`);
    const outcomeRes = await owner.patch(`/api/decisions/${decisionId}`, { outcome_status: 'positive', outcome_notes: 'Contractor delivered the first campaign on time.', outcome_review_at: '2027-03-01' });
    check('Decision outcome can be tracked later', outcomeRes.status === 200 && outcomeRes.json?.decision?.outcome_status === 'positive' && String(outcomeRes.json?.decision?.outcome_notes).includes('Contractor delivered'), `status ${outcomeRes.status}`);

    section('Business Digital Twin and Compliance Dashboard');
    const twin = await owner.get('/api/twin');
    const twinNodes: Json[] = twin.json?.nodes || [];
    const twinLinks: Json[] = twin.json?.links || [];
    check(
      'Digital Twin returns real workspace nodes and saved relationships',
      twin.status === 200 && twinNodes.some((n) => n.type === 'launch' && n.label === 'Smoke Launch') && twinNodes.some((n) => n.type === 'decision') && twinNodes.some((n) => n.type === 'project' && n.label === 'Smoke Project') && twinLinks.some((l) => l.relation === 'task of') && twinLinks.some((l) => l.relation === 'applies to') && twinLinks.some((l) => l.relation === 'decides on launch'),
      `status ${twin.status} nodes=${twinNodes.length} links=${twinLinks.length}`
    );
    check('Digital Twin node ids are unique', new Set(twinNodes.map((n) => n.id)).size === twinNodes.length);
    const complianceDash = await owner.get('/api/compliance');
    check(
      'Compliance dashboard aggregates tracked items with certainty and status counts',
      complianceDash.status === 200 && complianceDash.json?.summary?.total === 2 && complianceDash.json?.summary?.by_type?.unverified === 2 && complianceDash.json?.summary?.by_type?.conditional === 0 && (complianceDash.json?.requirements || []).some((r: Json) => r.launch_name === 'Smoke Launch') && complianceDash.json?.readiness?.search_configured === false,
      `status ${complianceDash.status} summary=${JSON.stringify(complianceDash.json?.summary)}`
    );

    /* 10 ─ Collaboration, roles and privacy ─ */
    section('Collaboration: invite, roles, private items');
    const privateIdeaRes = await owner.post('/api/ideas', { name: 'Owner Secret Concept', description: 'Private concept visible only to the owner.', visibility: 'private' });
    const privateIdeaId: string | undefined = privateIdeaRes.json?.idea?.id;
    check('Owner can create a private idea', privateIdeaRes.status === 201 && !!privateIdeaId);
    const privateMem = await owner.post('/api/memories', { category: 'business', title: 'Owner private note', content: 'Confidential pricing floor is 32 USD per machine per month.', visibility: 'private' });
    check('Owner can create a private memory', privateMem.status === 201 && !!privateMem.json?.memory?.id);
    const privDecision = await owner.post('/api/decisions', {
      title: 'Private concept investment decision',
      options: [{ label: 'Proceed' }, { label: 'Wait' }],
      linked_idea_id: privateIdeaId,
    });
    const privDecisionId: string | undefined = privDecision.json?.decision?.id;
    check(
      'Owner can link a decision to a private idea',
      privDecision.status === 201 && !!privDecisionId && privDecision.json?.decision?.idea_name === 'Owner Secret Concept' && privDecision.json?.decision?.linked_idea_id === privateIdeaId,
      `status ${privDecision.status} ${privDecision.text.slice(0, 140)}`
    );

    const inv = await owner.post('/api/invites', { email: VIEWER_EMAIL, role: 'viewer' });
    const inviteUrl: string = inv.json?.invite_url || '';
    const token = inviteUrl.split('/invite/')[1] || '';
    check('Invite is created with a secure link', inv.status === 201 && token.length > 10 && String(inviteUrl).includes('/invite/'), `status ${inv.status} ${inv.text.slice(0, 160)}`);
    check(
      'Invite email is delivered through the connected SMTP server',
      inv.json?.emailed === true && smtp.messages.some((m) => m.to.some((t) => t.includes(VIEWER_EMAIL))),
      `emailed=${inv.json?.emailed} error=${inv.json?.email_error}`
    );
    if (smokeAccessCode) {
      const blockedViewer = await viewer.get(`/api/invites/accept/${token}`);
      check('A new user on a new browser is blocked until they enter the access code', blockedViewer.status === 401 && blockedViewer.json?.code === 'access_required', `status ${blockedViewer.status}`);
      const viewerAccess = await viewer.post('/api/access', { code: smokeAccessCode });
      check('Each new user enters the access code one time', viewerAccess.status === 200 && !!viewer.cookies.avel_access, `status ${viewerAccess.status}`);
    }
    const invInfo = await viewer.get(`/api/invites/accept/${token}`);
    check('Invite link can be validated publicly', invInfo.status === 200 && invInfo.json?.valid === true && invInfo.json?.email === VIEWER_EMAIL);
    const accepted = await viewer.post(`/api/invites/accept/${token}`, { name: 'Viewer Person', password: VIEWER_PASSWORD });
    check('Invited user joins the workspace with the viewer role', accepted.status === 200 && viewer.cookie.startsWith('avel_session='), `status ${accepted.status} ${accepted.text.slice(0, 160)}`);
    const viewerMe = await viewer.get('/api/auth/me');
    check('Viewer session has the viewer role', viewerMe.status === 200 && viewerMe.json?.role === 'viewer' && viewerMe.json?.workspace?.id === me.json?.workspace?.id);

    const viewerCreate = await viewer.post('/api/ideas', { name: 'Viewer should not create', description: 'This must be rejected by the server.' });
    check('Viewer cannot create ideas (403)', viewerCreate.status === 403, `status ${viewerCreate.status}`);
    const viewerLaunchCreate = await viewer.post('/api/launch', { name: 'Viewer launch', concept: 'Must be rejected.' });
    check('Viewer cannot create launch projects (403)', viewerLaunchCreate.status === 403, `status ${viewerLaunchCreate.status}`);
    const viewerCompChange = await viewer.patch(`/api/launch/${launchId}/compliance`, { requirement_id: reqId, status: 'potentially_outdated' });
    check('Viewer cannot change compliance items (403)', viewerCompChange.status === 403, `status ${viewerCompChange.status}`);
    const viewerDecisionCreate = await viewer.post('/api/decisions', { title: 'Viewer decision', options: [{ label: 'A' }, { label: 'B' }] });
    check('Viewer cannot open decisions (403)', viewerDecisionCreate.status === 403, `status ${viewerDecisionCreate.status}`);
    const viewerComplianceDash = await viewer.get('/api/compliance');
    check('Viewer can read the Compliance Dashboard', viewerComplianceDash.status === 200 && viewerComplianceDash.json?.summary?.total === 2, `status ${viewerComplianceDash.status}`);
    const viewerTwin = await viewer.get('/api/twin');
    check('Viewer Digital Twin is permission-aware (no owner private idea)', viewerTwin.status === 200 && Array.isArray(viewerTwin.json?.nodes) && !JSON.stringify(viewerTwin.json?.nodes || []).includes('Owner Secret Concept'), `status ${viewerTwin.status}`);
    const viewerDecisions = await viewer.get('/api/decisions');
    const viewerPrivDec = (viewerDecisions.json?.decisions || []).find((d: Json) => d.id === privDecisionId);
    check(
      'Shared decision hides a linked private idea name and id from viewers',
      viewerDecisions.status === 200 && !!viewerPrivDec && viewerPrivDec.idea_name === null && viewerPrivDec.linked_idea_id === null,
      `status ${viewerDecisions.status} ${JSON.stringify(viewerPrivDec || {}).slice(0, 160)}`
    );
    const viewerPrivDecGet = await viewer.get(`/api/decisions/${privDecisionId}`);
    check(
      'Viewer decision detail also hides the private idea link',
      viewerPrivDecGet.status === 200 && viewerPrivDecGet.json?.decision?.idea_name === null && viewerPrivDecGet.json?.decision?.linked_idea_id === null,
      `status ${viewerPrivDecGet.status} ${viewerPrivDecGet.text.slice(0, 140)}`
    );
    const viewerMemCreate = await viewer.post('/api/memories', { category: 'business', title: 'Viewer memory', content: 'This must be rejected.' });
    check('Viewer cannot create memories (403)', viewerMemCreate.status === 403, `status ${viewerMemCreate.status}`);
    const viewerAgents = await viewer.get('/api/approvals');
    check('Viewer cannot read admin-only approvals (403)', viewerAgents.status === 403, `status ${viewerAgents.status}`);
    const viewerAi = await viewer.put('/api/ai/routes', { role: 'brain', provider_id: null, model_id: null });
    check('Viewer cannot change model routes (403)', viewerAi.status === 403, `status ${viewerAi.status}`);

    const viewerIdeas = await viewer.get('/api/ideas');
    const viewerIdeaNames = (viewerIdeas.json?.ideas || []).map((i: Json) => i.name);
    check('Viewer sees shared ideas', viewerIdeaNames.includes('Smoke Test Idea'), JSON.stringify(viewerIdeaNames));
    check('Private idea is hidden from the viewer in lists', !viewerIdeaNames.includes('Owner Secret Concept'));
    const viewerPrivate = await viewer.get(`/api/ideas/${privateIdeaId}`);
    check('Private idea returns 404 for the viewer', viewerPrivate.status === 404, `status ${viewerPrivate.status}`);
    const viewerMem = await viewer.get('/api/memories?q=Confidential');
    check('Private memory is hidden from the viewer', !(viewerMem.json?.memories || []).some((m: Json) => m.title === 'Owner private note'), JSON.stringify((viewerMem.json?.memories || []).map((m: Json) => m.title)));
    const viewerDocs = await viewer.get('/api/documents');
    check('Shared project document is visible to the viewer', (viewerDocs.json?.documents || []).some((d: Json) => d.id === docId));
    const viewerSearch = await viewer.get('/api/search?q=Confidential');
    check('Search respects privacy (no private memory for viewer)', viewerSearch.status === 200 && !JSON.stringify(viewerSearch.json || {}).includes('Owner private note'), `status ${viewerSearch.status}`);

    const viewerChat = await viewer.chat({ message: 'What do we know about our customers?' });
    check('Viewer can talk to the Brain with the same provider', viewerChat.status === 200 && viewerChat.events.some((e) => e.event === 'done'), `status ${viewerChat.status}`);
    const viewerChatMeta = viewerChat.events.find((e) => e.event === 'meta');
    check('Viewer chat context does not leak the private idea title', !JSON.stringify(viewerChatMeta?.data?.citations || []).includes('Owner Secret Concept'));

    // Role change to editor → can create ideas.
    const viewerId: string | undefined = viewerMe.json?.user?.id;
    const promote = await owner.patch(`/api/members/${viewerId}`, { role: 'editor' });
    check('Owner can promote a member to editor', promote.status === 200, `status ${promote.status} ${promote.text.slice(0, 120)}`);
    const editorCreate = await viewer.post('/api/ideas', { name: 'Viewer Now Editor Idea', description: 'Created after promotion to editor.' });
    check('Promoted editor can now create ideas', editorCreate.status === 201, `status ${editorCreate.status}`);
    const ownerChange = await owner.patch(`/api/members/${me.json?.user?.id}`, { role: 'viewer' });
    check('Owner role cannot be changed', ownerChange.status === 403, `status ${ownerChange.status}`);

    /* 11 ─ Analytics, search, activity, export ─ */
    section('Analytics, search, activity log and export');
    const analytics = await owner.get('/api/analytics');
    const totals = analytics.json?.totals;
    check('Analytics totals are computed from real data', analytics.status === 200 && totals?.ideas >= 5 && totals?.active_projects >= 1 && totals?.total_tokens > 0 && totals?.simulations >= 1, `status ${analytics.status} totals=${JSON.stringify(totals)}`);
    check('Analytics includes idea, task, agent and usage breakdowns', Array.isArray(analytics.json?.ideas_by_category) && analytics.json.ideas_by_category.length > 0 && Array.isArray(analytics.json?.tasks_by_status) && Array.isArray(analytics.json?.usage_by_role) && analytics.json.usage_by_role.length > 0);
    const usage = await owner.get('/api/usage');
    check('Usage endpoint reports requests, cost and per-model rows', usage.status === 200 && usage.json?.summary?.requests > 0 && Array.isArray(usage.json?.by_model) && usage.json.by_model.length > 0);

    const search = await owner.get('/api/search?q=coffee');
    const searchJson = search.json || {};
    const searchCount = ['ideas', 'projects', 'documents', 'memories', 'tasks'].reduce((n, k) => n + (Array.isArray(searchJson[k]) ? searchJson[k].length : 0), 0);
    check('Global search finds matching workspace items', search.status === 200 && searchCount > 0, `status ${search.status} keys=${Object.keys(searchJson)}`);

    const activity = await owner.get('/api/activity?limit=100');
    const acts: Json[] = activity.json?.items || [];
    const actions = new Set(acts.map((a) => a.action));
    check('Activity log records the real workflow', activity.status === 200 && acts.length > 15 && actions.has('idea.created') && actions.has('approval.approved') && actions.has('onboarding.completed'), `items=${acts.length}`);
    const agentActivity = await owner.get('/api/activity?actor_type=agent&limit=50');
    check('Activity can be filtered by actor type', agentActivity.status === 200 && (agentActivity.json?.items || []).every((a: Json) => a.actor_type === 'agent'));

    const brainMap = await owner.get('/api/brain/map');
    check('Brain map exposes real nodes and events for the 3D view', brainMap.status === 200 && Array.isArray(brainMap.json?.nodes) && brainMap.json.nodes.length > 0 && Array.isArray(brainMap.json?.events), `status ${brainMap.status} nodes=${brainMap.json?.nodes?.length}`);
    const brainEvents = await owner.get('/api/brain/events');
    check('Brain events feed is available for live updates', brainEvents.status === 200 && Array.isArray(brainEvents.json?.events), `status ${brainEvents.status}`);
    const ideaGraph = await owner.get('/api/ideas/graph');
    check('Idea graph feeds the Idea Tree visualization', ideaGraph.status === 200 && !!ideaGraph.json, `status ${ideaGraph.status}`);

    const exportRes = await owner.request('/api/workspace/export', { rawText: true });
    let exportJson: Json = null;
    try {
      exportJson = JSON.parse(exportRes.text);
    } catch {
      exportJson = null;
    }
    check('Workspace export returns a complete JSON download', exportRes.status === 200 && exportJson?.export_version === 2 && Array.isArray(exportJson?.ideas) && Array.isArray(exportJson?.memories) && Array.isArray(exportJson?.agent_runs), `status ${exportRes.status}`);
    check('Workspace export includes launch, compliance and decision records', Array.isArray(exportJson?.launch_projects) && exportJson.launch_projects.some((l: Json) => l.name === 'Smoke Launch') && Array.isArray(exportJson?.compliance_requirements) && exportJson.compliance_requirements.length === 2 && Array.isArray(exportJson?.decisions) && exportJson.decisions.some((d: Json) => d.title.includes('contractor')), `launch=${exportJson?.launch_projects?.length} compliance=${exportJson?.compliance_requirements?.length} decisions=${exportJson?.decisions?.length}`);
    check('Workspace export never contains provider API keys', !exportRes.text.includes('sk-mock-secret-key-123') && !exportRes.text.includes('enc:v1'));
    check('Export is permission-aware (owner gets private ideas)', (exportJson?.ideas || []).some((i: Json) => i.name === 'Owner Secret Concept'));
    const viewerExport = await viewer.request('/api/workspace/export', { rawText: true });
    check('Viewer export omits the owner private idea', viewerExport.status === 200 && !viewerExport.text.includes('Owner Secret Concept'), `status ${viewerExport.status}`);

    /* 11b ─ AVEL Launch legal research end-to-end with the local mock search provider ─ */
    section('AVEL Launch legal research: mock search provider, official sources, deadlines, reruns and rechecks');
    const searchPut = await owner.put('/api/integrations/tavily', { api_key: SMOKE_SEARCH_KEY, base_url: `http://127.0.0.1:${searchMock.port}/tavily` });
    const searchQueriesAfterConnect = searchMock.stats.queries.length;
    check(
      'Search provider is verified through the local mock API and saved',
      searchPut.status === 200 && searchPut.json?.ok === true && searchQueriesAfterConnect === 1 && searchMock.stats.queries[0] === 'small business software trends' && searchMock.stats.badAuth === 0,
      `status ${searchPut.status} ${searchPut.text.slice(0, 160)} queries=${searchQueriesAfterConnect} badAuth=${searchMock.stats.badAuth}`
    );
    const complianceReady = await owner.get('/api/compliance');
    check('Compliance dashboard reports web search as configured after connecting the provider', complianceReady.status === 200 && complianceReady.json?.readiness?.search_configured === true, `status ${complianceReady.status}`);

    const researchLaunchRes = await owner.post('/api/launch', {
      name: 'Legal Research Launch',
      concept: 'An online shop that sells workwear to small businesses in Norway and Sweden.',
      business_type: 'ecommerce',
      legal_structure: 'limited_company',
      founder_country: 'NO',
      registration_country: 'NO',
      sales_countries: ['SE'],
      operating_countries: [],
      sells_worldwide: false,
      remote: true,
      budget: 15000,
      currency: 'USD',
    });
    const researchLaunchId: string | undefined = researchLaunchRes.json?.launch?.id;
    check('Dedicated launch for legal research is created', researchLaunchRes.status === 201 && !!researchLaunchId, `status ${researchLaunchRes.status} ${researchLaunchRes.text.slice(0, 160)}`);

    const startResearch1 = await owner.post(`/api/launch/${researchLaunchId}/research`, {});
    check(
      'Legal research starts with the configured mock search provider',
      startResearch1.status === 202 && startResearch1.json?.run?.provider === 'Tavily' && Array.isArray(startResearch1.json?.run?.queries) && startResearch1.json.run.queries.length === 9,
      `status ${startResearch1.status} ${startResearch1.text.slice(0, 160)}`
    );
    const researchDone1 = await waitFor(
      'legal research run 1',
      () => owner.get(`/api/launch/${researchLaunchId}`),
      (r) => ['completed', 'failed'].includes(r.json?.launch?.legal_research_status),
      45_000,
      700
    );
    const lr1 = researchDone1.json || {};
    const reqs1: Json[] = lr1.requirements || [];
    const byTitle = (list: Json[], title: string) => list.find((r) => r.title === title);
    check(
      'Legal research job completes and records the run sources',
      lr1.launch?.legal_research_status === 'completed' && lr1.launch?.legal_research_error == null && (lr1.research_runs || []).length === 1 && lr1.research_runs[0].status === 'completed' && lr1.research_runs[0].sources_count === 5 && lr1.research_runs[0].requirements_count === 7,
      `status=${lr1.launch?.legal_research_status} error=${lr1.launch?.legal_research_error} runs=${JSON.stringify((lr1.research_runs || []).map((x: Json) => ({ s: x.status, sc: x.sources_count, rc: x.requirements_count, e: x.error })))}`
    );
    const run1QueryCount = searchMock.stats.queries.length - searchQueriesAfterConnect;
    check(
      'Every planned search query was sent to the local mock provider in run 1',
      run1QueryCount === 9 && searchMock.stats.queries.some((q) => q.includes('Norway official government business registration')) && searchMock.stats.queries.some((q) => q.includes('Sweden official rules foreign online seller')) && searchMock.stats.badAuth === 0,
      `queries=${run1QueryCount} badAuth=${searchMock.stats.badAuth}`
    );
    check(
      'Source pages are fetched through the local research gateway',
      searchMock.stats.fetches.some((f) => f.target === SMOKE_LEGAL_URLS.reg) && searchMock.stats.fetches.some((f) => f.target === SMOKE_LEGAL_URLS.tax),
      `fetches=${searchMock.stats.fetches.length} hint=start the app with RESEARCH_FETCH_GATEWAY=http://127.0.0.1:${searchMock.port}`
    );
    check('Mock LLM extracted seven unique findings and skipped duplicates', reqs1.length === 7, `count=${reqs1.length} titles=${reqs1.map((r) => r.title).join(' | ')}`);

    const lrReg = byTitle(reqs1, 'Register a business in Norway');
    const lrTax = byTitle(reqs1, 'Report business tax and VAT');
    const lrSe = byTitle(reqs1, 'Swedish consumer protection for online sales');
    const lrForeign = byTitle(reqs1, 'Marketing rules with a foreign official source');
    const lrBlog = byTitle(reqs1, 'Privacy notice from a blog');
    const lrEmp = byTitle(reqs1, 'Employment registration guidance');
    const lrIp = byTitle(reqs1, 'Trademark renewal date check');
    const dayOnly = (v: Json) => (v == null ? null : typeof v === 'string' ? v.slice(0, 10) : new Date(v).toISOString().slice(0, 10));
    check(
      'Country-matched Norwegian official source keeps confirmed label and its sourced deadline',
      lrReg?.requirement_type === 'confirmed' && lrReg?.source_official === true && lrReg?.source_url === SMOKE_LEGAL_URLS.reg && lrReg?.status === 'action_required' && lrReg?.confidence === 'high' && dayOnly(lrReg?.deadline) === '2027-06-30',
      JSON.stringify({ type: lrReg?.requirement_type, official: lrReg?.source_official, url: lrReg?.source_url, status: lrReg?.status, deadline: lrReg?.deadline })
    );
    check(
      'Country-matched Swedish official source keeps conditional label; deadline missing from the cited source is dropped',
      lrSe?.requirement_type === 'conditional' && lrSe?.source_official === true && lrSe?.source_url === SMOKE_LEGAL_URLS.seTax && lrSe?.status === 'action_required' && lrSe?.deadline == null,
      JSON.stringify({ type: lrSe?.requirement_type, official: lrSe?.source_official, deadline: lrSe?.deadline })
    );
    check(
      'Official source from another country cannot confirm a finding',
      lrForeign?.requirement_type === 'unverified' && lrForeign?.source_official === false && lrForeign?.confidence === 'low' && lrForeign?.status === 'awaiting_professional_review' && lrForeign?.source_url === SMOKE_LEGAL_URLS.seTax,
      JSON.stringify({ type: lrForeign?.requirement_type, official: lrForeign?.source_official, confidence: lrForeign?.confidence })
    );
    check(
      'Non-official source cannot confirm a finding',
      lrBlog?.requirement_type === 'unverified' && lrBlog?.source_official === false && lrBlog?.confidence === 'low' && lrBlog?.status === 'awaiting_professional_review' && lrBlog?.content_hash == null,
      JSON.stringify({ type: lrBlog?.requirement_type, official: lrBlog?.source_official, hash: lrBlog?.content_hash })
    );
    check(
      'Deadline is kept only when the exact date appears in the cited source',
      lrTax?.requirement_type === 'conditional' && lrTax?.source_official === true && dayOnly(lrTax?.deadline) === '2027-02-15' && lrEmp?.requirement_type === 'confirmed' && lrEmp?.deadline == null,
      JSON.stringify({ taxDeadline: lrTax?.deadline, empDeadline: lrEmp?.deadline })
    );
    check(
      'Impossible calendar deadline is rejected even when the date text appears in the cited source',
      lrIp?.requirement_type === 'confirmed' && lrIp?.source_official === true && lrIp?.deadline == null,
      `deadline=${JSON.stringify(lrIp?.deadline)}`
    );
    check(
      'Missing, invalid and out-of-jurisdiction country findings are skipped',
      !byTitle(reqs1, 'Invalid-country finding must be dropped') && !byTitle(reqs1, 'Missing-country finding must be dropped') && !byTitle(reqs1, 'Out-of-jurisdiction finding must be dropped') && reqs1.every((r) => ['NO', 'SE'].includes(String(r.country))),
      JSON.stringify(reqs1.map((r) => r.country))
    );

    const verifyResearch = await owner.patch(`/api/launch/${researchLaunchId}/compliance`, {
      requirement_id: lrReg?.id,
      status: 'verified_by_user',
      evidence: 'Confirmed on the official registry page (smoke test evidence).',
      responsible: 'Founder',
    });
    check('User can verify a researched compliance item with evidence before a rerun', verifyResearch.status === 200 && verifyResearch.json?.requirement?.status === 'verified_by_user', `status ${verifyResearch.status}`);

    const manualResearchAdd = await owner.post(`/api/launch/${researchLaunchId}/compliance`, {
      title: 'Ask a local accountant about bookkeeping practice',
      country: 'NO',
      area: 'tax_accounting',
      requirement_type: 'unverified',
      summary: 'Manual item that must survive legal research reruns untouched.',
      applies_reason: 'The founder wants local advice.',
      action: 'Book a call with an accountant.',
      unresolved_questions: 'Which accounting software fits?',
      confidence: 'low',
      status: 'not_investigated',
    });
    const manualResearchId: string | undefined = manualResearchAdd.json?.requirement?.id;
    check('Manual compliance item can be added alongside researched findings', manualResearchAdd.status === 201 && !!manualResearchId && manualResearchAdd.json?.requirement?.origin === 'manual', `status ${manualResearchAdd.status}`);

    const searchQueriesBeforeRun2 = searchMock.stats.queries.length;
    llm.state.legalPhase = 2;
    const startResearch2 = await owner.post(`/api/launch/${researchLaunchId}/research`, {});
    check('Second legal research run can be started after the first completes', startResearch2.status === 202 && !!startResearch2.json?.run?.id, `status ${startResearch2.status}`);
    const researchDone2 = await waitFor(
      'legal research run 2',
      () => owner.get(`/api/launch/${researchLaunchId}`),
      (r) => ['completed', 'failed'].includes(r.json?.launch?.legal_research_status),
      45_000,
      700
    );
    const lr2 = researchDone2.json || {};
    const reqs2: Json[] = lr2.requirements || [];
    const rr2 = (title: string) => byTitle(reqs2, title);
    check(
      'Second research run sent all nine planned queries to the provider',
      searchMock.stats.queries.length - searchQueriesBeforeRun2 === 9 && searchMock.stats.queries.length === 19 && searchMock.stats.badAuth === 0,
      `run2Queries=${searchMock.stats.queries.length - searchQueriesBeforeRun2} total=${searchMock.stats.queries.length} badAuth=${searchMock.stats.badAuth}`
    );
    check(
      'Rerun completes and records reconciled counts',
      lr2.launch?.legal_research_status === 'completed' && (lr2.research_runs || []).length === 2 && lr2.research_runs[0].status === 'completed' && lr2.research_runs[0].requirements_count === 6 && lr2.research_runs[0].sources_count === 5,
      `status=${lr2.launch?.legal_research_status} runs=${JSON.stringify((lr2.research_runs || []).map((x: Json) => ({ s: x.status, rc: x.requirements_count, sc: x.sources_count, e: x.error })))}`
    );
    check(
      'Rerun updates matching open findings in place and adds a new finding without duplicates',
      reqs2.length === 9 && new Set(reqs2.map((r) => `${String(r.title).trim().toLowerCase()}|${r.country}|${r.area}`)).size === 9 && rr2('Report business tax and VAT')?.id === lrTax?.id && String(rr2('Report business tax and VAT')?.summary).includes('Updated: VAT returns') && !!rr2('Payment provider record keeping')?.id && rr2('Payment provider record keeping')?.requirement_type === 'confirmed' && rr2('Payment provider record keeping')?.source_official === true && rr2('Payment provider record keeping')?.source_url === SMOKE_LEGAL_URLS.tax,
      `count=${reqs2.length} unique=${new Set(reqs2.map((r) => `${String(r.title).trim().toLowerCase()}|${r.country}|${r.area}`)).size} sameId=${rr2('Report business tax and VAT')?.id === lrTax?.id} summary=${String(rr2('Report business tax and VAT')?.summary).slice(0, 80)}`
    );
    const verifiedAfterRerun = rr2('Register a business in Norway');
    check(
      'Verified findings survive a rerun and are marked stale when the mapping changes',
      verifiedAfterRerun?.id === lrReg?.id && verifiedAfterRerun?.status === 'verified_by_user' && verifiedAfterRerun?.stale === true && String(verifiedAfterRerun?.summary).includes('must be registered in the official registry') && String(verifiedAfterRerun?.evidence || '').includes('smoke test evidence'),
      JSON.stringify({ sameId: verifiedAfterRerun?.id === lrReg?.id, status: verifiedAfterRerun?.status, stale: verifiedAfterRerun?.stale, summary: String(verifiedAfterRerun?.summary).slice(0, 80) })
    );
    check(
      'Findings absent from a rerun become potentially outdated',
      rr2('Swedish consumer protection for online sales')?.id === lrSe?.id && rr2('Swedish consumer protection for online sales')?.status === 'potentially_outdated' && rr2('Swedish consumer protection for online sales')?.stale === true,
      JSON.stringify({ status: rr2('Swedish consumer protection for online sales')?.status, stale: rr2('Swedish consumer protection for online sales')?.stale })
    );
    const manualAfterRerun = rr2('Ask a local accountant about bookkeeping practice');
    check(
      'Manual compliance items are preserved untouched by a research rerun',
      manualAfterRerun?.id === manualResearchId && manualAfterRerun?.status === 'not_investigated' && manualAfterRerun?.stale === false && manualAfterRerun?.summary === 'Manual item that must survive legal research reruns untouched.',
      JSON.stringify({ sameId: manualAfterRerun?.id === manualResearchId, status: manualAfterRerun?.status, stale: manualAfterRerun?.stale })
    );

    const recheck1 = await owner.put(`/api/launch/${researchLaunchId}/compliance`, {});
    check(
      'First source recheck sets a baseline for a page without a fetched-text hash and reports no change',
      recheck1.status === 200 && recheck1.json?.checked === 8 && recheck1.json?.changed === 0 && recheck1.json?.baseline === 1 && recheck1.json?.failed === 0,
      `status ${recheck1.status} ${recheck1.text.slice(0, 200)}`
    );
    const afterRecheck1: Json = (await owner.get(`/api/launch/${researchLaunchId}`)).json || {};
    const blogAfter1 = byTitle(afterRecheck1.requirements || [], 'Privacy notice from a blog');
    check(
      'Baseline recheck stores a real content hash for the fetched page',
      !!blogAfter1?.content_hash && blogAfter1?.stale === false && blogAfter1?.last_checked_at != null,
      JSON.stringify({ hash: !!blogAfter1?.content_hash, stale: blogAfter1?.stale })
    );
    check('Source recheck states that it is on-demand and not continuous monitoring', typeof recheck1.json?.note === 'string' && recheck1.json.note.includes('does not run continuous legal monitoring'), String(recheck1.json?.note).slice(0, 100));

    const recheck2 = await owner.put(`/api/launch/${researchLaunchId}/compliance`, {});
    check(
      'Unchanged second recheck reports no changes and no new baselines',
      recheck2.status === 200 && recheck2.json?.checked === 8 && recheck2.json?.changed === 0 && recheck2.json?.baseline === 0 && recheck2.json?.failed === 0,
      `status ${recheck2.status} ${recheck2.text.slice(0, 160)}`
    );

    searchMock.appendPage('tax', 'Update: new record-keeping guidance applies from 2027.');
    searchMock.appendPage('reg', 'Update: registration processing times changed.');
    const recheck3 = await owner.put(`/api/launch/${researchLaunchId}/compliance`, {});
    check(
      'A changed source page reports each affected requirement once',
      recheck3.status === 200 && recheck3.json?.checked === 8 && recheck3.json?.changed === 5 && recheck3.json?.baseline === 0 && recheck3.json?.failed === 0,
      `status ${recheck3.status} ${recheck3.text.slice(0, 200)}`
    );
    const afterRecheck3: Json = (await owner.get(`/api/launch/${researchLaunchId}`)).json || {};
    const reqs3: Json[] = afterRecheck3.requirements || [];
    const changedOpenTitles = ['Report business tax and VAT', 'Employment registration guidance', 'Trademark renewal date check', 'Payment provider record keeping'];
    check(
      'Changed open findings become potentially outdated and stale',
      changedOpenTitles.every((t) => {
        const r = byTitle(reqs3, t);
        return r?.status === 'potentially_outdated' && r?.stale === true;
      }),
      JSON.stringify(changedOpenTitles.map((t) => { const r = byTitle(reqs3, t); return { t, s: r?.status, stale: r?.stale }; }))
    );
    const verifiedAfter3 = byTitle(reqs3, 'Register a business in Norway');
    check(
      'Changed verified finding keeps its verified status, is marked stale and is not overwritten',
      verifiedAfter3?.status === 'verified_by_user' && verifiedAfter3?.stale === true && String(verifiedAfter3?.summary).includes('must be registered in the official registry'),
      JSON.stringify({ status: verifiedAfter3?.status, stale: verifiedAfter3?.stale })
    );
    const reviewTasks = (afterRecheck3.tasks || []).filter((t: Json) => String(t.title).startsWith('Review source change ('));
    check(
      'Each changed source creates one review task and unchanged sources do not',
      reviewTasks.length === 5 && byTitle(reqs3, 'Marketing rules with a foreign official source')?.stale === false && byTitle(reqs3, 'Privacy notice from a blog')?.stale === false,
      `tasks=${reviewTasks.length} titles=${reviewTasks.map((t: Json) => t.title).join(' | ').slice(0, 200)}`
    );
    check('Source recheck totals stale items and refreshes stored hashes', afterRecheck3.compliance_summary?.stale === 6, `stale=${afterRecheck3.compliance_summary?.stale}`);

    const recheck4 = await owner.put(`/api/launch/${researchLaunchId}/compliance`, {});
    const afterRecheck4: Json = (await owner.get(`/api/launch/${researchLaunchId}`)).json || {};
    const reviewTasks4 = (afterRecheck4.tasks || []).filter((t: Json) => String(t.title).startsWith('Review source change ('));
    check(
      'Recheck after a change refreshes the baseline and does not repeat the same change',
      recheck4.status === 200 && recheck4.json?.checked === 8 && recheck4.json?.changed === 0 && recheck4.json?.baseline === 0 && recheck4.json?.failed === 0 && reviewTasks4.length === 5 && afterRecheck4.compliance_summary?.stale === 6,
      `changed=${recheck4.json?.changed} tasks=${reviewTasks4.length} stale=${afterRecheck4.compliance_summary?.stale}`
    );

    /* 12 ─ Settings updates ─ */
    section('Settings: spending limit, workspace, AI connections');
    const limit = await owner.put('/api/ai/settings', { spending_limit_usd: 25 });
    check('Spending limit can be saved', limit.status === 200 && (await owner.get('/api/ai')).json?.spending_limit_usd === 25, `status ${limit.status}`);
    const limitClear = await owner.put('/api/ai/settings', { spending_limit_usd: null });
    check('Spending limit can be removed', limitClear.status === 200 && (await owner.get('/api/ai')).json?.spending_limit_usd === null);
    const wsPatch = await owner.patch('/api/workspace', { name: 'Smoke Workspace Renamed', language: 'nb', timezone: 'Europe/Oslo', currency: 'NOK' });
    check('Workspace settings can be updated', wsPatch.status === 200 && wsPatch.json?.workspace?.language === 'nb' && wsPatch.json?.workspace?.timezone === 'Europe/Oslo' && wsPatch.json?.workspace?.currency === 'NOK', `status ${wsPatch.status} ${wsPatch.text.slice(0, 160)}`);
    const okTest = await owner.post('/api/ai/test', { role: 'reasoning' });
    check('AI test works for a specific role and reports fallback status', okTest.status === 200 && okTest.json?.used_fallback === false && okTest.json?.model === 'mock-brain');

    // Deleting the saved simulation.
    const simDel = await owner.del(`/api/simulations/${simId}`);
    check('Saved simulation can be deleted', simDel.status === 200 && !(await owner.get('/api/simulations')).json?.simulations?.some((s: Json) => s.id === simId));

    // Cleanup: remove provider and verify routes are cleared by the server.
    const provDel = await owner.del(`/api/ai/providers/${provider.id}`);
    const aiAfterDel = await owner.get('/api/ai');
    check(
      'Removing a provider clears its model routes',
      provDel.status === 200 &&
        aiAfterDel.json?.providers?.length === 1 &&
        aiAfterDel.json?.providers?.[0]?.kind === 'free' &&
        aiAfterDel.json?.routes?.brain?.configured === false,
      `providers=${aiAfterDel.json?.providers?.length} kinds=${JSON.stringify((aiAfterDel.json?.providers || []).map((p: Json) => p.kind))} brain=${JSON.stringify(aiAfterDel.json?.routes?.brain?.configured)}`
    );

    const chatNoAi = await owner.chat({ message: 'This should fail cleanly without a provider.' });
    check('Chat returns a normal JSON error when AI is not configured', chatNoAi.status === 412 && chatNoAi.json?.code === 'ai_not_configured', `status ${chatNoAi.status} body=${chatNoAi.raw.slice(0, 120)}`);

    /* Main pages render for a signed-in user */
    section('Main pages render');
    const pagePaths = [
      '/command', '/brain', '/ideas', '/ideas/atlas', '/discover', '/knowledge', '/projects', '/tasks',
      '/teams', '/analytics', '/simulations', '/twin', '/launch', '/compliance', '/decisions', '/agents',
      '/activity', '/approvals', '/settings/ai', '/settings/integrations', '/settings/permissions', '/settings/workspace',
    ];
    for (const p of pagePaths) {
      const res = await owner.request(p, { rawText: true });
      const hit = ['Application error: a client-side exception', 'Application error: a server-side exception', 'Internal Server Error', '__next_error__'].find((m) => res.text.includes(m));
      check(`Page ${p} renders for a signed-in user`, res.status === 200 && !hit, `status ${res.status}${hit ? ` marker=${hit}` : ''}`);
    }

    /* Shared sources library and customer feedback */
    section('Shared sources and customer feedback');
    const newSource = await owner.post('/api/sources', { url: 'https://example.com/research-report', title: 'Example research report', note: 'Smoke source note' });
    const sourceId = newSource.json?.source?.id;
    check('A source can be saved', newSource.status === 201 && !!sourceId && newSource.json?.source?.title === 'Example research report', `status ${newSource.status} ${newSource.text.slice(0, 140)}`);
    const badSource = await owner.post('/api/sources', { url: 'javascript:alert(1)', title: 'Bad link' });
    check('Sources reject non-http links', badSource.status === 422, `status ${badSource.status}`);
    const sourceList = await owner.get('/api/sources?q=Example');
    check('Saved source appears in the library', sourceList.status === 200 && (sourceList.json?.sources || []).some((s: Json) => s.id === sourceId), `status ${sourceList.status}`);
    const sourceDel = await owner.del(`/api/sources/${sourceId}`);
    const sourceAfter = await owner.get('/api/sources');
    check('Saved source can be deleted', sourceDel.status === 200 && !(sourceAfter.json?.sources || []).some((s: Json) => s.id === sourceId), `status ${sourceDel.status}`);
    const newFeedback = await owner.post('/api/feedback', { customer: 'Smoke customer', channel: 'interview', content: 'Customers ask for a cheaper plan.', rating: 4 });
    const feedbackId = newFeedback.json?.feedback?.id;
    check('Customer feedback can be recorded', newFeedback.status === 201 && !!feedbackId && newFeedback.json?.feedback?.content === 'Customers ask for a cheaper plan.', `status ${newFeedback.status} ${newFeedback.text.slice(0, 140)}`);
    const feedbackList = await owner.get('/api/feedback');
    check('Customer feedback appears in the list', feedbackList.status === 200 && (feedbackList.json?.feedback || []).some((f: Json) => f.id === feedbackId), `status ${feedbackList.status}`);
    const feedbackDel = await owner.del(`/api/feedback/${feedbackId}`);
    const feedbackAfter = await owner.get('/api/feedback');
    check('Customer feedback can be deleted', feedbackDel.status === 200 && !(feedbackAfter.json?.feedback || []).some((f: Json) => f.id === feedbackId), `status ${feedbackDel.status}`);

    /* Server backups */
    section('Server backups');
    const backupRun = await owner.post('/api/backups', {});
    const backupFile = backupRun.json?.backup?.file;
    check('Admin can run a server backup', backupRun.status === 201 && typeof backupFile === 'string' && backupFile.endsWith('.json.gz') && Number(backupRun.json?.backup?.rows) > 0, `status ${backupRun.status} ${backupRun.text.slice(0, 140)}`);
    const backupList = await owner.get('/api/backups');
    check('Server backup list shows the new file', backupList.status === 200 && (backupList.json?.backups || []).some((b: Json) => b.name === backupFile), `status ${backupList.status}`);
    const backupViewer = await viewer.get('/api/backups');
    check('Non-admin cannot list server backups', backupViewer.status === 403, `status ${backupViewer.status}`);
    const digestOff = await owner.patch('/api/workspace', { weekly_digest_email: false, backup_enabled: false });
    const wsAfterDigest = await owner.get('/api/workspace');
    check('Digest and backup settings can be saved', digestOff.status === 200 && wsAfterDigest.json?.workspace?.settings?.weekly_digest_email === false && wsAfterDigest.json?.workspace?.settings?.backup_enabled === false, `status ${digestOff.status}`);
  } finally {
    await llm.close().catch(() => undefined);
    await smtp.close().catch(() => undefined);
    await searchMock.close().catch(() => undefined);
  }
}

main()
  .then(() => {
    const passed = results.filter((r) => r.ok).length;
    console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'} — ${passed}/${results.length} checks passed${failures ? `, ${failures} failed` : ''}.`);
    if (failures) {
      console.log('\nFailed checks:');
      for (const r of results.filter((x) => !x.ok)) console.log(`  - ${r.name}${r.detail ? ` (${r.detail})` : ''}`);
    }
    process.exit(failures ? 1 : 0);
  })
  .catch((err) => {
    console.error('\nSmoke test stopped with an error:', err instanceof Error ? err.message : err);
    if (VERBOSE && err instanceof Error) console.error(err.stack);
    process.exit(1);
  });
