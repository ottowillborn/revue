import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { QUICK_SETTINGS, setListView, useRecent, type RecentEntry } from '../store/recent';
import { isValidUsername } from '../lib/chesscom';
import { Loading } from './Eye';
import { Icon } from './icons';
import { SPRING } from './motion';
import { useAccount } from '../store/account';
import { useSaved } from '../store/saved';
import { useGameFilter } from '../store/gameFilter';
import { useNewGames } from '../store/newGames';
import { toggleFlag, useFlags } from '../store/flags';
import { gameKey } from '../lib/flags';
import { endingOf } from '../lib/ending';
import { isNewGame } from '../lib/newGames';
import { filterGames } from '../lib/gameFilter';
import { ExtensionHint } from './ExtensionHint';
import { GameFilters, GameSortMenu } from './GameFilters';

const OUTCOME_STYLE = {
  win: 'bg-emerald-500/15 text-emerald-300',
  loss: 'bg-rose-500/15 text-rose-300',
  draw: 'bg-ink-700 text-ink-300',
} as const;

const OUTCOME_TEXT = { win: 'Won', loss: 'Lost', draw: 'Draw' } as const;

function formatDate(endTime: number): string {
  if (!endTime) return '';
  const d = new Date(endTime * 1000);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** Within this many points of the average counts as about average. */
const ABOUT = 3;
/** Fewer games than this make no average worth comparing with. */
const MIN_AVERAGE_GAMES = 5;

function Accuracy({ value, dim, average = null }: { value: number | null | undefined; dim?: boolean; average?: number | null }) {
  const diff = value != null && average !== null ? value - average : 0;
  const tint = dim ? 'text-ink-400' : diff >= ABOUT ? 'text-emerald-300' : diff <= -ABOUT ? 'text-rose-300' : 'text-ink-100';
  return (
    <span className={`font-mono tabular ${tint}`}>
      {value != null ? value.toFixed(1) : '—'}
    </span>
  );
}

function AccuracyCell({ entry, average }: { entry: RecentEntry; average: number | null }) {
  const me = entry.info.userColor;
  const them = me === 'w' ? 'b' : 'w';
  if (entry.status === 'done' && entry.accuracy) {
    return (
      <span className="flex flex-col items-end">
        <span className="flex items-baseline gap-1 text-sm sm:gap-1.5" title={`Player’s accuracy · opponent’s accuracy (quick pass)${average === null ? '' : `. Average ${average.toFixed(1)}`}`}>
          <Accuracy value={entry.accuracy[me]} average={average} />
          <span className="text-ink-600">·</span>
          <Accuracy value={entry.accuracy[them]} dim />
        </span>
        <FullReviewMark entry={entry} />
      </span>
    );
  }
  if (entry.status === 'error') {
    return (
      <span className="text-xs text-rose-300" title={entry.error}>
        can’t analyze
      </span>
    );
  }
  const pct = entry.total ? (entry.done / entry.total) * 100 : 0;
  return (
    <span className="flex w-16 flex-col items-end gap-1 sm:w-20" aria-label={entry.status === 'running' ? `analyzing ${Math.round(pct)}%` : 'queued'}>
      <span className="text-[11px] text-ink-400">{entry.status === 'running' ? 'analyzing' : 'queued'}</span>
      <span className="h-1 w-full overflow-hidden rounded-full bg-ink-800">
        <span className="block h-full bg-ember transition-[width] duration-200" style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

/** Background full review: progress while it runs, a quiet tick once the review opens instantly. */
function FullReviewMark({ entry }: { entry: RecentEntry }) {
  if (entry.full === 'running') {
    const pct = entry.total ? Math.round(((entry.fullDone ?? 0) / entry.total) * 100) : 0;
    return <span className="text-[11px] text-ink-400 tabular">reviewing {pct}%</span>;
  }
  if (entry.full !== 'done') return null;
  return (
    <span className="flex items-center gap-0.5 text-[11px] text-ink-400" title="Full review ready: opens instantly">
      <svg viewBox="0 0 24 24" className="h-3 w-3" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      reviewed
    </span>
  );
}

interface RowProps {
  entry: RecentEntry;
  onOpen: () => void;
  who: string;
  /** The listed player's average accuracy, once there are enough games. */
  average: number | null;
  isNew: boolean;
  flagged: boolean;
  /** Its review was just closed. */
  returned: boolean;
}

function Row({ entry, onOpen, who, average, isNew, flagged, returned }: RowProps) {
  const { info } = entry;
  const opp = info.userColor === 'w' ? info.black : info.white;
  const mine = info.userColor === 'w' ? info.white : info.black;
  const ending = endingOf(info, entry.game);
  return (
    <li data-id={entry.info.id} data-returned={returned || undefined} className={`relative flex border-b border-ink-800 last:border-0 ${returned ? 'returned' : ''}`}>
      {isNew && <span className="absolute left-[3px] top-1/2 z-10 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-ember sm:left-[5px]" title="New" aria-hidden />}
      <button
        type="button"
        disabled={!entry.game}
        onClick={onOpen}
        className="grid min-w-0 flex-1 grid-cols-[auto_1fr_auto] items-center gap-2 py-2.5 pl-3 pr-1 sm:gap-3 sm:pl-4 text-left hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span
          className={`w-7 rounded px-1 py-0.5 text-center text-xs font-medium sm:w-12 sm:px-1.5 ${OUTCOME_STYLE[info.outcome]}`}
          aria-label={OUTCOME_TEXT[info.outcome]}
        >
          <span className="sm:hidden">{OUTCOME_TEXT[info.outcome][0]}</span>
          <span className="hidden sm:inline">{OUTCOME_TEXT[info.outcome]}</span>
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 truncate">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-[2px] ${
                info.userColor === 'w' ? 'border border-ink-600 bg-[#2a2f36]' : 'bg-[#e9e6df]'
              }`}
              title={`Opponent played ${info.userColor === 'w' ? 'Black' : 'White'}`}
            />
            <span className="truncate">{opp.username}</span>
            {isNew && <span className="sr-only">, new game</span>}
            {opp.rating > 0 && <span className="shrink-0 font-mono text-xs text-ink-400 tabular">({opp.rating})</span>}
          </span>
          <span className="mt-0.5 block truncate text-xs text-ink-400">
            {ending && (
              <span className="mr-0.5 rounded bg-ink-800 px-1.5 py-px text-[11px] text-ink-300" title={`How it ended: ${ending}`}>
                {ending}
              </span>
            )}{' '}
            <span className="capitalize">{info.timeClass}</span>
            {info.rated ? '' : ' · unrated'} · {formatDate(info.endTime)}
            {mine.rating > 0 && info.timeClass !== 'imported' && (
              <span className="hidden sm:inline">
                {' '}
                · {who} {mine.rating}
              </span>
            )}
          </span>
        </span>
        <AccuracyCell entry={entry} average={average} />
      </button>
      {gameKey(info.url) && (
        <button
          type="button"
          aria-pressed={flagged}
          aria-label={`Flag the game against ${opp.username}`}
          title={flagged ? 'Flagged. Click to remove the flag' : 'Flag to review later'}
          onClick={() => toggleFlag(info)}
          className={`flex w-9 shrink-0 items-center justify-center hover:bg-ink-800 sm:w-11 ${flagged ? 'text-ember' : 'text-ink-600 hover:text-ink-300'}`}
        >
          <Icon name="flag" className={`h-4 w-4 ${flagged ? '[&_path]:fill-current' : ''}`} />
        </button>
      )}
    </li>
  );
}

/** Where the list was scrolled, kept while a game is open. */
let listScroll: { of: string | null; top: number } = { of: null, top: 0 };

/**
 * The listed player's games with their quick-pass accuracy; click one for the full review.
 * `own`: the signed-in player's list (says "you"); otherwise the listed
 * player is named. `note`: show the quick-pass footnote. `timeClasses`: more
 * time controls to filter by, besides the listed games'.
 */
export function RecentList({ title, own = false, note = true, timeClasses = [] }: { title?: string; own?: boolean; note?: boolean; timeClasses?: string[] }) {
  const status = useRecent((s) => s.status);
  const entries = useRecent((s) => s.entries);
  const listedFor = useRecent((s) => s.listedFor);
  const open = useRecent((s) => s.open);
  const refresh = useRecent((s) => s.refresh);
  const refreshing = useRecent((s) => s.refreshing);
  const refreshError = useRecent((s) => s.refreshError);
  const checkedAt = useRecent((s) => s.checkedAt);
  const showingSaved = useSaved((s) => s.showingSaved);
  const savedAt = useSaved((s) => s.savedAt);
  const filter = useGameFilter((s) => s.filter);
  const sort = useGameFilter((s) => s.sort);
  const flagged = useFlags((s) => s.ids);
  const shown = useMemo(() => filterGames(entries, filter, sort, Date.now(), flagged), [entries, filter, sort, flagged]);
  const stats = useAccount((s) => s.stats);
  const seen = useNewGames((s) => (own ? s.seen : null));
  const justClosed = useNewGames((s) => s.justClosed);
  const average = useMemo(() => {
    const listed = entries.map((e) => (e.status === 'done' ? e.accuracy?.[e.info.userColor] : null));
    const known = (own && stats.length >= MIN_AVERAGE_GAMES ? stats.map((s) => s.accuracy) : listed).filter((a): a is number => a != null);
    return known.length >= MIN_AVERAGE_GAMES ? known.reduce((a, b) => a + b, 0) / known.length : null;
  }, [own, stats, entries]);

  // Back from a game: the list is scrolled to where it was, with that game in view.
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const ul = list.current;
    if (!ul) return;
    ul.scrollTop = listScroll.of === listedFor ? listScroll.top : 0;
    const row = ul.querySelector<HTMLElement>('[data-returned]');
    if (!row) return;
    const top = row.offsetTop;
    if (top < ul.scrollTop || top + row.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = top - ul.clientHeight / 2;
  }, [status, listedFor]);

  // Tell the background queue what is on screen, so that is analyzed first.
  const order = shown.map((e) => e.info.id).join(' ');
  const needAll = filter.accuracy !== 'all' || sort.startsWith('accuracy');
  useEffect(() => {
    if (status !== 'ready') return;
    const ids = order ? order.split(' ') : [];
    const visible = new Set<string>();
    const tell = () => setListView({ order: ids, visible: [...visible], needAll });
    if (!list.current || typeof IntersectionObserver === 'undefined') return tell();
    const io = new IntersectionObserver((changes) => {
      for (const c of changes) {
        const id = (c.target as HTMLElement).dataset.id!;
        if (c.isIntersecting) visible.add(id);
        else visible.delete(id);
      }
      tell();
    });
    for (const row of list.current.querySelectorAll('[data-id]')) io.observe(row);
    return () => io.disconnect();
  }, [status, order, needAll]);

  // Unanalyzed games can't match an accuracy band yet.
  const waiting = filter.accuracy !== 'all' && entries.some((e) => e.status === 'queued' || e.status === 'running');
  const analyzed = entries.filter((e) => e.status === 'done').length;
  const analyzable = entries.filter((e) => e.game).length;

  // On the dashboard the stats follow the list: hold about its height, so they don't jump when it arrives.
  if (status === 'loading') return <Loading label="Loading games from Chess.com…" className={`mt-4 ${own ? 'min-h-[33rem] pt-24' : ''}`} />;
  if (status !== 'ready') return null;
  const refreshButton = (
    <button
      type="button"
      onClick={() => void refresh()}
      disabled={refreshing}
      title={checkedAt ? `Checked ${new Date(checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. Checks again every 5 minutes and when you come back to this tab.` : undefined}
      className="-my-1 flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-ink-400 hover:bg-ink-800 hover:text-ink-100 disabled:hover:bg-transparent pointer-coarse:min-h-11"
    >
      <Icon name="refresh" className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`} />
      {refreshing ? 'Checking…' : 'Refresh'}
    </button>
  );
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} className="mt-4">
      {entries.length === 0 ? (
        <div className="flex items-center gap-2">
          <p className="text-sm text-ink-400">No recent standard games for {listedFor}.</p>
          {refreshButton}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <h2 className="text-sm font-medium text-ink-300">{title ?? `Recent games · ${listedFor}`}</h2>
            <span className="flex items-center gap-2">
              <span className="text-xs text-ink-400 tabular">
                {analyzed < analyzable ? `analyzed ${analyzed}/${analyzable}` : `accuracy: ${own ? 'you' : listedFor} · opponent`}
              </span>
              <ExtensionHint />
              {refreshButton}
            </span>
          </div>
          {showingSaved && (
            <p className="mt-1 text-xs text-ink-400" title={savedAt ? `Saved ${new Date(savedAt).toLocaleString()}` : undefined}>
              Offline — showing saved games. Reviews open with saved evaluations; the engine runs on this device.
            </p>
          )}
          {refreshError && (
            <p role="alert" className="mt-1 text-xs text-rose-300">
              Couldn’t check for new games: {refreshError}
            </p>
          )}
          <div className="mt-2">
            <GameFilters timeClasses={[...timeClasses, ...entries.map((e) => e.info.timeClass)]}>
              <GameSortMenu shown={shown.length} total={entries.length} />
            </GameFilters>
          </div>
          {waiting && <p className="mt-2 text-xs text-ink-400">Games still being analyzed appear once their accuracy is known.</p>}
          <ul
            ref={list}
            onScroll={(e) => (listScroll = { of: listedFor, top: e.currentTarget.scrollTop })}
            className="scrollbar-thin relative mt-2 max-h-[28rem] overflow-y-auto rounded-xl border border-ink-700 bg-ink-900"
          >
            {shown.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-400">{filter.flagged === 'yes' && flagged.size === 0 ? 'No flagged games yet. Flag one with the flag on its row.' : 'No games match these filters.'}</li>}
            {shown.map((e) => (
              <Row
                key={e.info.id}
                entry={e}
                onOpen={() => open(e.info.id)}
                who={own ? 'you' : (listedFor ?? '')}
                average={average}
                isNew={isNewGame(seen, e.info)}
                flagged={flagged.has(e.info.id)}
                returned={e.info.id === justClosed}
              />
            ))}
          </ul>
          {note && (
            <p className="mt-2 text-xs text-ink-400">
              Accuracy here is a quick pass (depth {QUICK_SETTINGS.depth}). Open a game for the full review.
            </p>
          )}
        </>
      )}
    </motion.div>
  );
}

/** Landing-page search: a Chess.com player's recent games, with accuracy filled in ahead of time. */
export function RecentGames() {
  const saved = useRecent((s) => s.username);
  const status = useRecent((s) => s.status);
  const error = useRecent((s) => s.error);
  const listedFor = useRecent((s) => s.listedFor);
  const search = useRecent((s) => s.search);
  const linked = useAccount((s) => (s.status === 'signedIn' ? s.chesscom : null));
  // Your own games live on the dashboard; here the box and list are for anyone else.
  const own = linked !== null && listedFor === linked;
  const [name, setName] = useState(saved && saved !== linked ? saved : '');

  useEffect(() => {
    if (listedFor && listedFor !== linked) setName(listedFor);
  }, [listedFor, linked]);

  const valid = isValidUsername(name);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (valid && status !== 'loading') void search(name);
  }

  return (
    <section aria-label="Chess.com games">
      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="chesscom-user" className="sr-only">
          Chess.com username
        </label>
        <input
          id="chesscom-user"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Chess.com username"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-900 px-4 py-2 text-ink-100 placeholder:text-ink-600 focus:border-ember focus:outline-none"
        />
        <button
          type="submit"
          disabled={!valid || (status === 'loading' && !own)}
          className="rounded-lg bg-ember px-4 py-2 font-medium text-ink-950 hover:opacity-90 disabled:opacity-40"
        >
          {status === 'loading' && !own ? 'Searching…' : 'Find games'}
        </button>
      </form>

      <AnimatePresence>
        {status === 'error' && error && !own && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SPRING}
            className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {!own && <RecentList />}
    </section>
  );
}
