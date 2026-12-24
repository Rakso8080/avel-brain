import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { db, query, queryOne } from '../db';
import { uploadDir } from '../config';
import { ApiError, notFound } from '../http';
import { record } from '../events';
import { emitNeural } from '../neural';
import { enqueue } from '../jobs';
import { chatRole, embedTexts, vectorLiteral } from '../ai/router';
import { createMemory } from '../brain/memory';
import { chunkPages, extractDocument, fileExtension, isSupportedUpload } from './extract';

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export interface DocumentRow {
  id: string;
  workspace_id: string;
  project_id: string | null;
  idea_id: string | null;
  folder: string;
  name: string;
  mime: string | null;
  size: number;
  storage_key: string | null;
  status: string;
  error: string | null;
  summary: string | null;
  page_count: number | null;
  char_count: number | null;
  owner_id: string | null;
  visibility: 'workspace' | 'private';
  created_at: string;
  updated_at: string;
}

function safeFileName(name: string): string {
  const base = path.basename(name).replace(/[^\p{L}\p{N}._ ()\-]+/gu, '_').slice(0, 140);
  return base || 'document';
}

export async function createDocumentFromUpload(args: {
  workspaceId: string;
  userId: string;
  file: File;
  folder?: string;
  projectId?: string | null;
  ideaId?: string | null;
  visibility?: 'workspace' | 'private';
}): Promise<DocumentRow> {
  const name = safeFileName(args.file.name || 'document');
  if (!isSupportedUpload(name)) {
    throw new ApiError(422, `Unsupported file type “${path.extname(name) || name}”. Supported: PDF, DOCX, XLSX/XLS, TXT, Markdown, CSV, JSON, HTML, code files and images.`, 'unsupported_file');
  }
  if (args.file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, 'The file is larger than the 25 MB upload limit.', 'file_too_large');
  if (args.file.size === 0) throw new ApiError(422, 'The file is empty.', 'empty_file');
  if (args.projectId) {
    const p = await queryOne(`SELECT 1 FROM projects WHERE id = $1 AND workspace_id = $2`, [args.projectId, args.workspaceId]);
    if (!p) throw new ApiError(422, 'The selected project was not found.');
  }
  if (args.ideaId) {
    const i = await queryOne(`SELECT 1 FROM ideas WHERE id = $1 AND workspace_id = $2`, [args.ideaId, args.workspaceId]);
    if (!i) throw new ApiError(422, 'The selected idea was not found.');
  }

  const id = crypto.randomUUID();
  const dir = path.join(uploadDir(), args.workspaceId, id);
  await fs.mkdir(dir, { recursive: true });
  const storageKey = path.join(args.workspaceId, id, name);
  const buffer = Buffer.from(await args.file.arrayBuffer());
  await fs.writeFile(path.join(uploadDir(), storageKey), buffer, { mode: 0o600 });

  const d = await db();
  await d.query(
    `INSERT INTO documents (id, workspace_id, project_id, idea_id, folder, name, mime, size, storage_key, status, owner_id, visibility)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'processing',$10,$11)`,
    [id, args.workspaceId, args.projectId || null, args.ideaId || null, (args.folder || 'General').trim().slice(0, 60) || 'General', name, args.file.type || null, args.file.size, storageKey, args.userId, args.visibility === 'private' ? 'private' : 'workspace']
  );
  await enqueue(args.workspaceId, 'document.ingest', { documentId: id }, { maxAttempts: 1 });
  await record({
    workspaceId: args.workspaceId,
    actorId: args.userId,
    action: 'document.uploaded',
    entityType: 'document',
    entityId: id,
    summary: `Document uploaded: ${name}`,
    meta: { project_id: args.projectId || null },
    brain: { type: 'document.uploaded', title: `Document uploaded: ${name}`, detail: 'Indexing started', entityType: 'document', entityId: id, nodeKey: `document:${id}`, weight: 1.5 },
  });
  return (await queryOne<DocumentRow>(`SELECT * FROM documents WHERE id = $1`, [id]))!;
}

/** Background job handler: extract text, chunk, embed, summarize and create a memory. */
export async function processDocument(documentId: string): Promise<void> {
  const doc = await queryOne<DocumentRow>(`SELECT * FROM documents WHERE id = $1`, [documentId]);
  if (!doc) return;
  const d = await db();
  const neuralOp = `document:${doc.id}`;
  await emitNeural({ workspaceId: doc.workspace_id, opKey: neuralOp, kind: 'document.started', tone: 'knowledge', region: 'knowledge', status: 'started', label: 'Indexing document', detail: doc.name.slice(0, 100), actorName: 'Knowledge Center', entityType: 'document', entityId: doc.id });
  try {
    const buffer = await fs.readFile(path.join(uploadDir(), doc.storage_key || ''));
    const extracted = await extractDocument(doc.name, doc.mime || '', buffer);
    const chunks = chunkPages(extracted.pages);
    await d.query(`DELETE FROM document_chunks WHERE document_id = $1`, [doc.id]);

    // Embeddings (optional). Chunks are still searchable with keyword search without them.
    let embeddings: number[][] | null | undefined = undefined;
    let embModel = '';
    if (chunks.length) {
      const emb = await embedTexts(doc.workspace_id, chunks.map((c) => c.content), 'document');
      if (emb && emb.vectors.length === chunks.length) {
        embeddings = emb.vectors;
        embModel = emb.model;
      }
    }
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const vec = embeddings ? vectorLiteral(embeddings[i]) : null;
      await d.query(
        `INSERT INTO document_chunks (document_id, workspace_id, chunk_index, content, page, embedding, embedding_model) VALUES ($1,$2,$3,$4,$5,${vec ? '$6::vector' : 'NULL'},${vec ? '$7' : 'NULL'})`,
        vec ? [doc.id, doc.workspace_id, c.index, c.content, c.page, vec, embModel] : [doc.id, doc.workspace_id, c.index, c.content, c.page]
      );
    }
    const charCount = extracted.pages.reduce((n, p) => n + p.text.length, 0);
    const warning = extracted.warning ?? null;

    // Optional AI summary (real model call; skipped silently when AI is not configured).
    let summary: string | null = null;
    if (charCount > 40) {
      try {
        const excerpt = extracted.pages.map((p) => p.text).join('\n').slice(0, 7000);
        const res = await chatRole(
          doc.workspace_id,
          'documents',
          {
            messages: [
              { role: 'system', content: 'You summarise business documents in 2-4 factual sentences. Use only the provided text. Reply in plain text, no markdown.' },
              { role: 'user', content: `Document name: ${doc.name}\n\n${excerpt}` },
            ],
            temperature: 0.2,
          },
          { source: 'document.summary' }
        );
        summary = res.text.trim().slice(0, 1200) || null;
      } catch {
        summary = null;
      }
    }

    const errorText = warning ? warning.slice(0, 500) : null;
    await d.query(
      `UPDATE documents SET status = 'ready', error = $1, summary = $2, page_count = $3, char_count = $4, updated_at = now() WHERE id = $5`,
      [errorText, summary, extracted.pageCount, charCount, doc.id]
    );

    const memContent = [
      summary ? `Summary: ${summary}` : null,
      `File: ${doc.name} · ${extracted.pageCount ? `${extracted.pageCount} page(s) · ` : ''}${charCount} characters extracted · ${chunks.length} searchable part(s).`,
      warning ? `Note: ${warning}` : null,
      extracted.pages[0]?.text ? `Opening text: ${extracted.pages[0].text.slice(0, 700)}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    await createMemory({
      workspaceId: doc.workspace_id,
      userId: doc.owner_id,
      actorType: 'system',
      actorName: 'Knowledge Center',
      category: 'document',
      title: `Document: ${doc.name}`,
      content: memContent,
      visibility: doc.visibility,
      ownerId: doc.owner_id,
      sourceType: 'document',
      sourceId: doc.id,
      importance: 3,
      addEvent: false,
    });

    await record({
      workspaceId: doc.workspace_id,
      actorType: 'system',
      actorName: 'Knowledge Center',
      action: 'document.indexed',
      entityType: 'document',
      entityId: doc.id,
      summary: `Document indexed: ${doc.name} (${chunks.length} parts${embeddings ? ', semantic index' : ', keyword index'})`,
      meta: { project_id: doc.project_id, chunks: chunks.length, embedded: !!embeddings },
      brain: {
        type: 'document.indexed',
        title: `Knowledge indexed: ${doc.name}`,
        detail: `${chunks.length} part(s)${embeddings ? ' · semantic embeddings' : ' · keyword search only'}${warning ? ' · no text extracted' : ''}`,
        entityType: 'document',
        entityId: doc.id,
        nodeKey: `document:${doc.id}`,
        weight: 1.6,
      },
    });
    await emitNeural({ workspaceId: doc.workspace_id, opKey: neuralOp, kind: 'document.completed', tone: 'knowledge', region: 'knowledge', status: 'complete', label: 'Document indexed', detail: `${doc.name.slice(0, 80)} · ${chunks.length} part${chunks.length === 1 ? '' : 's'}${embeddings ? ' · semantic' : ''}`, actorName: 'Knowledge Center', entityType: 'document', entityId: doc.id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not process this document.';
    console.warn('[knowledge] ingest failed:', msg.slice(0, 200));
    await d.query(`UPDATE documents SET status = 'failed', error = $1, updated_at = now() WHERE id = $2`, [msg.slice(0, 500), doc.id]);
    await emitNeural({ workspaceId: doc.workspace_id, opKey: neuralOp, kind: 'document.failed', tone: 'error', region: 'knowledge', status: 'failed', label: 'Document indexing failed', detail: `${doc.name.slice(0, 60)} · ${msg.slice(0, 100)}`, actorName: 'Knowledge Center', entityType: 'document', entityId: doc.id });
    await record({
      workspaceId: doc.workspace_id,
      actorType: 'system',
      actorName: 'Knowledge Center',
      action: 'document.failed',
      entityType: 'document',
      entityId: doc.id,
      summary: `Document processing failed: ${doc.name}`,
      meta: { project_id: doc.project_id },
    });
  }
}

export async function listDocuments(args: { workspaceId: string; userId: string; projectId?: string; folder?: string; q?: string }) {
  const params: unknown[] = [args.workspaceId, args.userId];
  let where = `d.workspace_id = $1 AND (d.visibility = 'workspace' OR d.owner_id = $2)`;
  if (args.projectId) {
    params.push(args.projectId);
    where += ` AND d.project_id = $${params.length}`;
  }
  if (args.folder) {
    params.push(args.folder);
    where += ` AND d.folder = $${params.length}`;
  }
  if (args.q?.trim()) {
    const like = `%${args.q.trim().replace(/[%_]/g, '')}%`;
    params.push(like, like);
    where += ` AND (d.name ILIKE $${params.length - 1} OR d.summary ILIKE $${params.length} OR EXISTS (SELECT 1 FROM document_chunks c WHERE c.document_id = d.id AND c.content ILIKE $${params.length}))`;
  }
  return query<any>(
    `SELECT d.id, d.project_id, d.idea_id, d.folder, d.name, d.mime, d.size, d.status, d.error, d.summary, d.page_count, d.char_count, d.visibility, d.owner_id, d.created_at, d.updated_at,
            p.name AS project_name, u.name AS owner_name,
            (SELECT count(*) FROM document_chunks c WHERE c.document_id = d.id)::int AS chunks,
            (SELECT count(*) FROM document_chunks c WHERE c.document_id = d.id AND c.embedding IS NOT NULL)::int AS embedded_chunks
     FROM documents d LEFT JOIN projects p ON p.id = d.project_id LEFT JOIN users u ON u.id = d.owner_id
     WHERE ${where} ORDER BY d.created_at DESC LIMIT 200`,
    params
  );
}

export async function getDocumentForUser(workspaceId: string, userId: string, id: string): Promise<DocumentRow> {
  const doc = await queryOne<DocumentRow>(`SELECT * FROM documents WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  if (!doc) throw notFound('Document not found.');
  if (doc.visibility === 'private' && doc.owner_id !== userId) throw notFound('Document not found.');
  return doc;
}

export async function deleteDocument(workspaceId: string, userId: string, id: string): Promise<void> {
  const doc = await getDocumentForUser(workspaceId, userId, id);
  const d = await db();
  await d.query(`UPDATE memories SET deleted_at = now(), updated_at = now() WHERE workspace_id = $1 AND source_type = 'document' AND source_id = $2 AND deleted_at IS NULL`, [workspaceId, id]);
  await d.query(`DELETE FROM documents WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  try {
    await fs.rm(path.join(uploadDir(), workspaceId, id), { recursive: true, force: true });
  } catch {
    /* file already gone */
  }
  await record({
    workspaceId,
    actorId: userId,
    action: 'document.deleted',
    entityType: 'document',
    entityId: null,
    summary: `Document deleted: ${doc.name}`,
    brain: { type: 'document.deleted', title: `Document removed: ${doc.name}`, entityType: 'document', entityId: id, weight: 0.5 },
  });
}

export async function reprocessDocument(workspaceId: string, userId: string, id: string): Promise<void> {
  const doc = await getDocumentForUser(workspaceId, userId, id);
  const filePath = path.join(uploadDir(), doc.storage_key || '');
  try {
    await fs.access(filePath);
  } catch {
    throw new ApiError(422, 'The original file is no longer on disk, so it cannot be re-indexed.');
  }
  const d = await db();
  await d.query(`UPDATE documents SET status = 'processing', error = NULL, updated_at = now() WHERE id = $1 AND workspace_id = $2`, [id, workspaceId]);
  await enqueue(workspaceId, 'document.ingest', { documentId: id }, { maxAttempts: 1 });
}

export async function documentFolders(workspaceId: string, userId: string): Promise<string[]> {
  const rows = await query<{ folder: string }>(
    `SELECT DISTINCT folder FROM documents WHERE workspace_id = $1 AND (visibility = 'workspace' OR owner_id = $2) ORDER BY folder`,
    [workspaceId, userId]
  );
  return rows.map((r) => r.folder);
}

export { fileExtension };
