import { test } from 'node:test';
import assert from 'node:assert/strict';

// Unit tests for pure server logic. Run with: npm run test:unit
process.env.APP_SECRET = process.env.APP_SECRET || 'unit-test-secret-0123456789abcdef';

test('access gate: wrong codes fail, signed cookie value matches itself', async () => {
  const access = await import('../src/server/access');
  assert.equal(access.verifyAccessCode('not-the-code'), false);
  assert.equal(access.verifyAccessCode(''), false);
  assert.equal(access.verifyAccessCode(123), false);
  const cookie = access.accessCookieValue();
  assert.match(cookie, /^[0-9a-f]{64}$/);
  assert.equal(access.hasAccessCookie(cookie), true);
  assert.equal(access.hasAccessCookie('deadbeef'), false);
  assert.equal(access.hasAccessCookie(undefined), false);
  assert.equal(access.hasAccessCookie(cookie.slice(0, 60) + '0000'), false);
  assert.ok(access.accessCodeHashes().length >= 2);
});

test('crypto: password hashes verify, secrets encrypt and decrypt', async () => {
  const crypto = await import('../src/server/crypto');
  assert.match(crypto.sha256('avel'), /^[0-9a-f]{64}$/);
  assert.equal(crypto.sha256('same'), crypto.sha256('same'));
  assert.notEqual(crypto.sha256('same'), crypto.sha256('different'));
  const hash = crypto.hashCode('correct horse battery staple');
  assert.equal(crypto.verifyHash('correct horse battery staple', hash), true);
  assert.equal(crypto.verifyHash('wrong password', hash), false);
  const enc = crypto.encryptSecret('sk-test-secret-value');
  assert.notEqual(enc, 'sk-test-secret-value');
  assert.equal(crypto.decryptSecret(enc), 'sk-test-secret-value');
  assert.equal(crypto.decryptSecret('not-valid'), null);
  assert.ok(crypto.randomToken(16).length >= 20);
  const masked = crypto.maskKey('sk-1234567890abcdef');
  assert.equal(masked.startsWith('sk-'), true);
  assert.equal(masked.includes('1234567890'), false);
  assert.equal(masked.endsWith('cdef'), true);
});

test('CSV: escaping and parsing round trip', async () => {
  const csv = await import('../src/server/csv');
  assert.equal(csv.csvEscape('plain'), 'plain');
  assert.equal(csv.csvEscape('a,b'), '"a,b"');
  assert.equal(csv.csvEscape('say "hi"'), '"say ""hi"""');
  const text = csv.toCsv([
    { name: 'Idea, one', note: 'line 1\nline 2' },
    { name: 'Idea two', note: 'none' },
  ]);
  const parsed = csv.parseCsv(text);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'Idea, one');
  assert.equal(parsed[0].note, 'line 1\nline 2');
  assert.equal(parsed[1].name, 'Idea two');
});

test('rate limiter: blocks above the limit in the same window', async () => {
  const rl = await import('../src/server/rate-limit');
  const key = `unit:${Date.now()}:${Math.random()}`;
  rl.rateLimitKey(key, 2, 60);
  rl.rateLimitKey(key, 2, 60);
  assert.throws(() => rl.rateLimitKey(key, 2, 60), (err: any) => err?.status === 429 && err?.code === 'rate_limited');
  // A different key is independent.
  rl.rateLimitKey(`${key}:other`, 2, 60);
});

test('simulator: deterministic scenarios for base, best and worst', async () => {
  const engine = await import('../src/server/simulator/engine');
  const inputs = engine.defaultSimulationInputs('USD');
  const a = engine.simulate(inputs);
  const b = engine.simulate(inputs);
  assert.deepEqual(a, b);
  assert.equal(a.scenarios.length, 3);
  assert.deepEqual(a.scenarios.map((s: any) => s.scenario), ['base', 'best', 'worst']);
});

test('report periods: daily, weekly and monthly keys have a stable shape', async () => {
  const briefing = await import('../src/server/brain/briefing');
  assert.match(briefing.reportPeriod('daily', 'UTC'), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(briefing.reportPeriod('weekly', 'Europe/Oslo'), /^\d{4}-W\d{2}$/);
  assert.match(briefing.reportPeriod('monthly', 'America/New_York'), /^\d{4}-\d{2}$/);
  assert.equal(briefing.reportPeriod('daily', 'UTC'), briefing.reportPeriod('daily', 'UTC'));
});
