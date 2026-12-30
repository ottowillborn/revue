import { useEffect, useRef } from 'react';
import { shortcutFor, type ShortcutName } from './shortcuts';
import { jumpToMistake, useShortcuts } from '../store/shortcuts';
import { useGame } from '../store/game';
import { useRetry } from '../store/retry';
import { useUi } from '../store/ui';

export type KeyHandlers = Partial<Record<ShortcutName, (repeat: boolean) => void>>;

/** True while a dialog or popover owns the keyboard (help dialog, settings, menus). */
function dialogOpen(): boolean {
  return document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]') !== null;
}

/**
 * Built-in review behaviour, wrapped around the caller's handlers:
 * - ↑/↓ jump between mistakes, `?` opens the shortcuts help;
 * - Space toggles auto-play (in retry it keeps the caller's "next mistake");
 * - Esc runs the caller's handler (leave side line / retry) and, when there
 *   was nothing to leave, goes back to the list;
 * - any other navigation key stops auto-play.
 */
function withDefaults(h: KeyHandlers): KeyHandlers {
  const retrying = () => useRetry.getState().active;
  const stop = () => useShortcuts.getState().stopAutoplay();
  const nav = (fn?: (r: boolean) => void) => (fn ? (r: boolean) => (stop(), fn(r)) : undefined);
  return {
    ...h,
    left: nav(h.left),
    right: nav(h.right),
    home: nav(h.home),
    end: nav(h.end),
    up: h.up ?? (() => (stop(), jumpToMistake(-1))),
    down: h.down ?? (() => (stop(), jumpToMistake(1))),
    help: h.help ?? (() => useShortcuts.getState().setHelp(true)),
    space: (r) => {
      if (retrying()) h.space?.(r);
      else useShortcuts.getState().toggleAutoplay();
    },
    escape: (r) => {
      stop();
      const nothingToLeave = !retrying() && !useUi.getState().sideline;
      h.escape?.(r);
      if (nothingToLeave) useGame.getState().closeGame();
    },
  };
}

/**
 * Global review shortcuts (see SHORTCUT_HELP in ./shortcuts). Ignored while
 * typing in a field and while a dialog is open. `repeat` is true for
 * auto-repeated keydowns so callers can skip animation.
 */
export function useKeyboard(handlers: KeyHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const name = shortcutFor(e);
      if (!name || e.defaultPrevented || dialogOpen()) return;
      const fn = withDefaults(ref.current)[name];
      if (!fn) return;
      // Space is ours, even on a focused button; arrows/Home/End don't scroll the page.
      e.preventDefault();
      if ((name === 'flip' || name === 'help' || name === 'space' || name === 'escape') && e.repeat) return;
      fn(e.repeat);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      useShortcuts.getState().stopAutoplay();
    };
  }, []);
}
