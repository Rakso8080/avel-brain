import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, hasAccessCookie } from '@/server/access';

/** Paths and files that stay reachable before the access code is entered. */
const PUBLIC_PATHS = new Set([
  '/access',
  '/api/access',
  '/api/access/lock',
  '/api/health',
  '/privacy',
  '/favicon.ico',
  '/robots.txt',
  '/local/icon.svg',
  '/local/manifest.webmanifest',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
]);

/**
 * Installation access gate. Always on.
 * Page visits without a valid access cookie are redirected to /access; API calls get 401.
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();
  if (hasAccessCookie(req.cookies.get(ACCESS_COOKIE)?.value)) {
    return NextResponse.next();
  }
  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { error: 'Enter the access code to use this installation.', code: 'access_required' },
      { status: 401 }
    );
  }
  const target = new URL('/access', req.url);
  if (pathname !== '/') target.searchParams.set('next', pathname + search);
  return NextResponse.redirect(target);
}

export const config = {
  runtime: 'nodejs',
  // Only Next.js build assets skip the gate. Every app route goes through the check
  // above, including paths that end with an image or text file extension.
  matcher: ['/((?!_next/static|_next/image).*)'],
};
