/**
 * Which of the player's games are new: played since ReVue first listed them in
 * this browser, and not opened yet.
 */
export interface Seen {
  /** Games that ended before this (seconds) are never new. */
  since: number;
  opened: string[];
}
const KEEP = 100;
const key = (player: string) => `revue:opened:${player}`;

export const isNewGame = (seen: Seen | null, game: { id: string; endTime: number }) =>
  !!seen && game.endTime > seen.since && !seen.opened.includes(game.id);

export const markOpened = (seen: Seen, id: string): Seen =>
  seen.opened.includes(id) ? seen : { ...seen, opened: [id, ...seen.opened].slice(0, KEEP) };

/** The player's record; started now if there is none, so games already there aren't all marked new. */
export function loadSeen(player: string, now: number): Seen {
  try {
    const v = JSON.parse(localStorage.getItem(key(player)) ?? 'null') as Partial<Seen> | null;
    if (typeof v?.since === 'number' && Array.isArray(v.opened)) return { since: v.since, opened: v.opened };
  } catch {
    // Unreadable: start over.
  }
  const seen = { since: Math.floor(now / 1000), opened: [] };
  saveSeen(player, seen);
  return seen;
}
export function saveSeen(player: string, seen: Seen) {
  try {
    localStorage.setItem(key(player), JSON.stringify(seen));
  } catch {
    // Storage blocked: dots reset on reload.
  }
}
