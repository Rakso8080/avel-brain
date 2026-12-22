import { z } from 'zod';
import { authed, sseResponse } from '@/server/route';
import { parseBody } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { assertWithinLimit, resolveRouteForRole } from '@/server/ai/router';
import { runBrainChat } from '@/server/brain/chat';

export const maxDuration = 180;

const schema = z.object({
  conversation_id: z.string().uuid().nullable().optional(),
  message: z.string().trim().min(1, 'Write a message first.').max(12000, 'Keep messages under 12,000 characters.'),
});

export const POST = authed(async (req, auth) => {
  rateLimit(req, 'chat', 40, 60);
  const body = await parseBody(req, schema);
  // Fail before the stream starts so the UI can show setup guidance with a normal error response.
  await resolveRouteForRole(auth.workspace.id, 'brain');
  await assertWithinLimit(auth.workspace.id);
  return sseResponse(async (send) => {
    await runBrainChat({ auth, conversationId: body.conversation_id ?? null, message: body.message, send });
  });
});
