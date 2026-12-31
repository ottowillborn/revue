import { Chess } from 'chess.js';
import type { RecentGame } from './chesscom';
import type { Game } from './types';

/** Chess.com's result codes in words. The other player's code is just "win". */
const ENDINGS: Record<string, string> = {
  checkmated: 'Checkmate',
  resigned: 'Resignation',
  timeout: 'Timeout',
  abandoned: 'Abandoned',
  agreed: 'Agreement',
  repetition: 'Repetition',
  stalemate: 'Stalemate',
  insufficient: 'Insufficient material',
  '50move': '50-move rule',
  timevsinsufficient: 'Timeout vs insufficient material',
};

/** Termination header wording (Chess.com, Lichess) → result code; first match wins. */
const TERMINATIONS: [RegExp, string][] = [
  [/time.*insufficient/, 'timevsinsufficient'],
  [/insufficient/, 'insufficient'],
  [/checkmate/, 'checkmated'],
  [/resign/, 'resigned'],
  [/abandon/, 'abandoned'],
  [/on time|time forfeit|timeout/, 'timeout'],
  [/agreement/, 'agreed'],
  [/repetition/, 'repetition'],
  [/stalemate/, 'stalemate'],
  [/50|fifty/, '50move'],
];

/** How a pasted game ended: its last position, else its Termination header. */
function codeFromGame(game: Game): string | null {
  const last = game.plies.at(-1);
  if (last) {
    const board = new Chess(last.after);
    if (board.isCheckmate()) return 'checkmated';
    if (board.isStalemate()) return 'stalemate';
  }
  // "Name won by resignation": skip the name, which could contain any of these words.
  const text = (game.headers.Termination ?? '').toLowerCase().replace(/^.*\b(?:won|drawn)\b/, '');
  return TERMINATIONS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** How a listed game ended ("Checkmate", "Resignation", …); null when nothing says. */
export function endingOf(info: Pick<RecentGame, 'white' | 'black'>, game: Game | null): string | null {
  const code = [info.white.result, info.black.result].find((r) => r in ENDINGS) ?? (game && codeFromGame(game));
  if (code) return ENDINGS[code]!;
  return game?.result === '*' ? 'Unfinished' : null;
}
