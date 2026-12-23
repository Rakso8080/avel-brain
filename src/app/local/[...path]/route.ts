import fs from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function notFound() {
  return new Response('Not found.', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function GET(_req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  const { path: parts = [] } = await ctx.params;
  if (!parts.length) return notFound();
  for (const part of parts) {
    if (
      !part ||
      part === '.' ||
      part === '..' ||
      part.includes('/') ||
      part.includes('\\') ||
      part.includes('\0')
    ) {
      return notFound();
    }
  }
  const root = path.join(process.cwd(), 'site');
  const file = path.resolve(root, ...parts);
  if (file !== root && !file.startsWith(root + path.sep)) return notFound();
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) return notFound();
    const data = await fs.readFile(file);
    const ext = path.extname(file).toLowerCase();
    const isHtml = ext === '.html';
    const isServiceWorker = parts.length === 1 && parts[0] === 'sw.js';
    const isPublicStatic =
      parts.length === 1 && (parts[0] === 'icon.svg' || parts[0] === 'manifest.webmanifest');
    const cacheControl =
      isHtml || isServiceWorker
        ? 'no-store'
        : isPublicStatic
          ? 'public, max-age=0, must-revalidate'
          : 'private, no-cache';
    return new Response(data, {
      headers: {
        'content-type': TYPES[ext] || 'application/octet-stream',
        'cache-control': cacheControl,
        'x-content-type-options': 'nosniff',
        ...(isPublicStatic ? {} : { vary: 'Cookie' }),
        ...(isServiceWorker ? { 'service-worker-allowed': '/local' } : {}),
      },
    });
  } catch {
    return notFound();
  }
}
