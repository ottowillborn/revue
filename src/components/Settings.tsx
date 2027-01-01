import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAnalysis } from '../store/analysis';
import { clearReviews } from '../engine/cache';
import { forgetAnalyzed } from '../lib/analyzed';
import { defaultPoolSize } from '../engine/pool';
import { DEFAULT_ENGINE_SETTINGS } from '../engine/types';
import { SPRING } from './motion';
import { Icon } from './icons';
import { BOARD_THEMES } from '../lib/boardTheme';
import { playClip, playSound } from '../lib/sound';
import { usePrefs } from '../store/prefs';
import { useInstall } from '../store/install';
import { useAccount } from '../store/account';
import { useTutorial } from '../store/tutorial';

/** Board colours, each shown as a small checkerboard preview. Applied at once and remembered. */
function BoardThemePicker() {
  const theme = usePrefs((s) => s.boardTheme);
  const setTheme = usePrefs((s) => s.setBoardTheme);
  return (
    <fieldset>
      <legend className="text-xs text-ink-400">Board</legend>
      <div role="radiogroup" aria-label="Board theme" className="mt-2 grid grid-cols-5 gap-1.5">
        {BOARD_THEMES.map((t) => {
          const on = t.id === theme;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              title={t.name}
              onClick={() => setTheme(t.id)}
              className={`flex flex-col items-center gap-1 rounded-lg p-1 text-[11px] pointer-coarse:min-h-11 ${
                on ? 'bg-ink-800 text-ink-100' : 'text-ink-400 hover:bg-ink-800 hover:text-ink-100'
              }`}
            >
              <span
                data-board-theme={t.id}
                aria-hidden="true"
                className={`board-swatch block aspect-square w-full rounded-md ${on ? 'ring-2 ring-ember' : 'ring-1 ring-ink-700'}`}
              />
              {t.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** "Install app" when the browser offers it; on iOS Safari, how to add it to the home screen. */
function InstallApp() {
  const canInstall = useInstall((s) => s.canInstall);
  const iosHint = useInstall((s) => s.iosHint);
  const installed = useInstall((s) => s.installed);
  const install = useInstall((s) => s.install);
  if (installed) return <p className="mt-3 border-t border-ink-800 pt-3 text-xs text-ink-400">ReVue is installed.</p>;
  if (!canInstall && !iosHint) return null;
  return (
    <div className="mt-3 border-t border-ink-800 pt-3">
      {canInstall ? (
        <button
          type="button"
          onClick={() => void install()}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-ink-700 px-3 py-1.5 text-sm text-ink-100 hover:bg-ink-800 pointer-coarse:min-h-11"
        >
          Install app
        </button>
      ) : (
        <p className="text-xs text-ink-400">
          Install: tap <span className="text-ink-100">Share</span> → <span className="text-ink-100">Add to Home Screen</span>.
        </p>
      )}
      <p className="mt-1.5 text-xs text-ink-400">Opens in its own window and works offline.</p>
    </div>
  );
}

/** Settings popover: engine (changing it re-analyzes: different cache key), board theme, install. */
export function Settings() {
  const settings = useAnalysis((s) => s.settings);
  const setSettings = useAnalysis((s) => s.setSettings);
  const backgroundReview = useAnalysis((s) => s.backgroundReview);
  const setBackgroundReview = useAnalysis((s) => s.setBackgroundReview);
  const sound = usePrefs((s) => s.sound);
  const setSound = usePrefs((s) => s.setSound);
  const memeSounds = usePrefs((s) => s.memeSounds);
  const setMemeSounds = usePrefs((s) => s.setMemeSounds);
  const signedIn = useAccount((s) => s.status === 'signedIn');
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
        aria-label="Settings"
        title="Settings"
        className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11 pointer-coarse:min-w-11 md:px-3"
      >
        <Icon name="sliders" className="h-5 w-5 md:h-4 md:w-4" />
        <span className="hidden md:inline">Settings</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Settings"
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={SPRING}
            className="scrollbar-thin absolute right-0 z-30 origin-top-right mt-1 max-h-[calc(100dvh-4rem)] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-ink-700 bg-ink-900 p-4 shadow-2xl"
          >
            <BoardThemePicker />
            <label className="mt-3 flex min-h-11 items-center justify-between gap-3 border-t border-ink-800 pt-3 text-sm">
              Move sounds
              <input
                type="checkbox"
                checked={sound}
                onChange={(e) => {
                  setSound(e.target.checked);
                  if (e.target.checked) playSound('move');
                }}
                className="h-5 w-5 shrink-0 accent-ember"
              />
            </label>
            {sound && (
              <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
                <span>
                  Extra sounds
                  <span className="block text-xs text-ink-400">For checks, mates, wins and losses</span>
                </span>
                <input
                  type="checkbox"
                  checked={memeSounds}
                  onChange={(e) => {
                    setMemeSounds(e.target.checked);
                    if (e.target.checked) playClip('check');
                  }}
                  className="h-5 w-5 shrink-0 accent-ember"
                />
              </label>
            )}
            <p className="mt-3 border-t border-ink-800 pt-3 text-xs text-ink-400">Engine</p>
            <p className="mt-1 text-xs text-ink-400">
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
                onClick={() => {
                  forgetAnalyzed();
                  void clearReviews().then(() => setCleared(true));
                }}
              >
                {cleared ? 'Saved reviews cleared' : 'Clear saved reviews'}
              </button>
            </div>
            {signedIn && (
              <div className="mt-3 border-t border-ink-800 pt-3">
                <button
                  type="button"
                  className="text-xs text-ink-400 underline-offset-4 hover:text-ink-100 hover:underline pointer-coarse:py-3"
                  onClick={() => {
                    setOpen(false);
                    useTutorial.getState().start();
                  }}
                >
                  How ReVue works
                </button>
              </div>
            )}
            <InstallApp />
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
