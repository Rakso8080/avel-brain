import crypto from 'node:crypto';
import { appSecret } from './config';

const g = globalThis as unknown as { __avelEncKey?: Buffer };

function encKey(): Buffer {
  if (!g.__avelEncKey) {
    // Derive a stable 32-byte key from the installation secret.
    g.__avelEncKey = crypto.scryptSync(appSecret(), 'avel-brain:secret-box:v1', 32, {
      N: 16384,
      r: 8,
      p: 1,
    });
  }
  return g.__avelEncKey;
}

/** Encrypt a secret for storage at rest (AES-256-GCM). */
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${enc.toString('base64url')}`;
}

/** Decrypt a stored secret. Returns null when the value cannot be decrypted. */
export function decryptSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const [ver, ivB, tagB, dataB] = value.split(':');
    if (ver !== 'v1' || !ivB || !tagB || !dataB) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', encKey(), Buffer.from(ivB, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB, 'base64url'));
    const out = Buffer.concat([decipher.update(Buffer.from(dataB, 'base64url')), decipher.final()]);
    return out.toString('utf8');
  } catch {
    return null;
  }
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashCode(value: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(value, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyHash(value: string, stored: string): boolean {
  try {
    const [algo, saltB, hashB] = stored.split('$');
    if (algo !== 'scrypt' || !saltB || !hashB) return false;
    const expected = Buffer.from(hashB, 'base64url');
    const actual = crypto.scryptSync(value, Buffer.from(saltB, 'base64url'), expected.length, {
      N: 16384,
      r: 8,
      p: 1,
    });
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/** Mask an API key for display. Never returns the full key. */
export function maskKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••' + trimmed.slice(-2);
  return `${trimmed.slice(0, 3)}…${trimmed.slice(-4)}`;
}
