import { createElement, useEffect, useRef } from 'react';
import type { Key } from '@lichess-org/chessground/types';

const PIECES = [
  ['q', 'queen'],
  ['r', 'rook'],
  ['b', 'bishop'],
  ['n', 'knight'],
] as const;

interface Props {
  dest: Key;
  orientation: 'white' | 'black';
  onPick: (piece: string) => void;
  onCancel: () => void;
}

/** Over the board, on the pawn's file: which piece it becomes. */
export function Promotion({ dest, orientation, onPick, onCancel }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector('button')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      cancel.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  const color = dest[1] === '8' ? 'white' : 'black';
  const file = dest.charCodeAt(0) - 97;
  return (
    <div className="absolute inset-0 z-20 bg-ink-950/50" onClick={onCancel}>
      <div
        ref={box}
        role="dialog"
        aria-label="Promote to"
        className={`absolute flex w-1/8 min-w-11 flex-col overflow-hidden rounded-md bg-ink-300 shadow-2xl ${color === orientation ? 'top-0' : 'bottom-0'}`}
        style={orientation === 'white' ? { left: `min(${file * 12.5}%, 100% - max(12.5%, 2.75rem))` } : { right: `min(${file * 12.5}%, 100% - max(12.5%, 2.75rem))` }}
        onClick={(e) => e.stopPropagation()}
      >
        {PIECES.map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-label={name[0]!.toUpperCase() + name.slice(1)}
            onClick={() => onPick(id)}
            className="cg-wrap aspect-square w-full hover:bg-ember focus-visible:bg-ember"
          >
            {createElement('piece', { className: `${name} ${color}`, style: { position: 'static', display: 'block', width: '100%', height: '100%' } })}
          </button>
        ))}
      </div>
    </div>
  );
}
