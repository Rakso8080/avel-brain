import crypto from 'node:crypto';
import { appSecret } from './config';

/**
 * Installation access code gate.
 *
 * The gate is always on. The repository stores only SHA-256 hashes of the built-in access code;
 * the plain code is never stored here. Visitors enter the code one time. The server stores a
 * signed, http-only cookie for one year, so a user never types the code again in the same browser.
 *
 * ACCESS_CODE or ACCESS_CODE_SHA256 may add one more accepted code from the environment. They
 * cannot turn the gate off or remove the built-in code.
 */
export const ACCESS_COOKIE = 'avel_access';
const ACCESS_DAYS = 365;

const BUILT_IN_ACCESS_HASHES = [
  '8e1b081748bf1759546c3e735b9ae40e918b1aa5580655e0c85dc67553614d16',
  'ae93631a3b923316c3e55a42cf59ff50c9046ec771cd3879c2c1320574548e70',
];

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Accepted code hashes: the built-in code plus an optional code from the environment. */
export function accessCodeHashes(): string[] {
  const hashes = new Set<string>(BUILT_IN_ACCESS_HASHES);
  const direct = (process.env.ACCESS_CODE_SHA256 || '').trim().toLowerCase();
  if (/^[0-9a-f]{64}$/.test(direct)) {
    hashes.add(direct);
  } else {
    const plain = (process.env.ACCESS_CODE || '').trim();
    if (plain.length > 0) hashes.add(sha256Hex(plain));
  }
  return Array.from(hashes).sort();
}

function safeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/.test(a) || !/^[0-9a-f]+$/.test(b) || a.length !== b.length) return false;
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** Signed cookie value: HMAC of the accepted code hashes, so a code change invalidates old cookies. */
export function accessCookieValue(): string {
  const gate = sha256Hex(accessCodeHashes().join(':'));
  return crypto.createHmac('sha256', appSecret()).update(`avel-access:v2:${gate}`).digest('hex');
}

export function accessCookieMaxAge(): number {
  return ACCESS_DAYS * 24 * 3600;
}

/** Cookie flags shared by the access set and clear endpoints. */
export function accessCookieFlags(req: Request) {
  const appUrl = process.env.APP_URL || '';
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const secure = process.env.COOKIE_SECURE === 'false' ? false : appUrl.startsWith('https://') || proto === 'https';
  return { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' };
}

/** Check a submitted access code without leaking timing information. */
export function verifyAccessCode(input: unknown): boolean {
  if (typeof input !== 'string') return false;
  const candidate = input.trim();
  if (candidate.length === 0 || candidate.length > 500) return false;
  const given = sha256Hex(candidate);
  let matched = false;
  for (const hash of accessCodeHashes()) {
    if (safeEqualHex(given, hash)) matched = true;
  }
  return matched;
}

/** True when the visitor already entered an accepted code. */
export function hasAccessCookie(value: string | undefined | null): boolean {
  if (!value) return false;
  return safeEqualHex(value, accessCookieValue());
}
