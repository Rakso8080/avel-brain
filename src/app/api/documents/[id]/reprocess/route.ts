import { authed } from '@/server/route';
import { ok, uuidParam } from '@/server/http';
import { reprocessDocument } from '@/server/knowledge/ingest';

export const POST = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Document');
    await reprocessDocument(auth.workspace.id, auth.user.id, id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
