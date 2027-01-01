import { Chess, type PieceSymbol } from 'chess.js';
import type { Outcome, RecentGame } from './chesscom';
import type { Side } from './types';

/**
 * A finished game as Chess.com's own game page gets it, from the browser
 * extension's "Review now". The format is undocumented, so nothing about it is
 * taken for granted: whatever can't be read makes the result null.
 */

// Two characters a move: from and to square, a1 = "a", b1 = "b", … h8 = "!".
// Past the squares come promotions: piece and direction instead of the target.
const TCN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*+=';
const PROMOTIONS = 'qnrb';

export interface RawMove {
  from: string;
  to: string;
  promotion?: PieceSymbol;
}

const square = (i: number) => 'abcdefgh'[i % 8]! + (Math.floor(i / 8) + 1);

/** Null for anything that isn't a list of standard moves. */
export function decodeMoves(text: string): RawMove[] | null {
  if (text.length % 2) return null;
  const moves: RawMove[] = [];
  for (let i = 0; i < text.length; i += 2) {
    const from = TCN.indexOf(text[i]!);
    let to = TCN.indexOf(text[i + 1]!);
    if (from < 0 || from > 63 || to < 0) return null;
    let promotion: PieceSymbol | undefined;
    if (to > 63) {
      promotion = PROMOTIONS[Math.floor((to - 64) / 3)] as PieceSymbol | undefined;
      if (!promotion) return null;
      to = from + (from < 16 ? -8 : 8) + ((to - 64) % 3) - 1;
      if (to < 0 || to > 63) return null;
    }
    moves.push({ from: square(from), to: square(to), ...(promotion ? { promotion } : {}) });
  }
  return moves;
}

/** Chess.com's classes: by the time a 40-move game takes. */
function timeClassOf(control: string): string {
  if (control.includes('/')) return 'daily';
  const [base = NaN, increment = 0] = control.split('+').map(Number);
  const total = base + 40 * increment;
  return Number.isNaN(total) ? '' : total < 180 ? 'bullet' : total < 600 ? 'blitz' : 'rapid';
}

/** Clock after each move in tenths of a second; null unless there is a plausible one for every move. */
function clocksOf(text: unknown, moves: number, control: string): number[] | null {
  if (typeof text !== 'string') return null;
  const clocks = text.split(',').map(Number);
  const [base = NaN, increment = 0] = control.split('+').map(Number);
  const most = (base + increment * moves) * 10;
  return clocks.length === moves && clocks.every((c) => c >= 0 && c <= most) ? clocks : null;
}

function clock(tenths: number): string {
  const s = Math.floor(tenths / 10);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}.${tenths % 10}`;
}

/**
 * List info for the game `key` ("live/123"). `username`: whose game it is;
 * when they aren't in it (or unknown), it's `bottom`'s, the side at the bottom
 * of Chess.com's board. `at`: when it ended, ms.
 */
export function pageGame(key: string, data: unknown, opts: { username: string; bottom: Side; at: number }): RecentGame | null {
  const raw = (data as { game?: Record<string, unknown> } | null)?.game;
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries((raw?.pgnHeaders as Record<string, unknown> | null | undefined) ?? {})) {
    if (/^\w+$/.test(k) && (typeof v === 'string' || typeof v === 'number')) headers[k] = String(v);
  }
  const { White, Black, Result = '*' } = headers;
  // Variants have rules ReVue's board can't follow.
  if (!White || !Black || typeof raw?.moveList !== 'string' || (headers.Variant && !/^(standard|chess)$/i.test(headers.Variant))) return null;
  const moves = decodeMoves(raw.moveList);
  if (!moves?.length) return null;

  const control = headers.TimeControl ?? '';
  const clocks = clocksOf(raw.moveTimestamps, moves.length, control);
  let pgn: string;
  try {
    const chess = headers.FEN ? new Chess(headers.FEN) : new Chess();
    for (const [k, v] of Object.entries(headers)) chess.setHeader(k, v);
    moves.forEach((m, i) => {
      chess.move(m);
      if (clocks) chess.setComment(`[%clk ${clock(clocks[i]!)}]`);
    });
    pgn = chess.pgn();
  } catch {
    return null; // An illegal move: not the format we think it is.
  }

  const me = opts.username.toLowerCase();
  const userColor: Side = White.toLowerCase() === me ? 'w' : Black.toLowerCase() === me ? 'b' : opts.bottom;
  const outcome: Outcome = Result === '1-0' ? (userColor === 'w' ? 'win' : 'loss') : Result === '0-1' ? (userColor === 'b' ? 'win' : 'loss') : 'draw';
  return {
    // The public API's id when it is there, so the list knows the game.
    id: typeof raw.uuid === 'string' ? raw.uuid : key,
    url: `https://www.chess.com/game/${key}`,
    pgn,
    endTime: Math.floor(opts.at / 1000),
    timeClass: timeClassOf(control),
    timeControl: control,
    rated: raw.isRated === true,
    white: { username: White, rating: Number(headers.WhiteElo) || 0, result: '' },
    black: { username: Black, rating: Number(headers.BlackElo) || 0, result: '' },
    userColor,
    outcome,
  };
}
