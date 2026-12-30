/**
 * Board colour themes. The squares are painted in CSS from two custom
 * properties per theme (src/index.css, `[data-board-theme=…]`), so a theme
 * change repaints the board without touching chessground, and a preview is
 * just an element with the same attribute.
 */

export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
}

/** `brown` matches chessground's own brown board (the old default). Keep in sync with index.css. */
export const BOARD_THEMES: readonly BoardTheme[] = [
  { id: 'brown', name: 'Brown', light: '#f0d9b5', dark: '#c0ae91' },
  { id: 'blue', name: 'Blue', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'green', name: 'Green', light: '#ebecd0', dark: '#86a666' },
  { id: 'slate', name: 'Slate', light: '#c9ced4', dark: '#7d8794' },
  { id: 'purple', name: 'Purple', light: '#e4dcef', dark: '#9b86b8' },
];

export type BoardThemeId = (typeof BOARD_THEMES)[number]['id'];
export const DEFAULT_BOARD_THEME = 'brown';
export const BOARD_THEME_KEY = 'revue.board.theme';

/** A stored value as a known theme id, falling back to the default. */
export function parseBoardTheme(value: unknown): string {
  return typeof value === 'string' && BOARD_THEMES.some((t) => t.id === value) ? value : DEFAULT_BOARD_THEME;
}

type KV = Pick<Storage, 'getItem' | 'setItem'>;

export function loadBoardTheme(store: KV | undefined = safeStorage()): string {
  try {
    return parseBoardTheme(store?.getItem(BOARD_THEME_KEY));
  } catch {
    return DEFAULT_BOARD_THEME;
  }
}

export function saveBoardTheme(id: string, store: KV | undefined = safeStorage()): string {
  const theme = parseBoardTheme(id);
  try {
    store?.setItem(BOARD_THEME_KEY, theme);
  } catch {
    /* private mode / quota: the choice just isn't remembered */
  }
  return theme;
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
