import { uciLineToSan } from '../chessutil';

/** The tutorial's example: a real blunder to look at, then the mate that punishes it. */
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const EXAMPLE = uciLineToSan(START_FEN, ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6']);
/** Black's better third move, drawn as the review's arrow. */
export const BETTER = { from: 'g7', to: 'g6' } as const;
export const MATE = 'h5f7';

export const exampleFen = (index: number) => (index === 0 ? START_FEN : EXAMPLE[index - 1]!.after);
