import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { alternativeIdeas, critiqueIdea, ideaBusinessModels, improveIdea } from '@/server/ideas/analysis';

export const maxDuration = 120;

const schema = z.object({ action: z.enum(['improve', 'alternatives', 'critique', 'business_models']) });

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    rateLimit(req, 'idea-ai', 20, 300);
    const id = uuidParam(params.id, 'Idea');
    const { action } = await parseBody(req, schema);
    if (action === 'improve') return ok({ action, ...(await improveIdea(auth.workspace.id, auth.user.id, id)) });
    if (action === 'alternatives') return ok({ action, ...(await alternativeIdeas(auth.workspace.id, auth.user.id, id)) });
    if (action === 'critique') return ok({ action, ...(await critiqueIdea(auth.workspace.id, auth.user.id, id)) });
    return ok({ action, ...(await ideaBusinessModels(auth.workspace.id, auth.user.id, id)) });
  },
  { role: 'editor' }
);
