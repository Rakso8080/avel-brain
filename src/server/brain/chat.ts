import crypto from 'node:crypto';
import { db, query, queryOne } from '../db';
import { ApiError, notFound } from '../http';
import { enqueue } from '../jobs';
import { record } from '../events';
import { emitNeural, toolName, toolRoute } from '../neural';
import { resolveRouteForRole, streamRole, embeddingStatus } from '../ai/router';
import type { ChatMessage, StreamEvent } from '../ai/types';
import { buildBrainContext } from './context';
import { BRAIN_TOOL_DEFS, executeBrainTool } from './tools';
import type { AuthContext } from '../auth';
import type { Citation } from '@/lib/types';

export type BrainSend = (event: string, data: unknown) => void;

const MAX_TOOL_ROUNDS = 4;
const HISTORY_LIMIT = 14;

function titleFrom(message: string): string {
  const clean = message.replace(/[#*`>_\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  return (clean.slice(0, 64) || 'New conversation').trim();
}

export async function createConversation(workspaceId: string, userId: string, title = 'New conversation'): Promise<{ id: string; title: string }> {
  const d = await db();
  const res = await d.query<{ id: string; title: string }>(`INSERT INTO conversations (workspace_id, user_id, title) VALUES ($1,$2,$3) RETURNING id, title`, [workspaceId, userId, title]);
  return res.rows[0];
}

export async function listConversations(workspaceId: string, userId: string) {
  return query<any>(
    `SELECT c.id, c.title, c.created_at, c.updated_at,
            (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
            (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id)::int AS message_count
     FROM conversations c WHERE c.workspace_id = $1 AND c.user_id = $2 ORDER BY c.updated_at DESC LIMIT 50`,
    [workspaceId, userId]
  );
}

export async function getConversationMessages(workspaceId: string, userId: string, conversationId: string) {
  const conv = await queryOne<any>(`SELECT id, title, created_at, updated_at FROM conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3`, [conversationId, workspaceId, userId]);
  if (!conv) throw notFound('Conversation not found.');
  const messages = await query<any>(
    `SELECT id, role, content, tool_calls, citations, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT 200`,
    [conversationId]
  );
  return { conversation: conv, messages };
}

/**
 * Run one Brain conversation turn: retrieval → context → streaming model with tool loop → persistence.
 * Emits SSE events through `send`. Real provider calls only — never fabricates an answer.
 */
export async function runBrainChat(args: { auth: AuthContext; conversationId?: string | null; message: string; send: BrainSend }): Promise<void> {
  const { auth, send } = args;
  const message = (args.message || '').trim();
  if (!message) throw new ApiError(422, 'Write a message first.');
  if (message.length > 12000) throw new ApiError(422, 'That message is too long. Keep it under 12,000 characters.');
  const workspaceId = auth.workspace.id;
  const userId = auth.user.id;
  const d = await db();
  const requestId = crypto.randomUUID();

  // 1. Conversation
  let conversationId = args.conversationId || null;
  let historyCount = 0;
  if (conversationId) {
    const conv = await queryOne<any>(`SELECT id FROM conversations WHERE id = $1 AND workspace_id = $2 AND user_id = $3`, [conversationId, workspaceId, userId]);
    if (!conv) throw new ApiError(404, 'Conversation not found.', 'not_found');
    historyCount = (await queryOne<{ n: number }>(`SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1`, [conversationId]))?.n ?? 0;
  } else {
    const conv = await createConversation(workspaceId, userId, titleFrom(message));
    conversationId = conv.id;
  }
  await d.query(`INSERT INTO messages (conversation_id, workspace_id, role, content) VALUES ($1,$2,'user',$3)`, [conversationId, workspaceId, message]);
  await d.query(`UPDATE conversations SET updated_at = now() WHERE id = $1`, [conversationId]);
  await emitNeural({
    workspaceId,
    requestId,
    kind: 'request.received',
    tone: 'input',
    region: 'input',
    status: 'progress',
    label: 'Request received',
    detail: 'Central Brain chat · workspace context next',
    actorName: auth.user.name,
    entityType: 'conversation',
    entityId: conversationId,
  });

  // 2. Route check (before streaming starts, so misconfiguration becomes a normal JSON error)
  const route = await resolveRouteForRole(workspaceId, 'brain');
  if (!route) throw new ApiError(412, 'No AI provider is connected yet.', 'ai_not_configured');

  // 3. Context
  const built = await buildBrainContext(
    {
      workspace: auth.workspace,
      user: { id: auth.user.id, name: auth.user.name },
      role: auth.role,
    },
    message
  );
  const embStatus = await embeddingStatus(workspaceId);
  await emitNeural({
    workspaceId,
    requestId,
    kind: 'context.retrieved',
    tone: 'knowledge',
    region: 'knowledge',
    status: 'progress',
    label: 'Workspace context retrieved',
    detail: `${built.citations.length} source${built.citations.length === 1 ? '' : 's'} · ${built.retrieved.mode} retrieval`,
    actorName: auth.user.name,
  });

  send('meta', {
    conversation_id: conversationId,
    citations: built.citations,
    retrieval_mode: built.retrieved.mode,
    semantic: embStatus.configured,
    provider: { label: route.primary.providerLabel, model: route.primary.model },
    fallback: route.fallback ? { label: route.fallback.providerLabel, model: route.fallback.model } : null,
  });

  // 4. History (including the new user message)
  const historyRows = await query<{ role: string; content: string }>(
    `SELECT role, content FROM messages WHERE conversation_id = $1 AND role IN ('user','assistant') AND content <> ''
     ORDER BY created_at DESC LIMIT $2`,
    [conversationId, HISTORY_LIMIT]
  );
  const messages: ChatMessage[] = [
    { role: 'system', content: built.system },
    ...historyRows.reverse().map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
  ];

  // 5. Streaming tool loop
  let answer = '';
  let tokensIn = 0;
  let tokensOut = 0;
  let cost = 0;
  let usedModel = route.primary.model;
  let usedProvider = route.primary.providerLabel;
  let usedFallback = false;
  const toolEvents: { name: string; ok: boolean; summary: string }[] = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const contextMessages = messages.map((m, i) => ({ ...m }));
    contextMessages[0] = { role: 'system', content: built.system };
    let roundText = '';
    const reasoningOp = `${requestId}:reasoning:${round}`;
    await emitNeural({
      workspaceId,
      requestId,
      opKey: reasoningOp,
      kind: round === 0 ? 'reasoning.started' : 'reasoning.continued',
      tone: 'reasoning',
      region: 'reasoning',
      status: 'started',
      label: round === 0 ? 'Reasoning over context' : 'Reviewing tool results',
      detail: `Model ${route.primary.model}`,
      actorName: auth.user.name,
    });
    let streaming = false;
    let result: Awaited<ReturnType<typeof streamRole>>;
    try {
      result = await streamRole(
        workspaceId,
        'brain',
        {
          messages,
          tools: BRAIN_TOOL_DEFS,
          temperature: 0.4,
        },
        async (ev: StreamEvent) => {
          if (ev.type === 'text') {
            roundText += ev.delta;
            send('delta', { text: ev.delta });
            if (!streaming) {
              streaming = true;
              await emitNeural({
                workspaceId,
                requestId,
                opKey: reasoningOp,
                kind: 'reasoning.streaming',
                tone: 'reasoning',
                region: 'reasoning',
                status: 'progress',
                label: 'Writing response',
                detail: 'Answer stream started',
              });
            }
          } else if (ev.type === 'tool') {
            send('tool_start', { name: ev.name });
          }
        },
        { source: 'brain.chat' }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'The model request failed.';
      await emitNeural({
        workspaceId,
        requestId,
        opKey: reasoningOp,
        kind: 'reasoning.failed',
        tone: 'error',
        region: 'reasoning',
        status: 'failed',
        label: 'Model step failed',
        detail: msg.slice(0, 160),
      });
      throw err;
    }
    tokensIn += result.usage.inputTokens;
    tokensOut += result.usage.outputTokens;
    cost += result.costUsd;
    usedModel = result.model;
    usedProvider = result.providerLabel;
    usedFallback = usedFallback || result.usedFallback;
    await emitNeural({
      workspaceId,
      requestId,
      opKey: reasoningOp,
      kind: 'reasoning.completed',
      tone: 'reasoning',
      region: 'reasoning',
      status: 'complete',
      label: result.toolCalls.length ? 'Decided to use tools' : 'Model step completed',
      detail: `${result.model}${result.usedFallback ? ' · fallback' : ''} · ${result.usage.outputTokens} output tokens`,
    });

    if (result.text) answer += (answer && !answer.endsWith('\n') ? '\n\n' : '') + result.text;

    if (!result.toolCalls.length) break;

    messages.push({ role: 'assistant', content: result.text || '', toolCalls: result.toolCalls });
    for (const call of result.toolCalls) {
      const routeInfo = toolRoute(call.name);
      const toolOp = `${requestId}:tool:${call.id}`;
      await emitNeural({
        workspaceId,
        requestId,
        opKey: toolOp,
        kind: 'tool.started',
        tone: routeInfo.tone,
        region: routeInfo.region,
        status: 'started',
        label: toolName(call.name),
        detail: 'Tool run in progress',
      });
      const exec = await executeBrainTool(call.name, call.arguments, { workspaceId, userId, userName: auth.user.name });
      toolEvents.push({ name: call.name, ok: exec.ok, summary: exec.summary });
      await emitNeural({
        workspaceId,
        requestId,
        opKey: toolOp,
        kind: exec.ok ? 'tool.completed' : 'tool.failed',
        tone: exec.ok ? routeInfo.tone : 'error',
        region: routeInfo.region,
        status: exec.ok ? 'complete' : 'failed',
        label: exec.summary,
        detail: call.name,
      });
      send('tool', { name: call.name, ok: exec.ok, summary: exec.summary });
      messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: exec.content });
    }
    if (round === MAX_TOOL_ROUNDS - 1) {
      // One last call without tools so the model must produce a final answer.
      const finalOp = `${requestId}:reasoning:final`;
      await emitNeural({
        workspaceId,
        requestId,
        opKey: finalOp,
        kind: 'reasoning.started',
        tone: 'reasoning',
        region: 'reasoning',
        status: 'started',
        label: 'Forming the final answer',
        detail: 'Closing model step',
      });
      let lastStreaming = false;
      let last: Awaited<ReturnType<typeof streamRole>>;
      try {
        last = await streamRole(
          workspaceId,
          'brain',
          {
            messages: [...messages, { role: 'user', content: 'Now give your final answer to the user using the tool results above. Do not call more tools.' }],
            temperature: 0.3,
          },
          async (ev) => {
            if (ev.type === 'text') {
              answer += (answer && !answer.endsWith('\n') ? '\n\n' : '') + ev.delta;
              send('delta', { text: ev.delta });
              if (!lastStreaming) {
                lastStreaming = true;
                await emitNeural({
                  workspaceId,
                  requestId,
                  opKey: finalOp,
                  kind: 'reasoning.streaming',
                  tone: 'reasoning',
                  region: 'reasoning',
                  status: 'progress',
                  label: 'Writing the final answer',
                  detail: 'Answer stream started',
                });
              }
            }
          },
          { source: 'brain.chat.final' }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'The model request failed.';
        await emitNeural({ workspaceId, requestId, opKey: finalOp, kind: 'reasoning.failed', tone: 'error', region: 'reasoning', status: 'failed', label: 'Final model step failed', detail: msg.slice(0, 160) });
        throw err;
      }
      tokensIn += last.usage.inputTokens;
      tokensOut += last.usage.outputTokens;
      cost += last.costUsd;
      usedModel = last.model;
      usedProvider = last.providerLabel;
      await emitNeural({
        workspaceId,
        requestId,
        opKey: finalOp,
        kind: 'reasoning.completed',
        tone: 'reasoning',
        region: 'reasoning',
        status: 'complete',
        label: 'Reasoning complete',
        detail: `${last.model} · ${last.usage.outputTokens} output tokens`,
      });
    }
  }

  if (!answer.trim()) {
    answer = '_(The model returned no text. Try again, rephrase your question, or choose a different model in Settings → AI Connections.)_';
    send('delta', { text: answer });
  }

  // 6. Persist
  const assistantId = crypto.randomUUID();
  const finalCitations: Citation[] = built.citations;
  await d.query(
    `INSERT INTO messages (id, conversation_id, workspace_id, role, content, tool_calls, citations, tokens_in, tokens_out) VALUES ($1,$2,$3,'assistant',$4,$5::jsonb,$6::jsonb,$7,$8)`,
    [assistantId, conversationId, workspaceId, answer, toolEvents.length ? JSON.stringify(toolEvents) : null, JSON.stringify(finalCitations), tokensIn, tokensOut]
  );
  if (historyCount === 0) {
    await d.query(`UPDATE conversations SET title = $1 WHERE id = $2 AND title = 'New conversation'`, [titleFrom(message), conversationId]);
  }
  // Refresh conversation title from the first user message if it was the default.
  await d.query(
    `UPDATE conversations SET title = $1, updated_at = now() WHERE id = $2 AND title = 'New conversation' AND EXISTS (SELECT 1 FROM messages WHERE conversation_id = $2 AND role = 'user')`,
    [titleFrom(message), conversationId]
  );

  await emitNeural({
    workspaceId,
    requestId,
    kind: 'response.completed',
    tone: 'output',
    region: 'output',
    status: 'complete',
    label: 'Answer ready',
    detail: `${toolEvents.length} tool call${toolEvents.length === 1 ? '' : 's'} · ${usedModel}`,
    actorName: auth.user.name,
    entityType: 'conversation',
    entityId: conversationId,
  });
  send('usage', { input_tokens: tokensIn, output_tokens: tokensOut, cost_usd: Math.round(cost * 1e6) / 1e6 });
  send('done', {
    message_id: assistantId,
    conversation_id: conversationId,
    provider: usedProvider,
    model: usedModel,
    used_fallback: usedFallback,
    citations: finalCitations,
  });

  if (tokensIn + tokensOut > 0) {
    await record({
      workspaceId,
      actorType: 'user',
      actorId: userId,
      actorName: auth.user.name,
      action: 'brain.answered',
      entityType: 'conversation',
      entityId: conversationId,
      summary: `Business Brain answered a question (${usedModel})`,
      meta: { tokens_in: tokensIn, tokens_out: tokensOut, tool_calls: toolEvents.map((t) => t.name) },
    }).catch(() => undefined);
  }

  // 7. Background memory extraction (durable facts only; skipped when no AI is configured).
  await enqueue(workspaceId, 'memory.extract', { conversationId, userId }, { maxAttempts: 1 }).catch(() => undefined);
}
