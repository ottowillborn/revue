import { describe, expect, it } from 'vitest';
import { BOARD_THEMES, BOARD_THEME_KEY, DEFAULT_BOARD_THEME, loadBoardTheme, parseBoardTheme, saveBoardTheme } from './boardTheme';

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
  };
}

describe('board theme', () => {
  it('has unique ids and includes the default', () => {
    const ids = BOARD_THEMES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_BOARD_THEME);
  });

  it('falls back to the default for unknown values', () => {
    expect(parseBoardTheme('blue')).toBe('blue');
    expect(parseBoardTheme('neon')).toBe(DEFAULT_BOARD_THEME);
    expect(parseBoardTheme(null)).toBe(DEFAULT_BOARD_THEME);
  });

  it('persists the choice', () => {
    const store = memory();
    expect(loadBoardTheme(store)).toBe(DEFAULT_BOARD_THEME);
    expect(saveBoardTheme('green', store)).toBe('green');
    expect(store.getItem(BOARD_THEME_KEY)).toBe('green');
    expect(loadBoardTheme(store)).toBe('green');
    saveBoardTheme('bogus', store);
    expect(loadBoardTheme(store)).toBe(DEFAULT_BOARD_THEME);
  });

  it('survives a storage that throws', () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(loadBoardTheme(broken)).toBe(DEFAULT_BOARD_THEME);
    expect(saveBoardTheme('blue', broken)).toBe('blue');
  });

  it('matches the colours in index.css', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    for (const t of BOARD_THEMES) {
      const block = css.match(new RegExp(`\\[data-board-theme='${t.id}'\\]\\s*\\{([^}]*)\\}`))?.[1] ?? '';
      expect(block, t.id).toContain(`--board-light: ${t.light}`);
      expect(block, t.id).toContain(`--board-dark: ${t.dark}`);
    }
  });
});
