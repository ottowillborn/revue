import { Chess } from 'chess.js';
import type { Game } from '../types';
import type { RecentGame } from '../chesscom';
import type { Review } from '../review/review';
import type { Label } from '../review/config';
import { LABEL_CONFIG } from '../review/config';
import { causeOf } from '../review/causes';
import { explainAt } from '../review/explain';
import { bookKey, type OpeningBook } from '../review/book';
import { openingFamily, openingFromHeaders } from '../stats';
import type { MoveFeedback } from '../review/feedback';
import { newSchedule } from './schedule';
import { themeOf } from './themes';
import type { TrainItem, TrainMeta, TrainMove } from './types';

/** Labels that become puzzles. */
export const PUZZLE_LABELS: ReadonlySet<Label> = new Set<Label>(['mistake', 'miss', 'blunder']);
/** The opening drill looks at the first 12 moves each. */
export const DRILL_PLIES = 24;
/** Moves of the best line kept with a puzzle. */
const LINE_MOVES = 6;

export function trainMeta(info: RecentGame, game: Game): TrainMeta {
  const { eco, name } = openingFromHeaders(game.headers);
  const opponent = info.userColor === 'w' ? info.black.username : info.white.username;
  return {
    gameId: info.id,
    url: info.url,
    opponent,
    date: new Date(info.endTime * 1000).toISOString(),
    timeClass: info.timeClass || 'unknown',
    eco,
    opening: name,
    family: name ? openingFamily(name) : null,
  };
}

/** One puzzle per mistake, miss or blunder by the player who played `info.userColor`. */
export function extractPuzzles(info: RecentGame, username: string, game: Game, review: Review, now: number): TrainItem[] {
  const me = info.userColor;
  const meta = trainMeta(info, game);
  const out: TrainItem[] = [];
  review.moves.forEach((m, i) => {
    if (!m || m.color !== me || !PUZZLE_LABELS.has(m.label) || !m.best || m.best.uci === m.uci) return;
    const ply = game.plies[i]!;
    const line = (m.bestLine.length ? m.bestLine : [m.best]).slice(0, LINE_MOVES);
    const prev = game.plies[i - 1];
    const why = explainAt(game, review, i);
    const cause = why && causeOf(why.kind);
    out.push({
      id: `p:${info.id}:${ply.ply}`,
      kind: 'puzzle',
      username: username.toLowerCase(),
      ply: ply.ply,
      fen: ply.before,
      side: me,
      prev: prev ? { san: prev.san, uci: prev.uci } : undefined,
      played: { san: ply.san, uci: ply.uci },
      best: m.best,
      line,
      accept: [m.best.uci],
      label: m.label,
      ...(cause ? { cause } : {}),
      ...(m.hard === undefined ? {} : { hard: m.hard }),
      meta,
      createdAt: now,
      srs: newSchedule(now),
    });
  });
  return out;
}

/** Legal moves from `fen` that stay in the book. */
export function bookMoves(fen: string, book: OpeningBook): TrainMove[] {
  const chess = new Chess(fen);
  return chess
    .moves({ verbose: true })
    .filter((mv) => book.has(mv.after))
    .map((mv) => ({ san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? '') }));
}

/**
 * The game's opening-drill item, if any: the player's first move in the first
 * 12 that left the book (when the engine rated it below excellent and a book
 * move existed), or that lost at least a mistake's worth of expected points.
 */
export function extractOpeningDrill(
  info: RecentGame,
  username: string,
  game: Game,
  review: Review,
  book: OpeningBook,
  now: number,
): TrainItem | null {
  const me = info.userColor;
  let inBook = book.has(game.startFen) || game.plies.length === 0 || book.has(game.plies[0]!.after);
  const limit = Math.min(DRILL_PLIES, game.plies.length);
  for (let i = 0; i < limit; i++) {
    const ply = game.plies[i]!;
    const m = review.moves[i];
    const after = inBook && book.has(ply.after);
    if (ply.color === me) {
      let reason: TrainItem['reason'] | null = null;
      let best: TrainMove | null = null;
      let accept: string[] = [];
      // A book exit the engine rated best or excellent isn't worth drilling.
      if (inBook && !after && !(m && (m.playedBest || m.pointsLost < LABEL_CONFIG.excellentMaxLoss))) {
        const moves = bookMoves(ply.before, book);
        if (moves.length) {
          reason = 'left-book';
          best = (m?.best && moves.find((b) => b.uci === m.best!.uci)) || moves[0]!;
          accept = moves.map((b) => b.uci);
          if (m?.best && !accept.includes(m.best.uci)) accept.push(m.best.uci);
        }
      }
      if (!reason && m && !m.playedBest && m.best && m.pointsLost >= LABEL_CONFIG.inaccuracyMaxLoss) {
        reason = 'lost-ground';
        best = m.best;
        accept = [m.best.uci, ...(inBook ? bookMoves(ply.before, book).map((b) => b.uci) : [])];
      }
      if (reason && best) {
        const line = m?.best?.uci === best.uci && m.bestLine.length ? m.bestLine.slice(0, LINE_MOVES) : [best];
        return {
          id: `o:${username.toLowerCase()}:${me}:${bookKey(ply.before)}`,
          kind: 'opening',
          username: username.toLowerCase(),
          ply: ply.ply,
          fen: ply.before,
          side: me,
          startFen: game.startFen,
          setup: game.plies.slice(0, i).map((p) => ({ san: p.san, uci: p.uci })),
          played: { san: ply.san, uci: ply.uci },
          best,
          line,
          accept: [...new Set(accept)],
          label: m?.label ?? 'inaccuracy',
          reason,
          // Book moves are learned, not found: only lost ground can be hard.
          ...(reason === 'lost-ground' && m?.hard !== undefined ? { hard: m.hard } : {}),
          meta: trainMeta(info, game),
          createdAt: now,
          srs: newSchedule(now),
        };
      }
    }
    inBook = after;
  }
  return null;
}

/**
 * A re-extracted item keeps its schedule and creation time. A full review's
 * verdict on how hard it was outlives the quick pass, which runs again on every visit.
 */
export function mergeItem(existing: TrainItem | undefined, fresh: TrainItem): TrainItem {
  if (!existing) return fresh;
  const hard = fresh.hard ?? existing.hard;
  return { ...fresh, ...(hard === undefined ? {} : { hard }), createdAt: existing.createdAt, srs: existing.srs };
}

/** Whether the item is offered for training. */
export const isTrainable = (item: TrainItem) => !item.hard;

/** Whether a move (with its promotion piece, if any) solves the item. Any mate does. */
export function isAccepted(item: TrainItem, move: TrainMove): boolean {
  return item.accept.includes(move.uci) || move.san.endsWith('#');
}

/** Whether a move that isn't the listed answer may be as good. Not the one that was a mistake, nor where the book move is asked for. */
export const mayBeAsGood = (item: TrainItem, uci: string) => item.reason !== 'left-book' && uci !== item.played.uci;

/** The engine's verdict on such a move: next to nothing lost, and still a forced mate where one was there. */
export function isAsGood(item: TrainItem, { review, after }: Pick<MoveFeedback, 'review' | 'after'>): boolean {
  if (review.pointsLost >= LABEL_CONFIG.excellentMaxLoss) return false;
  if (themeOf(item) !== 'mate') return true;
  return after.score.type === 'mate' && after.score.winner === item.side;
}
