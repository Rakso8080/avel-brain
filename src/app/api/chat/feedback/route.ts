import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, notFound } from '@/server/http';
import { db, queryOne } from '@/server/db';
import { createMemory } from '@/server/brain/memory';

export const dynamic = 'force-dynamic';

const schema = z.object({
  message_id: z.string().uuid(),
  feedback: z.enum(['up', 'down']).nullable(),
  note: z.string().trim().max(1000).optional(),
});

/**
 * Save a thumbs up/down on a Brain answer. A note is stored as a private memory so the Brain
 * remembers what the user liked or disliked about its answers.
 */
export const POST = authed(async (req, auth) => {
  const body = await parseBody(req, schema);
  const msg = await queryOne<{ id: string; role: string; content: string }>(
    `SELECT id, role, content FROM messages WHERE id = $1 AND workspace_id = $2`,
    [body.message_id, auth.workspace.id]
  );
  if (!msg || msg.role !== 'assistant') throw notFound('Answer not found.');
  const d = await db();
  await d.query(`UPDATE messages SET feedback = $1, feedback_note = $2 WHERE id = $3 AND workspace_id = $4`, [
    body.feedback,
    body.note?.trim() ? body.note.trim() : null,
    msg.id,
    auth.workspace.id,
  ]);
  let memoryId: string | null = null;
  if (body.feedback && body.note?.trim()) {
    const mem = await createMemory({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      actorName: auth.user.name,
      category: 'profile',
      title: `Brain feedback (${body.feedback === 'up' ? 'helpful' : 'not helpful'})`,
      content: `The user rated a Brain answer as ${body.feedback === 'up' ? 'helpful' : 'not helpful'}.\nFeedback: ${body.note.trim()}\nAnswer excerpt: ${msg.content.slice(0, 600)}`,
      importance: 4,
      visibility: 'private',
      sourceType: 'feedback',
      sourceId: msg.id,
    });
    memoryId = mem.id;
  }
  return ok({ message_id: msg.id, feedback: body.feedback, memory_id: memoryId });
});
