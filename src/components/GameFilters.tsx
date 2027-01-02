import type { KeyboardEvent, ReactNode } from 'react';
import { useGameFilter } from '../store/gameFilter';
import { activeFilters, type GameFilter, type GameSort } from '../lib/gameFilter';
import { Icon } from './icons';

type Options = [value: string, label: string][];

const OUTCOMES: Options = [['all', 'Any result'], ['win', 'Won'], ['loss', 'Lost'], ['draw', 'Draw']];
const COLORS: Options = [['all', 'Both'], ['w', 'White'], ['b', 'Black']];
const DAYS: Options = [['all', 'Any date'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']];
const ACCURACY: Options = [['all', 'Any accuracy'], ['high', '80 or higher'], ['mid', '60 to 80'], ['low', 'Below 60']];
const SORTS: Options = [
  ['newest', 'Newest first'],
  ['oldest', 'Oldest first'],
  ['accuracy-high', 'Highest accuracy'],
  ['accuracy-low', 'Lowest accuracy'],
  ['opponent-high', 'Strongest opponent'],
  ['opponent-low', 'Weakest opponent'],
];

const CONTROL = 'rounded-md border bg-ink-900 px-2 py-1.5 text-sm hover:border-ink-600 pointer-coarse:min-h-11';

export function Select({ label, value, options, onChange, active, className = '' }: {
  label: string;
  value: string;
  options: Options;
  onChange: (v: string) => void;
  active: boolean;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${CONTROL} min-w-0 ${active ? 'border-ember-dim text-ink-100' : 'border-ink-700 text-ink-300'} ${className}`}
    >
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
}

/** Pick one of a few. */
export function Chips({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [value: string, label: ReactNode])[]; onChange: (v: string) => void }) {
  // One Tab stop; the arrow keys choose, as in any radio group.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = (options.findIndex(([v]) => v === value) + by + options.length) % options.length;
    onChange(options[next]![0]);
    (e.currentTarget.children[next] as HTMLElement).focus();
  };
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className="flex max-w-full flex-wrap rounded-lg border border-ink-700 bg-ink-900 p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          tabIndex={value === v ? 0 : -1}
          onClick={() => onChange(v)}
          className={`rounded-md px-2.5 py-1 text-sm capitalize pointer-coarse:py-2 ${
            value === v ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-100'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * Time control and colour, with the other filters behind a button. It sits
 * right above the games list; on the dashboard it covers the stats below too.
 */
export function GameFilters({ timeClasses, children }: { timeClasses: Iterable<string>; children?: ReactNode }) {
  const { filter, open, set, toggle, clear } = useGameFilter();
  // The chosen one stays listed even if a refresh drops its last game.
  const classes = new Set([...timeClasses, filter.timeClass]);
  classes.delete('all');
  classes.delete('');
  const times: Options = [['all', 'All'], ...[...classes].sort().map((c): [string, string] => [c, c])];
  // The button counts what it hides; the chips speak for themselves.
  const hidden = activeFilters({ ...filter, timeClass: 'all', color: 'all', flagged: 'all' });
  const field = (key: keyof GameFilter, label: string, options: Options) => (
    <Select
      label={label}
      value={filter[key]}
      options={options}
      active={filter[key] !== 'all'}
      onChange={(v) => set({ [key]: v } as Partial<GameFilter>)}
      className="w-full"
    />
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Chips label="Time control" value={filter.timeClass} options={times} onChange={(timeClass) => set({ timeClass })} />
        <Chips label="Colour" value={filter.color} options={COLORS} onChange={(v) => set({ color: v as GameFilter['color'] })} />
        <button
          type="button"
          aria-pressed={filter.flagged === 'yes'}
          aria-label="Flagged games only"
          title="Flagged games only"
          onClick={() => set({ flagged: filter.flagged === 'yes' ? 'all' : 'yes' })}
          className={`${CONTROL} flex min-h-[2.125rem] items-center pointer-coarse:min-w-11 pointer-coarse:justify-center ${filter.flagged === 'yes' ? 'border-ember-dim text-ink-100' : 'border-ink-700 text-ink-300'}`}
        >
          <Icon name="flag" className={`h-4 w-4 ${filter.flagged === 'yes' ? 'text-ember [&_path]:fill-current' : ''}`} />
        </button>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="game-filters"
          aria-label={hidden ? `More filters, ${hidden} on` : 'More filters'}
          className={`${CONTROL} flex items-center gap-1.5 ${hidden ? 'border-ember-dim text-ink-100' : 'border-ink-700 text-ink-300'}`}
        >
          <Icon name="filter" className="h-4 w-4" />
          More
          <span className={`w-2 font-mono text-ember tabular ${hidden ? '' : 'invisible'}`}>{hidden}</span>
        </button>
        {children}
      </div>
      {open && (
        <div id="game-filters" className="enter mt-2 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          {field('outcome', 'Filter by result', OUTCOMES)}
          {field('days', 'Filter by date played', DAYS)}
          {field('accuracy', 'Filter by accuracy', ACCURACY)}
          {/* Keeps its place while hidden, so choosing a filter doesn't move the page. */}
          <button
            type="button"
            onClick={clear}
            className={`justify-self-start rounded-md px-2 py-1.5 text-sm text-ink-400 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11 ${
              activeFilters(filter) ? '' : 'invisible'
            }`}
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

/** Resets the filters, next to a message that they leave nothing. */
export function ClearFilters() {
  const clear = useGameFilter((s) => s.clear);
  return (
    <button type="button" onClick={clear} className="rounded px-1 py-0.5 text-ember underline-offset-2 hover:underline pointer-coarse:min-h-11">
      Clear filters
    </button>
  );
}

/** Sort menu for the list, with how many games the filters leave. */
export function GameSortMenu({ shown, total }: { shown: number; total: number }) {
  const { filter, sort, setSort } = useGameFilter();
  return (
    <div className="ml-auto flex min-w-0 items-center justify-end">
      <span className="whitespace-nowrap text-xs text-ink-400 tabular not-empty:mr-2" aria-live="polite">
        {activeFilters(filter) > 0 && `${shown} of ${total}`}
      </span>
      <Select label="Sort games" value={sort} options={SORTS} active={sort !== 'newest'} onChange={(v) => setSort(v as GameSort)} />
    </div>
  );
}
