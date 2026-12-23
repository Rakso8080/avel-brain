import crypto from 'node:crypto';
import { appSecret } from './config';

/**
 * Installation access code gate.
 *
 * When ACCESS_CODE (plain) or ACCESS_CODE_SHA256 (hex) is set in the environment, every visitor
 * must enter the code one time. The server stores a signed, http-only cookie for one year, so a
 * user never types the code again in the same browser. When neither variable is set, the gate is
 * off and AVEL BRAIN behaves as a normal installation.
 */
export const ACCESS_COOKIE = 'avel_access';
const ACCESS_DAYS = 365;

/** Hex SHA-256 of the configured access code, or null when the gate is disabled. */
export function accessCodeHash(): string | null {
  const direct = (process.env.ACCESS_CODE_SHA256 || '').trim().toLowerCase();
  if (/^[0-9a-f]{64}$/.test(direct)) return direct;
  const plain = process.env.ACCESS_CODE;
  if (typeof plain === 'string' && plain.length > 0) {
    return crypto.createHash('sha256').update(plain, 'utf8').digest('hex');
  }
  return null;
}

export function accessGateEnabled(): boolean {
  return accessCodeHash() !== null;
}

function safeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/.test(a) || !/^[0-9a-f]+$/.test(b) || a.length !== b.length) return false;
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/** Signed cookie value: HMAC of the code hash, so changing the code invalidates old cookies. */
export function accessCookieValue(): string | null {
  const hash = accessCodeHash();
  if (!hash) return null;
  return crypto.createHmac('sha256', appSecret()).update(`avel-access:v1:${hash}`).digest('hex');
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
  const hash = accessCodeHash();
  if (!hash) return true;
  if (typeof input !== 'string' || input.length === 0 || input.length > 500) return false;
  const given = crypto.createHash('sha256').update(input, 'utf8').digest('hex');
  return safeEqualHex(given, hash);
}

/** True when the visitor already entered the code, or when the gate is disabled. */
export function hasAccessCookie(value: string | undefined | null): boolean {
  const expected = accessCookieValue();
  if (!expected) return true;
  if (!value) return false;
  return safeEqualHex(value, expected);
}
