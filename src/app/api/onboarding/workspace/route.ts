import { route } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { createFirstAccount, onboardingWorkspaceSchema } from '@/server/onboarding';

export const POST = route(async (req) => {
  rateLimit(req, 'onboarding', 10, 60);
  const body = await parseBody(req, onboardingWorkspaceSchema);
  const result = await createFirstAccount(body);
  return ok({ ok: true, ...result }, 201);
});
