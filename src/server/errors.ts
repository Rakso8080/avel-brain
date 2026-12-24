import { query } from './db';

export interface AppErrorInput {
  workspaceId?: string | null;
  userId?: string | null;
  source: 'client' | 'server' | 'scene' | 'worker';
  message: string;
  stack?: string | null;
  url?: string | null;
  meta?: Record<string, unknown> | null;
}

/** Store one application error so admins can see live failures in one place. Never throws. */
export async function recordAppError(input: AppErrorInput): Promise<void> {
  try {
    const message = (input.message || 'Unknown error').slice(0, 2000);
    const stack = input.stack ? input.stack.slice(0, 8000) : null;
    const url = input.url ? input.url.slice(0, 1000) : null;
    const meta = JSON.stringify(input.meta ?? {}).slice(0, 4000);
    await query(
      `INSERT INTO app_errors (workspace_id, user_id, source, message, stack, url, meta) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
      [input.workspaceId ?? null, input.userId ?? null, input.source, message, stack, url, meta]
    );
  } catch (err) {
    console.error('[errors] could not store error:', err instanceof Error ? err.message.slice(0, 200) : err);
  }
}
