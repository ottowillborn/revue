import { describe, expect, it } from 'vitest';
import { isEmpty, momentText, parseQuery, searchGames, spans, type MomentQuery, type Sort } from './query';
import type { IndexedGame, Moment } from './types';

const NOW = new Date(2027, 0, 15, 12).getTime();
const game = (id: string, over: Partial<IndexedGame> = {}): IndexedGame => ({
  id,
  month: '2026/12',
  endTime: new Date(2026, 11, 10).getTime() / 1000,
  timeClass: 'blitz',
  color: 'w',
  outcome: 'win',
  opponent: 'Foe',
  opening: 'sicilian defense najdorf variation',
  moments: [],
  ...over,
});
const moment = (tag: Moment['tag'], over: Partial<Moment> = {}): Moment => ({ tag, who: 'me', ply: 1, fen: '', strength: 10, text: '', ...over });
const games = [game('a'), game('b', { opponent: 'MagnusCarlsen', opening: 'kings gambit accepted' })];
const parse = (t: string) => parseQuery(t, games, NOW);

describe('understanding a search', () => {
  const cases: [string, MomentQuery[]][] = [
    ['find me a game where I ran the king', [{ tag: 'king-march', who: 'me' }]],
    ['my king walked up the board', [{ tag: 'king-march', who: 'me' }]],
    ['his king ran across the board', [{ tag: 'king-march', who: 'them' }]],
    ['I chased his king', [{ tag: 'king-hunt', who: 'me' }]],
    ['my king got hunted down', [{ tag: 'king-hunt', who: 'them' }]],
    ['where I sacked my queen', [{ tag: 'queen-sac', who: 'me' }]],
    ['he sacrificed his queen', [{ tag: 'queen-sac', who: 'them' }]],
    ['I hung my queen', [{ tag: 'queen-loss', who: 'me' }]],
    ['I won his queen', [{ tag: 'queen-loss', who: 'them' }]],
    ['smothered mate', [{ tag: 'mate', who: 'me', kind: 'smothered' }]],
    ['got back rank mated', [{ tag: 'mate', who: 'them', kind: 'back-rank' }]],
    ['checkmate with a pawn', [{ tag: 'mate', who: 'me', kind: 'pawn' }]],
    ['promoted to a knight', [{ tag: 'underpromotion', who: 'me', kind: 'knight' }]],
    ['won with 2 seconds left', [{ tag: 'time-scramble', who: 'me', ms: 2999 }]],
    ['came back from losing', [{ tag: 'comeback', who: 'me' }]],
    ['I lost a winning game', [{ tag: 'throw', who: 'me' }]],
    ['castled opposite sides', [{ tag: 'opposite-castling', who: null }]],
    ['forked king and queen', [{ tag: 'royal-fork', who: 'me' }]],
    ['won with a rook sacrifice', [{ tag: 'sacrifice', who: 'me', kind: 'rook' }]],
    ['I sacked the exchange', [{ tag: 'sacrifice', who: 'me', kind: 'exchange' }]],
    ['won a rook endgame', [{ tag: 'endgame', who: null, kind: 'rook' }]],
    ['king and pawn ending', [{ tag: 'endgame', who: null, kind: 'pawn' }]],
    ['discovered check', [{ tag: 'discovered-check', who: 'me' }]],
    ['won with a double check', [{ tag: 'double-check', who: 'me' }]],
    ['took en passant', [{ tag: 'en-passant', who: 'me' }]],
    ['my best move', [{ tag: 'brilliant', who: 'me' }]],
  ];
  it.each(cases)('%s', (text, moments) => expect(parse(text).moments).toEqual(moments));

  it('names the words it can do nothing with, and only those', () => {
    expect(parse('games where I trapped his rook and won')).toEqual({ moments: [], outcome: 'win', unknown: 'trapped rook' });
    expect(parse('I ran the king through a windmill')).toMatchObject({ moments: [{ tag: 'king-march' }], unknown: 'through windmill' });
    expect(parse('beat somebody in blitz')).toMatchObject({ outcome: 'win', timeClass: 'blitz', unknown: 'somebody' });
    for (const [text] of cases) expect([text, parse(text).unknown]).toEqual([text, undefined]);
  });

  it('reads the filters around a moment', () => {
    expect(parse('blitz games I won as black last month')).toMatchObject({ moments: [], outcome: 'win', color: 'b', timeClass: 'blitz', played: { text: 'Last month' } });
    expect(parse('I ran the king against magnus')).toMatchObject({ moments: [{ tag: 'king-march' }], opponent: 'magnuscarlsen' });
  });

  it('keeps a month, an opening and an opponent apart from a moment', () => {
    // No king's march.
    expect(parse('king’s gambit in march')).toEqual({ moments: [], opening: 'kings gambit', played: expect.objectContaining({ text: 'March 2026' }) });
    expect(parse('najdorf with a queen sacrifice')).toMatchObject({ opening: 'najdorf', moments: [{ tag: 'queen-sac' }] });
    expect(parse('against the sicilian')).toEqual({ moments: [], opening: 'sicilian' });
  });

  it('says when it understood nothing', () => {
    expect(isEmpty(parse('the one with the weather'))).toBe(true);
    expect(parse('the one with the weather').unknown).toBe('weather');
    expect(isEmpty(parse('   '))).toBe(true);
  });

  it('names what it looks for', () => {
    expect(momentText({ tag: 'mate', who: 'me', kind: 'pawn' })).toBe('Mate with a pawn');
    expect(momentText({ tag: 'mate', who: 'me', kind: 'back-rank' })).toBe('Back-rank mate');
    expect(momentText({ tag: 'time-scramble', who: 'me', ms: 2999 })).toBe('Under 3 seconds');
  });
});

describe('searching', () => {
  const all = [
    game('weak', { moments: [moment('king-march', { strength: 30 })] }),
    game('strong', { endTime: 1, moments: [moment('king-march', { strength: 60 }), moment('mate', { kinds: ['rook'] })] }),
    game('lost', { outcome: 'loss', moments: [moment('king-march', { strength: 50 })] }),
    game('theirs', { moments: [moment('king-march', { who: 'them', strength: 90 })] }),
    game('none'),
  ];
  const ids = (q: Parameters<typeof searchGames>[1], sort?: Sort) => searchGames(all, q, undefined, sort).map((h) => h.game.id);

  it('puts the newest first, unless asked otherwise', () => {
    const march = { moments: [{ tag: 'king-march' as const, who: 'me' as const }] };
    expect(ids(march)).toEqual(['weak', 'lost', 'strong']);
    expect(ids(march, 'oldest')[0]).toBe('strong');
  });
  it('offers the years there are games in', () => {
    const offered = spans(all, NOW);
    expect(offered.map((s) => s.text)).toEqual(['Last 7 days', 'Last 30 days', 'Last 90 days', '2026', '1970']);
    expect(ids({ moments: [], played: offered[0] })).toEqual([]);
    expect(ids({ moments: [], played: offered[2] })).toHaveLength(4);
  });
  it('can rank the most striking first, one the game was lost by later', () => {
    expect(ids({ moments: [{ tag: 'king-march', who: 'me' }] }, 'striking')).toEqual(['strong', 'weak', 'lost']);
  });
  it('wants every part of the query', () => {
    expect(ids({ moments: [{ tag: 'king-march', who: 'me' }, { tag: 'mate', who: 'me', kind: 'rook' }] })).toEqual(['strong']);
    expect(ids({ moments: [{ tag: 'king-march', who: null }], outcome: 'loss' })).toEqual(['lost']);
    expect(ids({ moments: [] })).toEqual([]);
  });
  it('uses the engine’s moments of analyzed games', () => {
    const engine = new Map([['none', [moment('brilliant')]]]);
    expect(searchGames(all, { moments: [{ tag: 'brilliant', who: 'me' }] }, engine).map((h) => h.game.id)).toEqual(['none']);
  });
});
