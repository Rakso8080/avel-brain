import { db } from './db';

export type ActorType = 'user' | 'agent' | 'system';

export interface ActivityInput {
  workspaceId: string;
  actorType?: ActorType;
  actorId?: string | null;
  actorName?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  summary: string;
  meta?: Record<string, unknown> | null;
}

export async function logActivity(a: ActivityInput): Promise<void> {
  const d = await db();
  await d.query(
    `INSERT INTO activity_log (workspace_id, actor_type, actor_id, actor_name, action, entity_type, entity_id, summary, meta)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
    [
      a.workspaceId,
      a.actorType ?? 'user',
      a.actorId ?? null,
      a.actorName ?? null,
      a.action,
      a.entityType ?? null,
      a.entityId ?? null,
      a.summary,
      a.meta ? JSON.stringify(a.meta) : null,
    ]
  );
}

export interface BrainEventInput {
  workspaceId: string;
  type: string;
  title: string;
  detail?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  nodeKey?: string | null;
  weight?: number;
}

/** Records an event that the Dreaming Brain visualisation and activity timeline consume. */
export async function addBrainEvent(e: BrainEventInput): Promise<void> {
  const d = await db();
  await d.query(
    `INSERT INTO brain_events (workspace_id, type, title, detail, entity_type, entity_id, node_key, weight)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      e.workspaceId,
      e.type,
      e.title,
      e.detail ?? null,
      e.entityType ?? null,
      e.entityId ?? null,
      e.nodeKey ?? null,
      e.weight ?? 1,
    ]
  );
}

export async function record(a: ActivityInput & { brain?: Omit<BrainEventInput, 'workspaceId' | 'type' | 'title'> & { type: string; title: string } | null }): Promise<void> {
  const { brain, ...activity } = a;
  await logActivity(activity);
  if (brain) {
    await addBrainEvent({ workspaceId: a.workspaceId, ...brain });
  }
}
