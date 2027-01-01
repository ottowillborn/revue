import { useEffect, useMemo, useState } from 'react';
import { useLearn } from '../../store/learn';
import { findOpening, popularOpenings, searchOpenings, type BookOpening, type Found } from '../../lib/learn/lines';
import { dueOpenings } from '../../lib/learn/progress';
import { useToday } from '../../hooks/useDue';
import type { TrainItem } from '../../lib/train/types';
import { CARD, SECONDARY } from '../train/shared';

/** Openings shown before searching. */
const SUGGESTED = 10;
const MAX_RESULTS = 20;

/** Train's "learn an opening" card: search, or pick a popular one. Openings you slipped in come first. */
export function LearnPicker({ items }: { items: readonly TrainItem[] }) {
  const { openings, status, progress, load, open } = useLearn();
  const today = useToday();
  const due = useMemo(() => dueOpenings(openings, progress, today), [openings, progress, today]);
  const [query, setQuery] = useState('');
  useEffect(() => void load(), [load]);

  const suggested = useMemo(() => {
    const yours = items.filter((i) => i.kind === 'opening').map((i) => findOpening(openings, i.meta.family));
    return [...new Set([...yours.filter((o): o is BookOpening => !!o), ...popularOpenings(openings)])].slice(0, SUGGESTED);
  }, [items, openings]);
  const found = useMemo<Found[]>(
    () => (query.trim() ? searchOpenings(openings, query).slice(0, MAX_RESULTS) : suggested.map((opening) => ({ opening }))),
    [openings, query, suggested],
  );

  return (
    <section className={`${CARD} mt-4`} aria-labelledby="learn-title">
      <h2 id="learn-title" className="text-base font-medium">
        Learn an opening
      </h2>
      <p className="mt-1 text-sm text-ink-400">See its main lines, then play them from memory while the app answers.</p>
      {due.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Lines due">
          <span className="text-sm text-ink-300">Due</span>
          {due.map((d) => (
            <button
              key={`${d.side}${d.opening.name}`}
              type="button"
              onClick={() => open(d.opening.name, d.side)}
              className="rounded-lg border border-ember/50 px-3 py-1.5 text-sm text-ink-100 hover:bg-ink-800 pointer-coarse:min-h-11"
            >
              {d.opening.name} <span className="text-ink-400">as {d.side === 'w' ? 'White' : 'Black'}</span>{' '}
              <span className="font-mono text-ember tabular">{d.due}</span>
            </button>
          ))}
        </div>
      )}
      {status === 'error' ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-ink-300">
          Couldn’t load the openings.
          <button type="button" onClick={() => void load()} className={SECONDARY}>
            Try again
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim() && found[0]) open(found[0].opening.name, found[0].side);
          }}
        >
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search openings"
            aria-label="Search openings"
            className="mt-3 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-sm text-ink-100 placeholder:text-ink-400 pointer-coarse:min-h-11 pointer-coarse:text-base sm:max-w-sm"
          />
          <div className="mt-3 flex min-h-20 flex-wrap content-start gap-2">
            {found.map(({ opening: o, side, variation }) => (
              <button
                key={o.name}
                type="button"
                onClick={() => open(o.name, side)}
                className="rounded-lg border border-ink-700 px-3 py-1.5 text-sm text-ink-100 hover:bg-ink-800 text-left pointer-coarse:min-h-11"
              >
                {o.name}
                {variation && <span className="text-ink-400"> · {variation}</span>}
              </button>
            ))}
            {status === 'ready' && !found.length && <p className="text-sm text-ink-400">No opening by that name.</p>}
          </div>
        </form>
      )}
    </section>
  );
}
