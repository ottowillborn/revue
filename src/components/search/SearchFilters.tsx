import { useMemo } from 'react';
import { FILTER_KEYS, SORTS, SORT_TEXT, spans, type Query, type Sort } from '../../lib/moments/query';
import { useSearch } from '../../store/search';
import { Select } from '../GameFilters';

const ANY = 'all';

/** Narrows and orders what a search finds. `query`: with the filters, so that "won as black" typed shows here too. */
export function SearchFilters({ query }: { query: Query }) {
  const games = useSearch((s) => s.games);
  const sort = useSearch((s) => s.sort);
  const setSort = useSearch((s) => s.setSort);
  const setFilter = useSearch((s) => s.setFilter);
  const clear = useSearch((s) => s.clearFilters);

  const classes = useMemo(() => [...new Set(games.map((g) => g.timeClass))].sort(), [games]);
  const dates = useMemo(() => spans(games, Date.now()), [games]);
  // One that was typed: "March 2025", or a time control the player has no games in.
  const played = query.played && !dates.some((d) => d.text === query.played!.text) ? [query.played, ...dates] : dates;
  const times = query.timeClass && !classes.includes(query.timeClass) ? [...classes, query.timeClass] : classes;

  const field = (key: (typeof FILTER_KEYS)[number], label: string, value: string | undefined, options: [string, string][], pick: (v: string) => Query[typeof key]) => (
    <Select
      label={label}
      value={value ?? ANY}
      options={options}
      active={value !== undefined}
      onChange={(v) => setFilter({ [key]: v === ANY ? undefined : pick(v) })}
      className="w-full sm:w-auto"
    />
  );
  return (
    <div role="group" aria-label="Filters" className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
      {field('outcome', 'Filter by result', query.outcome, [[ANY, 'Any result'], ['win', 'Won'], ['loss', 'Lost'], ['draw', 'Draw']], (v) => v as Query['outcome'])}
      {field('color', 'Filter by colour', query.color, [[ANY, 'Both colours'], ['w', 'As White'], ['b', 'As Black']], (v) => v as Query['color'])}
      {field('timeClass', 'Filter by time control', query.timeClass, [[ANY, 'Any speed'], ...times.map((t): [string, string] => [t, t[0]!.toUpperCase() + t.slice(1)])], (v) => v)}
      {field('played', 'Filter by date played', query.played?.text, [[ANY, 'Any date'], ...played.map((d): [string, string] => [d.text, d.text])], (v) => played.find((d) => d.text === v))}
      <Select
        label="Sort games"
        value={sort}
        options={SORTS.map((s): [string, string] => [s, SORT_TEXT[s]])}
        active={sort !== 'newest'}
        onChange={(v) => setSort(v as Sort)}
        className="w-full sm:w-auto"
      />
      {FILTER_KEYS.some((k) => query[k]) && (
        <button type="button" aria-label="Clear filters" onClick={clear} className="rounded-md px-2 py-1.5 text-sm text-ink-400 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11">
          Clear
        </button>
      )}
    </div>
  );
}
