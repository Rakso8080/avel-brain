import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, hasAccessCookie } from '@/server/access';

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

const PUBLIC_LOCAL_FILES = new Set(['icon.svg', 'manifest.webmanifest']);

function notFound() {
  return new Response('Not found.', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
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
  const isPublicFile = parts.length === 1 && PUBLIC_LOCAL_FILES.has(parts[0]);
  if (!isPublicFile && !hasAccessCookie(req.cookies.get(ACCESS_COOKIE)?.value)) {
    const next = req.nextUrl.pathname + req.nextUrl.search;
    return NextResponse.redirect(new URL('/access?next=' + encodeURIComponent(next), req.url));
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
    const cacheControl =
      isHtml || isServiceWorker
        ? 'no-store'
        : isPublicFile
          ? 'public, max-age=0, must-revalidate'
          : 'private, no-cache';
    return new Response(data, {
      headers: {
        'content-type': TYPES[ext] || 'application/octet-stream',
        'cache-control': cacheControl,
        'x-content-type-options': 'nosniff',
        ...(isPublicFile ? {} : { vary: 'Cookie' }),
        ...(isServiceWorker ? { 'service-worker-allowed': '/local' } : {}),
      },
    });
  } catch {
    return notFound();
  }
}
