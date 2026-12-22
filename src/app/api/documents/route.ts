import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseQuery, ApiError, isUuid } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { createDocumentFromUpload, listDocuments } from '@/server/knowledge/ingest';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const qSchema = z.object({
  project_id: z.string().optional(),
  folder: z.string().max(60).optional(),
  q: z.string().max(120).optional(),
});

export const GET = authed(async (req, auth) => {
  const q = parseQuery(req, qSchema);
  const documents = await listDocuments({
    workspaceId: auth.workspace.id,
    userId: auth.user.id,
    projectId: q.project_id && isUuid(q.project_id) ? q.project_id : undefined,
    folder: q.folder || undefined,
    q: q.q || undefined,
  });
  return ok({ documents });
});

export const POST = authed(
  async (req, auth) => {
    rateLimit(req, 'upload', 30, 60);
    const ct = req.headers.get('content-type') || '';
    if (!ct.includes('multipart/form-data')) throw new ApiError(422, 'Upload must use multipart/form-data.');
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new ApiError(400, 'The upload could not be read. The file may be too large (limit 25 MB).', 'bad_upload');
    }
    const file = form.get('file');
    if (!(file instanceof File)) throw new ApiError(422, 'Choose a file to upload.', 'no_file');
    const folder = String(form.get('folder') || 'General').slice(0, 60);
    const projectRaw = form.get('project_id') ? String(form.get('project_id')) : '';
    const ideaRaw = form.get('idea_id') ? String(form.get('idea_id')) : '';
    if (projectRaw && !isUuid(projectRaw)) throw new ApiError(422, 'Invalid project.');
    if (ideaRaw && !isUuid(ideaRaw)) throw new ApiError(422, 'Invalid idea.');
    const visibility = String(form.get('visibility') || 'workspace') === 'private' ? 'private' : 'workspace';
    const doc = await createDocumentFromUpload({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      file,
      folder: folder || 'General',
      projectId: projectRaw || null,
      ideaId: ideaRaw || null,
      visibility,
    });
    return ok({ document: doc }, 201);
  },
  { role: 'editor' }
);
