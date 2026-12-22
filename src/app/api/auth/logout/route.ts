import { route } from '@/server/route';
import { ok } from '@/server/http';
import { clearSession } from '@/server/auth';

export const POST = route(async () => {
  await clearSession();
  return ok({ ok: true });
});
