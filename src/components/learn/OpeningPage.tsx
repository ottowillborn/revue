import { useMemo } from 'react';
import { useLearn } from '../../store/learn';
import { useTrain } from '../../store/train';
import { lineId, linesFor, slipsIn } from '../../lib/learn/lines';
import { pickLines } from '../../lib/learn/progress';
import { drillOrder } from '../../lib/train/openings';
import { SESSION_SIZE, dueText, isDue } from '../../lib/train/schedule';
import type { TrainItem } from '../../lib/train/types';
import type { Side } from '../../lib/types';
import { CARD, PRIMARY, SECONDARY } from '../train/shared';
import { LineSession } from './LineSession';
import { numbered } from './text';

const SIDES: { side: Side; label: string }[] = [
  { side: 'w', label: 'White' },
  { side: 'b', label: 'Black' },
];

/** One opening: its lines for the chosen side, and the player's own slips in it. */
export function OpeningPage({ items }: { items: readonly TrainItem[] }) {
  const { openings, side, progress, session, setSide, start } = useLearn();
  const opening = useLearn((s) => s.opening)!;
  const drill = useTrain((s) => s.start);
  const lines = useMemo(() => linesFor(opening, side), [opening, side]);
  const slips = useMemo(() => slipsIn(items, openings, opening, side), [items, openings, opening, side]);
  if (session) return <LineSession />;

  const now = Date.now();
  const at = (i: number) => progress[lineId(side, lines[i]!)];
  const learned = lines.filter((_, i) => at(i)).length;
  const due = lines.filter((_, i) => at(i) && isDue(at(i)!, now)).length;
  const next = pickLines(lines, side, progress, now);
  const fresh = next.filter((l) => !progress[lineId(side, l)]).length;

  return (
    <div className="enter mx-auto w-full max-w-4xl px-4 py-6 sm:py-8">
      <h1 className="text-2xl font-semibold tracking-tight">{opening.name}</h1>
      <p className="mt-0.5 text-sm text-ink-400">
        <span className="font-mono text-ink-100 tabular">
          {learned} / {lines.length}
        </span>{' '}
        lines learned
        {due > 0 && (
          <>
            {' · '}
            <span className="font-mono text-ink-100 tabular">{due}</span> due today
          </>
        )}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Play as" className="flex rounded-lg border border-ink-700 bg-ink-900 p-0.5">
          {SIDES.map((s) => (
            <button
              key={s.side}
              type="button"
              role="radio"
              aria-checked={side === s.side}
              onClick={() => setSide(s.side)}
              className="rounded-md px-3 py-1.5 text-sm text-ink-300 hover:text-ink-100 aria-checked:bg-ink-700 aria-checked:text-ink-100 pointer-coarse:min-h-11"
            >
              {s.label}
            </button>
          ))}
        </div>
        {next.length > 0 && (
          <button type="button" onClick={() => start()} className={PRIMARY}>
            {fresh === next.length ? 'Learn' : fresh ? 'Continue' : 'Practise'} {next.length} {next.length === 1 ? 'line' : 'lines'}
          </button>
        )}
      </div>

      {slips.length > 0 && (
        <section className={`${CARD} mt-4 flex flex-wrap items-center justify-between gap-3`} aria-label="Your slips">
          <p className="text-sm text-ink-300">
            You went wrong in <span className="font-mono text-ink-100 tabular">{slips.length}</span>{' '}
            {slips.length === 1 ? 'position' : 'positions'} of this opening in your own games.
          </p>
          <button
            type="button"
            onClick={() => drill('opening', { ids: drillOrder(slips, now).slice(0, SESSION_SIZE).map((i) => i.id) })}
            className={SECONDARY}
          >
            Practise {slips.length === 1 ? 'it' : 'them'}
          </button>
        </section>
      )}

      {lines.length ? (
        <ul aria-label="Lines" className="mt-4 divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-700 bg-ink-900">
          {lines.map((l, i) => {
            const s = at(i);
            return (
              <li key={lineId(side, l)}>
                <button
                  type="button"
                  onClick={() => start(l)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-ink-800 pointer-coarse:min-h-11"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-ink-100">{l.name || 'Main moves'}</span>
                    <span className="block truncate font-mono text-xs text-ink-400 tabular">{numbered(l.moves)}</span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-400">{s ? dueText(s, now) : 'new'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-ink-400">Nothing to learn here: every line leaves {side === 'w' ? 'White' : 'Black'} clearly worse. Try the other side.</p>
      )}
      <p className="mt-2 text-xs text-ink-400">Most played first. Progress is kept in this browser.</p>
    </div>
  );
}
