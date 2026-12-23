import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { LAUNCH_DOCUMENT_KINDS } from '@/lib/launch';
import { generateLaunchDocument } from '@/server/launch/documents';
import { deleteLaunchDocument, updateLaunchDocument } from '@/server/launch/service';

export const dynamic = 'force-dynamic';

const kinds = LAUNCH_DOCUMENT_KINDS.map((k) => k.kind) as [string, ...string[]];

const generateSchema = z.object({ kind: z.enum(kinds) });

const updateSchema = z.object({
  document_id: z.string().uuid(),
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().max(200_000).optional(),
  status: z.enum(['draft', 'final']).optional(),
});

const deleteSchema = z.object({ document_id: z.string().uuid() });

export const POST = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, generateSchema);
    const document = await generateLaunchDocument({ workspaceId: auth.workspace.id, launchId, userId: auth.user.id, userName: auth.user.name, kind: body.kind });
    return ok({ document }, 201);
  },
  { role: 'editor' }
);

export const PATCH = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, updateSchema);
    const { document_id, ...patch } = body;
    const document = await updateLaunchDocument({ workspaceId: auth.workspace.id, launchId, documentId: document_id, patch });
    return ok({ document });
  },
  { role: 'editor' }
);

export const DELETE = authed(
  async (req, auth, params) => {
    const launchId = uuidParam(params.id, 'Launch project');
    const body = await parseBody(req, deleteSchema);
    await deleteLaunchDocument(auth.workspace.id, launchId, body.document_id);
    return ok({ ok: true });
  },
  { role: 'editor' }
);
