import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { parseCsv } from '@/server/csv';
import { createIdea } from '@/server/ideas/service';
import { createMemory } from '@/server/brain/memory';
import { IDEA_STATUSES, MEMORY_CATEGORIES, type IdeaStatus, type MemoryCategory } from '@/lib/types';

export const dynamic = 'force-dynamic';

const schema = z.object({
  kind: z.enum(['ideas', 'memories']),
  csv: z.string().min(1).max(2_000_000),
});

/** Import ideas or memories from CSV. The first row must be a header row. */
export const POST = authed(
  async (req, auth) => {
    const body = await parseBody(req, schema);
    const rows = parseCsv(body.csv);
    if (!rows.length) throw new ApiError(422, 'The CSV file needs a header row and at least one data row.', 'empty_csv');
    if (rows.length > 500) throw new ApiError(422, 'Import at most 500 rows at a time.', 'too_many_rows');
    let imported = 0;
    const errors: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        if (body.kind === 'ideas') {
          const name = (r.name || r.title || '').trim();
          if (!name) throw new Error('missing name');
          const status = (IDEA_STATUSES as readonly string[]).includes(r.status) ? (r.status as IdeaStatus) : 'seed';
          const difficulty = r.difficulty ? Math.max(1, Math.min(5, Math.round(Number(r.difficulty)))) : null;
          await createIdea({
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            actorName: auth.user.name,
            input: {
              name,
              description: r.description || '',
              category: r.category || 'Uncategorized',
              status,
              target_audience: r.target_audience || null,
              problem: r.problem || null,
              solution: r.solution || null,
              business_model: r.business_model || null,
              revenue_potential: r.revenue_potential || null,
              startup_cost_estimate: r.startup_cost_estimate || null,
              competition: r.competition || null,
              risks: r.risks || null,
              difficulty: difficulty && !Number.isNaN(difficulty) ? difficulty : null,
              visibility: r.visibility === 'private' ? 'private' : 'workspace',
              source: 'manual',
            },
          });
        } else {
          const title = (r.title || r.name || '').trim();
          const content = (r.content || r.description || '').trim();
          if (!title || !content) throw new Error('missing title or content');
          const category = (MEMORY_CATEGORIES as readonly string[]).includes(r.category) ? (r.category as MemoryCategory) : 'business';
          const importance = r.importance ? Math.max(1, Math.min(5, Math.round(Number(r.importance)))) : 3;
          await createMemory({
            workspaceId: auth.workspace.id,
            userId: auth.user.id,
            actorName: auth.user.name,
            category,
            title,
            content,
            importance: Number.isNaN(importance) ? 3 : importance,
            visibility: r.visibility === 'private' ? 'private' : 'workspace',
            sourceType: 'import',
          });
        }
        imported += 1;
      } catch (err) {
        if (errors.length < 10) errors.push(`Row ${i + 2}: ${err instanceof Error ? err.message.slice(0, 160) : 'failed'}`);
      }
    }
    return ok({ imported, skipped: rows.length - imported, errors });
  },
  { role: 'editor' }
);
