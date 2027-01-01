import { useEffect, useRef, useState } from 'react';
import { useExtension } from '../store/flagBridge';
import { canUseExtension } from '../lib/platform';
import { Icon } from './icons';

/** Attached to every release by .github/workflows/release.yml. */
const DOWNLOAD = 'https://github.com/ottowillborn/revue/releases/latest/download/revue-extension.zip';
const PAGE = 'chrome://extensions';

const STRONG = 'font-medium text-ink-100';

/** The steps to install the extension, or to update an old one. */
export function ExtensionSteps() {
  const outdated = useExtension((s) => s.outdated);
  const [copied, setCopied] = useState(false);
  return (
    <ol className="list-decimal space-y-2 pl-5 marker:text-ink-400">
      <li>
        Download{' '}
        <a href={DOWNLOAD} className="font-medium text-ember underline underline-offset-2 hover:opacity-90">
          revue-extension.zip
        </a>{' '}
        from GitHub and unzip it{outdated ? '.' : ' somewhere it can stay.'}
      </li>
      {outdated && <li>Replace the files in the folder you installed it from with the new ones.</li>}
      <li>
        Open <code className="font-mono text-xs text-ink-100">{PAGE}</code>{' '}
        <button
          type="button"
          onClick={() => void navigator.clipboard.writeText(PAGE).then(() => setCopied(true), () => {})}
          className="text-xs text-ember underline-offset-2 hover:underline"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>{' '}
        in a new tab and{' '}
        {outdated ? (
          <>click the reload arrow on <span className={STRONG}>Flag for ReVue</span>.</>
        ) : (
          <>turn on <span className={STRONG}>Developer mode</span>.</>
        )}
      </li>
      {!outdated && (
        <li>
          Click <span className={STRONG}>Load unpacked</span> and choose the <span className={STRONG}>revue-extension</span> folder.
        </li>
      )}
      <li>Reload Chess.com and this page.</li>
    </ol>
  );
}

/** Only the icon shows in a narrow window. */
const LABEL = 'max-[900px]:sr-only';

/** How to install the browser extension, where it can be and isn't yet; or how to update an old one, which doesn't update by itself. A plain label once it is up to date. */
export function ExtensionHint() {
  const { installed, outdated } = useExtension();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      root.current?.querySelector('button')?.focus();
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (installed && !outdated) {
    return (
      <span title="Extension installed" className="relative top-px ml-3 flex items-center gap-1 whitespace-nowrap text-xs text-ink-400">
        <Icon name="puzzle" className="h-3.5 w-3.5 text-emerald-300" />
        <span className={LABEL}>Extension installed</span>
      </span>
    );
  }
  if (!installed && !canUseExtension()) return null;
  const label = outdated ? 'Extension update available' : 'Get the extension';
  return (
    <span ref={root} className="relative top-px ml-1.5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="extension-hint"
        title={label}
        className={`-my-1 flex items-center gap-1 rounded-md px-1.5 py-1 text-xs hover:bg-ink-800 ${outdated ? 'text-ember' : 'text-ink-400 hover:text-ink-100'}`}
      >
        <Icon name="puzzle" className="h-3.5 w-3.5" />
        <span className={LABEL}>{label}</span>
      </button>
      {open && (
        <div
          id="extension-hint"
          role="dialog"
          aria-label={outdated ? 'Update the browser extension' : 'Install the browser extension'}
          className="enter absolute left-0 top-full whitespace-normal z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-ink-700 bg-ink-900 p-4 text-sm text-ink-300 shadow-2xl"
        >
          <p className={STRONG}>{outdated ? 'A new version of the extension is out' : 'Review straight from Chess.com'}</p>
          <p className="mt-1 text-xs text-ink-400">
            {outdated ? 'It doesn’t update by itself. Your flags are kept.' : 'When your game ends, flag it for later or open its review in one click.'}
          </p>
          <div className="mt-3">
            <ExtensionSteps />
          </div>
        </div>
      )}
    </span>
  );
}
