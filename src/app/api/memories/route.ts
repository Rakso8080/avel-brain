import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, parseQuery } from '@/server/http';
import { createMemory, listMemories, defaultVisibility } from '@/server/brain/memory';
import { MEMORY_CATEGORIES } from '@/lib/types';

export const dynamic = 'force-dynamic';

const qSchema = z.object({
  category: z.enum(MEMORY_CATEGORIES).optional(),
  q: z.string().max(120).optional(),
  archived: z.enum(['1', '0']).optional(),
  deleted: z.enum(['1', '0']).optional(),
});

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  const memories = await listMemories({
    workspaceId: auth.workspace.id,
    userId: auth.user.id,
    category: q.category,
    q: q.q,
    archived: q.archived === '1',
    deleted: q.deleted === '1',
    limit: 150,
  });
  return ok({ memories });
});

const createSchema = z.object({
  category: z.enum(MEMORY_CATEGORIES),
  title: z.string().trim().min(2).max(160),
  content: z.string().trim().min(3).max(20000),
  visibility: z.enum(['workspace', 'private']).optional(),
  importance: z.number().int().min(1).max(5).optional(),
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, createSchema);
    const memory = await createMemory({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      actorName: auth.user.name,
      category: body.category,
      title: body.title,
      content: body.content,
      visibility: body.visibility ?? defaultVisibility(body.category),
      importance: body.importance,
      sourceType: 'user',
    });
    return ok({ memory }, 201);
  },
  { role: 'editor' }
);
