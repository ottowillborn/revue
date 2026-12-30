/**
 * The ReVue eye, which can blink. The styles and keyframes are in index.html,
 * where the loading screen needs them before any stylesheet or script arrives;
 * its markup there is the same as this one's.
 */
export function Eye({ size, blink = 'hover' }: { size: number; /** `hover`: with the closest `.eye-host`. */ blink?: 'loop' | 'hover' }) {
  return (
    // The lids keep their thickness while they move, so it is set in pixels.
    <svg viewBox="0 0 64 64" width={size} height={size} className={`eye eye-${blink} shrink-0`} style={{ strokeWidth: size * 0.0625 }} aria-hidden="true">
      <path className="eye-top" d="M5 32Q32 6 59 32" />
      <path className="eye-low" d="M5 32Q32 58 59 32" />
      <g className="eye-iris">
        <circle cx="32" cy="32" r="9" />
        <circle cx="32" cy="32" r="4" />
      </g>
    </svg>
  );
}

/** Something is on its way: the eye blinks until it's there. */
export function Loading({ label, className = '' }: { label?: string; className?: string }) {
  return (
    <div className={`enter-fade flex flex-col items-center gap-2 py-6 text-sm text-ink-400 ${className}`} role="status">
      <Eye size={44} blink="loop" />
      {label ?? <span className="sr-only">Loading</span>}
    </div>
  );
}
