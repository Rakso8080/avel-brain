import type { NeuralEvent, NeuralOp, RegionKey } from '@/lib/neural';

export function opsForRegion(ops: NeuralOp[], key: RegionKey): NeuralOp[] {
  return ops.filter((o) => o.region === key);
}

export function regionSummary(
  key: RegionKey,
  ops: NeuralOp[]
): { state: 'active' | 'waiting' | 'standby'; label: string; ops: NeuralOp[] } {
  const list = opsForRegion(ops, key);
  if (list.some((o) => o.status === 'waiting')) return { state: 'waiting', label: 'Waiting for approval', ops: list };
  if (list.length) return { state: 'active', label: list.length === 1 ? 'Working' : `${list.length} tasks running`, ops: list };
  return { state: 'standby', label: 'Standby', ops: [] };
}

export function eventsForRegion(recent: NeuralEvent[], key: RegionKey, limit = 8): NeuralEvent[] {
  return recent.filter((e) => e.region === key).slice(0, limit);
}

/** Agent names seen in this region's live work and recent events. */
export function agentNamesForRegion(key: RegionKey, ops: NeuralOp[], recent: NeuralEvent[]): string[] {
  const names = new Set<string>();
  for (const op of opsForRegion(ops, key)) if (op.agentName) names.add(op.agentName);
  for (const e of recent) {
    if (e.region === key && e.kind.startsWith('agent.') && e.actor_name) names.add(e.actor_name);
    if (e.region === key && e.kind.startsWith('workflow.') && e.actor_name) names.add(e.actor_name);
  }
  return [...names];
}
