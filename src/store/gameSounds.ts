import type { Game, Side } from '../lib/types';
import { playClip, preloadClips, stopClips } from '../lib/sound';
import { useGame } from './game';
import { playerSide } from './player';
import { usePrefs } from './prefs';
import { useUi } from './ui';

/** Seconds the ending waits, so the last move's own sound is heard first. (Being mated has no clip of its own: the loss replaces it.) */
const AFTER_MATE = 2;
const AFTER_MOVE = 0.4;

/** How the game ended for `player`; null for draws and unfinished games. */
export function endingFor(game: Pick<Game, 'result'>, player: Side): 'win' | 'loss' | null {
  if (game.result !== '1-0' && game.result !== '0-1') return null;
  return (game.result === '1-0') === (player === 'w') ? 'win' : 'loss';
}

const memes = () => usePrefs.getState().sound && usePrefs.getState().memeSounds;

// Stepping onto the game's last move plays its ending; going anywhere else cuts it off.
useGame.subscribe((s, p) => {
  if (s.game === p.game && s.index === p.index) return;
  stopClips();
  if (!s.game || !memes()) return;
  if (s.game !== p.game) return preloadClips();
  const last = s.game.plies.length;
  if (!s.animate || s.index !== last || p.index !== last - 1) return;
  const ending = endingFor(s.game, playerSide() ?? (s.orientation === 'white' ? 'w' : 'b'));
  if (ending) playClip(ending, ending === 'win' && s.game.plies[last - 1]!.san.endsWith('#') ? AFTER_MATE : AFTER_MOVE);
});

useUi.subscribe((s, p) => {
  if (s.sideline && !p.sideline) stopClips();
});

usePrefs.subscribe((s, p) => {
  if (s.sound === p.sound && s.memeSounds === p.memeSounds) return;
  if (memes()) preloadClips();
  else stopClips();
});
if (memes()) preloadClips();
