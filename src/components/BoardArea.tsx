import { useMemo, useState } from 'react';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Dests, Key } from '@lichess-org/chessground/types';
import { useGame } from '../store/game';
import { useAnalysis } from '../store/analysis';
import { useUi } from '../store/ui';
import { useDisplayed } from '../hooks/useDisplayed';
import { useLiveEval } from '../hooks/useLiveEval';
import { useShortcuts } from '../store/shortcuts';
import { describeBoard, isPromotion } from '../lib/boardText';
import { inCheck, turnOf } from '../lib/chessutil';
import { materialLead, takenPieces } from '../lib/captured';
import { scoreToCp, formatScore } from '../engine/score';
import { winPercent } from '../lib/review/win';
import { Chessboard } from './Chessboard';
import { EvalBar } from './EvalBar';
import { PlayerBar } from './PlayerBar';
import { Promotion } from './Promotion';
import { badgeSvg } from './labels';
import type { PositionEval } from '../engine/types';

type OnMove = (orig: Key, dest: Key, promotion?: string) => void;

interface Props {
  /** Override what the board shows (retry mode). */
  override?: {
    fen: string;
    lastMove?: [string, string];
    shapes: DrawShape[];
    dests?: Dests;
    movableColor?: 'white' | 'black';
    onMove?: OnMove;
    highlights?: Map<Key, string>;
    ev?: PositionEval | null;
    evPending?: boolean;
  };
  /** Legal moves for exploring from the displayed position. */
  dests?: Dests;
  onMove?: OnMove;
}

export function BoardArea({ override, dests, onMove }: Props) {
  const game = useGame((s) => s.game)!;
  const orientation = useGame((s) => s.orientation);
  const animate = useGame((s) => s.animate);
  const evals = useAnalysis((s) => s.evals);
  const line = useUi((s) => s.sideline);
  const d = useDisplayed();
  const live = useLiveEval(!override && d.inLine ? d.fen : null);

  const fen = override?.fen ?? d.fen;
  const lastMove = override ? override.lastMove : d.lastMove;
  const ev: PositionEval | null | undefined = override
    ? override.ev
    : d.inLine
      ? live.ev
      : d.gameIndex !== null
        ? evals[d.gameIndex]
        : null;
  const pending = override ? override.evPending : d.inLine && !live.final;

  const shapes = useMemo<DrawShape[]>(() => {
    if (override) return override.shapes;
    const out: DrawShape[] = [];
    // A line being shown: an arrow for its next move, before it is played.
    const next = line?.source === 'engine' ? line.moves[line.cursor] : undefined;
    if (line && next) {
      const key = line.cursor % 2 === 0;
      const brush = !key ? 'pmLine' : line.shows === 'punish' ? 'red' : 'pmBest';
      return [{ orig: next.uci.slice(0, 2) as Key, dest: next.uci.slice(2, 4) as Key, brush }];
    }
    if (d.inLine) {
      const best = live.ev?.lines[0]?.pv[0];
      if (best) out.push({ orig: best.slice(0, 2) as Key, dest: best.slice(2, 4) as Key, brush: 'pmLine' });
      return out;
    }
    if (d.move && d.ply) {
      if (!d.move.playedBest && d.move.best) {
        const u = d.move.best.uci;
        out.push({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: 'pmBest' });
      }
      out.push({ orig: d.ply.to as Key, customSvg: { html: badgeSvg(d.move.label) } });
    }
    return out;
    // live.ev identity changes per depth; only the best move matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [override, line, d.inLine, d.move, d.ply, live.ev?.lines[0]?.pv[0]]);

  const lm = useMemo(() => (lastMove ? (lastMove as Key[]) : undefined), [lastMove?.[0], lastMove?.[1]]);
  const check = useMemo(() => inCheck(fen), [fen]);
  const whiteWin = ev ? winPercent(scoreToCp(ev.score)) : null;
  const top = orientation === 'white' ? 'b' : 'w';
  const bottom = orientation === 'white' ? 'w' : 'b';
  const turn = turnOf(fen) === 'white' ? 'w' : 'b';
  const index = useGame((s) => s.index);
  const clockIndex = d.gameIndex ?? index;
  const overrideFen = override?.fen;
  const taken = useMemo(() => {
    // Retry shows the game position or one move from it.
    if (overrideFen !== undefined) return takenPieces(game, index, [overrideFen]);
    if (line) return takenPieces(game, line.baseIndex, line.moves.slice(0, line.cursor).map((m) => m.after));
    return takenPieces(game, clockIndex);
  }, [game, index, overrideFen, line, clockIndex]);
  const lead = useMemo(() => materialLead(fen), [fen]);

  const text = useMemo(() => describeBoard(fen), [fen]);
  const play = override ? override.onMove : onMove;
  // A pawn on the last rank, waiting for its piece. Dropped when the board moves on.
  const [promoting, setPromoting] = useState<{ fen: string; orig: Key; dest: Key } | null>(null);
  const [sync, setSync] = useState(0);
  const choosing = promoting?.fen === fen ? promoting : null;

  return (
    <div className="w-full">
      <div className="pl-[26px] sm:pl-7">
        <PlayerBar game={game} side={top} index={clockIndex} toMove={turn === top} taken={taken[top]} lead={top === 'w' ? lead : -lead} />
      </div>
      <div className="flex gap-1.5 sm:gap-2">
        <EvalBar whiteWin={whiteWin} text={ev ? formatScore(ev.score) : null} orientation={orientation} pending={pending} />
        <div className="board-square min-w-0 flex-1 overflow-hidden rounded-[3px] shadow-[0_6px_30px_rgba(0,0,0,0.45)]">
          <Chessboard
            fen={fen}
            orientation={orientation}
            turnColor={turnOf(fen)}
            lastMove={lm}
            check={check}
            animate={animate}
            silent={!override && d.previewing}
            shapes={shapes}
            dests={override ? override.dests : dests}
            movableColor={override ? override.movableColor : 'both'}
            onMove={(orig, dest) => {
              useShortcuts.getState().stopAutoplay();
              if (isPromotion(fen, orig, dest)) setPromoting({ fen, orig, dest });
              else play?.(orig, dest);
            }}
            sync={sync}
            highlights={override?.highlights}
          />
          {choosing && (
            <Promotion
              dest={choosing.dest}
              orientation={orientation}
              onPick={(piece) => {
                setPromoting(null);
                play?.(choosing.orig, choosing.dest, piece);
              }}
              onCancel={() => {
                setPromoting(null);
                setSync((n) => n + 1);
              }}
            />
          )}
        </div>
      </div>
      <div className="pl-[26px] sm:pl-7">
        <p className="sr-only">{text}</p>
        <PlayerBar game={game} side={bottom} index={clockIndex} toMove={turn === bottom} taken={taken[bottom]} lead={bottom === 'w' ? lead : -lead} />
      </div>
    </div>
  );
}
