import { authed } from '@/server/route';
import { ok, uuidParam, notFound } from '@/server/http';
import { queryOne } from '@/server/db';
import { createIdea } from '@/server/ideas/service';
import { setOpportunityStatus } from '@/server/research/radar';

export const POST = authed(
  async (_req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Opportunity');
    const opp = await queryOne<any>(`SELECT * FROM opportunities WHERE id = $1 AND workspace_id = $2`, [id, auth.workspace.id]);
    if (!opp) throw notFound('Opportunity not found.');
    const sources: { title: string; url: string }[] = Array.isArray(opp.sources) ? opp.sources : [];
    const sourceLines = sources.map((s) => `- ${s.title}: ${s.url}`).join('\n');
    const description = [
      opp.description,
      `Why it matters: ${opp.why_it_matters}`,
      opp.applications ? `Potential applications: ${opp.applications}` : '',
      sourceLines ? `Research sources (researched ${String(opp.created_at).slice(0, 10)}):\n${sourceLines}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 18000);
    const idea = await createIdea({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      actorName: auth.user.name,
      input: {
        name: opp.title.slice(0, 160),
        description,
        category: 'Uncategorized',
        problem: opp.why_it_matters ?? null,
        risks: opp.risks ?? null,
        source: 'research',
        status: 'seed',
      },
      versionNote: 'Created from an Opportunity Radar finding',
    });
    await setOpportunityStatus(auth.workspace.id, auth.user.id, id, 'saved');
    return ok({ idea }, 201);
  },
  { role: 'editor' }
);
