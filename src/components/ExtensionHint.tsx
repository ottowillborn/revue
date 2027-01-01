import { useEffect, useRef, useState } from 'react';
import { useExtension } from '../store/flagBridge';
import { canUseExtension } from '../lib/platform';
import { Icon } from './icons';

/** Attached to every release by .github/workflows/release.yml. */
const DOWNLOAD = 'https://github.com/ottowillborn/revue/releases/latest/download/revue-extension.zip';
const PAGE = 'chrome://extensions';

/** How to install the browser extension, where it can be and isn't yet. */
export function ExtensionHint() {
  const installed = useExtension((s) => s.installed);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (installed || !canUseExtension()) return null;
  const strong = 'font-medium text-ink-100';
  return (
    <span ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="extension-hint"
        className="-my-1 flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-ink-400 hover:bg-ink-800 hover:text-ink-100"
      >
        <Icon name="puzzle" className="h-3.5 w-3.5" />
        Get the extension
      </button>
      {open && (
        <div
          id="extension-hint"
          role="dialog"
          aria-label="Install the browser extension"
          className="enter absolute right-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-ink-700 bg-ink-900 p-4 text-sm text-ink-300 shadow-2xl"
        >
          <p className={strong}>Review straight from Chess.com</p>
          <p className="mt-1 text-xs text-ink-400">When your game ends, flag it for later or open its review in one click.</p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 marker:text-ink-400">
            <li>
              <a href={DOWNLOAD} className="font-medium text-ember underline-offset-2 hover:underline">
                Download it
              </a>{' '}
              and unzip it somewhere it can stay.
            </li>
            <li>
              Open <code className="font-mono text-xs text-ink-100">{PAGE}</code>{' '}
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(PAGE).then(() => setCopied(true), () => {})}
                className="text-xs text-ember underline-offset-2 hover:underline"
              >
                {copied ? 'Copied' : 'Copy'}
              </button>{' '}
              in a new tab and turn on <span className={strong}>Developer mode</span>.
            </li>
            <li>
              Click <span className={strong}>Load unpacked</span> and choose the <span className={strong}>revue-extension</span> folder.
            </li>
            <li>Reload Chess.com and this page.</li>
          </ol>
        </div>
      )}
    </span>
  );
}
