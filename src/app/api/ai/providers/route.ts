import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { addProvider, addProviderSchema, maskProvider } from '@/server/onboarding';

export const POST = authed(
  async (req, auth) => {
    rateLimit(req, 'provider-test', 30, 300);
    const body = await parseBody(req, addProviderSchema);
    const provider = await addProvider(auth.workspace.id, auth.user.id, body);
    return ok({ provider: await maskProvider(provider) }, 201);
  },
  { role: 'admin' }
);
