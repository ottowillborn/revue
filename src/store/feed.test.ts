import { beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import type { TrainItem } from '../lib/train/types';
import { NO_PROGRESS, type FeedPuzzle } from '../lib/feed/feed';
import { NO_FILTER } from '../lib/feed/filter';
import { feedDeps, useFeed } from './feed';
import { trainDeps, useTrain } from './train';
import { useRecent } from './recent';

const NOW = new Date(2027, 0, 10, 12).getTime();
trainDeps.now = () => NOW;
trainDeps.load = async () => [];
const saved: TrainItem[] = [];
trainDeps.save = async (items) => void saved.push(...items);
feedDeps.random = () => 0;
feedDeps.band = async (rating) =>
  Array.from({ length: 20 }, (_, i): FeedPuzzle => ({ id: `${rating}-${i}`, rating: rating + i, motif: i % 2 ? 'pin' : 'fork', fen: '', moves: [] }));

const own = (id: string, due: number) =>
  ({ id, kind: 'puzzle', username: 'me', createdAt: 1, srs: { box: 1, due, seen: 1, correct: 1 }, meta: {} }) as unknown as TrainItem;

beforeEach(() => {
  saved.length = 0;
  useRecent.setState({ listedFor: 'me', username: 'me' });
  useTrain.setState({ items: [] });
  useFeed.setState({ player: null, cards: [], results: {}, index: 0, progress: NO_PROGRESS, error: false, filter: NO_FILTER, ended: false });
});
const { fill, goTo, answer, setFilter } = useFeed.getState();

describe('the feed', () => {
  it('stays ahead of the player, without repeats', async () => {
    await fill();
    expect(useFeed.getState().cards).toHaveLength(3);
    for (let i = 1; i < 30; i++) {
      goTo(i);
      await fill();
    }
    const ids = useFeed.getState().cards.map((c) => (c.kind === 'lichess' ? c.puzzle.id : ''));
    expect(ids).toHaveLength(32);
    expect(new Set(ids).size).toBe(32);
  });

  it('mixes in own mistakes that are due, and reschedules them', async () => {
    useTrain.setState({ items: [own('due', NOW - 1), own('later', NOW + 9 * 86_400_000)] });
    await fill();
    goTo(2);
    await fill();
    const mine = useFeed.getState().cards.filter((c) => c.kind === 'own');
    expect(mine.map((c) => c.kind === 'own' && c.item.id)).toEqual(['due']);
    answer(mine[0]!.key, true);
    answer(mine[0]!.key, false); // only the first answer counts
    expect(saved.map((i) => [i.id, i.srs.box])).toEqual([['due', 2]]);
    expect(useFeed.getState().progress).toMatchObject({ combo: 1, played: 1, rating: NO_PROGRESS.rating });
  });

  it('starts over with only the kind asked for', async () => {
    useTrain.setState({ items: [own('due', NOW - 1)] });
    await fill();
    goTo(1);
    setFilter({ show: 'pins', level: 'auto' });
    expect(useFeed.getState()).toMatchObject({ index: 0, cards: [] });
    for (let i = 1; i < 30; i++) {
      await fill();
      goTo(i);
    }
    await fill();
    const { cards } = useFeed.getState();
    expect(cards.length).toBeGreaterThan(25);
    expect(cards.every((c) => c.kind === 'lichess' && c.puzzle.motif === 'pin')).toBe(true);
  });

  it('shows the feed chosen last when it changes while loading', async () => {
    const loading = fill();
    setFilter({ show: 'pins', level: 'auto' });
    setFilter({ show: 'forks', level: 'auto' });
    await loading;
    await fill();
    const { cards } = useFeed.getState();
    expect(cards).toHaveLength(3);
    expect(cards.every((c) => c.kind === 'lichess' && c.puzzle.motif === 'fork')).toBe(true);
  });

  it('shows all own mistakes, due ones first, and then ends', async () => {
    useTrain.setState({ items: [own('later', NOW + 9 * 86_400_000), own('soon', NOW + 2 * 86_400_000), own('due', NOW - 1)] });
    setFilter({ show: 'own', level: 'auto' });
    await fill();
    goTo(2);
    await fill();
    expect(useFeed.getState().cards.map((c) => c.kind === 'own' && c.item.id)).toEqual(['due', 'soon', 'later']);
    expect(useFeed.getState().ended).toBe(true);
    goTo(3); // the end is a card of its own
    goTo(4);
    expect(useFeed.getState().index).toBe(3);
  });

  it('is easier or harder when asked', async () => {
    const first = async (level: 'easier' | 'auto' | 'harder') => {
      setFilter({ show: 'lichess', level });
      await fill();
      const c = useFeed.getState().cards[0]!;
      return c.kind === 'lichess' ? c.puzzle.rating : 0;
    };
    const [easier, auto, harder] = [await first('easier'), await first('auto'), await first('harder')];
    expect(easier).toBeLessThan(auto);
    expect(harder).toBeGreaterThan(auto);
  });

  it('swiping past a card costs nothing', async () => {
    await fill();
    goTo(1);
    expect(useFeed.getState()).toMatchObject({ index: 1, results: {}, progress: NO_PROGRESS });
  });

  it('starts over for another player', async () => {
    await fill();
    answer(useFeed.getState().cards[0]!.key, true);
    useRecent.setState({ listedFor: 'other' });
    await fill();
    expect(useFeed.getState()).toMatchObject({ player: 'other', index: 0, results: {}, progress: { played: 0 } });
  });

  it('says when puzzles can’t be loaded, and tries again', async () => {
    const band = feedDeps.band;
    feedDeps.band = () => Promise.reject(new Error('offline'));
    useRecent.setState({ listedFor: 'third' });
    // Bands already loaded are kept, so ask for one that wasn't.
    useFeed.setState({ player: 'third', cards: [], progress: NO_PROGRESS });
    localStorageLess(2300);
    await fill();
    expect(useFeed.getState().error).toBe(true);
    feedDeps.band = band;
    await fill();
    expect(useFeed.getState()).toMatchObject({ error: false });
    expect(useFeed.getState().cards.length).toBeGreaterThan(0);
  });
});

/** Progress read back at `rating`. */
function localStorageLess(rating: number) {
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => JSON.stringify({ rating }), setItem() {} };
}
