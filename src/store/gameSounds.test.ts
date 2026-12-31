import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePgn } from '../lib/pgn';
import { playClip, stopClips } from '../lib/sound';
import { useGame } from './game';
import { usePrefs } from './prefs';
import './gameSounds';

vi.mock('../lib/sound', () => ({ playClip: vi.fn(), stopClips: vi.fn(), preloadClips: vi.fn() }));

const resigned = (result: string) => parsePgn(`[Result "${result}"]\n\n1. e4 e5 2. Nf3 ${result}`);
const mated = parsePgn('[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1');

/** Opens the game and steps through it. */
function play(game: ReturnType<typeof parsePgn>, orientation: 'white' | 'black') {
  useGame.getState().openGame(game, orientation, orientation === 'white' ? 'w' : 'b');
  for (const _ of game.plies) useGame.getState().step(1);
}

describe('game ending sounds', () => {
  beforeEach(() => {
    usePrefs.setState({ sound: true, memeSounds: true });
    useGame.getState().closeGame();
    vi.mocked(playClip).mockClear();
    vi.mocked(stopClips).mockClear();
  });

  it('play once, from the player’s side, for any kind of win or loss', () => {
    play(resigned('1-0'), 'white');
    expect(vi.mocked(playClip).mock.calls).toEqual([['win', 0.4]]);
    vi.mocked(playClip).mockClear();
    play(resigned('1-0'), 'black');
    expect(vi.mocked(playClip).mock.calls).toEqual([['loss', 0.4]]);
  });

  it('wait for the mate sound', () => {
    play(mated, 'black');
    expect(vi.mocked(playClip).mock.calls).toEqual([['win', 2]]);
  });

  it('play the loss right away when the player is mated', () => {
    play(mated, 'white');
    expect(vi.mocked(playClip).mock.calls).toEqual([['loss', 0.4]]);
  });

  it('go by who the player is, not by a flipped board', () => {
    useGame.getState().openGame(resigned('1-0'), 'white', 'w');
    useGame.getState().flip();
    for (let i = 0; i < 3; i++) useGame.getState().step(1);
    expect(playClip).toHaveBeenCalledWith('win', 0.4);
  });

  it('stop on stepping back and on closing the game', () => {
    play(resigned('1-0'), 'white');
    vi.mocked(stopClips).mockClear();
    useGame.getState().step(-1);
    expect(stopClips).toHaveBeenCalledTimes(1);
    useGame.getState().step(1);
    useGame.getState().closeGame();
    expect(stopClips).toHaveBeenCalledTimes(3);
  });

  it('stay silent for draws, jumps to the end, and with either setting off', () => {
    play(resigned('1/2-1/2'), 'white');
    useGame.getState().openGame(resigned('1-0'), 'white', 'w');
    useGame.getState().goto(3);
    usePrefs.setState({ memeSounds: false });
    play(resigned('1-0'), 'white');
    usePrefs.setState({ sound: false, memeSounds: true });
    play(resigned('1-0'), 'white');
    expect(playClip).not.toHaveBeenCalled();
  });
});
