import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { query } from '@/server/db';
import { completeJson, resolveRouteForRole } from '@/server/ai/router';
import { fetchPageText } from '@/server/research/search';
import { getDocumentForUser } from '@/server/knowledge/ingest';

export const maxDuration = 90;

const schema = z.object({
  kind: z.enum(['text', 'link', 'document', 'image']),
  text: z.string().max(30000).optional(),
  url: z.string().trim().max(2000).optional(),
  document_id: z.string().uuid().optional(),
});

const structuresSchema = z.object({
  name: z.string().catch('').default(''),
  description: z.string().catch('').default(''),
  problem: z.string().catch('').default(''),
  solution: z.string().catch('').default(''),
  target_audience: z.string().catch('').default(''),
  business_model: z.string().catch('').default(''),
  category: z.string().catch('').default(''),
});

function titleFrom(text: string): string {
  const line = text.split(/\n|\.\s/)[0]?.replace(/\s+/g, ' ').trim() ?? '';
  return (line.length >= 4 ? line.slice(0, 80) : 'New idea from source').trim();
}

export const POST = authed(
  async (req, auth) => {
    rateLimit(req, 'idea-extract', 20, 300);
    const body = await parseBody(req, schema);
    const hints: string[] = [];
    let rawText = '';
    let fallbackName = 'New idea';
    let source: 'manual' | 'document' | 'link' | 'image' | 'voice' = 'manual';

    if (body.kind === 'text') {
      rawText = (body.text || '').trim();
      if (rawText.length < 10) throw new ApiError(422, 'Paste some text (at least 10 characters) to turn into an idea.');
      fallbackName = titleFrom(rawText);
      source = 'manual';
    } else if (body.kind === 'link') {
      if (!body.url) throw new ApiError(422, 'Enter a link URL.');
      let url: URL;
      try {
        url = new URL(body.url);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
      } catch {
        throw new ApiError(422, 'Enter a valid http:// or https:// link.');
      }
      let text = '';
      try {
        text = await fetchPageText(url.toString(), 7000);
      } catch (err) {
        throw new ApiError(422, `Could not read that link: ${err instanceof Error ? err.message : 'the page is not reachable or is on a private network'}.`, 'link_unreadable');
      }
      if (text.length < 60) {
        throw new ApiError(422, 'That page did not return readable text (it may be a login wall, an app or a non-text file). Paste the key text instead.', 'link_empty');
      }
      rawText = text;
      fallbackName = `Idea from ${url.hostname.replace(/^www\./, '')}`;
      source = 'link';
    } else {
      if (!body.document_id) throw new ApiError(422, 'Choose a document first.');
      const doc = await getDocumentForUser(auth.workspace.id, auth.user.id, body.document_id);
      if (doc.status !== 'ready') throw new ApiError(422, 'That document is not indexed yet. Wait until its status is Ready.');
      fallbackName = doc.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 80) || 'New idea';
      if (body.kind === 'image') {
        source = 'image';
        rawText = [doc.summary, doc.error].filter(Boolean).join('\n');
        if (!rawText) hints.push('OCR is not available, so this image has no extracted text. Describe what the image shows below before saving.');
      } else {
        source = 'document';
        const chunks = await query<{ content: string }>(`SELECT content FROM document_chunks WHERE document_id = $1 AND workspace_id = $2 ORDER BY chunk_index ASC LIMIT 8`, [doc.id, auth.workspace.id]);
        rawText = chunks.map((c) => c.content).join('\n\n').slice(0, 9000);
        if (doc.summary) rawText = `Summary: ${doc.summary}\n\n${rawText}`;
        if (!rawText.trim()) {
          throw new ApiError(422, 'This document contains no extractable text. Paste the idea as text instead.', 'document_empty');
        }
      }
    }

    const fallback = {
      name: fallbackName,
      description: rawText.slice(0, 6000),
      problem: '',
      solution: '',
      target_audience: '',
      business_model: '',
      category: '',
    };
    const route = await resolveRouteForRole(auth.workspace.id, 'fast', { optional: true });
    if (!route) {
      return ok({ proposal: fallback, ai_used: false, source, warnings: hints, hint: 'Connect an AI provider to automatically structure ideas from links and documents. The raw text was placed in the description for you to edit.' });
    }
    try {
      const res = await completeJson(auth.workspace.id, 'fast', {
        source: 'idea.extract',
        temperature: 0.2,
        system: `You convert raw source material (text, web pages, documents) into a draft business idea for AVEL BRAIN. Use ONLY information from the source; never invent facts. If a field is not supported by the source, leave it as an empty string. Reply with ONLY JSON: {"name": string (max 70 chars), "description": string (2-4 sentences), "problem": string, "solution": string, "target_audience": string, "business_model": string, "category": string (one of SaaS, AI & Automation, E-commerce, Services, Marketplace, Content & Media, Education, Health & Wellbeing, Finance, Local Business, Uncategorized)}.`,
        user: `Source type: ${body.kind}\n\n${rawText.slice(0, 9000)}`,
        schema: structuresSchema,
      });
      const d = res.data;
      const proposal = {
        name: (d.name || fallbackName).slice(0, 160),
        description: d.description.slice(0, 6000) || fallback.description,
        problem: d.problem.slice(0, 2000),
        solution: d.solution.slice(0, 2000),
        target_audience: d.target_audience.slice(0, 1000),
        business_model: d.business_model.slice(0, 1000),
        category: d.category.slice(0, 60),
      };
      return ok({ proposal, ai_used: true, model: res.model, source, warnings: hints });
    } catch (err) {
      return ok({
        proposal: fallback,
        ai_used: false,
        source,
        warnings: [...hints, `AI structuring did not complete (${err instanceof ApiError ? err.message : 'model error'}). The raw text was placed in the description for you to edit.`],
      });
    }
  },
  { role: 'editor' }
);
