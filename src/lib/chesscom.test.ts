import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChessComError, TIMEOUT_MS, fetchRecentGames, isValidUsername, toRecentGames } from './chesscom';

const raw = (over: Record<string, unknown> = {}) => ({
  url: 'https://www.chess.com/game/live/1',
  uuid: 'u1',
  pgn: '[White "Alice"]\n[Black "Bob"]\n\n1. e4 e5 *',
  end_time: 1_700_000_000,
  time_class: 'blitz',
  time_control: '180',
  rated: true,
  rules: 'chess',
  white: { username: 'Alice', rating: 1500, result: 'win' },
  black: { username: 'Bob', rating: 1480, result: 'resigned' },
  ...over,
});

describe('toRecentGames', () => {
  it('maps colour and outcome from the searched player’s side, case-insensitively', () => {
    const [a] = toRecentGames([raw()], 'alice');
    expect(a).toMatchObject({ id: 'u1', userColor: 'w', outcome: 'win', timeClass: 'blitz' });
    const [b] = toRecentGames([raw()], 'BOB');
    expect(b).toMatchObject({ userColor: 'b', outcome: 'loss' });
  });

  it('treats draw codes as draws', () => {
    for (const code of ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']) {
      const g = raw({ white: { username: 'Alice', rating: 1, result: code }, black: { username: 'Bob', rating: 1, result: code } });
      expect(toRecentGames([g], 'alice')[0]!.outcome).toBe('draw');
    }
  });

  it('drops variants, games without PGN and games the player isn’t in; sorts newest first', () => {
    const out = toRecentGames(
      [
        raw({ uuid: 'old', end_time: 1 }),
        raw({ uuid: 'variant', rules: 'chess960' }),
        raw({ uuid: 'nopgn', pgn: undefined }),
        raw({ uuid: 'other', white: { username: 'Carol' } }),
        raw({ uuid: 'new', end_time: 2 }),
      ],
      'alice',
    );
    expect(out.map((g) => g.id)).toEqual(['new', 'old']);
  });
});

describe('isValidUsername', () => {
  it('accepts chess.com style names', () => {
    expect(isValidUsername('Hikaru')).toBe(true);
    expect(isValidUsername(' @magnus_carlsen ')).toBe(true);
    expect(isValidUsername('ab')).toBe(false);
    expect(isValidUsername('bad name')).toBe(false);
    expect(isValidUsername('../etc')).toBe(false);
  });
});

describe('fetchRecentGames', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const archive = (m: string) => `https://api.chess.com/pub/player/alice/games/2026/${m}`;

  it('returns games to keep past the limit', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ games: [5, 4, 3, 2, 1].map((n) => raw({ uuid: `u${n}`, end_time: n })) }) }));
    const games = await fetchRecentGames('alice', { limit: 2, keep: (g) => g.id === 'u2' });
    expect(games.map((g) => g.id)).toEqual(['u5', 'u4', 'u2']);
  });

  it('needs one request when this month has enough games', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 15), toFake: ['Date'] });
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return Response.json({ games: [raw({ uuid: 'a', end_time: 1 }), raw({ uuid: 'b', end_time: 2 })] });
    });
    expect((await fetchRecentGames('Alice', { limit: 2 })).map((g) => g.id)).toEqual(['b', 'a']);
    expect(calls).toEqual([archive('12')]);
  });

  it('falls back to the archive list when there are no games this month', async () => {
    vi.useFakeTimers({ now: Date.UTC(2027, 0, 1), toFake: ['Date'] });
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/2027/01')) return new Response('', { status: 404 });
      if (url.endsWith('/archives')) return Response.json({ archives: [archive('12')] });
      return Response.json({ games: [raw({ uuid: 'dec' })] });
    });
    expect((await fetchRecentGames('Alice')).map((g) => g.id)).toEqual(['dec']);
  });

  it('reads archives newest first until it has enough games', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 15), toFake: ['Date'] });
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      if (url.endsWith('/archives')) return Response.json({ archives: [archive('10'), archive('11'), archive('12')] });
      const month = url.slice(-2);
      const games = Array.from({ length: 3 }, (_, i) => raw({ uuid: `${month}-${i}`, end_time: Number(month) * 100 + i }));
      return Response.json({ games });
    });
    const games = await fetchRecentGames('Alice', { limit: 5 });
    // This month isn't fetched twice.
    expect(calls).toEqual([archive('12'), 'https://api.chess.com/pub/player/alice/games/archives', archive('11')]);
    expect(games.map((g) => g.id)).toEqual(['12-2', '12-1', '12-0', '11-2', '11-1']);
  });

  it('names a missing player and ignores archive URLs off the API host', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    await expect(fetchRecentGames('nobody')).rejects.toThrow('No Chess.com player named “nobody”.');

    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      if (!url.endsWith('/archives')) return new Response('', { status: 404 });
      return Response.json({ archives: ['https://evil.example/x'] });
    });
    expect(await fetchRecentGames('alice')).toEqual([]);
    expect(calls.every((u) => u.startsWith('https://api.chess.com/'))).toBe(true);
  });

  it('gives up on an answer that never comes, and on one that isn’t data', async () => {
    vi.useFakeTimers();
    const hang = (_url: string, { signal }: RequestInit) => new Promise((_res, rej) => signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));
    vi.stubGlobal('fetch', hang);
    const slow = expect(fetchRecentGames('alice')).rejects.toThrow(/taking too long/);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    await slow;
    // Stopped by the caller: not an error to show.
    const abort = new AbortController();
    const stopped = expect(fetchRecentGames('alice', { signal: abort.signal })).rejects.toThrow('aborted');
    abort.abort();
    await stopped;
    vi.stubGlobal('fetch', async () => new Response('<html>Sign in</html>'));
    await expect(fetchRecentGames('alice')).rejects.toThrow(/couldn’t be read/);
  });

  it('reports network failures and rate limits plainly', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(fetchRecentGames('alice')).rejects.toBeInstanceOf(ChessComError);
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }));
    await expect(fetchRecentGames('alice')).rejects.toThrow(/rate-limiting/);
  });
});
