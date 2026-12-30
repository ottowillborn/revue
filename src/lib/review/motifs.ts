import { Chess, type PieceSymbol } from 'chess.js';
import type { Side } from '../types';
import { uciLineToSan } from '../chessutil';
import { NAME, VALUE, attackersOf, parseBoard, sqIndex, sqName, type Board } from './board';
import { seeSquare } from './see';

/**
 * Rule-based tactical motifs for explaining a move. Pure functions over FENs;
 * every fact they report is checked on the board (chess.js for legality, SEE
 * for exchanges), never guessed.
 */

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

const ARTICLE: Record<PieceSymbol, string> = { p: 'a pawn', n: 'a knight', b: 'a bishop', r: 'a rook', q: 'the queen', k: 'the king' };

function counts(board: Board, side: Side): Record<PieceSymbol, number> {
  const c: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  for (const p of board) if (p && p.color === side) c[p.type]++;
  return c;
}

/**
 * Plain words for what `side` came out ahead by between two positions:
 * "a pawn", "a knight", "two pawns", "the exchange", else "N points of material".
 */
export function describeGain(startFen: string, endFen: string, side: Side): string {
  const s = parseBoard(startFen);
  const e = parseBoard(endFen);
  const opp = other(side);
  const lost = (who: Side) => {
    const a = counts(s, who);
    const b = counts(e, who);
    const out: PieceSymbol[] = [];
    for (const t of ['q', 'r', 'b', 'n', 'p'] as const) for (let k = 0; k < a[t] - b[t]; k++) out.push(t);
    return out;
  };
  const theirs = lost(opp);
  const mine = lost(side);
  const net = theirs.reduce((x, t) => x + VALUE[t], 0) - mine.reduce((x, t) => x + VALUE[t], 0);
  // Even trades cancel out (a knight for a bishop counts as even).
  const kind = (t: PieceSymbol) => (t === 'b' ? 'n' : t);
  for (let i = theirs.length - 1; i >= 0; i--) {
    const j = mine.findIndex((t) => kind(t) === kind(theirs[i]!));
    if (j >= 0) {
      mine.splice(j, 1);
      theirs.splice(i, 1);
    }
  }
  // Promotions change piece counts in ways the simple names below don't describe.
  const promoted = (Object.keys(VALUE) as PieceSymbol[]).some((t) => t !== 'p' && counts(e, side)[t] > counts(s, side)[t]);
  if (!promoted) {
    if (mine.length === 0 && theirs.length === 1) return ARTICLE[theirs[0]!];
    if (mine.length === 0 && theirs.length === 2 && theirs.every((t) => t === 'p')) return 'two pawns';
    if (theirs.length === 1 && theirs[0] === 'r' && mine.length === 1 && (mine[0] === 'n' || mine[0] === 'b')) return 'the exchange';
  }
  return `${net} point${net === 1 ? '' : 's'} of material`;
}

export interface Hanging {
  square: string;
  type: PieceSymbol;
  /** The opponent's cheapest legal capture of it, in SAN (the engine's reply when that takes it). */
  capture: string;
  /** Material the opponent wins by SEE, net of what the piece itself just took. */
  gain: number;
  /** The opponent wins the whole piece. */
  free: boolean;
}

/**
 * A piece of `side` that the opponent (to move in `fen`) can win material
 * against with a legal capture. The piece on `prefer` is checked first;
 * `took` is what that piece captured on its way there. Kings and lone pawns
 * (less than 2 points) are not reported.
 */
export function findHanging(fen: string, side: Side, prefer?: string, took = 0, engineReply?: string): Hanging | null {
  const board = parseBoard(fen);
  const opp = other(side);
  const chess = new Chess(fen);
  if (chess.turn() !== opp) return null;
  const legal = chess.moves({ verbose: true });
  const order: number[] = [];
  if (prefer) order.push(sqIndex(prefer));
  for (let i = 0; i < 64; i++) if (!order.includes(i)) order.push(i);
  for (const sq of order) {
    const p = board[sq];
    if (!p || p.color !== side || p.type === 'k') continue;
    const already = prefer && sq === sqIndex(prefer) ? took : 0;
    const gain = seeSquare(board, sq, opp) - already;
    if (gain < 2) continue;
    const name = sqName(sq);
    const caps = legal.filter((m) => m.to === name && m.captured);
    if (caps.length === 0) continue; // only pinned or illegal captures
    const viaEngine = engineReply ? caps.find((m) => m.from + m.to + (m.promotion ?? '') === engineReply) : undefined;
    const cheapest = caps.reduce((a, b) => (VALUE[b.piece] < VALUE[a.piece] ? b : a));
    return { square: name, type: p.type, capture: (viaEngine ?? cheapest).san, gain, free: gain >= VALUE[p.type] && attackersOf(board, sq, side).length === 0 };
  }
  return null;
}

export interface Pin {
  pinner: { square: string; type: PieceSymbol };
  pinned: { square: string; type: PieceSymbol };
  behind: { square: string; type: PieceSymbol };
}

const DIRS: Record<'b' | 'r', readonly (readonly [number, number])[]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};

/**
 * Pins against `side`: an enemy bishop, rook or queen, then one of `side`'s
 * pieces, then the king or a piece worth more than both the pinned piece and
 * the pinner, all on one line.
 */
export function findPins(board: Board, side: Side): Pin[] {
  const out: Pin[] = [];
  for (let from = 0; from < 64; from++) {
    const p = board[from];
    if (!p || p.color === side || !(p.type === 'b' || p.type === 'r' || p.type === 'q')) continue;
    const dirs = p.type === 'q' ? [...DIRS.b, ...DIRS.r] : DIRS[p.type];
    for (const [df, dr] of dirs) {
      let f = (from % 8) + df;
      let r = Math.floor(from / 8) + dr;
      const hits: number[] = [];
      while (f >= 0 && f < 8 && r >= 0 && r < 8 && hits.length < 2) {
        if (board[r * 8 + f]) hits.push(r * 8 + f);
        f += df;
        r += dr;
      }
      if (hits.length < 2) continue;
      const [a, b] = hits as [number, number];
      const x = board[a]!;
      const y = board[b]!;
      if (x.color !== side || y.color !== side || x.type === 'k') continue;
      const worth = y.type === 'k' || (VALUE[y.type] > VALUE[x.type] && VALUE[y.type] > VALUE[p.type]);
      if (!worth) continue;
      out.push({
        pinner: { square: sqName(from), type: p.type },
        pinned: { square: sqName(a), type: x.type },
        behind: { square: sqName(b), type: y.type },
      });
    }
  }
  return out;
}

const pinKey = (p: Pin) => `${p.pinner.square}${p.pinned.square}${p.behind.square}`;

export interface PinFact extends Pin {
  /** The opponent's move that creates the pin, in SAN; absent when the move itself walked into it. */
  by?: string;
}

/**
 * "Walks into a pin": after `side`'s move (`before` → `after`), either the
 * moved piece now stands pinned, or the opponent's reply `replyUci` pins one
 * of `side`'s pieces. Only pins that weren't there before, and whose pinned
 * piece is attacked by more than its pin-free defence can hold (SEE > 0), or
 * whose line loses material (`lineLoses`), count.
 */
export function findNewPin(before: string, after: string, side: Side, movedTo: string, replyUci?: string, lineLoses = false): PinFact | null {
  const old = new Set(findPins(parseBoard(before), side).map(pinKey));
  const opp = other(side);
  const matters = (board: Board, pin: Pin) => lineLoses || seeSquare(board, sqIndex(pin.pinned.square), opp) > 0;
  const now = parseBoard(after);
  for (const pin of findPins(now, side)) {
    if (old.has(pinKey(pin)) || pin.pinned.square !== movedTo) continue;
    if (matters(now, pin)) return pin;
  }
  if (replyUci) {
    const mv = uciLineToSan(after, [replyUci])[0];
    if (!mv) return null;
    const next = parseBoard(mv.after);
    const seen = new Set(findPins(now, side).map(pinKey));
    for (const pin of findPins(next, side)) {
      if (seen.has(pinKey(pin)) || pin.pinner.square !== replyUci.slice(2, 4)) continue;
      if (matters(next, pin)) return { ...pin, by: mv.san };
    }
  }
  return null;
}

export function describePin(pin: PinFact): string {
  const to = pin.behind.type === 'k' ? 'king' : NAME[pin.behind.type];
  if (pin.by) return `Walks into a pin: ${pin.by} pins the ${NAME[pin.pinned.type]} on ${pin.pinned.square} to the ${to}.`;
  return `Walks into a pin: the ${NAME[pin.pinner.type]} on ${pin.pinner.square} pins the ${NAME[pin.pinned.type]} on ${pin.pinned.square} to the ${to}.`;
}

/**
 * `pv` (from `fen`) ends in a back-rank mate: the mated king sits on its own
 * back rank and the mating move is a rook or queen landing on that rank.
 */
export function isBackRankMate(fen: string, pv: string[]): boolean {
  const line = uciLineToSan(fen, pv);
  if (line.length === 0 || line.length < pv.length) return false;
  const last = line.at(-1)!;
  const chess = new Chess(last.after);
  if (!chess.isCheckmate()) return false;
  const mated = chess.turn();
  const back = mated === 'w' ? '1' : '8';
  const piece = chess.get(last.uci.slice(2, 4) as never);
  if (!piece || (piece.type !== 'r' && piece.type !== 'q')) return false;
  if (last.uci[3] !== back) return false;
  const king = chess.findPiece({ type: 'k', color: mated })[0];
  return king?.[1] === back;
}

/** No queens, or each side has at most a rook and a minor piece's worth (8) of pieces besides pawns. */
export function isEndgame(fen: string): boolean {
  const board = parseBoard(fen);
  let queens = 0;
  const pieces = { w: 0, b: 0 };
  for (const p of board) {
    if (!p || p.type === 'k' || p.type === 'p') continue;
    if (p.type === 'q') queens++;
    pieces[p.color] += VALUE[p.type];
  }
  return queens === 0 ? pieces.w <= 13 && pieces.b <= 13 : pieces.w <= 8 && pieces.b <= 8;
}
