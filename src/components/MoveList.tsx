import { useEffect, useRef } from 'react';
import { useGame } from '../store/game';
import type { Ply } from '../lib/types';

export function MoveList() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const goto = useGame((s) => s.goto);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-ply="${index}"]`);
    const parent = box.current;
    if (!el || !parent) return;
    // Scroll within the list only; never scroll the page.
    const top = el.offsetTop - parent.clientHeight / 2 + el.clientHeight / 2;
    parent.scrollTo({ top, behavior: 'auto' });
  }, [index]);

  const rows: { num: number; w?: Ply; b?: Ply }[] = [];
  for (const p of game.plies) {
    if (p.color === 'w' || rows.length === 0) rows.push({ num: p.moveNumber, w: p.color === 'w' ? p : undefined, b: undefined });
    if (p.color === 'b') rows[rows.length - 1]!.b = p;
  }

  const cell = (p?: Ply) =>
    p ? (
      <button
        type="button"
        data-ply={p.ply}
        onClick={() => goto(p.ply)}
        className={`rounded px-2 py-1 text-left font-mono text-sm ${
          p.ply === index ? 'bg-ink-700 text-ink-100' : 'text-ink-300 hover:bg-ink-800'
        }`}
      >
        {p.san}
      </button>
    ) : (
      <span className="px-2 py-1 font-mono text-sm text-ink-600">…</span>
    );

  return (
    <div ref={box} className="scrollbar-thin relative max-h-80 overflow-y-auto rounded-xl bg-ink-900 p-2 lg:max-h-[70vh]">
      <ol className="grid grid-cols-[2.5rem_1fr_1fr] gap-x-1">
        {rows.map((r) => (
          <li key={r.num} className="contents">
            <span className="py-1 text-right font-mono text-sm text-ink-600 tabular">{r.num}.</span>
            {cell(r.w)}
            {cell(r.b)}
          </li>
        ))}
      </ol>
    </div>
  );
}
