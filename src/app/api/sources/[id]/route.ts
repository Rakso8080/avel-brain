import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, notFound, ApiError } from '@/server/http';
import { query, queryOne } from '@/server/db';
import { record } from '@/server/events';

export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  url: z.string().trim().min(1).max(2000).optional(),
  title: z.string().trim().min(1).max(300).optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  visibility: z.enum(['workspace', 'private']).optional(),
});

function cleanUrl(input: string): string {
  let parsed: URL;
  try {
    parsed = new URL(input.trim());
  } catch {
    throw new ApiError(422, 'Enter a full link that starts with http:// or https://.', 'validation_error', { url: 'Invalid link.' });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ApiError(422, 'Only http:// and https:// links are supported.', 'validation_error', { url: 'Only web links.' });
  }
  if (parsed.href.length > 2000) {
    throw new ApiError(422, 'That link is too long.', 'validation_error', { url: 'Max 2000 characters.' });
  }
  return parsed.href;
}

async function requireEditableSource(workspaceId: string, userId: string, id: string) {
  const source = await queryOne<any>(
    `SELECT id, url, title, note, tags, visibility, owner_id FROM sources WHERE id = $1 AND workspace_id = $2`,
    [id, workspaceId]
  );
  if (!source) throw notFound('Source not found.');
  if (source.visibility === 'private' && source.owner_id !== userId) throw notFound('Source not found.');
  return source;
}

export const PATCH = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Source');
    const body = await parseBody(req, patchSchema);
    const source = await requireEditableSource(auth.workspace.id, auth.user.id, id);
    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (col: string, val: unknown) => {
      values.push(val);
      sets.push(`${col} = $${values.length}`);
    };
    if (body.url !== undefined) push('url', cleanUrl(body.url));
    if (body.title !== undefined) push('title', body.title);
    if (body.note !== undefined) push('note', body.note ? body.note : null);
    if (body.tags !== undefined) push('tags', Array.from(new Set(body.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 12));
    if (body.visibility !== undefined) push('visibility', body.visibility);
    if (!sets.length) return ok({ source });
    values.push(id, auth.workspace.id);
    const rows = await query<any>(
      `UPDATE sources SET ${sets.join(', ')}, updated_at = now()
       WHERE id = $${values.length - 1} AND workspace_id = $${values.length}
       RETURNING id, url, title, note, tags, visibility, owner_id, created_at, updated_at`,
      values
    );
    const updated = rows[0];
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'source.updated',
      entityType: 'source',
      entityId: id,
      summary: `Source updated: ${updated?.title ?? source.title}`,
    });
    return ok({ source: updated });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Source');
    const source = await requireEditableSource(auth.workspace.id, auth.user.id, id);
    await query(`DELETE FROM sources WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'source.deleted',
      entityType: 'source',
      entityId: null,
      summary: `Source deleted: ${source.title}`,
    });
    return ok({ ok: true });
  },
  { role: 'editor' }
);
