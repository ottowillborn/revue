import { describe, expect, it } from 'vitest';
import { SHORTCUT_HELP, findMistake, isTyping, shortcutFor } from './shortcuts';
import { isIosSafari } from '../lib/platform';

describe('shortcuts', () => {
  it('maps keys and ignores typing and modifier chords', () => {
    expect(shortcutFor({ key: 'ArrowUp' })).toBe('up');
    expect(shortcutFor({ key: 'F' })).toBe('flip');
    expect(shortcutFor({ key: '?' })).toBe('help');
    expect(shortcutFor({ key: ' ' })).toBe('space');
    expect(shortcutFor({ key: 'x' })).toBeNull();
    expect(shortcutFor({ key: 'ArrowLeft', ctrlKey: true })).toBeNull();
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) expect(shortcutFor({ key: 'f', target: { tagName } as unknown as EventTarget })).toBeNull();
    expect(isTyping({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isTyping({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
  });

  it('lists the key-moment keys in the help', () => {
    expect(SHORTCUT_HELP.some((s) => s.keys.includes('k') && s.keys.includes('Shift+K'))).toBe(true);
  });

  it('finds the next and previous mistake by side', () => {
    const moves = [
      { ply: 1, color: 'w' as const, label: 'best' as const },
      { ply: 2, color: 'b' as const, label: 'blunder' as const },
      undefined,
      { ply: 4, color: 'b' as const, label: 'good' as const },
      { ply: 5, color: 'w' as const, label: 'mistake' as const },
      { ply: 6, color: 'b' as const, label: 'inaccuracy' as const },
    ];
    expect(findMistake(moves, 0, 1, 'b')).toBe(2);
    expect(findMistake(moves, 2, 1, 'b')).toBe(6);
    expect(findMistake(moves, 6, 1, 'b')).toBeNull();
    expect(findMistake(moves, 6, -1, 'b')).toBe(2);
    expect(findMistake(moves, 2, -1, 'b')).toBeNull();
    expect(findMistake(moves, 0, 1, 'w')).toBe(5);
    expect(findMistake(moves, 3, 1, null)).toBe(5);
  });

  it('detects iOS Safari only', () => {
    const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const chrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
    expect(isIosSafari(safari)).toBe(true);
    expect(isIosSafari(chrome)).toBe(false);
    expect(isIosSafari(mac, 'MacIntel', 0)).toBe(false);
    expect(isIosSafari(mac, 'MacIntel', 5)).toBe(true);
  });
});
