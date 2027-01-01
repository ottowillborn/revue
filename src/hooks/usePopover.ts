import { useEffect, useRef, type RefObject } from 'react';

/**
 * A panel opened from a header button: closes on a press or Tab outside it, and
 * on Esc, which goes back to the button. `root` holds the button (first) and the panel.
 */
export function usePopover<T extends HTMLElement>(open: boolean, setOpen: (open: boolean) => void): RefObject<T | null> {
  const root = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      root.current?.querySelector('button')?.focus();
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('focusin', outside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('focusin', outside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);
  return root;
}
