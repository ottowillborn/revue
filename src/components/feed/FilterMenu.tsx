import { useState } from 'react';
import { FEED_KINDS, LEVELS, SOURCES, levelText, showText, type FeedFilter, type Show } from '../../lib/feed/filter';
import { usePopover } from '../../hooks/usePopover';
import { useFeed } from '../../store/feed';
import { Icon } from '../icons';

const CHIP = 'rounded-full border px-3 py-1.5 text-sm pointer-coarse:min-h-11';
const ON = 'border-ember text-ember';
const OFF = 'border-ink-700 text-ink-100 hover:bg-ink-800';

/** What the feed shows. Any choice closes the menu and starts that feed. The panel hangs from the bar, which fits any screen. */
export function FilterMenu() {
  const filter = useFeed((s) => s.filter);
  const setFilter = useFeed((s) => s.setFilter);
  const [open, setOpen] = useState(false);
  const root = usePopover<HTMLDivElement>(open, setOpen);
  const level = levelText(filter);
  const label = `${showText(filter.show)}${level && ` · ${level}`}`;

  const pick = (change: Partial<FeedFilter>) => {
    setOpen(false);
    setFilter({ ...filter, ...change });
  };
  const chips = (shows: readonly Show[]) => (
    <div className="flex flex-wrap gap-2">
      {shows.map((show) => (
        <button key={show} type="button" aria-pressed={filter.show === show} onClick={() => pick({ show })} className={`${CHIP} ${filter.show === show ? ON : OFF}`}>
          {showText(show)}
        </button>
      ))}
    </div>
  );
  const heading = 'mt-4 mb-2 text-xs text-ink-400 first:mt-0';
  return (
    <div ref={root} className="min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Choose puzzles: ${label}`}
        className="flex max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-ink-100 hover:bg-ink-800 pointer-coarse:min-h-11"
      >
        <Icon name="filter" className="h-4 w-4 shrink-0" />
        <span className="truncate">{label}</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Choose puzzles"
          className="enter scrollbar-thin absolute top-full right-4 z-30 max-h-[calc(100dvh-8rem)] w-[22rem] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-ink-700 bg-ink-900 p-4 shadow-2xl"
        >
          <p className={heading}>Puzzles</p>
          {chips(SOURCES)}
          <p className={heading}>Only one kind, from Lichess</p>
          {chips(FEED_KINDS)}
          {filter.show !== 'own' && (
            <>
              <p className={heading}>Difficulty</p>
              <div className="flex gap-2">
                {LEVELS.map((l) => (
                  <button key={l} type="button" aria-pressed={filter.level === l} onClick={() => pick({ level: l })} className={`${CHIP} flex-1 capitalize ${filter.level === l ? ON : OFF}`}>
                    {l}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
