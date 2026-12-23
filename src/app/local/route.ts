import fs from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, hasAccessCookie } from '@/server/access';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Local edition: browser workspace served behind the server-side access gate. */
export async function GET(req: NextRequest) {
  if (!hasAccessCookie(req.cookies.get(ACCESS_COOKIE)?.value)) {
    return NextResponse.redirect(new URL('/access?next=%2Flocal', req.url));
  }
  try {
    const file = await fs.readFile(path.join(process.cwd(), 'site', 'index.html'));
    return new Response(file, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response('Local edition files are not available on this server.', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
}
