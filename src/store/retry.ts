import { create } from 'zustand';
import type { Side } from '../lib/types';
import { RETRY_LABELS, LABEL_CONFIG } from '../lib/review/config';
import { winFor } from '../lib/review/win';
import { winLoss } from '../lib/review/accuracy';
import { playFromTo, type PlayedMove } from '../lib/chessutil';
import { getLiveEngine } from '../engine/instance';
import type { PositionEval } from '../engine/types';
import { explainAt } from '../lib/review/explain';
import { lineGame, tryFeedback, whyWrong } from '../lib/review/feedback';
import { useGame } from './game';
import { useReview } from './review';
import { useAnalysis } from './analysis';
import { useUi } from './ui';

export type RetryStatus = 'thinking' | 'checking' | 'correct' | 'wrong' | 'revealed' | 'done';

export interface Attempt extends PlayedMove {
  loss: number | null;
  /** Live evaluation of the position after the attempt (streams while checking). */
  ev: PositionEval | null;
  /** Why a wrong try is wrong, without giving the answer away. */
  why?: string;
}

interface RetryState {
  active: boolean;
  side: Side;
  /** Ply numbers to retry, in game order. */
  queue: number[];
  pos: number;
  status: RetryStatus;
  attempt: Attempt | null;
  hint: boolean;
  /** Plies solved without a hint or reveal. */
  clean: number[];
  /** Attempts made on the current ply. */
  tries: number;
  checkId: number;
  /** Set when the live engine could not check an attempt. */
  error: string | null;

  start: (side?: Side) => void;
  setSide: (side: Side) => void;
  exit: () => void;
  play: (from: string, to: string, promotion?: string) => void;
  showHint: () => void;
  reveal: () => void;
  next: () => void;
  retryCurrent: () => void;
}

function mistakesFor(side: Side): number[] {
  const review = useReview.getState().review;
  if (!review) return [];
  return review.moves.filter((m) => m && m.color === side && RETRY_LABELS.has(m.label)).map((m) => m!.ply);
}

export const currentPly = (s: Pick<RetryState, 'queue' | 'pos'>) => s.queue[s.pos];

export const useRetry = create<RetryState>((set, get) => ({
  active: false,
  side: 'w',
  queue: [],
  pos: 0,
  status: 'thinking',
  attempt: null,
  hint: false,
  clean: [],
  tries: 0,
  checkId: 0,
  error: null,

  start(side) {
    const s = side ?? get().side;
    const queue = mistakesFor(s);
    useUi.getState().exitLine();
    useGame.setState({ orientation: s === 'w' ? 'white' : 'black' });
    set({
      active: true,
      side: s,
      queue,
      pos: 0,
      status: queue.length ? 'thinking' : 'done',
      attempt: null,
      hint: false,
      clean: [],
      tries: 0,
      checkId: get().checkId + 1,
      error: null,
    });
    if (queue.length) useGame.getState().goto(queue[0]! - 1);
  },

  setSide(side) {
    get().start(side);
  },

  exit() {
    getLiveEngine().cancel();
    const ply = currentPly(get());
    set({ active: false, attempt: null, status: 'thinking', checkId: get().checkId + 1 });
    if (ply) useGame.getState().goto(ply);
  },

  play(from, to, promotion) {
    const st = get();
    const plyNo = currentPly(st);
    const game = useGame.getState().game;
    if (!game || !plyNo || (st.status !== 'thinking' && st.status !== 'wrong')) return;
    const ply = game.plies[plyNo - 1]!;
    const mv = playFromTo(ply.before, from, to, promotion);
    if (!mv) return;
    const review = useReview.getState().review?.moves[plyNo - 1];
    const beforeEval = useAnalysis.getState().evals[plyNo - 1];
    if (!review || !beforeEval) return;
    const checkId = st.checkId + 1;
    const tries = st.tries + 1;

    // The engine's first choice is accepted immediately; the game move is the known mistake.
    if (review.best && mv.uci === review.best.uci) {
      set({ checkId, tries, status: 'correct', attempt: { ...mv, loss: 0, ev: null }, clean: cleanAfter(st, plyNo, tries) });
      return;
    }
    if (mv.uci === ply.uci) {
      const explanation = explainAt(game, useReview.getState().review!, plyNo - 1);
      set({
        checkId,
        tries,
        status: 'wrong',
        attempt: {
          ...mv,
          loss: review.loss,
          ev: useAnalysis.getState().evals[plyNo] ?? null,
          why: explanation ? whyWrong({ ply, review, explanation }) : undefined,
        },
      });
      return;
    }

    set({ checkId, tries, status: 'checking', attempt: { ...mv, loss: null, ev: null }, error: null });
    const settings = useAnalysis.getState().settings;
    const winBefore = winFor(beforeEval.score, ply.color);
    void getLiveEngine().analyze(mv.after, { depth: settings.depth, movetimeMs: settings.movetimeMs, multiPv: 1 }, (ev, final) => {
      if (get().checkId !== checkId) return; // stale: another attempt or mode change
      if (!final) {
        set({ attempt: { ...mv, loss: null, ev } });
        return;
      }
      const loss = winLoss(winBefore, winFor(ev.score, ply.color), false);
      const ok = loss < LABEL_CONFIG.retryAcceptLoss;
      const cur = get();
      const why = ok ? undefined : whyWrong(tryFeedback(lineGame(ply.before, [mv.uci]), beforeEval, ev));
      set({
        status: ok ? 'correct' : 'wrong',
        attempt: { ...mv, loss, ev, why },
        clean: ok ? cleanAfter(cur, plyNo, tries) : cur.clean,
      });
    }).then((ev) => {
      // No result (engine failure): let the user try again instead of hanging.
      if (!ev && get().checkId === checkId && get().status === 'checking') {
        set({ status: 'thinking', attempt: null, error: 'The engine could not check that move. Try again.' });
      }
    });
  },

  showHint() {
    set({ hint: true });
  },

  reveal() {
    const plyNo = currentPly(get());
    const review = plyNo ? useReview.getState().review?.moves[plyNo - 1] : undefined;
    const game = useGame.getState().game;
    if (!review?.best || !game || !plyNo) return;
    const mv = playFromTo(game.plies[plyNo - 1]!.before, review.best.uci.slice(0, 2), review.best.uci.slice(2, 4), review.best.uci[4]);
    getLiveEngine().cancel();
    if (mv) set({ status: 'revealed', attempt: { ...mv, loss: 0, ev: null }, checkId: get().checkId + 1 });
  },

  next() {
    const st = get();
    getLiveEngine().cancel();
    const pos = st.pos + 1;
    if (pos >= st.queue.length) {
      set({ pos, status: 'done', attempt: null, hint: false, tries: 0, checkId: st.checkId + 1, error: null });
      return;
    }
    set({ pos, status: 'thinking', attempt: null, hint: false, tries: 0, checkId: st.checkId + 1, error: null });
    useGame.getState().goto(st.queue[pos]! - 1);
  },

  retryCurrent() {
    set({ status: 'thinking', attempt: null, error: null, checkId: get().checkId + 1 });
  },
}));

function cleanAfter(st: RetryState, plyNo: number, tries: number): number[] {
  return !st.hint && tries === 1 && !st.clean.includes(plyNo) ? [...st.clean, plyNo] : st.clean;
}

// A new game (or closing it) leaves retry mode.
useGame.subscribe((s, p) => {
  if (s.game !== p.game && useRetry.getState().active) useRetry.setState({ active: false, attempt: null });
});
