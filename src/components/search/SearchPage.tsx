import { useEffect, useMemo, useState } from 'react';
import { isValidUsername } from '../../lib/chesscom';
import { FILTER_KEYS, hasSides, isEmpty, momentText, searchGames, type Hit, type Query } from '../../lib/moments/query';
import { turnOf } from '../../lib/chessutil';
import { useAccount } from '../../store/account';
import { useSearch } from '../../store/search';
import { useTrainPlayer } from '../../store/train';
import { Chessboard } from '../Chessboard';
import { Icon } from '../icons';
import { date } from '../stats/shared';
import { PRIMARY, SECONDARY } from '../train/shared';
import { SearchFilters } from './SearchFilters';

const EXAMPLES = [
  'I ran the king',
  'queen sacrifice',
  'smothered mate',
  'won with 2 seconds left',
  'chased his king',
  'came back from losing',
  'promoted to a knight',
  'exchange sacrifice',
  'won a rook endgame',
  'castled opposite sides',
  'threw a won game',
  'quick win as black',
];

const STEP = 20;
const OUTCOME = {
  win: { text: 'Won', style: 'bg-emerald-500/15 text-emerald-300' },
  loss: { text: 'Lost', style: 'bg-rose-500/15 text-rose-300' },
  draw: { text: 'Draw', style: 'bg-ink-700 text-ink-300' },
} as const;
const INPUT = 'min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-900 px-4 py-2 text-ink-100 placeholder:text-ink-400 focus:border-ember focus:outline-none';

function Chip({ children, onRemove, label }: { children: React.ReactNode; onRemove: () => void; label: string }) {
  return (
    <li className="flex items-center rounded-full border border-ink-700 bg-ink-900 pl-3 text-sm text-ink-100">
      {children}
      <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:text-ink-100 pointer-coarse:h-11 pointer-coarse:w-10">
        <Icon name="close" className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}

/** What the text was understood as, so a misreading is easy to put right. The rest of it shows in the filters. */
function Chips({ query, own }: { query: Query; own: boolean }) {
  const setQuery = useSearch((s) => s.setQuery);
  const without = (key: keyof Query) => () => {
    const { [key]: _gone, ...rest } = query;
    setQuery(rest as Query);
  };
  const filters: [keyof Query, string | undefined][] = [
    ['opponent', query.opponent && `vs ${query.opponent}`],
    ['opening', query.opening && `Opening: ${query.opening}`],
  ];
  if (!query.moments.length && !filters.some(([, text]) => text)) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2" aria-label="Searching for">
      {query.moments.map((m, i) => {
        const text = momentText(m);
        return (
          <Chip key={m.tag} label={text} onRemove={() => setQuery({ ...query, moments: query.moments.filter((_, k) => k !== i) })}>
            {text}
            {hasSides(m.tag) && (
              <button
                type="button"
                title="Switch sides"
                aria-label={`${text} by ${m.who === 'them' ? 'the opponent' : 'the player'}. Switch sides`}
                onClick={() => setQuery({ ...query, moments: query.moments.map((x, k) => (k === i ? { ...x, who: x.who === 'them' ? 'me' : 'them' } : x)) })}
                className="ml-2 rounded-full bg-ink-800 px-2 py-0.5 text-xs text-ember hover:bg-ink-700 pointer-coarse:min-h-9"
              >
                {m.who === 'them' ? 'opponent' : own ? 'you' : 'player'}
              </button>
            )}
          </Chip>
        );
      })}
      {filters.map(
        ([key, text]) =>
          text && (
            <Chip key={key} label={text} onRemove={without(key)}>
              <span className="max-w-52 truncate">{text}</span>
            </Chip>
          ),
      )}
    </ul>
  );
}

function Result({ hit, own, player }: { hit: Hit; own: boolean; player: string }) {
  const open = useSearch((s) => s.open);
  const opening = useSearch((s) => s.opening === hit.game.id);
  const { game, moments } = hit;
  const main = moments[0];
  return (
    <li className="border-b border-ink-800 last:border-0">
      <button type="button" onClick={() => void open(game, main?.ply ?? 0)} className="flex w-full items-center gap-3 p-3 text-left hover:bg-ink-800 sm:gap-4">
        {main && (
          <span aria-hidden className="mini-board pointer-events-none block w-24 shrink-0 sm:w-32">
            <span className="board-square block overflow-hidden rounded-[3px]">
              <Chessboard fen={main.fen} orientation={game.color === 'w' ? 'white' : 'black'} turnColor={turnOf(main.fen)} animate={false} silent />
            </span>
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${OUTCOME[game.outcome].style}`}>{OUTCOME[game.outcome].text}</span>
            <span className="truncate text-sm text-ink-100">vs {game.opponent}</span>
          </span>
          {moments.map((m) => (
            <span key={m.tag} className="mt-1 block text-sm text-ink-300">
              {hasSides(m.tag) ? `${m.who === 'me' ? (own ? 'Your' : `${player}’s`) : 'Opponent’s'} ${m.text}` : m.text[0]!.toUpperCase() + m.text.slice(1)}
            </span>
          ))}
          <span className="mt-1 block truncate text-xs text-ink-400">
            {opening ? 'Opening…' : [date(game.endTime * 1000), game.timeClass, game.opening].filter(Boolean).join(' · ')}
          </span>
        </span>
      </button>
    </li>
  );
}

function Progress() {
  const { status, error, done, total, games, player, load, clear } = useSearch();
  const count = games.length.toLocaleString();
  if (status === 'error')
    return (
      <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
        <p>
          {error} {games.length > 0 && `Searching the ${count} games read so far.`}
        </p>
        <button type="button" onClick={() => void load(player!)} className="rounded-md border border-rose-500/40 px-3 py-1 hover:bg-rose-500/10 pointer-coarse:min-h-11">
          Try again
        </button>
      </div>
    );
  if (status === 'reading')
    return (
      <div className="mt-4 text-xs text-ink-400" role="status">
        <p>{total ? `Reading every game once: month ${Math.min(done + 1, total)} of ${total} · ${count} games so far` : 'Looking up the games…'}</p>
        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-ink-800">
          <span className="block h-full bg-ember transition-[width] duration-200" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </span>
      </div>
    );
  return (
    <p className="mt-4 text-xs text-ink-400">
      {games.length ? `All ${count} games are searched. They’re kept in this browser.` : 'No games saved.'}{' '}
      <button type="button" onClick={() => void (games.length ? clear() : load(player!))} className="text-ink-300 hover:text-ink-100 hover:underline pointer-coarse:min-h-11">
        {games.length ? 'Remove them' : 'Read them'}
      </button>
    </p>
  );
}

/** Nobody is linked or listed yet: ask whose games. */
function PickPlayer() {
  const load = useSearch((s) => s.load);
  const [name, setName] = useState('');
  return (
    <form
      className="mt-5 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (isValidUsername(name)) void load(name);
      }}
    >
      <input aria-label="Chess.com username" value={name} onChange={(e) => setName(e.target.value)} placeholder="Chess.com username" autoComplete="off" autoCapitalize="off" spellCheck={false} className={INPUT} />
      <button type="submit" disabled={!isValidUsername(name)} className={PRIMARY}>
        Read games
      </button>
    </form>
  );
}

/** Find a game by what happened in it. */
export function SearchPage() {
  const player = useSearch((s) => s.player);
  const games = useSearch((s) => s.games);
  const engine = useSearch((s) => s.engine);
  const typed = useSearch((s) => s.query);
  const filters = useSearch((s) => s.filters);
  const sort = useSearch((s) => s.sort);
  const status = useSearch((s) => s.status);
  const openError = useSearch((s) => s.openError);
  const ask = useSearch((s) => s.ask);
  const load = useSearch((s) => s.load);
  const asked = useSearch((s) => s.asked);
  const edited = useSearch((s) => s.edited);
  const [text, setText] = useState(useSearch.getState().text);
  /** Show what the understood part of a search alone finds. */
  const [anyway, setAnyway] = useState('');
  const linked = useTrainPlayer();
  const [limit, setLimit] = useState(STEP);
  const account = useAccount((s) => (s.status === 'signedIn' ? s.chesscom : null));

  // Each visit reads what is new, unless the games were just removed.
  const who = player ?? linked;
  const own = who !== null && who === account?.toLowerCase();
  useEffect(() => {
    if (who) void load(who);
  }, [who, load]);

  const query = useMemo(() => typed && { ...typed, ...filters }, [typed, filters]);
  // Filters kept from the search before don't make sense of a text that has none.
  const understood = !!query && !isEmpty(query) && (edited || !isEmpty(typed!));
  const filtered = !!query && FILTER_KEYS.some((k) => query[k]);
  const hits = useMemo(() => (query ? searchGames(games, query, engine, sort) : []), [games, query, engine, sort]);
  useEffect(() => setLimit(STEP), [query, sort]);
  const analyzed = useMemo(() => games.filter((g) => engine.has(g.id)).length, [games, engine]);
  const needsEngine = query?.moments.some((m) => m.tag === 'brilliant');
  const engineHelps = query?.moments.some((m) => m.tag === 'comeback' || m.tag === 'throw');

  // Typed since: what is on the page answers the search before.
  const stale = text.trim() !== asked;
  // "Won with a windmill" isn't answered by every game won.
  const partial = !!query?.unknown && !query.moments.length && anyway !== asked;

  function search(t: string) {
    setText(t);
    ask(t);
  }

  return (
    <div className="enter mx-auto w-full max-w-3xl px-4 py-6 sm:py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Find a game</h1>
      <p className="mt-0.5 text-sm text-ink-400">
        {who ? (
          <>
            Describe what happened in one of <span className="text-ink-100">{who}</span>’s games.
          </>
        ) : (
          'Describe what happened in it. First, whose games?'
        )}
      </p>
      {!who ? (
        <PickPlayer />
      ) : (
        <>
          <form
            role="search"
            className="mt-5 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
          >
            <input type="search" aria-label="What happened" value={text} onChange={(e) => setText(e.target.value)} placeholder="find me a game where I ran the king" autoComplete="off" className={INPUT} />
            <button type="submit" className={PRIMARY}>
              Find
            </button>
          </form>
          {understood && <Chips query={typed!} own={own} />}
          {understood && <SearchFilters query={query} />}
          <Progress />
          {openError && (
            <p role="alert" className="mt-3 text-sm text-rose-300">
              {openError}
            </p>
          )}

          {query && !understood && (
            <p className="mt-5 text-sm text-ink-300">{query.unknown ? `ReVue can’t look for “${query.unknown}” yet. Try one of these:` : 'Say what happened in it. Try one of these:'}</p>
          )}
          {!understood && (
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Examples">
              {EXAMPLES.map((e) => (
                <li key={e}>
                  <button type="button" onClick={() => search(e)} className="rounded-full border border-ink-700 px-3 py-1.5 text-sm text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11">
                    {e}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {understood && partial && (
            <div className="enter mt-5 text-sm text-ink-300" role="status">
              <p>
                ReVue can’t look for “{query.unknown}” yet, only for the rest of your search.
              </p>
              <button type="button" onClick={() => setAnyway(asked)} className={`${SECONDARY} mt-3`}>
                Show the {hits.length.toLocaleString()} {hits.length === 1 ? 'game' : 'games'} that fit the rest
              </button>
            </div>
          )}
          {understood && !partial && (
            // Keyed, so that a new search visibly brings a new list.
            <section key={asked} className={`enter mt-5 transition-opacity ${stale ? 'opacity-40' : ''}`} aria-label="Results">
              <h2 className="text-sm font-medium text-ink-300" aria-live="polite">
                {hits.length ? `${hits.length.toLocaleString()} ${hits.length === 1 ? 'game' : 'games'}${edited ? '' : ` for “${asked}”`}` : status === 'reading' ? 'Nothing yet, still reading…' : filtered ? 'No game like that with these filters.' : 'No game like that.'}
              </h2>
              {query.unknown && <p className="mt-1 text-xs text-ember">Left out, ReVue can’t look for it yet: “{query.unknown}”</p>}
              {(needsEngine || engineHelps) && (
                <p className="mt-1 text-xs text-ink-400">
                  {needsEngine
                    ? `Only analyzed games can show this: ${analyzed.toLocaleString()} of ${games.length.toLocaleString()} so far.`
                    : `Judged by material, and by the engine in the ${analyzed.toLocaleString()} analyzed ${analyzed === 1 ? 'game' : 'games'}.`}
                </p>
              )}
              {hits.length > 0 && (
                <ul className="mt-2 overflow-hidden rounded-xl border border-ink-700 bg-ink-900">
                  {hits.slice(0, limit).map((h) => (
                    <Result key={`${h.game.id}-${h.moments[0]?.ply}`} hit={h} own={own} player={who} />
                  ))}
                </ul>
              )}
              {hits.length > limit && (
                <button type="button" onClick={() => setLimit((n) => n + STEP)} className={`${SECONDARY} mt-3 w-full`}>
                  Show more ({(hits.length - limit).toLocaleString()} left)
                </button>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
