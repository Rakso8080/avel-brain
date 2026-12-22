import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, ApiError } from '@/server/http';
import { createIdeaLink, requireVisibleIdea, ideaLinksFor } from '@/server/ideas/service';
import { record } from '@/server/events';

const schema = z.object({
  to_idea_id: z.string().uuid(),
  relation: z.enum(['related', 'similar', 'combined_from', 'derived_from']).default('related'),
});

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Idea');
    const body = await parseBody(req, schema);
    if (body.to_idea_id === id) throw new ApiError(422, 'An idea cannot be linked to itself.');
    const from = await requireVisibleIdea(auth.workspace.id, auth.user.id, id);
    const to = await requireVisibleIdea(auth.workspace.id, auth.user.id, body.to_idea_id);
    await createIdeaLink(auth.workspace.id, id, to.id, body.relation);
    await record({
      workspaceId: auth.workspace.id,
      actorId: auth.user.id,
      actorName: auth.user.name,
      action: 'idea.connected',
      entityType: 'idea',
      entityId: id,
      summary: `Linked “${from.name}” with “${to.name}” (${body.relation})`,
      brain: { type: 'connection.created', title: `Connection: ${from.name} ↔ ${to.name}`, detail: `Linked by ${auth.user.name}`, entityType: 'idea', entityId: id, nodeKey: `idea:${id}`, weight: 1.5 },
    });
    const links = await ideaLinksFor(auth.workspace.id, auth.user.id, id);
    return ok({ links }, 201);
  },
  { role: 'editor' }
);
