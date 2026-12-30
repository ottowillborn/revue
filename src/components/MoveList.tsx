import { memo, useEffect, useRef } from 'react';
import { useGame } from '../store/game';
import { useReview } from '../store/review';
import { useUi } from '../store/ui';
import type { Ply } from '../lib/types';
import type { MoveReview } from '../lib/review/review';
import { LABEL_META, LabelIcon } from './labels';

const Cell = memo(function Cell({ p, active, review, onPick }: { p?: Ply; active: boolean; review?: MoveReview; onPick: (ply: number) => void }) {
  if (!p) return <span className="px-2 py-1 font-mono text-sm text-ink-600 pointer-coarse:py-2.5">…</span>;
  const meta = review ? LABEL_META[review.label] : undefined;
  return (
    <button
      type="button"
      data-ply={p.ply}
      onClick={() => onPick(p.ply)}
      aria-current={active ? 'step' : undefined}
      aria-label={`${p.moveNumber}${p.color === 'w' ? '.' : '…'} ${p.san}${meta ? `, ${meta.name}` : ''}`}
      // Colours switch at once: a fading highlight would trail behind a held arrow key.
      className={`flex items-center justify-between gap-1 rounded px-2 py-1 text-left transition-[scale] font-mono text-sm pointer-coarse:py-2.5 ${
        active ? 'bg-ink-700 text-ink-100' : 'text-ink-300 hover:bg-ink-800'
      }`}
    >
      <span style={meta?.prominent && review!.label !== 'best' ? { color: meta.color } : undefined}>{p.san}</span>
      {review && meta?.prominent && <LabelIcon label={review.label} size={15} />}
    </button>
  );
});

export function MoveList() {
  const game = useGame((s) => s.game)!;
  const index = useGame((s) => s.index);
  const goto = useGame((s) => s.goto);
  const review = useReview((s) => s.review);
  const inLine = useUi((s) => s.sideline !== null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = box.current;
    const el = parent?.querySelector<HTMLElement>(`[data-ply="${index}"]`);
    if (!parent) return;
    if (!el) {
      parent.scrollTo({ top: 0 });
      return;
    }
    // Scroll within the list only (never the page), keeping the move centred.
    const top = el.offsetTop - parent.clientHeight / 2 + el.clientHeight / 2;
    parent.scrollTo({ top, behavior: 'auto' });
  }, [index]);

  const onPick = (ply: number) => {
    useUi.getState().exitLine();
    goto(ply);
  };

  const rows: { num: number; w?: Ply; b?: Ply }[] = [];
  for (const p of game.plies) {
    if (p.color === 'w' || rows.length === 0) rows.push({ num: p.moveNumber, w: p.color === 'w' ? p : undefined });
    if (p.color === 'b') rows[rows.length - 1]!.b = p;
  }

  return (
    <nav aria-label="Moves" className="rounded-xl bg-ink-900">
      <div ref={box} className="scrollbar-thin relative p-2 lg:max-h-[min(40vh,24rem)] lg:overflow-y-auto">
        {rows.length === 0 && <p className="p-2 text-sm text-ink-400">No moves in this game.</p>}
        <ol className="grid grid-cols-[2.25rem_1fr_1fr] gap-x-1">
          {rows.map((r) => (
            <li key={r.num} className="contents">
              <span className="py-1 text-right font-mono text-sm text-ink-600 tabular pointer-coarse:py-2.5">{r.num}.</span>
              <Cell p={r.w} active={!inLine && r.w?.ply === index} review={r.w ? review?.moves[r.w.ply - 1] : undefined} onPick={onPick} />
              <Cell p={r.b} active={!inLine && r.b?.ply === index} review={r.b ? review?.moves[r.b.ply - 1] : undefined} onPick={onPick} />
            </li>
          ))}
        </ol>
        {game.result !== '*' && <p className="mt-1 text-center font-mono text-sm text-ink-400">{game.result}</p>}
      </div>
    </nav>
  );
}
