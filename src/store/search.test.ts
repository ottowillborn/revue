import { beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import type { RecentGame } from '../lib/chesscom';
import { loadIndex, saveMonth } from '../lib/history/db';
import { indexGame } from '../lib/moments/detect';
import { searchGames } from '../lib/moments/query';
import { SAMPLE_PGN } from '../lib/sample';
import { useAccount } from './account';
import { useGame } from './game';
import { openSearch, searchDeps, useSearch } from './search';

const game = (id: string): RecentGame => ({
  id,
  url: '',
  pgn: SAMPLE_PGN,
  endTime: 1_790_000_000,
  timeClass: 'blitz',
  timeControl: '180',
  rated: true,
  white: { username: 'me', rating: 1500, result: 'win' },
  black: { username: 'foe', rating: 1500, result: 'checkmated' },
  userColor: 'w',
  outcome: 'win',
});

let asked: string[] = [];
let fail = '';
let now = Date.UTC(2027, 0, 15);
searchDeps.now = () => now;
searchDeps.months = async () => ['2026/11', '2026/12', '2027/01'].map((month) => ({ month, url: month }));
searchDeps.month = async (_player, url) => {
  asked.push(url);
  if (url === fail) throw new Error('rate-limited');
  return [game(url)];
};
searchDeps.index = async (month, games) => games.map((g) => indexGame(g, month)!);

const { load, ask, open, clear } = useSearch.getState();
beforeEach(async () => {
  await clear();
  asked = [];
  fail = '';
  now += 3_600_000;
  useSearch.setState({ player: null, query: null });
});

describe('searching a history', () => {
  it('reads it newest first, and only what is new the next time', async () => {
    await load('Me');
    expect(asked).toEqual(['2027/01', '2026/12', '2026/11']);
    expect(useSearch.getState()).toMatchObject({ status: 'ready', done: 3, total: 3, player: 'me' });
    expect((await loadIndex('me')).map((m) => [m.month, m.complete])).toEqual([['2026/11', true], ['2026/12', true], ['2027/01', false]]);
    asked = [];
    await load('me'); // just read
    expect(asked).toEqual([]);
    now += 3_600_000;
    await load('me');
    expect(asked).toEqual(['2027/01']);
    expect(useSearch.getState().games).toHaveLength(3);
  });

  it('keeps what was read when Chess.com stops answering, and goes on from there', async () => {
    fail = '2026/12';
    await load('me');
    expect(useSearch.getState()).toMatchObject({ status: 'error', error: 'rate-limited', done: 1 });
    expect(useSearch.getState().games).toHaveLength(1);
    fail = '';
    asked = [];
    await load('me');
    expect(asked).toEqual(['2027/01', '2026/12', '2026/11']);
    expect(useSearch.getState().status).toBe('ready');
  });

  it('reads saved months again when there are new moments to find, without asking for them', async () => {
    await load('me');
    for (const m of await loadIndex('me')) await saveMonth({ ...m, version: 0, games: [] }, null);
    useSearch.setState({ player: null });
    asked = [];
    await load('me');
    expect(asked).toEqual(['2027/01']);
    expect(useSearch.getState().games).toHaveLength(3);
  });

  it('finds a game and opens it at the moment', async () => {
    await load('me');
    openSearch('me', 'I sacked my queen');
    const { games, query } = useSearch.getState();
    const [hit] = searchGames(games, query!);
    expect(useAccount.getState().view).toBe('search');
    await open(hit!.game, hit!.moments[0]!.ply);
    expect(useGame.getState().index).toBe(31);
    expect(useGame.getState().game!.plies[30]!.san).toBe('Qb8+');
    useGame.getState().closeGame();
  });

  it('keeps filters for the next search, unless its text says otherwise', () => {
    openSearch('me', 'queen sacrifice I won');
    expect(useSearch.getState()).toMatchObject({ query: { outcome: 'win' }, filters: {}, sort: 'newest' });
    useSearch.getState().setFilter({ outcome: 'loss', color: 'b' });
    expect(useSearch.getState().query).not.toHaveProperty('outcome');
    expect(useSearch.getState().filters).toEqual({ outcome: 'loss', color: 'b' });
    ask('I ran the king');
    expect(useSearch.getState().filters).toEqual({ outcome: 'loss', color: 'b' });
    ask('ran the king as white');
    expect(useSearch.getState()).toMatchObject({ query: { color: 'w' }, filters: { outcome: 'loss' } });
    useSearch.getState().clearFilters();
    expect(useSearch.getState().filters).toEqual({});
    expect(useSearch.getState().query).toEqual({ moments: [{ tag: 'king-march', who: 'me' }] });
  });

  it('keeps a query changed by hand while games come in', async () => {
    ask('queen sacrifice');
    useSearch.getState().setQuery({ moments: [{ tag: 'queen-sac', who: 'them' }] });
    await load('me');
    expect(useSearch.getState().query).toEqual({ moments: [{ tag: 'queen-sac', who: 'them' }] });
  });
});
