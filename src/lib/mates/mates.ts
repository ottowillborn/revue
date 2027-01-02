import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { PositionEval, Score } from '../../engine/types';

/** A checkmate with few pieces, played out against a king alone. The player has White. */
export interface Mate {
  id: MateId;
  title: string;
  /** White's pieces besides the king. */
  pieces: readonly PieceSymbol[];
  /** Moves to aim for. The best play needs no more, from anywhere. */
  target: number;
  /** How it is done, in order. */
  steps: readonly string[];
  /** What it looks like in the end. */
  example: string;
}
export type MateId = 'rooks' | 'queen' | 'rook' | 'bishops' | 'bishop-knight';

/** From easy to hard. */
export const MATES: readonly Mate[] = [
  {
    id: 'rooks',
    title: 'Two rooks',
    pieces: ['r', 'r'],
    target: 10,
    example: 'R3k3/1R6/8/8/8/8/8/4K3 b - - 0 1',
    steps: [
      'Cut the king off: one rook guards a rank it can’t cross.',
      'Check with the other rook on the next rank. The king has to step back.',
      'If the king comes close to a rook, slide it to the far side, along the same rank.',
      'Repeat until the last rank. Your king isn’t needed.',
    ],
  },
  {
    id: 'queen',
    title: 'Queen and king',
    pieces: ['q'],
    target: 10,
    example: '4k3/4Q3/4K3/8/8/8/8/8 b - - 0 1',
    steps: [
      'Put the queen a knight’s move away from the king, and follow it that way to the edge.',
      'At the edge, stop following: in the corner that would be stalemate. Keep it there with the queen one rank off.',
      'Bring your king up until it stands in front of theirs.',
      'Mate with the queen right next to the king, backed by yours.',
    ],
  },
  {
    id: 'rook',
    title: 'Rook and king',
    pieces: ['r'],
    target: 16,
    example: 'R3k3/8/4K3/8/8/8/8/8 b - - 0 1',
    steps: [
      'Shut the king in a box with the rook, and bring your king up next to the rook.',
      'Make the box smaller whenever the rook is safe there.',
      'When the kings face each other with one square between, check from the side: theirs has to step back.',
      'If nothing helps, make a waiting move with the rook along its line. On the edge the same check is mate.',
    ],
  },
  {
    id: 'bishops',
    title: 'Two bishops',
    pieces: ['b', 'b'],
    target: 19,
    example: 'k7/8/1K1B4/8/4B3/8/8/8 b - - 0 1',
    steps: [
      'Side by side, the bishops make a wall of two diagonals the king can’t cross.',
      'Bring your king up: the bishops can’t push theirs back alone.',
      'Move the wall forward a diagonal at a time, towards a corner.',
      'With your king a knight’s move from the corner, check with one bishop, then mate with the other.',
    ],
  },
  {
    id: 'bishop-knight',
    title: 'Bishop and knight',
    pieces: ['b', 'n'],
    target: 33,
    example: 'k7/8/NK6/8/4B3/8/8/8 b - - 0 1',
    steps: [
      'Mate can only be forced in a corner of your bishop’s colour. The king will run to the other ones.',
      'Use all three pieces to push it to the edge.',
      'Then drive it along the edge to the right corner. The knight walks a W: from f7 to e5, d7, c5 and b7, say.',
      'Your king keeps theirs on the edge, and the bishop takes the squares the knight doesn’t.',
    ],
  },
];

export const mateById = (id: MateId): Mate => MATES.find((m) => m.id === id)!;

const name = (i: number) => `${'abcdefgh'[i % 8]}${Math.floor(i / 8) + 1}` as Square;
const apart = (a: number, b: number) => Math.max(Math.abs((a % 8) - (b % 8)), Math.abs(Math.floor(a / 8) - Math.floor(b / 8)));
const dark = (i: number) => ((i % 8) + Math.floor(i / 8)) % 2 === 0;

/** A position to win from: White to move, the king near the middle, and nothing it could take or that is in check. */
export function startFen(mate: Mate, random: () => number): string {
  const pick = (n: number) => Math.floor(random() * n);
  for (let tries = 0; tries < 1000; tries++) {
    // c3 to f6.
    const black = (2 + pick(4)) * 8 + 2 + pick(4);
    const white = [pick(64), ...mate.pieces.map(() => pick(64))];
    if (new Set([black, ...white]).size < white.length + 1 || white.some((sq) => apart(sq, black) < 3)) continue;
    const bishops = white.filter((_, i) => i > 0 && mate.pieces[i - 1] === 'b');
    if (bishops.length === 2 && dark(bishops[0]!) === dark(bishops[1]!)) continue;
    const chess = new Chess();
    chess.clear();
    chess.put({ type: 'k', color: 'b' }, name(black));
    chess.put({ type: 'k', color: 'w' }, name(white[0]!));
    mate.pieces.forEach((type, i) => chess.put({ type, color: 'w' }, name(white[i + 1]!)));
    if (chess.isAttacked(name(black), 'w')) continue;
    return chess.fen();
  }
  return FALLBACK[mate.id];
}

/** Only for a `random` that isn't. */
const FALLBACK: Record<MateId, string> = {
  rooks: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1',
  queen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1',
  rook: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
  bishops: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1',
  'bishop-knight': '8/8/8/4k3/8/8/8/1N2KB2 w - - 0 1',
};

/** How it ended. taken: a piece was lost that mate needs. */
export type Ending = 'mate' | 'stalemate' | 'taken' | 'repetition' | 'fifty';

const place = (fen: string) => fen.split(' ').slice(0, 2).join(' ');

/** Whether the last of these positions ends it. */
export function endingOf(fens: readonly string[]): Ending | null {
  const fen = fens.at(-1)!;
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 'mate';
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isInsufficientMaterial()) return 'taken';
  if (Number(fen.split(' ')[4]) >= 100) return 'fifty';
  return fens.filter((f) => place(f) === place(fen)).length >= 3 ? 'repetition' : null;
}

/** How good a score is for the lone king: a draw above all, else a mate as far off as can be. In moves. */
const holds = (s: Score) => (s.type === 'mate' ? s.moves : 1000 - s.cp / 100);
/** The king gives up this many moves of its life for a move that is harder to answer. */
const GAMBLE = 2;

/**
 * How much a king move asks of the player: a piece attacked and not guarded,
 * and moves that would be stalemate. `fen`: after the king's move.
 */
export function trickiness(fen: string): number {
  const chess = new Chess(fen);
  let score = 0;
  for (const p of chess.board().flat()) {
    if (p?.color === 'w' && p.type !== 'k' && chess.isAttacked(p.square, 'b') && !chess.isAttacked(p.square, 'w')) score += 3;
  }
  const moves = chess.moves({ verbose: true });
  const slips = moves.filter((m) => new Chess(m.after).isStalemate()).length;
  return score + Math.min(slips, 4);
}

/**
 * The lone king's reply, from the engine's lines: one of those that hold out
 * about the longest, the most awkward to meet first and otherwise any, so that
 * the same position isn't always answered the same way.
 */
export function trickyMove(fen: string, ev: Pick<PositionEval, 'lines'> | null, random: () => number): string | null {
  const lines = (ev?.lines ?? []).filter((l) => l.pv[0]);
  if (!lines.length) return kingMove(fen);
  const longest = Math.max(...lines.map((l) => holds(l.score)));
  const moves = new Chess(fen).moves({ verbose: true });
  const choices = lines
    .filter((l) => holds(l.score) >= longest - GAMBLE)
    .flatMap((l) => moves.find((m) => m.from + m.to === l.pv[0]) ?? [])
    // A piece for nothing ends the player's chances, or nearly.
    .map((m) => ({ uci: m.from + m.to, score: (m.captured ? 100 : trickiness(m.after)) + random() }));
  return choices.sort((a, b) => b.score - a.score)[0]?.uci ?? kingMove(fen);
}

/** The lone king's move when the engine has none: takes what it can, else stays near the middle. */
export function kingMove(fen: string): string | null {
  const middle = (sq: string) => Math.abs('abcdefgh'.indexOf(sq[0]!) - 3.5) + Math.abs(Number(sq[1]) - 4.5);
  const moves = new Chess(fen).moves({ verbose: true });
  const best = moves.sort((a, b) => Number(!!b.captured) - Number(!!a.captured) || middle(a.to) - middle(b.to))[0];
  return best ? best.from + best.to : null;
}

export interface MateRecord {
  /** Times mated. */
  won: number;
  /** Fewest moves, without hints or moves taken back; null before the first. */
  best: number | null;
}
export type MateRecords = Partial<Record<MateId, MateRecord>>;

export function withWin(records: MateRecords, id: MateId, moves: number, alone: boolean): MateRecords {
  const { won, best } = records[id] ?? { won: 0, best: null };
  return { ...records, [id]: { won: won + 1, best: alone ? Math.min(best ?? Infinity, moves) : best } };
}

const KEY = 'revue:mates';

export function loadRecords(): MateRecords {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as MateRecords | null;
    const out: MateRecords = {};
    for (const { id } of MATES) {
      const r = v?.[id];
      if (r && Number.isFinite(r.won)) out[id] = { won: r.won, best: Number.isFinite(r.best) ? r.best : null };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveRecords(r: MateRecords) {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // Storage blocked: it lasts for this visit.
  }
}
