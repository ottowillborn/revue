import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lineId } from '../lib/learn/lines';
import { useAccount } from './account';
import { useLearn } from './learn';

const learn = () => useLearn.getState();

describe('learning an opening', () => {
  beforeEach(async () => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
    await learn().load();
    learn().close();
  });

  it('records each line once and keeps it for next time', () => {
    learn().open('Italian Game');
    expect(learn().side).toBe('w');
    learn().start();
    const [first] = learn().session!.lines;
    learn().finish(true);
    learn().finish(false);
    const id = lineId('w', first!);
    expect(learn().session!.results[0]).toBe(true);
    expect(learn().progress[id]).toMatchObject({ box: 1, seen: 1 });
    learn().close();
    useLearn.setState({ progress: {} });
    learn().open('Italian Game');
    expect(learn().progress[id]).toMatchObject({ box: 1 });
  });

  it('closes when you leave Train', () => {
    useAccount.setState({ view: 'train' });
    learn().open('Ruy Lopez');
    useAccount.setState({ view: 'home' });
    expect(learn().opening).toBeNull();
  });
});
