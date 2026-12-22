import { route } from '@/server/route';
import { ok } from '@/server/http';
import { setupState } from '@/server/onboarding';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  return ok(await setupState());
});
