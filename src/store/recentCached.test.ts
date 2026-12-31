import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { EnginePool } from '../engine/pool';
import { FakeTransport } from '../test/fakeEngine';
import { ChessComError, type RecentGame } from '../lib/chesscom';
import { REFRESH_ON_RETURN_MS, recentDeps, startAutoRefresh, useRecent } from './recent';
import { saveSavedList, useSaved } from './saved';

function recent(id: string, endTime: number): RecentGame {
  return {
    id,
    url: '',
    pgn: '[White "W"]\n[Black "Duke"]\n\n1. e4 e5 2. Nf3 Nc6 *',
    endTime,
    timeClass: 'blitz',
    timeControl: '180',
    rated: true,
    white: { username: 'W', rating: 2000, result: 'win' },
    black: { username: 'Duke', rating: 1800, result: 'checkmated' },
    userColor: 'b',
    outcome: 'loss',
  };
}

const ids = () => useRecent.getState().entries.map((e) => e.info.id);

/** A fetch the test answers by hand. */
function heldFetch() {
  let resolve!: (g: RecentGame[]) => void;
  let reject!: (e: Error) => void;
  const answer = new Promise<RecentGame[]>((res, rej) => ([resolve, reject] = [res, rej]));
  recentDeps.fetch = () => answer;
  return { resolve, reject };
}

describe('searching a player whose list is saved', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    const pool = new EnginePool(() => new FakeTransport(), 2);
    recentDeps.pool = () => pool;
    saveSavedList('duke', [recent('a', 1)]);
  });
  afterEach(() => {
    useRecent.getState().clear();
    vi.unstubAllGlobals();
  });

  it('shows it at once, then adds the new games', async () => {
    const f = heldFetch();
    const search = useRecent.getState().search('Duke');
    expect(useRecent.getState()).toMatchObject({ status: 'ready', refreshing: true });
    expect(useSaved.getState().showingSaved).toBe(false);
    expect(ids()).toEqual(['a']);
    f.resolve([recent('b', 2), recent('a', 1)]);
    await search;
    expect(useRecent.getState().refreshing).toBe(false);
    expect(ids()).toEqual(['b', 'a']);
  });

  it('keeps it, marked offline, when Chess.com can’t be reached', async () => {
    const f = heldFetch();
    const search = useRecent.getState().search('duke');
    f.reject(new ChessComError('Couldn’t reach Chess.com.'));
    await search;
    expect(ids()).toEqual(['a']);
    expect(useRecent.getState()).toMatchObject({ status: 'ready', refreshing: false });
    expect(useSaved.getState().showingSaved).toBe(true);
  });

  it('drops it when the player no longer exists', async () => {
    const f = heldFetch();
    const search = useRecent.getState().search('duke');
    f.reject(new ChessComError('No Chess.com player named “duke”.'));
    await search;
    expect(useRecent.getState()).toMatchObject({ status: 'error', refreshing: false, entries: [] });
  });

  it('never shows another player’s list', () => {
    heldFetch();
    void useRecent.getState().search('someone');
    expect(useRecent.getState()).toMatchObject({ status: 'loading', entries: [] });
  });

  it('checks again on coming back to the tab, but not right after a check', async () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('document', doc);
    const stop = startAutoRefresh();
    const fetch = vi.fn(async () => [recent('a', 1)]);
    recentDeps.fetch = fetch;
    await useRecent.getState().search('duke');
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(fetch).toHaveBeenCalledTimes(1);
    useRecent.setState({ checkedAt: Date.now() - REFRESH_ON_RETURN_MS });
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(fetch).toHaveBeenCalledTimes(2);
    stop();
  });
});
