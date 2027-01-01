import type { Game } from './types';

const VIEWS: Record<string, string> = { analyze: 'Analyze', feed: 'Puzzles', train: 'Train', ladder: 'Ladder', search: 'Find a game' };

/** The browser tab's title: names the page, for the tab bar, history and screen readers. */
export function pageTitle(p: { view: string; game: Pick<Game, 'headers'> | null; opening: string | null }): string {
  const { White, Black } = p.game?.headers ?? {};
  const page = p.game ? (White && Black ? `${White} vs ${Black}` : 'Review') : (p.opening ?? VIEWS[p.view]);
  return page ? `${page} · ReVue` : 'ReVue';
}
