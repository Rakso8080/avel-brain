import { z } from 'zod';
import { cookies } from 'next/headers';
import { route } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { rateLimit, rateLimitKey } from '@/server/rate-limit';
import {
  ACCESS_COOKIE,
  accessCookieFlags,
  accessCookieMaxAge,
  accessCookieValue,
  hasAccessCookie,
  verifyAccessCode,
} from '@/server/access';

export const dynamic = 'force-dynamic';

const schema = z.object({ code: z.string().min(1).max(500) });

export const GET = route(
  async () => {
    const jar = await cookies();
    const res = ok({ enabled: true, unlocked: hasAccessCookie(jar.get(ACCESS_COOKIE)?.value) });
    res.headers.set('cache-control', 'no-store');
    res.headers.set('vary', 'Cookie');
    return res;
  },
  { publicAccess: true }
);

export const POST = route(
  async (req) => {
    rateLimit(req, 'access', 10, 60);
    rateLimitKey('access:global', 30, 60);
    const body = await parseBody(req, schema);
    if (!verifyAccessCode(body.code)) {
      throw new ApiError(401, 'That access code is not correct. Check the code and try again.', 'invalid_access_code');
    }
    const jar = await cookies();
    jar.set(ACCESS_COOKIE, accessCookieValue(), { ...accessCookieFlags(req), maxAge: accessCookieMaxAge() });
    const res = ok({ ok: true, enabled: true });
    res.headers.set('cache-control', 'no-store');
    return res;
  },
  { publicAccess: true }
);
