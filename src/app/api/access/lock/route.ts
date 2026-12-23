import { cookies } from 'next/headers';
import { route } from '@/server/route';
import { ok } from '@/server/http';
import { ACCESS_COOKIE, accessCookieFlags } from '@/server/access';

export const dynamic = 'force-dynamic';

/** Clear the access cookie so this browser must enter the code again. */
export const POST = route(
  async (req) => {
    const jar = await cookies();
    jar.set(ACCESS_COOKIE, '', { ...accessCookieFlags(req), maxAge: 0 });
    const res = ok({ ok: true, enabled: true });
    res.headers.set('cache-control', 'no-store');
    return res;
  },
  { publicAccess: true }
);
