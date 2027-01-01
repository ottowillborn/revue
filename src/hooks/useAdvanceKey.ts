import { useEffect, useRef } from 'react';

/** Whether the focus was last moved with Tab rather than by a click or tap. */
let tabbed = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => e.key === 'Tab' && (tabbed = true), true);
  window.addEventListener('pointerdown', () => (tabbed = false), true);
}

/** Calls `handler` on Enter or Space while `active` (ignored while typing in a field, or on a control reached with the keyboard). */
export function useAdvanceKey(handler: () => void, active: boolean) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (document.querySelector('dialog[open], [role="dialog"]')) return;
      // A button tabbed to does its own thing; one clicked with the mouse doesn't hold on to the keys.
      if (tabbed && t?.closest?.('button, a, select')) return;
      e.preventDefault();
      ref.current();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}
