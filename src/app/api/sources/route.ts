import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, parseQuery, ApiError } from '@/server/http';
import { query } from '@/server/db';
import { record } from '@/server/events';

export const dynamic = 'force-dynamic';

const listSchema = z.object({
  q: z.string().max(120).optional(),
});

export const GET = authed(async (req, auth) => {
  const { q } = parseQuery(req, listSchema);
  const params: unknown[] = [auth.workspace.id, auth.user.id];
  let where = `workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2)`;
  const term = (q ?? '').trim();
  if (term) {
    params.push(`%${term}%`);
    where += ` AND (title ILIKE $3 OR url ILIKE $3 OR COALESCE(note, '') ILIKE $3)`;
  }
  const sources = await query<any>(
    `SELECT id, url, title, note, tags, visibility, owner_id, created_by_name, created_at, updated_at
     FROM (
       SELECT s.*, u.name AS created_by_name
       FROM sources s LEFT JOIN users u ON u.id = s.owner_id
     ) x
     WHERE ${where}
     ORDER BY created_at DESC
     LIMIT 200`,
    params
  );
  return ok({ sources });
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

const createSchema = z.object({
  url: z.string().trim().min(1, 'Add a link.').max(2000),
  title: z.string().trim().min(1, 'Add a title.').max(300),
  note: z.string().trim().max(2000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  visibility: z.enum(['workspace', 'private']).optional(),
});

export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, createSchema);
    const url = cleanUrl(body.url);
    const tags = Array.from(new Set((body.tags ?? []).map((t) => t.trim()).filter(Boolean))).slice(0, 12);
    const rows = await query<any>(
      `INSERT INTO sources (workspace_id, url, title, note, tags, visibility, owner_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id, url, title, note, tags, visibility, owner_id, created_at, updated_at`,
      [auth.workspace.id, url, body.title, body.note ? body.note : null, tags, body.visibility ?? 'workspace', auth.user.id]
    );
    const source = rows[0];
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'source.created',
      entityType: 'source',
      entityId: source.id,
      summary: `Source saved: ${source.title}`,
    });
    return ok({ source }, 201);
  },
  { role: 'editor' }
);
