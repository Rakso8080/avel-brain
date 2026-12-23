import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, accessGateEnabled, hasAccessCookie } from '@/server/access';

/**
 * Installation access gate. Active only when ACCESS_CODE or ACCESS_CODE_SHA256 is configured.
 * Page visits without a valid access cookie are redirected to /access; API calls get 401.
 */
export function middleware(req: NextRequest) {
  if (!accessGateEnabled()) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (
    pathname === '/access' ||
    pathname === '/api/access' ||
    pathname === '/api/access/lock' ||
    pathname === '/api/health'
  ) {
    return NextResponse.next();
  }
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
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest|woff2?)$).*)',
  ],
};
