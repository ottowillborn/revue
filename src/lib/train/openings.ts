import type { Side } from '../types';
import { SESSION_SIZE, dueItems } from './schedule';
import type { TrainItem } from './types';

/** Matches a row of the dashboard's opening table (see openingTable in ../stats). */
export const openingKey = (color: Side, family: string) => `${color}|${family}`;

/** Due drills first, then the soonest due. */
export function drillOrder(items: readonly TrainItem[], now: number): TrainItem[] {
  const drills = items.filter((i) => i.kind === 'opening');
  const due = dueItems(drills, now);
  return [...due, ...drills.filter((i) => !due.includes(i)).sort((a, b) => a.srs.due - b.srs.due)];
}

/** Drill ids per opening and colour, one session's worth each: due ones first, then the soonest due. */
export function drillsByOpening(items: readonly TrainItem[], now: number): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const i of drillOrder(items, now)) {
    const key = openingKey(i.side, i.meta.family ?? i.meta.eco ?? 'Unknown');
    const ids = out.get(key) ?? [];
    if (ids.length < SESSION_SIZE) out.set(key, [...ids, i.id]);
  }
  return out;
}
