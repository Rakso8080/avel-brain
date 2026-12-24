import { NextRequest } from 'next/server';
import { authed } from '@/server/route';
import { cleanupNeuralEvents, listNeuralAfter, neuralSnapshot, onNeuralWake } from '@/server/neural';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Live neural activity stream (Server-Sent Events).
 * Sends a snapshot first, then each new real backend signal in id order.
 * Use `?after=<last id>` to resume without gaps or duplicates.
 */
export const GET = authed(async (req: NextRequest, auth) => {
  const workspaceId = auth.workspace.id;
  const afterRaw = req.nextUrl.searchParams.get('after');
  const snapshot = await neuralSnapshot(workspaceId);
  let cursor = afterRaw !== null && /^\d+$/.test(afterRaw) ? Number(afterRaw) : snapshot.cursor;
  if (cursor > snapshot.cursor) cursor = snapshot.cursor;

  const encoder = new TextEncoder();
  let closed = false;
  let wake: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let disconnected = false;
      let wakeFn: (() => void) | null = null;
      const stop = () => {
        disconnected = true;
        wakeFn?.();
      };
      const offWake = onNeuralWake(workspaceId, () => wake?.());
      const onAbort = () => stop();
      req.signal.addEventListener('abort', onAbort);
      const send = (event: string, data: unknown) => {
        if (closed || disconnected) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const beat = () => {
        if (closed || disconnected) return;
        try {
          controller.enqueue(encoder.encode(`: beat\n\n`));
        } catch {
          closed = true;
        }
      };

      send('snapshot', snapshot);
      let lastBeat = Date.now();
      let lastCleanup = Date.now();
      try {
        while (!closed && !disconnected && !req.signal.aborted) {
          const rows = await listNeuralAfter(workspaceId, cursor);
          for (const row of rows) {
            cursor = row.id;
            send('neural', row);
          }
          if (Date.now() - lastCleanup > 10 * 60_000) {
            lastCleanup = Date.now();
            cleanupNeuralEvents().catch(() => undefined);
          }
          if (Date.now() - lastBeat > 15_000) {
            lastBeat = Date.now();
            beat();
          }
          if (rows.length >= 120) continue;
          await new Promise<void>((resolve) => {
            if (closed || disconnected) return resolve();
            const timer = setTimeout(() => {
              if (wake === wakeFn) wake = null;
              resolve();
            }, 700);
            const current = () => {
              clearTimeout(timer);
              wakeFn = null;
              resolve();
            };
            wakeFn = current;
            wake = current;
          });
          if (wake === wakeFn) wake = null;
        }
      } catch (err) {
        // Stream errors simply end this connection; the client reconnects with its cursor.
        if (!(err instanceof Error) || !/abort|cancel/i.test(err.message)) {
          console.warn('[neural stream] ended:', err instanceof Error ? err.message.slice(0, 160) : 'unknown');
        }
      } finally {
        closed = true;
        offWake();
        req.signal.removeEventListener('abort', onAbort);
        wake = null;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      closed = true;
      wake?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
});
