import { z } from 'zod';
import { query, queryOne } from '../db';
import { completeJson, resolveRouteForRole } from '../ai/router';
import { createMemory, defaultVisibility } from './memory';
import type { MemoryCategory } from '@/lib/types';

const extractSchema = z.object({
  memories: z
    .array(
      z.object({
        category: z.enum(['profile', 'business', 'idea', 'project', 'decision', 'team', 'research', 'conversation']).catch('business'),
        title: z.string().catch('').default(''),
        content: z.string().catch('').default(''),
        importance: z.number().min(1).max(5).catch(3),
      })
    )
    .max(4)
    .default([]),
});

/**
 * Background job: after a Brain conversation, extract durable facts the user explicitly shared
 * and store them as memories. Returns without doing anything when AI is not configured.
 */
export async function extractConversationMemories(conversationId: string, userId: string | null): Promise<void> {
  if (!userId) return;
  const conv = await queryOne<{ id: string; workspace_id: string; user_id: string | null; title: string }>(`SELECT id, workspace_id, user_id, title FROM conversations WHERE id = $1`, [conversationId]);
  if (!conv || conv.user_id !== userId) return;
  const route = await resolveRouteForRole(conv.workspace_id, 'fast', { optional: true }).catch(() => null);
  if (!route) return;
  const rows = await query<{ role: string; content: string }>(
    `SELECT role, content FROM messages WHERE conversation_id = $1 AND role IN ('user','assistant') AND content <> '' ORDER BY created_at DESC LIMIT 6`,
    [conversationId]
  );
  if (rows.length < 2) return;
  const transcript = rows
    .reverse()
    .map((m) => `${m.role === 'user' ? 'USER' : 'ASSISTANT'}: ${m.content.slice(0, 2500)}`)
    .join('\n\n');

  const system = `You maintain the long-term memory of a business workspace. Read the conversation and extract ONLY durable facts that are worth remembering in future conversations:
- explicit preferences, constraints or working style of the user (category "profile")
- business facts, goals, markets or customers (category "business")
- decisions the user made or confirmed (category "decision")
- project details, deadlines or scope (category "project")
- ideas the user explicitly wants to remember (category "idea")
- team members and roles (category "team")
- confirmed research findings (category "research")

Rules:
- Include a memory ONLY if the USER stated or explicitly confirmed it. Never store assistant speculation, general advice, or small talk.
- Write each memory as a standalone statement that makes sense without the conversation.
- If nothing durable was said, return an empty list. An empty list is expected for most casual questions.
- At most 4 memories. Reply with ONLY JSON: {"memories": [{"category": string, "title": string (max 70 chars), "content": string, "importance": 1-5}]}`;
  const user = `Conversation title: ${conv.title}\n\n${transcript}`;

  let data: z.infer<typeof extractSchema>;
  try {
    const res = await completeJson(conv.workspace_id, 'fast', { system, user, schema: extractSchema, source: 'memory.extract', temperature: 0.1 });
    data = res.data;
  } catch {
    return;
  }
  for (const m of data.memories) {
    const title = m.title.trim().slice(0, 120);
    const content = m.content.trim().slice(0, 4000);
    if (title.length < 4 || content.length < 8) continue;
    const dup = await queryOne(
      `SELECT 1 FROM memories WHERE workspace_id = $1 AND source_type = 'conversation' AND source_id = $2 AND lower(title) = lower($3) AND deleted_at IS NULL`,
      [conv.workspace_id, conversationId, title]
    );
    if (dup) continue;
    const category = m.category as MemoryCategory;
    try {
      await createMemory({
        workspaceId: conv.workspace_id,
        userId,
        actorType: 'agent',
        actorName: 'Business Brain',
        category,
        title,
        content,
        visibility: defaultVisibility(category),
        ownerId: userId,
        sourceType: 'conversation',
        sourceId: conversationId,
        importance: m.importance,
      });
    } catch {
      /* skip invalid memory */
    }
  }
}
