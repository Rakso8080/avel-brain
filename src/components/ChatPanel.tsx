'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUp,
  BookOpen,
  BrainCircuit,
  Check,
  ExternalLink,
  FileText,
  FolderKanban,
  Lightbulb,
  MessageSquare,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { api, ApiClientError, errorMessage, relativeTime } from '@/lib/client';
import type { Citation } from '@/lib/types';
import { AvelMark } from '@/components/Brand';
import { emitAnswerSpark } from '@/components/neural/answerSpark';
import { Button, InfoNote, Markdown, Spinner } from '@/components/ui';

interface UiTool {
  name: string;
  ok: boolean;
  summary?: string;
}

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  tools?: UiTool[];
  pending?: boolean;
  error?: string;
  dbId?: string;
  feedback?: 'up' | 'down';
  feedback_note?: string;
}

interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
  message_count: number;
}

interface MetaInfo {
  conversation_id: string;
  retrieval_mode?: string;
  semantic?: boolean;
  provider?: { label: string; model: string };
  fallback?: { label: string; model: string } | null;
}

const SUGGESTIONS = [
  'What should I work on today?',
  'Which of my ideas has the strongest potential?',
  'Find weaknesses in my current strategy.',
  'Compare my active projects.',
  'What did we decide about this project?',
  'Research this market for me.',
];

function toolLabel(name: string): string {
  const map: Record<string, string> = {
    search_knowledge: 'Searching knowledge',
    get_workspace_overview: 'Reading workspace overview',
    list_ideas: 'Reading ideas',
    get_idea: 'Reading an idea',
    list_projects: 'Reading projects',
    list_tasks: 'Reading tasks',
    web_research: 'Researching the web',
    create_idea: 'Creating an idea',
    update_idea: 'Updating an idea',
    create_memory: 'Saving a memory',
    create_task: 'Creating a task',
    create_project: 'Creating a project',
  };
  return map[name] || name.replace(/_/g, ' ');
}

function citationIcon(type: Citation['type']) {
  switch (type) {
    case 'memory':
      return <BrainCircuit size={12} />;
    case 'document':
      return <FileText size={12} />;
    case 'idea':
      return <Lightbulb size={12} />;
    case 'project':
      return <FolderKanban size={12} />;
    default:
      return <BookOpen size={12} />;
  }
}

function citationHref(c: Citation): string {
  switch (c.type) {
    case 'memory':
      return `/brain?tab=memories&id=${c.id}`;
    case 'document':
      return `/knowledge?doc=${c.doc_id ?? c.id}`;
    case 'idea':
      return `/ideas/${c.id}`;
    case 'project':
      return `/projects/${c.id}`;
    default:
      return '/discover';
  }
}

/** Parse one SSE text chunk into events. */
function parseSseBlock(block: string): { event: string; data: any } | null {
  let event = 'message';
  const dataLines: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
  }
  if (!dataLines.length) return null;
  try {
    return { event, data: JSON.parse(dataLines.join('\n')) };
  } catch {
    return null;
  }
}

export function ChatPanel({
  className,
  compact = false,
  showHeader = true,
  onClose,
  initialConversationId,
  initialPrompt,
}: {
  className?: string;
  compact?: boolean;
  showHeader?: boolean;
  onClose?: () => void;
  initialConversationId?: string | null;
  initialPrompt?: string | null;
}) {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId ?? null);
  const [meta, setMeta] = useState<MetaInfo | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [loadingConv, setLoadingConv] = useState(false);
  const [fatal, setFatal] = useState<ApiClientError | null>(null);
  const [historyOpen, setHistoryOpen] = useState(!compact);
  const abortRef = useRef<AbortController | null>(null);

  // On phones the history is a slide-over sheet, so keep it closed at first.
  useEffect(() => {
    if (window.innerWidth < 1024) setHistoryOpen(false);
  }, []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const loadedInitial = useRef(false);

  const refreshConversations = useCallback(async () => {
    try {
      const res = await api<{ conversations: ConversationSummary[] }>('/api/conversations');
      setConversations(res.conversations || []);
    } catch {
      /* non-critical */
    }
  }, []);

  useEffect(() => {
    refreshConversations();
  }, [refreshConversations]);

  const loadConversation = useCallback(async (id: string) => {
    if (!id) return;
    setLoadingConv(true);
    setFatal(null);
    try {
      const res = await api<{ conversation: { id: string; title: string }; messages: any[] }>(`/api/conversations/${id}`);
      setConversationId(id);
      setMeta(null);
      setMessages(
        (res.messages || [])
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content || '',
            citations: Array.isArray(m.citations) ? m.citations : undefined,
            tools: Array.isArray(m.tool_calls) ? m.tool_calls : undefined,
            dbId: m.role === 'assistant' ? m.id : undefined,
            feedback: m.feedback === 'up' || m.feedback === 'down' ? m.feedback : undefined,
            feedback_note: m.feedback_note || undefined,
          }))
      );
      if (compact || window.innerWidth < 1024) setHistoryOpen(false);
    } catch (err) {
      setFatal(err instanceof ApiClientError ? err : new ApiClientError(0, errorMessage(err)));
    } finally {
      setLoadingConv(false);
    }
  }, [compact]);

  useEffect(() => {
    if (!loadedInitial.current && initialConversationId) {
      loadedInitial.current = true;
      void loadConversation(initialConversationId);
    }
  }, [initialConversationId, loadConversation]);

  // Scroll to bottom on updates
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, status]);

  const newChat = useCallback(() => {
    if (busy) abortRef.current?.abort();
    setConversationId(null);
    setMessages([]);
    setMeta(null);
    setFatal(null);
    setStatus(null);
    if (compact || window.innerWidth < 1024) setHistoryOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  }, [busy, compact]);

  const deleteConversation = useCallback(
    async (id: string) => {
      try {
        await api(`/api/conversations/${id}`, { method: 'DELETE' });
        setConversations((prev) => prev.filter((c) => c.id !== id));
        if (id === conversationId) {
          setConversationId(null);
          setMessages([]);
          setMeta(null);
        }
      } catch {
        /* ignore */
      }
    },
    [conversationId]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [fbBusy, setFbBusy] = useState<string | null>(null);
  const giveFeedback = useCallback(async (m: UiMessage, value: 'up' | 'down' | null, note?: string) => {
    if (!m.dbId) return;
    setFbBusy(m.id);
    try {
      await api('/api/chat/feedback', { body: { message_id: m.dbId, feedback: value, note } });
      setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, feedback: value ?? x.feedback, feedback_note: note || x.feedback_note } : x)));
    } catch {
      /* feedback is optional and must not interrupt the chat */
    } finally {
      setFbBusy(null);
    }
  }, []);

  const send = useCallback(
    async (raw?: string) => {
      const text = (raw ?? input).trim();
      if (!text || busy) return;
      setFatal(null);
      setInput('');
      const userId = `u-${Date.now()}`;
      const assistantId = `a-${Date.now() + 1}`;
      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', content: text },
        { id: assistantId, role: 'assistant', content: '', pending: true, tools: [] },
      ]);
      setBusy(true);
      setStatus('Thinking…');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      let convId = conversationId;
      let acc = '';
      let cites: Citation[] = [];
      const tools: UiTool[] = [];
      let sseError: string | null = null;

      const patchAssistant = (patch: Partial<UiMessage>) => {
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, ...patch } : m)));
      };

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ conversation_id: convId, message: text }),
          signal: ctrl.signal,
        });
        const ctype = res.headers.get('content-type') || '';
        if (!res.ok || !ctype.includes('text/event-stream')) {
          let data: any = null;
          try {
            data = await res.json();
          } catch {
            data = null;
          }
          // Restore input so the user does not lose the message.
          setInput(text);
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
          setFatal(new ApiClientError(res.status, data?.error || `The request failed (HTTP ${res.status}).`, data?.code));
          return;
        }
        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finished = false;
        while (!finished) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let idx: number;
          while ((idx = buffer.indexOf('\n\n')) !== -1) {
            const block = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            const ev = parseSseBlock(block);
            if (!ev) continue;
            const d = ev.data || {};
            if (ev.event === 'meta') {
              convId = d.conversation_id || convId;
              setConversationId(convId);
              setMeta({
                conversation_id: d.conversation_id,
                retrieval_mode: d.retrieval_mode,
                semantic: d.semantic,
                provider: d.provider,
                fallback: d.fallback ?? null,
              });
              cites = Array.isArray(d.citations) ? d.citations : [];
              patchAssistant({ citations: cites });
            } else if (ev.event === 'delta') {
              acc += d.text || '';
              setStatus(null);
              patchAssistant({ content: acc });
            } else if (ev.event === 'tool_start') {
              setStatus(`${toolLabel(String(d.name || 'tool'))}…`);
            } else if (ev.event === 'tool') {
              tools.push({ name: d.name, ok: !!d.ok, summary: d.summary });
              patchAssistant({ tools: [...tools] });
              setStatus('Thinking…');
            } else if (ev.event === 'done') {
              if (Array.isArray(d.citations)) {
                cites = d.citations;
                patchAssistant({ citations: cites });
              }
              if (d.message_id) patchAssistant({ dbId: String(d.message_id) });
              finished = true;
            } else if (ev.event === 'error') {
              sseError = d.error || 'The AI request failed.';
              finished = true;
            }
          }
        }
        if (sseError) throw new Error(sseError);
        patchAssistant({ pending: false, content: acc, citations: cites, tools: [...tools] });
        emitAnswerSpark({ sources: cites.length, tools: tools.length, ok: true });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          patchAssistant({ pending: false, content: acc ? acc + '\n\n_(Stopped.)_' : '_Stopped before an answer was produced._', tools: [...tools] });
        } else {
          const msg = errorMessage(err);
          patchAssistant({ pending: false, error: msg, content: acc, tools: [...tools] });
          emitAnswerSpark({ sources: cites.length, tools: tools.length, ok: false });
        }
      } finally {
        abortRef.current = null;
        setBusy(false);
        setStatus(null);
        refreshConversations();
      }
    },
    [busy, conversationId, input, refreshConversations]
  );

  // Accept an external prompt (e.g. from the Command Center quick bar)
  const sentInitialPrompt = useRef(false);
  useEffect(() => {
    if (initialPrompt && !sentInitialPrompt.current) {
      sentInitialPrompt.current = true;
      void send(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  function autoGrow(el: HTMLTextAreaElement) {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const retrievalNote = meta?.retrieval_mode === 'keyword' || (meta && meta.semantic === false);

  const historyList = (
    <>
          <div className="flex items-center justify-between px-3 py-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mist-400">Conversations</span>
            <div className="flex items-center gap-1">
              <button onClick={newChat} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-mist-300 transition hover:bg-white/8 hover:text-mist-50 lg:h-8 lg:w-8" aria-label="New conversation" title="New conversation">
                <Plus size={16} />
              </button>
              <button onClick={() => setHistoryOpen(false)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-mist-300 transition hover:bg-white/8 hover:text-mist-50 lg:hidden" aria-label="Close conversations">
                <X size={17} />
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
            {conversations.length === 0 ? (
              <p className="px-2 py-4 text-xs leading-relaxed text-mist-500">Your conversations with the Business Brain will appear here.</p>
            ) : null}
            {conversations.map((c) => (
              <div
                key={c.id}
                className={clsx(
                  'group flex items-center gap-1 rounded-xl px-2.5 py-2 text-left transition',
                  c.id === conversationId ? 'bg-azure-500/12 text-mist-50' : 'text-mist-300 hover:bg-white/[0.05] hover:text-mist-100'
                )}
              >
                <button onClick={() => loadConversation(c.id)} className="min-h-[44px] min-w-0 flex-1 py-1 text-left lg:min-h-0 lg:py-0">
                  <span className="block truncate text-[13px] font-medium">{c.title}</span>
                  <span className="mt-0.5 block text-[11px] text-mist-500" suppressHydrationWarning>
                    {relativeTime(c.updated_at)} · {c.message_count} message{c.message_count === 1 ? '' : 's'}
                  </span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteConversation(c.id);
                  }}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md text-mist-500 transition hover:bg-white/10 hover:text-rose-300 lg:h-auto lg:w-auto lg:p-1 lg:opacity-0 lg:group-hover:opacity-100"
                  aria-label="Delete conversation"
                  title="Delete conversation"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
    </>
  );

  return (
    <div className={clsx('flex min-h-0 flex-1 overflow-hidden', className)}>
      {/* Conversation history: a side panel on desktop, a slide-over sheet on phones */}
      {historyOpen ? (
        <aside className="hidden w-[240px] shrink-0 flex-col border-r border-white/[0.06] bg-black/20 lg:flex">
          {historyList}
        </aside>
      ) : null}
      {historyOpen && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-[170] lg:hidden" role="dialog" aria-modal="true" aria-label="Conversations">
              <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={() => setHistoryOpen(false)} aria-hidden />
              <aside
                className="absolute inset-y-0 left-0 flex w-[280px] max-w-[84vw] flex-col border-r border-white/[0.06] bg-[#070c15] shadow-[20px_0_60px_-20px_rgba(0,0,0,0.9)]"
                style={{ paddingTop: 'env(safe-area-inset-top)' }}
              >
                {historyList}
              </aside>
            </div>,
            document.body
          )
        : null}

      {/* Chat column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {showHeader ? (
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-mist-400 transition hover:bg-white/8 hover:text-mist-100 lg:h-8 lg:w-8"
                aria-label={historyOpen ? 'Hide conversations' : 'Show conversations'}
                title={historyOpen ? 'Hide conversations' : 'Show conversations'}
              >
                <MessageSquare size={17} />
              </button>
              <AvelMark size={26} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-mist-50">Business Brain</p>
                <p className="truncate text-[11px] text-mist-400">
                  {meta?.provider ? `${meta.provider.label} · ${meta.provider.model}` : 'Context-aware answers from your workspace'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" icon={Plus} onClick={newChat} title="Start a new conversation">
                <span className="hidden sm:inline">New chat</span>
              </Button>
              {onClose ? (
                <button onClick={onClose} className="rounded-lg p-1.5 text-mist-400 transition hover:bg-white/8 hover:text-mist-100" aria-label="Close assistant panel">
                  <X size={16} />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {loadingConv ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-mist-400">
              <Spinner /> Loading conversation…
            </div>
          ) : messages.length === 0 ? (
            <div className={clsx('mx-auto flex h-full max-w-2xl flex-col justify-center', compact ? 'py-4' : 'py-8')}>
              <div className="relative mx-auto mb-5">
                <div className="absolute inset-0 rounded-full bg-azure-500/30 blur-2xl" />
                <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05]">
                  <AvelMark size={42} className="border-0" />
                </div>
              </div>
              <h2 className="text-center font-display text-[22px] font-semibold tracking-tight text-mist-50">Ask your Business Brain</h2>
              <p className="mx-auto mt-2 max-w-lg text-center text-[13px] leading-relaxed text-mist-300">
                It knows your workspace: ideas, projects, tasks, documents, decisions and memories. Every answer is grounded in your data and cites its sources.
              </p>
              {fatal?.code === 'ai_not_configured' ? (
                <div className="mt-6">
                  <InfoNote tone="amber">
                    No AI provider is connected yet. The Business Brain needs at least one provider and model route to answer questions.{' '}
                    <Link href="/settings/ai" className="font-medium underline">
                      Connect an AI provider
                    </Link>
                    .
                  </InfoNote>
                </div>
              ) : (
                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => void send(s)}
                      disabled={busy}
                      className="glass glass-hover sheen rounded-xl px-3.5 py-3 text-left text-[13px] leading-snug text-mist-200 disabled:opacity-50"
                    >
                      <Sparkles size={13} className="mb-1.5 text-azure-300" />
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-6">
              {messages.map((m) =>
                m.role === 'user' ? (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[88%] rounded-2xl rounded-br-md border border-azure-400/20 bg-azure-500/[0.12] px-4 py-2.5 text-[14px] leading-relaxed text-mist-50 whitespace-pre-wrap break-words">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={m.id} className="flex gap-3">
                    <AvelMark size={28} className="mt-0.5" />
                    <div className="min-w-0 flex-1">
                      {m.pending && !m.content ? (
                        <div className="flex items-center gap-2.5 py-1 text-[13px] text-mist-300">
                          <span className="flex gap-1">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-azure-300" />
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-azure-300 [animation-delay:150ms]" />
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-azure-300 [animation-delay:300ms]" />
                          </span>
                          {status || 'Thinking…'}
                        </div>
                      ) : null}
                      {m.content ? <Markdown>{m.content}</Markdown> : null}
                      {m.pending && m.content ? (
                        <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-mist-400">
                          <Spinner size={11} /> {status || 'Writing…'}
                        </span>
                      ) : null}
                      {m.error ? (
                        <div className="mt-2">
                          <InfoNote tone="amber" icon={RotateCcw}>
                            {m.error} You can try again or switch models in{' '}
                            <Link href="/settings/ai" className="underline">
                              AI Connections
                            </Link>
                            .
                          </InfoNote>
                        </div>
                      ) : null}
                      {m.tools && m.tools.length > 0 ? (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {m.tools.map((t, i) => (
                            <span key={i} className="chip" title={t.summary}>
                              <Wrench size={11} className="text-mist-400" />
                              {toolLabel(t.name)}
                              {t.ok ? <Check size={11} className="text-emerald-300" /> : <X size={11} className="text-rose-300" />}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {!m.pending && m.citations && m.citations.length > 0 ? (
                        <div className="answer-spark mt-3 flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-[11px] font-medium uppercase tracking-[0.1em] text-mist-500">Sources</span>
                          {m.citations.map((c) => (
                            <Link
                              key={`${c.type}-${c.id}-${c.ref ?? ''}`}
                              href={citationHref(c)}
                              title={c.snippet || c.title}
                              className="chip transition hover:border-azure-400/40 hover:bg-azure-500/10 hover:text-azure-100"
                            >
                              {citationIcon(c.type)}
                              <span className="max-w-[220px] truncate">
                                {c.ref ? `${c.ref} ` : ''}
                                {c.title}
                              </span>
                            </Link>
                          ))}
                        </div>
                      ) : null}
                      {m.role === 'assistant' && !m.pending && m.dbId ? (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.05] pt-2">
                          <span className="mr-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-mist-500">Helpful?</span>
                          <button
                            type="button"
                            onClick={() => void giveFeedback(m, 'up')}
                            disabled={fbBusy === m.id}
                            aria-label="Helpful answer"
                            title="Helpful"
                            className={clsx('rounded-md border px-1.5 py-1 transition', m.feedback === 'up' ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' : 'border-white/10 text-mist-400 hover:text-mist-100')}
                          >
                            <ThumbsUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNoteFor(noteFor === m.id ? null : m.id);
                              setNoteText(m.feedback_note || '');
                              void giveFeedback(m, 'down');
                            }}
                            disabled={fbBusy === m.id}
                            aria-label="Not helpful answer"
                            title="Not helpful"
                            className={clsx('rounded-md border px-1.5 py-1 transition', m.feedback === 'down' ? 'border-rose-400/40 bg-rose-500/15 text-rose-200' : 'border-white/10 text-mist-400 hover:text-mist-100')}
                          >
                            <ThumbsDown size={12} />
                          </button>
                          {m.feedback_note ? <span className="text-[11px] text-mist-500">Saved — the Brain remembers this note.</span> : null}
                          {noteFor === m.id ? (
                            <div className="mt-1 flex w-full flex-wrap items-center gap-1.5">
                              <input
                                value={noteText}
                                onChange={(e) => setNoteText(e.target.value)}
                                maxLength={600}
                                placeholder="What should the Brain do better next time?"
                                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[12px] text-mist-100 outline-none focus:border-azure-400/50"
                              />
                              <button
                                type="button"
                                disabled={!noteText.trim() || fbBusy === m.id}
                                onClick={async () => {
                                  await giveFeedback(m, 'down', noteText.trim());
                                  setNoteFor(null);
                                }}
                                className="btn btn-secondary btn-sm"
                              >
                                Save note
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>

        {/* Composer: stays above the phone keyboard and the home bar */}
        <div className="safe-bottom border-t border-white/[0.06] bg-black/20 px-4 pt-3 sm:px-6">
          <div className="mx-auto max-w-3xl">
            {fatal ? (
              <div className="mb-3">
                <InfoNote tone={fatal.code === 'spending_limit' ? 'amber' : 'red'}>
                  {fatal.message}{' '}
                  {fatal.code === 'ai_not_configured' || fatal.code === 'spending_limit' ? (
                    <Link href="/settings/ai" className="font-medium underline">
                      Open AI Connections
                    </Link>
                  ) : null}
                </InfoNote>
              </div>
            ) : null}
            <div className="relative rounded-2xl border border-white/10 bg-ink-900/70 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] transition focus-within:border-azure-400/50 focus-within:shadow-[0_0_0_3px_rgba(59,139,255,0.14)]">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  autoGrow(e.target);
                }}
                onKeyDown={onKeyDown}
                rows={1}
                maxLength={12000}
                placeholder="Ask anything about your business…"
                className="block max-h-[180px] w-full resize-none bg-transparent px-4 pb-2 pt-3.5 text-[14px] leading-relaxed text-mist-50 placeholder:text-mist-500 focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
                <div className="flex min-w-0 items-center gap-2 text-[11px] text-mist-500">
                  {lastAssistant && meta ? (
                    <span className="truncate">
                      {retrievalNote ? 'Keyword retrieval' : meta.retrieval_mode === 'hybrid' || meta.semantic ? 'Semantic + keyword retrieval' : 'Workspace retrieval'}
                    </span>
                  ) : (
                    <span className="hidden sm:inline">Enter to send · Shift+Enter for a new line</span>
                  )}
                </div>
                {busy ? (
                  <Button variant="secondary" size="sm" icon={Square} onClick={stop}>
                    Stop
                  </Button>
                ) : (
                  <button
                    onClick={() => void send()}
                    disabled={!input.trim()}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-b from-azure-400 to-azure-600 text-white shadow-[0_8px_20px_-8px_rgba(59,139,255,0.8)] transition hover:brightness-110 disabled:opacity-35 disabled:shadow-none"
                    aria-label="Send message"
                    title="Send message"
                  >
                    <ArrowUp size={16} />
                  </button>
                )}
              </div>
            </div>
            <p className="mt-2 text-center text-[10.5px] leading-relaxed text-mist-500">
              The Brain only learns from what you add to this workspace. It does not train or modify the underlying AI model.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
