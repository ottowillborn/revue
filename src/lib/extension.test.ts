import { describe, expect, it } from 'vitest';
import '../../extension/core.js';
import { gameKey } from './flags';

interface Look {
  path: string;
  over: boolean;
  links: string[];
  now: number;
}
const core = (globalThis as unknown as { ReVueFlag: { gameKey: typeof gameKey; createWatcher: () => (l: Look) => string | null } }).ReVueFlag;

/** Runs through [path, over, seconds, links?] looks and lists what was asked. */
const run = (...looks: [path: string, over: boolean, at: number, links?: string[]][]) => {
  const look = core.createWatcher();
  return looks.map(([path, over, at, links = []]) => look({ path, over, links, now: at * 1000 })).filter(Boolean);
};

describe('extension: when to ask', () => {
  it('names games the same way as the app', () => {
    for (const f of [core.gameKey, gameKey]) {
      expect(f('https://www.chess.com/game/123')).toBe('live/123');
      expect(f('https://www.chess.com/game/live/123?x=1')).toBe('live/123');
      expect(f('https://www.chess.com/analysis/game/live/123/review')).toBe('live/123');
      expect(f('https://www.chess.com/game/daily/9')).toBe('daily/9');
      expect(f('https://www.chess.com/play/online')).toBeNull();
    }
  });

  it('asks once when a game ends, and again for the next one', () => {
    expect(run(['/play/online', false, 0], ['/game/1', false, 1], ['/game/1', true, 60], ['/game/1', true, 61], ['/game/2', false, 70], ['/game/2', true, 90])).toEqual(['live/1', 'live/2']);
  });

  it('asks after a reload in the middle of a game', () => {
    expect(run(['/game/1', false, 0], ['/game/1', true, 10])).toEqual(['live/1']);
  });

  it('leaves alone a finished game that is opened later', () => {
    expect(run(['/game/1', false, 0], ['/game/1', true, 1], ['/game/1', true, 30])).toEqual([]);
    expect(run(['/games', false, 0], ['/game/1', false, 50], ['/game/1', true, 51])).toEqual([]);
  });

  it('asks when the address names the game only once it is over, or never does', () => {
    expect(run(['/play/online', false, 0], ['/game/1', true, 60])).toEqual(['live/1']);
    expect(run(['/play/online', false, 0], ['/play/online', true, 60, ['https://www.chess.com/analysis/game/live/7']])).toEqual(['live/7']);
  });

  it('stays quiet for games without an address, such as bots', () => {
    expect(run(['/play/computer', false, 0], ['/play/computer', true, 60, ['https://www.chess.com/analysis']])).toEqual([]);
  });
});
