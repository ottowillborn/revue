import { saveEngine } from '../lib/history/db';
import { engineMoments } from '../lib/moments/detect';
import { MOMENTS_VERSION } from '../lib/moments/types';
import { onGameReviewed } from '../lib/train/feed';

/** Keeps what the search can only know from the engine, as listed games are analyzed. Saved with no moments too: the game counts as analyzed. */
onGameReviewed((info, username, game, review) => {
  if (review.complete) void saveEngine(username.toLowerCase(), info.id, MOMENTS_VERSION, engineMoments(game, info, review));
});
