import type { RecentGame } from '../chesscom';
import { indexGame } from '../moments/detect';

/** Reads a month of games off the page's thread: hundreds of them take seconds. */
self.onmessage = (e: MessageEvent<{ id: number; month: string; games: RecentGame[] }>) => {
  const { id, month, games } = e.data;
  self.postMessage({ id, games: games.map((g) => indexGame(g, month)).filter((g) => g !== null) });
};
