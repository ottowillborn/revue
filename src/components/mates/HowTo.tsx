import { useId, useState } from 'react';
import type { Mate } from '../../lib/mates/mates';
import { usePopover } from '../../hooks/usePopover';
import { Chessboard } from '../Chessboard';

/**
 * A "?" that says how a mate is done: on hover with a mouse, on a tap or click
 * anywhere. The panel spans the nearest positioned parent, so it fits any screen.
 */
export function HowTo({ mate }: { mate: Mate }) {
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const root = usePopover<HTMLSpanElement>(pinned || hover, (o) => {
    setPinned(o);
    setHover(o);
  });
  const id = useId();
  const open = pinned || hover;
  return (
    <span ref={root} onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)} onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}>
      <button
        type="button"
        onClick={() => {
          setPinned(!pinned);
          setHover(false);
        }}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`How ${mate.title.toLowerCase()} works`}
        className="grid h-6 w-6 place-items-center rounded-full text-ink-300 hover:text-ember aria-expanded:text-ember pointer-coarse:h-11 pointer-coarse:w-11"
      >
        <span aria-hidden className="grid h-5 w-5 place-items-center rounded-full border border-current text-xs">
          ?
        </span>
      </button>
      {open && (
        // The padding keeps the mouse on it on the way down from the button.
        <span id={id} role="tooltip" className="absolute inset-x-0 top-full z-20 block pt-1 text-left font-normal">
          <span className="enter flex gap-4 rounded-xl border border-ink-700 bg-ink-900 p-4 shadow-2xl max-sm:flex-col">
            <span aria-hidden className="mini-board pointer-events-none block w-32 shrink-0">
              <span className="board-square block overflow-hidden rounded-[3px]">
                <Chessboard fen={mate.example} orientation="white" turnColor="black" check animate={false} silent />
              </span>
              <span className="mt-1 block text-xs text-ink-400">How it ends</span>
            </span>
            <span className="block min-w-0 flex-1 space-y-1.5 text-sm text-ink-300">
              {mate.steps.map((s, i) => (
                <span key={s} className="flex gap-2">
                  <span className="font-mono text-ember tabular">{i + 1}</span>
                  <span>{s}</span>
                </span>
              ))}
            </span>
          </span>
        </span>
      )}
    </span>
  );
}
