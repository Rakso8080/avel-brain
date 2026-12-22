import { z } from 'zod';
import { cookies } from 'next/headers';
import { route } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import {
  ACCESS_COOKIE,
  accessCookieMaxAge,
  accessCookieValue,
  accessGateEnabled,
  hasAccessCookie,
  verifyAccessCode,
} from '@/server/access';

export const dynamic = 'force-dynamic';

const schema = z.object({ code: z.string().min(1).max(500) });

export const GET = route(async () => {
  const jar = await cookies();
  const enabled = accessGateEnabled();
  return ok({ enabled, unlocked: !enabled || hasAccessCookie(jar.get(ACCESS_COOKIE)?.value) });
});

export const POST = route(async (req) => {
  if (!accessGateEnabled()) return ok({ ok: true, enabled: false });
  rateLimit(req, 'access', 10, 60);
  const body = await parseBody(req, schema);
  if (!verifyAccessCode(body.code)) {
    throw new ApiError(401, 'That access code is not correct. Check the code and try again.', 'invalid_access_code');
  }
  const value = accessCookieValue();
  if (!value) return ok({ ok: true, enabled: false });
  const jar = await cookies();
  const appUrl = process.env.APP_URL || '';
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const secure = process.env.COOKIE_SECURE === 'false' ? false : appUrl.startsWith('https://') || proto === 'https';
  jar.set(ACCESS_COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: accessCookieMaxAge(),
  });
  return ok({ ok: true, enabled: true });
});
