import { authed } from '@/server/route';
import { ok, uuidParam } from '@/server/http';
import { query } from '@/server/db';
import { deleteDocument, getDocumentForUser } from '@/server/knowledge/ingest';

export const dynamic = 'force-dynamic';

export const GET = authed(async (_req, auth, params: { id: string }) => {
  const id = uuidParam(params.id, 'Document');
  const doc = await getDocumentForUser(auth.workspace.id, auth.user.id, id);
  const chunks = await query<any>(
    `SELECT id, chunk_index, page, content, (embedding IS NOT NULL) AS embedded FROM document_chunks WHERE document_id = $1 AND workspace_id = $2 ORDER BY chunk_index ASC LIMIT 100`,
    [id, auth.workspace.id]
  );
  const linkedMemory = await query<any>(
    `SELECT id, title, category, updated_at FROM memories WHERE workspace_id = $1 AND source_type = 'document' AND source_id = $2 AND deleted_at IS NULL LIMIT 1`,
    [auth.workspace.id, id]
  );
  return ok({ document: doc, chunks, memory: linkedMemory[0] ?? null });
});

export const DELETE = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Document');
    await deleteDocument(auth.workspace.id, auth.user.id, id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
