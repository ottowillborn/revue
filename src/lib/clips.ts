import check from '../assets/sounds/dry-fart.mp3';
import mate from '../assets/sounds/fartmemereloaded.mp3';
import loss from '../assets/sounds/lego-die.mp3';
import win from '../assets/sounds/gigachad-music.mp3';

/** What a recorded clip can be played for. */
export type ClipEvent = 'check' | 'mate' | 'win' | 'loss';

/** The meme sounds. `gain` evens out the recordings' very different loudness. */
export const MEME_CLIPS: Record<ClipEvent, { url: string; gain: number }> = {
  check: { url: check, gain: 0.5 },
  mate: { url: mate, gain: 0.4 },
  loss: { url: loss, gain: 0.8 },
  win: { url: win, gain: 0.3 },
};
