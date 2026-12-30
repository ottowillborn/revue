import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAnalysis } from '../store/analysis';
import { clearReviews } from '../engine/cache';
import { defaultPoolSize } from '../engine/pool';
import { DEFAULT_ENGINE_SETTINGS } from '../engine/types';
import { SPRING } from './motion';
import { Icon } from './icons';

/** Engine settings popover. Changing a setting re-analyzes (different cache key). */
export function Settings() {
  const settings = useAnalysis((s) => s.settings);
  const setSettings = useAnalysis((s) => s.setSettings);
  const backgroundReview = useAnalysis((s) => s.backgroundReview);
  const setBackgroundReview = useAnalysis((s) => s.setBackgroundReview);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(settings);
  const [cleared, setCleared] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setCleared(false);
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const field = 'w-20 rounded-md border border-ink-700 bg-ink-950 px-2 py-1 text-right font-mono text-sm tabular pointer-coarse:py-2';
  const changed =
    draft.depth !== settings.depth || draft.movetimeMs !== settings.movetimeMs || draft.multiPv !== settings.multiPv;

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Engine settings"
        className="flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11 sm:px-3"
      >
        <Icon name="sliders" className="h-4 w-4 sm:hidden" />
        <span className="hidden sm:inline">Engine</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Engine settings"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={SPRING}
            className="absolute right-0 z-30 mt-1 w-72 rounded-xl border border-ink-700 bg-ink-900 p-4 shadow-2xl"
          >
            <p className="text-xs text-ink-400">
              Stockfish 19 lite · {defaultPoolSize()} worker{defaultPoolSize() > 1 ? 's' : ''} · runs locally
            </p>
            <form
              className="mt-3 space-y-2.5 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                // Clamp on apply so typing a multi-digit value isn't fought mid-keystroke.
                setSettings({
                  depth: clampInt(draft.depth, 8, 30),
                  movetimeMs: clampInt(draft.movetimeMs, 200, 20000),
                  multiPv: clampInt(draft.multiPv, 2, 5),
                });
                setOpen(false);
              }}
            >
              <label className="flex items-center justify-between gap-2">
                Depth
                <input
                  type="number"
                  min={8}
                  max={30}
                  value={draft.depth}
                  onChange={(e) => setDraft({ ...draft, depth: Number(e.target.value) })}
                  className={field}
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                Time per move (ms)
                <input
                  type="number"
                  min={200}
                  max={20000}
                  step={100}
                  value={draft.movetimeMs}
                  onChange={(e) => setDraft({ ...draft, movetimeMs: Number(e.target.value) })}
                  className={field}
                />
              </label>
              <label className="flex items-center justify-between gap-2">
                Lines (MultiPV)
                <input
                  type="number"
                  min={2}
                  max={5}
                  value={draft.multiPv}
                  onChange={(e) => setDraft({ ...draft, multiPv: Number(e.target.value) })}
                  className={field}
                />
              </label>
              <p className="text-xs text-ink-400">Labels need at least two lines. Changing a setting re-analyzes the game.</p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  className="text-xs text-ink-400 underline-offset-4 hover:text-ink-100 hover:underline pointer-coarse:py-3"
                  onClick={() => setDraft(DEFAULT_ENGINE_SETTINGS)}
                >
                  Defaults
                </button>
                <button
                  type="submit"
                  disabled={!changed}
                  className="rounded-md bg-ember px-3 py-1.5 text-sm font-medium text-ink-950 disabled:opacity-40"
                >
                  Apply
                </button>
              </div>
            </form>
            <label className="mt-3 flex min-h-11 items-center justify-between gap-3 border-t border-ink-800 pt-3 text-sm">
              <span>
                Review listed games in the background
                <span className="block text-xs text-ink-400">Opened games then show their review at once.</span>
              </span>
              <input
                type="checkbox"
                checked={backgroundReview}
                onChange={(e) => setBackgroundReview(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-ember"
              />
            </label>
            <div className="mt-3 border-t border-ink-800 pt-3">
              <button
                type="button"
                className="text-xs text-ink-400 underline-offset-4 hover:text-ink-100 hover:underline pointer-coarse:py-3"
                onClick={() => void clearReviews().then(() => setCleared(true))}
              >
                {cleared ? 'Saved reviews cleared' : 'Clear saved reviews'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function clampInt(v: number, lo: number, hi: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}
