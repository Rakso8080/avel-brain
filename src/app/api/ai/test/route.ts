import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { chatRole, resolveRouteForRole } from '@/server/ai/router';
import { MODEL_ROLES, type ModelRoleKey } from '@/lib/types';

const schema = z.object({ role: z.enum(MODEL_ROLES.map((r) => r.key) as [string, ...string[]]).optional() });

export const POST = authed(
  async (req, auth) => {
    rateLimit(req, 'ai-test', 20, 300);
    const body = await parseBody(req, schema);
    const role = (body.role || 'brain') as ModelRoleKey;
    const route = await resolveRouteForRole(auth.workspace.id, role);
    if (!route) throw new ApiError(412, 'No model is configured for this role yet.', 'ai_not_configured');
    const started = Date.now();
    const res = await chatRole(
      auth.workspace.id,
      role,
      {
        messages: [
          { role: 'system', content: 'You are a connection test. Follow the instruction exactly and do not add anything else.' },
          { role: 'user', content: 'Reply with exactly: OK' },
        ],
        temperature: 0,
      },
      { source: 'connection.test' }
    );
    return ok({
      ok: true,
      reply: res.text.trim().slice(0, 300),
      model: res.model,
      provider: res.providerLabel,
      used_fallback: res.usedFallback,
      latency_ms: Date.now() - started,
      input_tokens: res.usage.inputTokens,
      output_tokens: res.usage.outputTokens,
    });
  },
  { role: 'admin' }
);
