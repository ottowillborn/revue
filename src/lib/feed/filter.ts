import type { FeedPuzzle } from './feed';

const KINDS = {
  forks: { title: 'Forks', has: (m: string) => m === 'fork' },
  pins: { title: 'Pins and skewers', has: (m: string) => ['pin', 'skewer', 'xRayAttack'].includes(m) },
  discovered: { title: 'Discovered attacks', has: (m: string) => ['discoveredAttack', 'discoveredCheck', 'doubleCheck'].includes(m) },
  mates: { title: 'Checkmates', has: (m: string) => /^mateIn|Mate$/.test(m) },
  attack: { title: 'King attacks', has: (m: string) => ['kingsideAttack', 'queensideAttack', 'exposedKing', 'attackingF2F7'].includes(m) },
  sacrifices: { title: 'Sacrifices and decoys', has: (m: string) => ['sacrifice', 'attraction', 'deflection', 'clearance', 'interference'].includes(m) },
  loose: { title: 'Loose pieces', has: (m: string) => ['hangingPiece', 'trappedPiece', 'capturingDefender'].includes(m) },
  defence: { title: 'Defence', has: (m: string) => m === 'defensiveMove' },
  pawns: { title: 'Advanced pawns', has: (m: string) => m === 'advancedPawn' },
  endgames: { title: 'Endgames', has: (m: string) => m.endsWith('Endgame') },
};
export type FeedKind = keyof typeof KINDS;
export const FEED_KINDS = Object.keys(KINDS) as FeedKind[];

/** What the feed shows. mixed: Lichess puzzles and own mistakes. own, lichess: only those. Else Lichess puzzles of one kind. */
export type Show = 'mixed' | 'own' | 'lichess' | FeedKind;
export const SOURCES: readonly Show[] = ['mixed', 'own', 'lichess'];

export type Level = 'easier' | 'auto' | 'harder';
export const LEVELS: readonly Level[] = ['easier', 'auto', 'harder'];
/** Rating points added to what the player's answers call for. */
export const SHIFT: Record<Level, number> = { easier: -250, auto: 0, harder: 250 };

export interface FeedFilter {
  show: Show;
  level: Level;
}
export const NO_FILTER: FeedFilter = { show: 'mixed', level: 'auto' };

const isKind = (s: Show): s is FeedKind => s in KINDS;

export function showText(show: Show): string {
  if (isKind(show)) return KINDS[show].title;
  return show === 'own' ? 'My mistakes' : show === 'lichess' ? 'Lichess only' : 'Mixed';
}

/** The level says nothing about own mistakes, which have no rating. */
export const levelText = ({ show, level }: FeedFilter) => (level === 'auto' || show === 'own' ? '' : level);

export const fits = (p: Pick<FeedPuzzle, 'motif'>, show: Show) => !isKind(show) || KINDS[show].has(p.motif);

const KEY = 'revue:feed-filter';

export function loadFilter(): FeedFilter {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<FeedFilter> | null;
    return {
      show: [...SOURCES, ...FEED_KINDS].find((s) => s === v?.show) ?? NO_FILTER.show,
      level: LEVELS.find((l) => l === v?.level) ?? NO_FILTER.level,
    };
  } catch {
    return NO_FILTER;
  }
}

export function saveFilter(f: FeedFilter) {
  try {
    localStorage.setItem(KEY, JSON.stringify(f));
  } catch {
    // Storage blocked: it lasts for this visit.
  }
}
