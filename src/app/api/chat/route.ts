import { z } from 'zod';
import { authed, sseResponse } from '@/server/route';
import { parseBody } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { assertWithinLimit, resolveRouteForRole } from '@/server/ai/router';
import { runBrainChat } from '@/server/brain/chat';
import { emitNeural } from '@/server/neural';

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
    try {
      await runBrainChat({ auth, conversationId: body.conversation_id ?? null, message: body.message, send });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'The request failed.';
      await emitNeural({
        workspaceId: auth.workspace.id,
        kind: 'request.failed',
        tone: 'error',
        region: 'reasoning',
        status: 'failed',
        label: 'Request failed',
        detail: msg.slice(0, 160),
        actorName: auth.user.name,
      });
      throw err;
    }
  });
});
