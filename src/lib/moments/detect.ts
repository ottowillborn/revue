import type { RecentGame } from '../chesscom';
import { parsePgn } from '../pgn';
import type { Review } from '../review/review';
import { NAME, attackersOf, attacksFrom, material, parseBoard, sqIndex, sqName, type Board } from '../review/board';
import { detectFork } from '../review/motifs';
import type { Game, Ply, Side } from '../types';
import type { IndexedGame, Moment, Who } from './types';

/**
 * Finds the moments worth searching for in a game, from the moves and clocks
 * alone: cheap enough for every game a player ever played. The few that need
 * the engine are in `engineMoments`.
 */

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
/** 1 is the side's own back rank. */
const rankFor = (side: Side, sq: string) => (side === 'w' ? Number(sq[1]) : 9 - Number(sq[1]));
const distance = (a: string, b: string) => Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(Number(a[1]) - Number(b[1])));
const castles = (p: Ply) => p.san.startsWith('O-O');
const kingside = (p: Ply) => !p.san.startsWith('O-O-O');
const movesText = (a: Ply, b: Ply) => (a.moveNumber === b.moveNumber ? `move ${a.moveNumber}` : `moves ${a.moveNumber}–${b.moveNumber}`);

function squareOf(board: Board, type: string, color: Side): number {
  return board.findIndex((p) => p?.type === type && p.color === color);
}

interface Found extends Omit<Moment, 'who'> {
  side: Side;
}
const at = (p: Ply) => ({ ply: p.ply, fen: p.after });

/** The king walks up the board while the other side still has a queen. */
function kingMarch(plies: readonly Ply[], boards: readonly Board[], side: Side): Found | null {
  let start: Ply | null = null;
  let best: { ply: Ply; rank: number; from: Ply } | null = null;
  plies.forEach((p, i) => {
    if (p.color !== side || p.piece !== 'k' || castles(p)) return;
    const rank = rankFor(side, p.to);
    if (rankFor(side, p.from) <= 2 && rank >= 2) start = p;
    if (rank < 5 || rank <= (best?.rank ?? 0) || !start) return;
    if (squareOf(boards[i]!, 'q', other(side)) >= 0) best = { ply: p, rank, from: start };
  });
  // Assigned in the callback, which TypeScript doesn't follow.
  const b = best as { ply: Ply; rank: number; from: Ply } | null;
  if (!b) return null;
  // With the board still full it is an adventure; in an endgame it is what kings do.
  const crowd = boards[b.ply.ply - 1]!.filter(Boolean).length;
  return { tag: 'king-march', side, ...at(b.ply), strength: b.rank * 5 + crowd * 2, text: `king walk from ${b.from.from} to ${b.ply.to}, ${movesText(b.from, b.ply)}` };
}

const HUNT_CHECKS = 4;
/** Moves without a check allowed on the way. */
const HUNT_QUIET = 2;
/** `side` drives the other king out of its home with a run of checks. */
function kingHunt(plies: readonly Ply[], boards: readonly Board[], side: Side): Found | null {
  const foe = other(side);
  let run: { first: Ply; from: string; checks: number; quiet: number; far: string } | null = null;
  let best: Found | null = null;
  plies.forEach((p, i) => {
    const king = sqName(squareOf(boards[i]!, 'k', foe));
    if (p.color !== side) {
      if (run && rankFor(foe, king) > rankFor(foe, run.far)) run.far = king;
    } else if (/[+#]/.test(p.san)) {
      run ??= rankFor(foe, king) <= 2 ? { first: p, from: king, checks: 0, quiet: 0, far: king } : null;
      if (run) {
        run.checks++;
      }
    } else if (run && ++run.quiet > HUNT_QUIET) run = null;
    if (!run || run.checks < HUNT_CHECKS || rankFor(foe, run.far) < 4 || distance(run.from, run.far) < 3) return;
    const strength = run.checks * 5 + rankFor(foe, run.far) * 5;
    if (strength <= (best?.strength ?? 0)) return;
    best = { tag: 'king-hunt', side, ...at(run.first), strength, text: `king hunt: ${run.checks} checks, from ${run.from} to ${run.far}, ${movesText(run.first, p)}` };
  });
  return best;
}

/** Less than this lost in all isn't giving up the queen, e.g. for a rook and a bishop. */
const QUEEN_MIN = 4;
const SETTLE = 4;
/** The queen is taken for clearly less than it is worth. A sacrifice if that side went on to win. */
function queenGiven(plies: readonly Ply[], boards: readonly Board[], side: Side, won: boolean): Found[] {
  const balance = (i: number) => material(boards[i]!, side) - material(boards[i]!, other(side));
  const out: Found[] = [];
  for (let i = 2; i < plies.length; i++) {
    const taken = plies[i]!;
    if (taken.color === side || taken.captured !== 'q') continue;
    const offer = plies[i - 1]!;
    const lost = balance(i - 2) - balance(Math.min(i + SETTLE, plies.length - 1));
    // At once as well as in the end, or it is a trade with something else going on.
    if (lost < QUEEN_MIN || balance(i - 2) - balance(i) < QUEEN_MIN) continue;
    const last = plies.at(-1)!;
    const mates = last.san.endsWith('#') && last.color === side && last.ply - taken.ply <= 9;
    out.push({
      tag: won ? 'queen-sac' : 'queen-loss',
      side,
      ...at(offer),
      strength: lost * 5 + (mates ? 50 : 0),
      text: `queen ${won ? 'given up' : 'lost'} on ${taken.to}, move ${taken.moveNumber}${mates ? `, then mate on move ${last.moveNumber}` : ''}`,
    });
  }
  return out;
}

/** A piece put where it is taken, by the side that went on to win. */
function sacrifices(plies: readonly Ply[], boards: readonly Board[], winner: Side): Found[] {
  const balance = (i: number) => material(boards[i]!, winner) - material(boards[i]!, other(winner));
  const out: Found[] = [];
  for (let i = 2; i < plies.length; i++) {
    const taken = plies[i]!;
    const offer = plies[i - 1]!;
    const piece = taken.captured;
    if (taken.color === winner || !piece || !'rbn'.includes(piece) || offer.to !== taken.to) continue;
    const atOnce = balance(i - 2) - balance(i);
    const lost = balance(i - 2) - balance(Math.min(i + SETTLE, plies.length - 1));
    // Two pawns for a piece still make a sacrifice; a piece won back doesn't.
    if (atOnce < 2 || lost < 1) continue;
    const exchange = piece === 'r' && lost <= 2;
    const name = exchange ? 'exchange' : NAME[piece];
    out.push({ tag: 'sacrifice', side: winner, ...at(offer), strength: 20 + lost * 5, text: `${name} sacrifice on ${taken.to}, move ${offer.moveNumber}`, kinds: [name] });
  }
  return out;
}

/** Checks given by a piece that didn't move, and by two at once: each side's last of either. */
function revealedChecks(plies: readonly Ply[], boards: readonly Board[]): Found[] {
  const last = new Map<string, Found>();
  plies.forEach((p, i) => {
    if (!/[+#]/.test(p.san) || castles(p)) return;
    const checkers = attackersOf(boards[i]!, squareOf(boards[i]!, 'k', other(p.color)), p.color);
    if (checkers.every((sq) => sq === sqIndex(p.to))) return;
    const found = { side: p.color, ...at(p), strength: p.san.endsWith('#') ? 80 : 30 };
    const where = `with ${p.san}, move ${p.moveNumber}`;
    last.set(`discovered ${p.color}`, { ...found, tag: 'discovered-check', text: `discovered check ${where}` });
    if (checkers.length > 1) last.set(`double ${p.color}`, { ...found, tag: 'double-check', text: `double check ${where}` });
  });
  return [...last.values()];
}

const ENDGAME_PLIES = 10;
/** Endgames with pawns and one kind of piece, or none, that lasted a while. */
function endgames(plies: readonly Ply[], boards: readonly Board[]): Found[] {
  const kindAt = (b: Board) => {
    const pieces = b.filter((p) => p && p.type !== 'k');
    const types = new Set(pieces.map((p) => p!.type));
    if (!types.delete('p') || types.size > 1) return null;
    const [type] = types;
    if (!type) return 'pawn';
    // Both sides have one, or it is a won position rather than that endgame.
    return (['w', 'b'] as const).every((s) => pieces.some((p) => p!.type === type && p!.color === s)) ? NAME[type] : null;
  };
  const out = new Map<string, Found>();
  let kind: string | null = null;
  let since = 0;
  boards.forEach((b, i) => {
    const now = kindAt(b);
    if (now !== kind) [kind, since] = [now, i];
    if (!kind || i - since + 1 < ENDGAME_PLIES) return;
    const p = plies[since]!;
    const moves = Math.ceil((i - since + 1) / 2);
    out.set(kind, { tag: 'endgame', side: p.color, ...at(p), strength: Math.min(moves, 40), text: `${kind} endgame from move ${p.moveNumber}, ${moves} moves long`, kinds: [kind] });
  });
  return [...out.values()];
}

/** The pawn took on a square that was empty. */
const isEnPassant = (p: Ply) => p.piece === 'p' && !!p.captured && !parseBoard(p.before)[sqIndex(p.to)];

function underpromotions(plies: readonly Ply[]): Found[] {
  return plies.flatMap((p): Found[] =>
    p.promotion && p.promotion !== 'q'
      ? [{ tag: 'underpromotion', side: p.color, ...at(p), strength: p.promotion === 'n' ? 50 : 30, text: `promotion to a ${NAME[p.promotion]} on ${p.to}, move ${p.moveNumber}`, kinds: [NAME[p.promotion]] }]
      : [],
  );
}

/** What kind of mate the last move is, the most telling first. */
function mateKinds(p: Ply, board: Board): string[] {
  const foe = other(p.color);
  const king = squareOf(board, 'k', foe);
  const around = attacksFrom(board, king);
  const own = (sq: number) => board[sq]?.color === foe;
  const kinds: string[] = [];
  if (castles(p)) kinds.push('castling');
  if (isEnPassant(p)) kinds.push('en passant');
  if (p.piece === 'n' && around.every(own)) kinds.push('smothered');
  const kingAt = sqName(king);
  if ((p.piece === 'r' || p.piece === 'q' || p.promotion) && rankFor(foe, kingAt) === 1 && p.to[1] === kingAt[1] && distance(p.to, kingAt) > 1) {
    // Its own pieces shut the king in.
    const ahead = around.filter((sq) => rankFor(foe, sqName(sq)) === 2);
    if (ahead.filter(own).length >= 2) kinds.push('back-rank');
  }
  if (p.piece === 'q' && p.moveNumber <= 7 && /[fF][27]$/.test(p.to)) kinds.push('scholar’s');
  kinds.push(NAME[p.piece]);
  return kinds;
}
const MATE_STRENGTH: Record<string, number> = { castling: 100, 'en passant': 100, king: 95, smothered: 90, pawn: 70, 'back-rank': 50, 'scholar’s': 45, knight: 40, bishop: 40 };

function mate(plies: readonly Ply[], boards: readonly Board[]): Found | null {
  const p = plies.at(-1);
  if (!p?.san.endsWith('#')) return null;
  const kinds = mateKinds(p, boards.at(-1)!);
  const named = kinds.length > 1 ? `${kinds[0]} ` : '';
  return {
    tag: 'mate',
    side: p.color,
    ...at(p),
    strength: Math.max(...kinds.map((k) => MATE_STRENGTH[k] ?? 20)),
    text: `${named}mate with ${p.san.replace('#', '')}, move ${p.moveNumber}`,
    kinds,
  };
}

const LOW_MS: Record<string, number> = { bullet: 4000 };
function scramble(plies: readonly Ply[], side: Side, timeClass: string): Found | null {
  if (timeClass === 'daily') return null;
  let low: Ply | null = null;
  for (const p of plies) if (p.color === side && p.clockMs !== undefined && (!low || p.clockMs < low.clockMs!)) low = p;
  if (!low || low.clockMs! > (LOW_MS[timeClass] ?? 10_000)) return null;
  const seconds = (low.clockMs! / 1000).toFixed(1);
  return { tag: 'time-scramble', side, ...at(low), strength: Math.round(60 - low.clockMs! / 200), text: `clock down to ${seconds} seconds on move ${low.moveNumber}`, ms: low.clockMs };
}

const DOWN = 5;
const DOWN_PLIES = 6;
/** Far behind in material for a while, and won all the same. */
function comeback(plies: readonly Ply[], boards: readonly Board[], winner: Side): Found[] {
  let run = 0;
  let worst: { ply: Ply; down: number } | null = null;
  plies.forEach((p, i) => {
    const down = material(boards[i]!, other(winner)) - material(boards[i]!, winner);
    run = down >= DOWN ? run + 1 : 0;
    if (run >= DOWN_PLIES && down > (worst?.down ?? 0)) worst = { ply: p, down };
  });
  const w = worst as { ply: Ply; down: number } | null;
  if (!w) return [];
  return turnaround(winner, w.ply, Math.min(w.down, 12) * 4, `${w.down} points of material`);
}
const turnaround = (winner: Side, p: Ply, strength: number, by: string): Found[] => [
  { tag: 'comeback', side: winner, ...at(p), strength, text: `comeback, ${by} behind on move ${p.moveNumber}` },
  { tag: 'throw', side: other(winner), ...at(p), strength, text: `lost lead, ${by} ahead on move ${p.moveNumber}` },
];

const MINIATURE = 20;
const MARATHON = 80;

function findAll(game: Game, winner: Side | null, timeClass: string, stalemate: boolean): Found[] {
  const { plies } = game;
  if (!plies.length) return [];
  const boards = plies.map((p) => parseBoard(p.after));
  const last = plies.at(-1)!;
  const out: (Found | null)[] = [mate(plies, boards), ...underpromotions(plies), ...revealedChecks(plies, boards), ...endgames(plies, boards)];
  for (const side of ['w', 'b'] as const) {
    out.push(kingMarch(plies, boards, side), kingHunt(plies, boards, side), scramble(plies, side, timeClass), ...queenGiven(plies, boards, side, winner === side));
    const queens = plies.findIndex((p, i) => p.promotion === 'q' && p.color === side && boards[i]!.filter((b) => b?.type === 'q' && b.color === side).length > 1);
    if (queens >= 0) out.push({ tag: 'many-queens', side, ...at(plies[queens]!), strength: 30, text: `second queen on ${plies[queens]!.to}, move ${plies[queens]!.moveNumber}` });
  }
  plies.forEach((p, i) => {
    if (isEnPassant(p)) out.push({ tag: 'en-passant', side: p.color, ...at(p), strength: 20, text: `en passant on ${p.to}, move ${p.moveNumber}` });
    if (p.piece === 'n') {
      const targets = detectFork(boards[i]!, sqIndex(p.to))?.targets.map((t) => t.type);
      if (targets?.includes('k') && targets.includes('q'))
        out.push({ tag: 'royal-fork', side: p.color, ...at(p), strength: 40, text: `knight fork of king and queen on ${p.to}, move ${p.moveNumber}` });
    }
    const home = p.color === 'w' ? 'h7' : 'h2';
    const reply = plies[i + 1];
    if (p.piece === 'b' && p.to === home && p.captured === 'p' && p.san.includes('+') && reply?.piece === 'k' && reply.to === home)
      out.push({ tag: 'greek-gift', side: p.color, ...at(p), strength: winner === p.color ? 60 : 30, text: `bishop sacrifice on ${home}, move ${p.moveNumber}` });
  });
  const [w, b] = (['w', 'b'] as const).map((s) => plies.find((p) => p.color === s && castles(p)));
  if (w && b && kingside(w) !== kingside(b)) {
    const later = w.ply > b.ply ? w : b;
    out.push({ tag: 'opposite-castling', side: later.color, ...at(later), strength: 20, text: `castling to the opposite side on move ${later.moveNumber}` });
  }
  if (winner) {
    out.push(...comeback(plies, boards, winner), ...sacrifices(plies, boards, winner));
    const moves = Math.ceil(plies.length / 2);
    if (moves <= MINIATURE && moves > 2) out.push({ tag: 'miniature', side: winner, ...at(last), strength: 60 - moves * 2, text: `win in ${moves} moves` });
  }
  if (plies.length >= MARATHON * 2) out.push({ tag: 'marathon', side: last.color, ...at(last), strength: plies.length / 10, text: `game of ${Math.ceil(plies.length / 2)} moves` });
  if (stalemate) out.push({ tag: 'stalemate', side: last.color, ...at(last), strength: 30, text: `stalemate on move ${last.moveNumber}` });
  return out.filter((m) => m !== null);
}

const forPlayer = (found: Found[], me: Side): Moment[] => found.map(({ side, ...m }) => ({ ...m, who: (side === me ? 'me' : 'them') as Who }));

const winnerOf = (info: Pick<RecentGame, 'outcome' | 'userColor'>): Side | null =>
  info.outcome === 'draw' ? null : info.outcome === 'win' ? info.userColor : other(info.userColor);

export function detectMoments(game: Game, info: Pick<RecentGame, 'outcome' | 'userColor' | 'timeClass' | 'white' | 'black'>): Moment[] {
  const stalemate = info.white.result === 'stalemate' || info.black.result === 'stalemate';
  return forPlayer(findAll(game, winnerOf(info), info.timeClass, stalemate), info.userColor);
}

const LOST_BELOW = 10;
/** The moments only an analyzed game shows. */
export function engineMoments(game: Game, info: Pick<RecentGame, 'outcome' | 'userColor'>, review: Review): Moment[] {
  const out: Found[] = [];
  const winner = winnerOf(info);
  if (winner) {
    let worst: { i: number; win: number } | null = null;
    for (let i = 1; i < review.whiteWins.length; i++) {
      const white = review.whiteWins[i];
      if (white === undefined) continue;
      const win = winner === 'w' ? white : 100 - white;
      if (win <= LOST_BELOW && win < (worst?.win ?? 101)) worst = { i, win };
    }
    const p = worst && game.plies[worst.i - 1];
    if (worst && p) {
      const win = Math.round(worst.win);
      const move = `on move ${p.moveNumber}`;
      const strength = 60 - win;
      out.push(
        { tag: 'comeback', side: winner, ...at(p), strength, text: `comeback from a ${win}% chance of winning ${move}` },
        { tag: 'throw', side: other(winner), ...at(p), strength, text: `lost lead, from a ${100 - win}% chance of winning ${move}` },
      );
    }
  }
  for (const m of review.moves) {
    const p = m && game.plies[m.ply - 1];
    if (!p || (m.label !== 'brilliant' && m.label !== 'great')) continue;
    out.push({ tag: 'brilliant', side: m.color, ...at(p), strength: m.label === 'brilliant' ? 80 : 30, text: `${m.label} move ${m.san}, move ${p.moveNumber}`, kinds: [m.label] });
  }
  return forPlayer(out, info.userColor);
}

/** From Chess.com's opening link: ".../openings/Sicilian-Defense-Najdorf-Variation-6.Be3" → "sicilian defense najdorf variation". */
export function openingName(headers: Record<string, string>): string {
  const slug = headers.ECOUrl?.split('/openings/')[1];
  const name = slug ? slug.split(/[-.]*\d/)[0]!.replaceAll('-', ' ') : (headers.Opening ?? '');
  return name.toLowerCase().replace(/['’]/g, '').trim();
}

/** Null for a game that can't be read. */
export function indexGame(info: RecentGame, month: string): IndexedGame | null {
  try {
    const game = parsePgn(info.pgn);
    return {
      id: info.id,
      month,
      endTime: info.endTime,
      timeClass: info.timeClass,
      color: info.userColor,
      outcome: info.outcome,
      opponent: (info.userColor === 'w' ? info.black : info.white).username,
      opening: openingName(game.headers),
      moments: detectMoments(game, info),
    };
  } catch {
    return null;
  }
}
