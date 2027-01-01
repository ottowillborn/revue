import { Chess, type PieceSymbol } from 'chess.js';
import type { Ply, Side } from '../types';
import { uciLineToSan } from '../chessutil';
import {
  NAME,
  VALUE,
  attacksFrom,
  attackersOf,
  inCheck,
  legalMoves,
  material,
  moveGain,
  parseBoard,
  sqIndex,
  sqName,
  type Board,
  type BoardMove,
} from './board';
import { bestLegalCaptureGain, seeSquare } from './see';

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
  const ahead = (b: Board) => material(b, side) - material(b, opp);
  const net = ahead(e) - ahead(s);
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
  if (promoted && theirs.length === 0 && mine.length === 1 && mine[0] === 'p' && net === VALUE.q - VALUE.p) return 'a new queen';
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
 * against with a legal capture: the one the engine's reply takes, else the one
 * on `prefer` (the piece that just moved), else the one that costs most.
 * `took` is what the move captured: a piece left hanging in return for as much
 * is a trade. Kings and lone pawns (less than 2 points) are not reported.
 */
export function findHanging(fen: string, side: Side, prefer?: string, took = 0, engineReply?: string): Hanging | null {
  const board = parseBoard(fen);
  const opp = other(side);
  if (fen.split(' ')[1] !== opp) return null;
  const legal = [...legalMoves(fen, true)];
  const moved = prefer ? sqIndex(prefer) : -1;
  const wanted = engineReply ? sqIndex(engineReply.slice(2, 4)) : -1;
  const loose: { sq: number; see: number }[] = [];
  for (const sq of new Set(legal.map((m) => m.to))) {
    const p = board[sq];
    if (!p || p.color !== side || p.type === 'k') continue;
    const gain = seeSquare(board, sq, opp);
    if (gain - took >= 2) loose.push({ sq, see: gain });
  }
  const rank = (sq: number) => (sq === wanted ? 2 : sq === moved ? 1 : 0);
  loose.sort((a, b) => rank(b.sq) - rank(a.sq) || b.see - a.see || a.sq - b.sq);
  for (const { sq, see } of loose) {
    const p = board[sq]!;
    const gain = sq === moved ? see - took : see;
    const caps = legal.filter((m) => m.to === sq);
    const uci = (m: BoardMove) => sqName(m.from) + sqName(m.to) + (m.promotion ?? '');
    const value = (m: BoardMove) => VALUE[board[m.from]!.type];
    const viaEngine = engineReply ? caps.find((m) => uci(m) === engineReply) : undefined;
    const cheapest = caps.reduce((a, b) => (value(b) < value(a) ? b : a));
    const capture = uciLineToSan(fen, [uci(viaEngine ?? cheapest)])[0]!.san;
    return { square: sqName(sq), type: p.type, capture, gain, free: gain >= VALUE[p.type] && attackersOf(board, sq, side).length === 0 };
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
 * the pinner, all on one line. A piece that can itself take the pinner (a
 * bishop facing a queen) is not pinned by it.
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
      if (!worth || (VALUE[x.type] <= VALUE[p.type] && attacksFrom(board, a).includes(from))) continue;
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
  const to = NAME[pin.behind.type];
  if (pin.by) return `Allows a pin: ${pin.by} pins the ${NAME[pin.pinned.type]} on ${pin.pinned.square} to the ${to}.`;
  return `Walks into a pin: the ${NAME[pin.pinner.type]} on ${pin.pinner.square} pins the ${NAME[pin.pinned.type]} on ${pin.pinned.square} to the ${to}.`;
}

/**
 * `pv` (from `fen`) ends in a back-rank mate: the mated king sits on its own
 * back rank behind at least two of its own pawns, and the mating move is a
 * rook or queen landing on that rank.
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
  if (king?.[1] !== back) return false;
  const k = sqIndex(king);
  const front = mated === 'w' ? 8 : -8;
  const board = parseBoard(last.after);
  const boxed = [-1, 0, 1].filter((d) => {
    const p = (k % 8) + d >= 0 && (k % 8) + d < 8 ? board[k + front + d] : null;
    return p?.type === 'p' && p.color === mated;
  });
  return boxed.length >= 2;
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

export interface ForkFact {
  forker: { square: string; type: keyof typeof NAME };
  targets: { square: string; type: keyof typeof NAME }[];
}

/**
 * After a move to `to`, does that piece attack two or more enemy pieces that
 * are each either the king, worth more than the forker, or undefended (by SEE)?
 */
export function detectFork(board: Board, to: number): ForkFact | null {
  const p = board[to];
  if (!p) return null;
  const enemy = other(p.color);
  // A forker that can be taken at a profit is not a real fork.
  if (p.type !== 'k' && seeSquare(board, to, enemy) > 0) return null;
  const targets = attacksFrom(board, to)
    .filter((sq) => {
      const t = board[sq];
      if (!t || t.color !== enemy) return false;
      if (t.type === 'k') return true;
      // A piece of the same kind can just trade itself for the forker.
      if (t.type === p.type) return false;
      if (VALUE[t.type] > VALUE[p.type]) return true;
      return attackersOf(board, sq, enemy).length === 0 && t.type !== 'p';
    })
    .map((sq) => ({ square: sqName(sq), type: board[sq]!.type }));
  if (targets.length < 2) return null;
  return { forker: { square: sqName(to), type: p.type }, targets };
}

export function boardAfter(fen: string, uci: string): { board: Board; to: number; san: string; fen: string } | null {
  const mv = uciLineToSan(fen, [uci])[0];
  if (!mv) return null;
  return { board: parseBoard(mv.after), to: sqIndex(uci.slice(2, 4)), san: mv.san, fen: mv.after };
}

/** "the king and rook", "both rooks", "both rooks and the king"; the most valuable first. */
export const listTargets = (ts: ForkFact['targets']) => {
  const names = [...ts].sort((a, b) => VALUE[b.type] - VALUE[a.type]).map((t) => NAME[t.type]);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  const rest = names.filter((n) => n !== twice);
  const the = rest.length ? `the ${rest.length < 2 ? rest[0] : `${rest.slice(0, -1).join(', ')} and ${rest.at(-1)}`}` : '';
  return twice ? `both ${twice}s${the && ` and ${the}`}` : the;
};

/**
 * Material change for `side` along the engine line (positive = gained),
 * measured at the latest quiet point within `maxPlies`: the move there is not
 * a capture or check and the next move is not a capture (or the PV ends there).
 */
export function materialAlongLine(
  fen: string,
  pv: string[],
  side: Side,
  maxPlies = 6,
  /** Position to measure against; defaults to `fen`. Pass the pre-move position to include the move itself. */
  baseFen = fen,
): { delta: number; plies: number; end: string } {
  const line = uciLineToSan(fen, pv.slice(0, maxPlies + 1));
  const start = parseBoard(baseFen);
  const base = material(start, side) - material(start, other(side));
  // The end of the engine's own PV counts as quiet: it chose to stop there.
  const quiet = (L: number) => L >= line.length || (!/[x+#]/.test(line[L - 1]!.san) && !/x/.test(line[L]!.san));
  for (let L = Math.min(maxPlies, line.length); L > 0; L--) {
    if (!quiet(L)) continue;
    const end = parseBoard(line[L - 1]!.after);
    return { delta: material(end, side) - material(end, other(side)) - base, plies: L, end: line[L - 1]!.after };
  }
  return { delta: 0, plies: 0, end: baseFen };
}

/**
 * Material change for `side` at the end of the engine line, like
 * `materialAlongLine`, but also counting what the side to move there can still
 * take. An engine line can stop in the middle of an exchange; a claim about
 * who comes out ahead must survive the recapture. `shown` leaves that out.
 */
export function settledAlongLine(fen: string, pv: string[], side: Side, maxPlies: number, baseFen = fen) {
  const r = materialAlongLine(fen, pv, side, maxPlies, baseFen);
  if (r.plies === 0) return { ...r, shown: 0 };
  const pending = bestLegalCaptureGain(r.end);
  return { ...r, shown: r.delta, delta: r.delta + (r.end.split(' ')[1] === side ? pending : -pending) };
}

export type Winnings = { what: string; way: 'wins' | 'wins back' | 'recaptures' | 'promotes' };

/**
 * What `side` (to move in `fen`) really wins with the engine line `pv`: shown
 * on the line itself, and still won once any recapture is counted. `base` is
 * the position before the captures that led here: taking back what the
 * opponent just took is not winning it.
 */
export function winnings(fen: string, pv: string[], side: Side, base = fen): Winnings | null {
  const first = pv[0];
  const gain = settledAlongLine(fen, pv, side, 6);
  const won = Math.min(gain.delta, gain.shown);
  if (!first || won < 1) return null;
  if (first[4]) return { what: 'the pawn', way: 'promotes' };
  const ahead = (f: string) => {
    const b = parseBoard(f);
    return material(b, side) - material(b, other(side));
  };
  const what = describeGain(fen, gain.end, side);
  if (base === fen) return { what, way: 'wins' };
  const net = won + ahead(fen) - ahead(base);
  const target = parseBoard(fen)[sqIndex(first.slice(2, 4))];
  const back = changedOn(base, fen, first.slice(2, 4));
  if (net >= 1) return { what: back ? describeGain(base, gain.end, side) : what, way: 'wins' };
  if (back && target) return { what: `the ${NAME[target.type]}`, way: 'recaptures' };
  return { what, way: 'wins back' };
}

/** The exchange from `base` to `fen` ended on `square`. */
function changedOn(base: string, fen: string, square: string): boolean {
  const i = sqIndex(square);
  const a = parseBoard(base)[i];
  const b = parseBoard(fen)[i];
  return !!b && (a?.type !== b.type || a.color !== b.color);
}

/** The position before the run of captures, all on one square, that leads up to ply `i`; that ply's own position if there is none. */
export function exchangeStart(plies: readonly Ply[], i: number): string {
  let j = i;
  while (j > 0 && plies[j - 1]!.captured && (j === i || plies[j - 1]!.to === plies[j]!.to)) j--;
  return plies[j]!.before;
}

/**
 * What the opponent nets with `capture` (SAN, legal in `fen`) once the mover
 * has taken back what it can, there or elsewhere. Nothing if the answer is mate.
 */
export function captureNet(fen: string, capture: string): number {
  const chess = new Chess(fen);
  const mv = chess.move(capture);
  for (const m of legalMoves(mv.after)) if (inCheck(m.after, mv.color) && isMate(mv.after, m)) return 0;
  return moveGain(mv) - bestLegalCaptureGain(mv.after);
}

/** Whether `move`, which gives check in `fen`, is mate. */
function isMate(fen: string, move: BoardMove): boolean {
  const line = uciLineToSan(fen, [sqName(move.from) + sqName(move.to) + (move.promotion ?? '')]);
  return line[0]!.san.endsWith('#');
}

/** Whether the opponent can really cash in on `capture`. Catches captures that a pin or an open line refutes. */
export const captureHolds = (fen: string, capture: string): boolean => captureNet(fen, capture) >= 2;

export interface AttackFact {
  by: { square: string; type: PieceSymbol };
  target: { square: string; type: PieceSymbol };
}

/**
 * The most valuable enemy piece (not a pawn or king) that the piece moved by
 * `uci` newly attacks and could profitably take, provided it can't simply be
 * taken itself.
 */
export function newAttack(fen: string, uci: string): AttackFact | null {
  const r = boardAfter(fen, uci);
  if (!r) return null;
  const me = r.board[r.to]!;
  if (seeSquare(r.board, r.to, other(me.color)) > 0) return null;
  const old = parseBoard(fen);
  const already = new Set(attacksFrom(old, sqIndex(uci.slice(0, 2))));
  let best = -1;
  for (const sq of attacksFrom(r.board, r.to)) {
    const t = r.board[sq];
    if (!t || t.color === me.color || t.type === 'k' || t.type === 'p' || already.has(sq)) continue;
    if (VALUE[t.type] <= VALUE[me.type] && attackersOf(r.board, sq, t.color).length > 0) continue;
    if (best < 0 || VALUE[t.type] > VALUE[r.board[best]!.type]) best = sq;
  }
  if (best < 0) return null;
  return {
    by: { square: sqName(r.to), type: me.type },
    target: { square: sqName(best), type: r.board[best]!.type },
  };
}

/** `side` could still castle in `before` and moved its king instead, with enemy queen on the board. */
export function givesUpCastling(before: string, after: string, side: Side, piece: PieceSymbol, san: string): boolean {
  if (piece !== 'k' || san.startsWith('O-O')) return false;
  const rights = (fen: string) => [...fen.split(' ')[2]!].some((c) => (side === 'w' ? 'KQ' : 'kq').includes(c));
  return rights(before) && !rights(after) && parseBoard(after).some((p) => p?.type === 'q' && p.color !== side);
}

/** The piece of `side` (to move in `fen`) that is already hanging there, if any. */
export function alreadyHanging(fen: string, side: Side): Hanging | null {
  const parts = fen.split(' ');
  if (parts[1] !== side || inCheck(parseBoard(fen), side)) return null;
  parts[1] = other(side);
  parts[3] = '-';
  const flipped = parts.join(' ');
  const hang = findHanging(flipped, side);
  return hang && captureHolds(flipped, hang.capture) ? hang : null;
}
