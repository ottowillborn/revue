import { useEffect, useRef } from 'react';
import { useShortcuts } from '../store/shortcuts';
import { SHORTCUT_HELP } from '../hooks/shortcuts';
import { Icon } from './icons';

/** Keyboard shortcuts dialog (`?` on the review screen). A native modal: focus is trapped and Esc closes it. */
export function ShortcutsHelp() {
  const open = useShortcuts((s) => s.helpOpen);
  const setHelp = useShortcuts((s) => s.setHelp);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="shortcuts-title"
      onClose={() => setHelp(false)}
      onClick={(e) => e.target === e.currentTarget && setHelp(false)}
      className="m-auto w-[min(26rem,calc(100vw-1.5rem))] rounded-xl border border-ink-700 bg-ink-900 p-0 text-ink-100 shadow-2xl backdrop:bg-ink-950/70"
    >
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="shortcuts-title" className="text-sm font-medium">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            onClick={() => setHelp(false)}
            aria-label="Close"
            className="-mr-2 flex h-8 w-8 items-center justify-center rounded-md text-ink-400 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
        <dl className="mt-3 space-y-2 text-sm">
          {SHORTCUT_HELP.map((s) => (
            <div key={s.label} className="flex items-baseline justify-between gap-3">
              <dt className="flex shrink-0 gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="rounded border border-ink-700 bg-ink-950 px-1.5 py-0.5 font-mono text-xs text-ink-100">
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd className="text-right text-ink-300">{s.label}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-ink-400">Shortcuts are off while typing in a field.</p>
      </div>
    </dialog>
  );
}

/** A small chip while auto-play runs, with a stop button. */
export function AutoplayChip() {
  const on = useShortcuts((s) => s.autoplay);
  const stop = useShortcuts((s) => s.stopAutoplay);
  if (!on) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4" role="status">
      <div className="enter pointer-events-auto flex items-center gap-2 rounded-full border border-ink-700 bg-ink-900 py-1 pl-3 pr-1 text-xs text-ink-300 shadow-2xl">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ember motion-reduce:animate-none" aria-hidden="true" />
        <span>
          Auto-play<span className="pointer-coarse:hidden"> · Space to stop</span>
        </span>
        <button
          type="button"
          onClick={stop}
          className="rounded-full px-2 py-1 text-ink-100 hover:bg-ink-800 pointer-coarse:min-h-11 pointer-coarse:px-3"
        >
          Stop
        </button>
      </div>
    </div>
  );
}
