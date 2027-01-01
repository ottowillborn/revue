import { useMemo, useState } from 'react';
import type { Key } from '@lichess-org/chessground/types';
import { describeBoard, isPromotion } from '../../lib/boardText';
import { inCheck, turnOf } from '../../lib/chessutil';
import { Chessboard, type ChessboardProps } from '../Chessboard';
import { Promotion } from '../Promotion';
import { PLAY_BOARD } from './shared';

type Props = Pick<ChessboardProps, 'fen' | 'orientation' | 'lastMove' | 'dests' | 'movableColor' | 'shapes'> & {
  /** `promotion` is the piece chosen for a pawn on the last rank. */
  onMove: (orig: Key, dest: Key, promotion?: string) => void;
  /** How the board is sized, where it isn't beside or above a play card. */
  className?: string;
};

/** The board of a puzzle or line being played. */
export function PlayBoard({ onMove, className = PLAY_BOARD, ...board }: Props) {
  const { fen, orientation } = board;
  const check = useMemo(() => inCheck(fen), [fen]);
  const text = useMemo(() => describeBoard(fen), [fen]);
  // A pawn waiting for its piece. Dropped when the board moves on.
  const [promoting, setPromoting] = useState<{ fen: string; orig: Key; dest: Key } | null>(null);
  const [sync, setSync] = useState(0);
  const choosing = promoting?.fen === fen ? promoting : null;
  return (
    <div className={className}>
      <div className="board-square overflow-hidden rounded-[3px] shadow-[0_6px_30px_rgba(0,0,0,0.45)]">
        <Chessboard
          {...board}
          turnColor={turnOf(fen)}
          check={check}
          animate
          sync={sync}
          onMove={(orig, dest) => {
            if (isPromotion(fen, orig, dest)) setPromoting({ fen, orig, dest });
            else onMove(orig, dest);
          }}
        />
        {choosing && (
          <Promotion
            dest={choosing.dest}
            orientation={orientation}
            onPick={(piece) => {
              setPromoting(null);
              onMove(choosing.orig, choosing.dest, piece);
            }}
            onCancel={() => {
              setPromoting(null);
              setSync((n) => n + 1);
            }}
          />
        )}
      </div>
      <p className="sr-only">{text}</p>
    </div>
  );
}
