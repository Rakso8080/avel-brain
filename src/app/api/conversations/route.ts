import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody } from '@/server/http';
import { createConversation, listConversations } from '@/server/brain/chat';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth) => {
  const conversations = await listConversations(auth.workspace.id, auth.user.id);
  return ok({ conversations });
});

export const POST = authed(async (req, auth) => {
  const body = await parseBody(req, z.object({ title: z.string().trim().max(120).optional() }).optional().default({}));
  const conv = await createConversation(auth.workspace.id, auth.user.id, body.title || 'New conversation');
  return ok({ conversation: conv }, 201);
});
