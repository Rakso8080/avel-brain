import path from 'node:path';

export const APP_NAME = 'AVEL BRAIN';

export function dataDir(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), '.data');
}

export function uploadDir(): string {
  return process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
}

export function appSecret(): string {
  const s = process.env.APP_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === 'production' && process.env.AVEL_ALLOW_INSECURE_SECRET !== 'true') {
    throw new Error(
      'APP_SECRET is not set. Add a long random value to your environment (see .env.example).'
    );
  }
  // Development fallback: stable per-installation secret stored next to the local data.
  // Imported lazily to keep this module free of Node-only imports in the client bundle.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require('node:fs') as typeof import('node:fs');
  const dir = dataDir();
  const file = path.join(dir, 'dev-secret');
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const crypto = require('node:crypto') as typeof import('node:crypto');
    const generated = crypto.randomBytes(48).toString('base64url');
    fs.writeFileSync(file, generated, { mode: 0o600 });
    return generated;
  } catch {
    return 'avel-brain-insecure-development-secret-do-not-use-in-production';
  }
}

export function workerEnabled(): boolean {
  return process.env.WORKER_ENABLED !== 'false';
}
