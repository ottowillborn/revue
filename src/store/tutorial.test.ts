import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { useTutorial } from './tutorial';
import { BETTER, EXAMPLE, MATE, exampleFen } from '../lib/tutorial/game';
import { playFromTo } from '../lib/chessutil';

describe('tutorial', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
    useTutorial.getState().reset();
  });

  it('is offered once per account, and can be replayed', () => {
    const t = useTutorial.getState;
    t().offer('u1');
    expect(t().welcome).toBe('u1');
    t().close('u1');
    t().offer('u1');
    expect(t().welcome).toBeNull();
    t().offer('u2');
    expect(t().welcome).toBe('u2');
    t().close('u2');
    t().start();
    expect(t().open).toBe(true);
  });

  it('teaches a legal example: a better move for Black, then mate in one', () => {
    expect(EXAMPLE.map((m) => m.san)).toEqual(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6']);
    expect(playFromTo(exampleFen(5), BETTER.from, BETTER.to)?.san).toBe('g6');
    const mate = playFromTo(exampleFen(6), MATE.slice(0, 2), MATE.slice(2, 4))!;
    expect(new Chess(mate.after).isCheckmate()).toBe(true);
  });
});
