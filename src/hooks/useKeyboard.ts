import { useEffect, useRef } from 'react';

export type KeyHandlers = Partial<Record<'left' | 'right' | 'home' | 'end' | 'flip' | 'space' | 'escape' | 'momentNext' | 'momentPrev', (repeat: boolean) => void>>;

/**
 * Global review shortcuts. Ignored while typing in a field. `repeat` is true
 * for auto-repeated keydowns so callers can skip animation.
 */
export function useKeyboard(handlers: KeyHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const map: Record<string, keyof KeyHandlers> = {
        ArrowLeft: 'left',
        ArrowRight: 'right',
        Home: 'home',
        End: 'end',
        f: 'flip',
        F: 'flip',
        ' ': 'space',
        Escape: 'escape',
        k: 'momentNext',
        K: 'momentPrev',
      };
      const name = map[e.key];
      const fn = name && ref.current[name];
      if (!fn) return;
      // Space is ours (key moments), even on a focused button.
      e.preventDefault();
      if (name === 'flip' && e.repeat) return;
      fn(e.repeat);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
