import { describe, expect, it } from 'vitest';
import { SAMPLE_PGN } from './sample';
import { parsePgn } from './pgn';
import type { RecentGame } from './chesscom';
import {
  OPENED_LIMIT,
  addOpened,
  gameToPgn,
  localRecentGame,
  parseList,
  parseOpened,
  savedEntries,
  serializeList,
  serializeOpened,
} from './saved';

function rg(id: string): RecentGame {
  return {
    id,
    url: '',
    pgn: SAMPLE_PGN,
    endTime: 10,
    timeClass: 'blitz',
    timeControl: '180',
    rated: true,
    white: { username: 'a', rating: 1500, result: 'win' },
    black: { username: 'b', rating: 1400, result: 'resigned' },
    userColor: 'w',
    outcome: 'win',
  };
}

describe('saved games', () => {
  it('round-trips a list and rejects bad input', () => {
    const list = { username: 'duke', savedAt: 123, games: [rg('x'), rg('y')] };
    expect(parseList(serializeList(list))).toEqual(list);
    expect(parseList(null)).toBeNull();
    expect(parseList('not json')).toBeNull();
    expect(parseList(JSON.stringify({ v: 0, username: 'duke', games: [] }))).toBeNull();
    // Malformed games are dropped, the rest kept.
    const text = JSON.stringify({ v: 1, username: 'duke', savedAt: 1, games: [rg('ok'), { id: 'bad' }, null] });
    expect(parseList(text)!.games.map((g) => g.id)).toEqual(['ok']);
  });

  it('keeps opened games newest first, once each, capped', () => {
    let list: RecentGame[] = [];
    for (let i = 0; i < OPENED_LIMIT + 5; i++) list = addOpened(list, rg(String(i)));
    list = addOpened(list, rg('3'));
    expect(list).toHaveLength(OPENED_LIMIT);
    expect(list[0]!.id).toBe('3');
    expect(list.filter((g) => g.id === '3')).toHaveLength(1);
    expect(parseOpened(serializeOpened(list))).toEqual(list);
    expect(parseOpened('{')).toEqual([]);
  });

  it('lists saved games then opened ones not already listed', () => {
    const merged = savedEntries({ username: 'd', savedAt: 0, games: [rg('a'), rg('b')] }, [rg('b'), rg('c')]);
    expect(merged.map((g) => g.id)).toEqual(['a', 'b', 'c']);
    expect(savedEntries(null, [rg('c')]).map((g) => g.id)).toEqual(['c']);
  });

  it('turns a pasted game back into PGN that parses to the same game', () => {
    const game = parsePgn(SAMPLE_PGN);
    const again = parsePgn(gameToPgn(game));
    expect(again.key).toBe(game.key);
    expect(again.white).toBe(game.white);
    expect(again.result).toBe(game.result);

    const fromFen = parsePgn('[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1"]\n[SetUp "1"]\n\n1... Kd7 2. e4 *');
    expect(parsePgn(gameToPgn(fromFen)).key).toBe(fromFen.key);

    const local = localRecentGame(game, 0);
    expect(local.id).toMatch(/^local:[0-9a-f]{8}$/);
    expect(local.id).toBe(localRecentGame(again, 0).id);
    expect(parsePgn(local.pgn).key).toBe(game.key);
    expect(parseList(serializeList({ username: 'x', savedAt: 0, games: [local] }))!.games).toHaveLength(1);
  });
});
