import { Chess } from 'chess.js';
import type { TrainItem } from '../train/types';
import type { Side } from '../types';

/** One named line to learn. */
export interface BookLine {
  /** Variation, without the opening's name; empty for the opening's own moves. */
  name: string;
  /** SAN moves from the start position. */
  moves: string[];
  /** How many of the counted games reached it. */
  games: number;
  /** The side that ends up clearly worse, if any. */
  weak: Side | null;
}
export interface BookOpening {
  name: string;
  /** Moves that define it, e.g. "e4 c5". */
  root: string;
  /** The side whose move makes the opening: White for the Italian, Black for the Sicilian. */
  side: Side;
  /** Most played first. */
  lines: BookLine[];
}

interface LinesData {
  families: { name: string; root: string; lines: [name: string, moves: string, games: number, weak: string][] }[];
}

/** Lines offered per opening and side. */
export const LINES_PER_OPENING = 12;
/** A line must have at least this many moves for the learner to play. */
const MIN_OWN_MOVES = 2;

export function parseLines(data: LinesData): BookOpening[] {
  return data.families.map((f) => ({
    name: f.name,
    root: f.root,
    side: f.root.split(' ').length % 2 ? 'w' : 'b',
    lines: f.lines.map(([name, moves, games, weak]) => ({
      name,
      moves: moves.split(' '),
      games,
      weak: weak === 'w' || weak === 'b' ? weak : null,
    })),
  }));
}

let loaded: Promise<BookOpening[]> | null = null;
/** The committed lines, loaded lazily as their own chunk. A failed load can be retried. */
export function loadLines(): Promise<BookOpening[]> {
  loaded ??= import('../../data/lines.json')
    .then((m) => parseLines((m.default ?? m) as unknown as LinesData))
    .catch((e: unknown) => {
      loaded = null;
      throw e;
    });
  return loaded;
}

export interface LineStep {
  san: string;
  uci: string;
  before: string;
  after: string;
}
export function lineSteps(line: BookLine): LineStep[] {
  const chess = new Chess();
  return line.moves.map((san) => {
    const m = chess.move(san);
    return { san: m.san, uci: m.from + m.to + (m.promotion ?? ''), before: m.before, after: m.after };
  });
}

/** Whether `san`, played after the first `ply` moves of `line`, follows another good line of the opening. */
export function isOtherLine(opening: BookOpening, side: Side, line: BookLine, ply: number, san: string): boolean {
  const played = [...line.moves.slice(0, ply), san];
  return opening.lines.some((l) => l.weak !== side && played.every((m, i) => l.moves[i] === m));
}

export const lineId = (side: Side, line: BookLine) => `${side}|${line.moves.join(' ')}`;

/** The lines worth learning as `side`: long enough, one per variation, and not ones that leave it worse. */
export function linesFor(opening: BookOpening, side: Side): BookLine[] {
  const seen = new Set<string>();
  return opening.lines
    .filter((l) => {
      const own = side === 'w' ? Math.ceil(l.moves.length / 2) : Math.floor(l.moves.length / 2);
      if (l.weak === side || own < MIN_OWN_MOVES || seen.has(l.name)) return false;
      seen.add(l.name);
      return true;
    })
    .slice(0, LINES_PER_OPENING);
}

// ---------------------------------------------------------------------------
// Chess.com and the book spell openings differently.

const FILLER = new Set(['opening', 'game', 'defense', 'defence', 'the']);
const keys = new Map<string, string>();
/** "Petrov's Defense", "Petrovs Defense" and "Petrov Defense" all become "petrov". */
function key(name: string): string {
  let k = keys.get(name);
  if (k === undefined) keys.set(name, (k = makeKey(name)));
  return k;
}
function makeKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’.]/g, '')
    .toLowerCase()
    .split(/[\s-]+/)
    .filter((w) => !FILLER.has(w))
    .map((w) => w.replace(/s$/, ''))
    .join(' ');
}
/** Chess.com names (as keys) for openings the book files under another name. */
const ALIASES: Record<string, string> = {
  'giuoco piano': 'Italian Game',
  petroff: "Petrov's Defense",
  'nimzowitsch larsen attack': 'Nimzo-Larsen Attack',
  'king fianchetto': 'Hungarian Opening',
  'van t kruij': "Van't Kruijs Opening",
};

export function findOpening(openings: readonly BookOpening[], name: string | null | undefined): BookOpening | undefined {
  if (!name) return undefined;
  const k = key(name);
  if (!k) return undefined;
  const exact = openings.find((o) => key(o.name) === k);
  return exact ?? openings.find((o) => o.name === ALIASES[k]);
}

/** Well-known openings, offered before searching. */
const POPULAR = [
  'Italian Game',
  'Ruy Lopez',
  'Sicilian Defense',
  'French Defense',
  'Caro-Kann Defense',
  "Queen's Gambit",
  'London System',
  "King's Indian Defense",
  'Scandinavian Defense',
  'English Opening',
];
export const popularOpenings = (openings: readonly BookOpening[]) =>
  POPULAR.map((n) => openings.find((o) => o.name === n)).filter((o): o is BookOpening => !!o);

/** An opening found by name, or by one of its variations ("Najdorf"), with the side that variation is for. */
export interface Found {
  opening: BookOpening;
  side?: Side;
  variation?: string;
}

export function searchOpenings(openings: readonly BookOpening[], query: string): Found[] {
  const q = makeKey(query) || query.trim().toLowerCase();
  if (!q) return [];
  const hit = (name: string) => key(name).includes(q) || name.toLowerCase().includes(q);
  const out: Found[] = openings.filter((o) => hit(o.name) || ALIASES[q] === o.name).map((opening) => ({ opening }));
  const seen = new Set(out.map((f) => f.opening));
  // The same line is filed under several openings: the most specific one has it.
  const lines = new Set<string>();
  for (const opening of [...openings].sort((a, b) => b.root.length - a.root.length)) {
    if (seen.has(opening)) continue;
    for (const side of opening.side === 'w' ? (['w', 'b'] as const) : (['b', 'w'] as const)) {
      const line = linesFor(opening, side).find((l) => hit(l.name) && !lines.has(l.moves.join(' ')));
      if (!line) continue;
      out.push({ opening, side, variation: line.name });
      for (const l of opening.lines) lines.add(l.moves.join(' '));
      break;
    }
  }
  return out;
}

/** The player's opening drills (positions they got wrong) that belong to `opening`. */
export function slipsIn(items: readonly TrainItem[], openings: readonly BookOpening[], opening: BookOpening, side: Side): TrainItem[] {
  return items.filter((i) => i.kind === 'opening' && i.side === side && findOpening(openings, i.meta.family) === opening);
}
