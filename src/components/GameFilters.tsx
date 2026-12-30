import { useMemo } from 'react';
import type { RecentEntry } from '../store/recent';
import { useGameFilter } from '../store/gameFilter';
import { activeFilters, type GameFilter, type GameSort } from '../lib/gameFilter';
import { Icon } from './icons';

type Options = [value: string, label: string][];

const OUTCOMES: Options = [['all', 'Any result'], ['win', 'Won'], ['loss', 'Lost'], ['draw', 'Draw']];
const COLORS: Options = [['all', 'Either colour'], ['w', 'White'], ['b', 'Black']];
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

function Select({ label, value, options, onChange, active, className = '' }: {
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

/** Filter button, sort menu and (when open) one menu per filter. */
export function GameFilters({ entries, shown }: { entries: RecentEntry[]; shown: number }) {
  const { filter, sort, open, set, setSort, toggle, clear } = useGameFilter();
  const count = activeFilters(filter);
  // The chosen one stays listed even if a refresh drops its last game.
  const times = useMemo<Options>(() => {
    const classes = new Set(entries.map((e) => e.info.timeClass).filter(Boolean));
    if (filter.timeClass !== 'all') classes.add(filter.timeClass);
    return [['all', 'Any time control'], ...[...classes].sort().map((c): [string, string] => [c, c[0]!.toUpperCase() + c.slice(1)])];
  }, [entries, filter.timeClass]);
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
    <div className="mt-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls="game-filters"
          className={`${CONTROL} flex items-center gap-1.5 ${count ? 'border-ember-dim text-ink-100' : 'border-ink-700 text-ink-300'}`}
        >
          <Icon name="filter" className="h-4 w-4" />
          Filter{count > 0 && <span className="font-mono tabular">({count})</span>}
        </button>
        <span className="min-w-0 flex-1 truncate text-xs text-ink-400 tabular" aria-live="polite">
          {count > 0 && (
            <>
              {shown}
              <span className="sm:hidden">/</span>
              <span className="hidden sm:inline"> of </span>
              {entries.length}
            </>
          )}
        </span>
        <Select label="Sort games" value={sort} options={SORTS} active={sort !== 'newest'} onChange={(v) => setSort(v as GameSort)} />
      </div>
      {open && (
        <div id="game-filters" className="enter mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
          {field('outcome', 'Filter by result', OUTCOMES)}
          {field('timeClass', 'Filter by time control', times)}
          {field('days', 'Filter by date played', DAYS)}
          {field('accuracy', 'Filter by accuracy', ACCURACY)}
          {field('color', 'Filter by colour', COLORS)}
          {/* Keeps its place while hidden, so choosing a filter doesn't move the list. */}
          <button
            type="button"
            onClick={clear}
            aria-label="Clear filters"
            className={`justify-self-start rounded-md px-2 py-1.5 text-sm text-ink-400 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11 ${count ? '' : 'invisible'}`}
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
