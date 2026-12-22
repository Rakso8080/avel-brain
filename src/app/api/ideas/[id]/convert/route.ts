import { authed } from '@/server/route';
import { ok, uuidParam } from '@/server/http';
import { convertIdeaToProject } from '@/server/projects';

export const POST = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Idea');
    const result = await convertIdeaToProject({ workspaceId: auth.workspace.id, userId: auth.user.id, ideaId: id, actorName: auth.user.name });
    return ok({ project: result.project, created: result.created, idea: result.idea }, result.created ? 201 : 200);
  },
  { role: 'editor' }
);
