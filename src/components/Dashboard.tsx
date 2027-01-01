import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { startSync, useAccount } from '../store/account';
import { QUICK_SETTINGS, useRecent } from '../store/recent';
import { isValidUsername } from '../lib/chesscom';
import {
  ERROR_LABELS,
  PHASES,
  accuracyByOpponent,
  accuracyByResult,
  accuracyTrend,
  errorProfile,
  headline,
  openingTable,
  ratingChanges,
  patterns,
  phaseAccuracy,
  ratingSeries,
  timeManagement,
  type Phase,
} from '../lib/stats';
import { LABEL_META, LabelIcon } from './labels';
import { RecentList } from './RecentGames';
import { CARD, date, fmt } from './stats/shared';
import { AccuracyChart } from './stats/AccuracyChart';
import { RatingChart } from './stats/RatingChart';
import { TimeManagement } from './stats/TimeManagement';
import { Splits } from './stats/Splits';
import { habitSentence, habits as repeatedMistakes } from '../lib/train/habits';
import { Patterns } from './stats/Patterns';
import { useGameFilter } from '../store/gameFilter';
import { useFlags } from '../store/flags';
import { filterStats } from '../lib/gameFilter';
import { ClearFilters, GameFilters } from './GameFilters';
import { useTrain, useTrainPlayer } from '../store/train';
import { drillsByOpening, openingKey } from '../lib/train/openings';
import { findOpening } from '../lib/learn/lines';
import { useLearn } from '../store/learn';
import { Loading } from './Eye';
import { Icon } from './icons';
import { FeedLink } from './feed/FeedLink';
import { FindGame } from './search/FindGame';
import { TrainCard } from './train/TrainCard';
import { LadderCard } from './ladder/LadderCard';

// ---------------------------------------------------------------------------

function LinkForm() {
  const link = useAccount((s) => s.link);
  const suggested = useRecent((s) => s.username);
  const [name, setName] = useState(suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!isValidUsername(name) || busy) return;
    setBusy(true);
    setError(null);
    try {
      await link(name);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`${CARD} max-w-xl`}>
      <p className="text-xs font-medium uppercase tracking-wider text-ember">Last step</p>
      <h2 className="mt-1 text-lg font-medium">Link your Chess.com account</h2>
      <p className="mt-1 text-sm text-ink-400">
        ReVue lists your recent games, analyzes each one in your browser, and builds your stats from them. Only you can see them.
      </p>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <label htmlFor="link-user" className="sr-only">
          Chess.com username
        </label>
        <input
          id="link-user"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Chess.com username"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 text-ink-100 placeholder:text-ink-600 focus:border-ember focus:outline-none"
        />
        <button
          type="submit"
          disabled={!isValidUsername(name) || busy}
          className="rounded-lg bg-ember px-4 py-2 font-medium text-ink-950 hover:opacity-90 disabled:opacity-40"
        >
          {busy ? 'Linking…' : 'Link'}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-900 px-4 py-3">
      <p className="text-xs text-ink-400">{label}</p>
      <p className="mt-0.5 font-mono text-2xl text-ink-100 tabular">{value}</p>
      {sub && <p className="text-xs text-ink-400">{sub}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ErrorProfile({
  profile,
  accuracy,
}: {
  profile: ReturnType<typeof errorProfile>;
  accuracy: Record<Phase, { accuracy: number | null; games: number }>;
}) {
  const hasAcc = PHASES.some((p) => accuracy[p].games > 0);
  const max = Math.max(0.0001, ...PHASES.flatMap((p) => ERROR_LABELS.map((l) => profile[p][l])));
  const cells = 'grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4';
  return (
    <section className={CARD} aria-labelledby="err-title">
      <h2 id="err-title" className="font-medium">
        Mistake profile
      </h2>
      <p className="mt-0.5 text-xs text-ink-400">
        Per game, by phase{hasAcc && ', with your accuracy in each'}. Opening is moves 1–10; endgame is 6 or fewer pieces left.
      </p>
      <div className="mt-3 grid grid-cols-[5.5rem_1fr] gap-x-2 text-sm sm:grid-cols-[7rem_1fr]">
        <span className="text-xs text-ink-400">Phase</span>
        <div className={`${cells} text-xs text-ink-400`}>
          {ERROR_LABELS.map((l) => (
            <span key={l} className="flex items-center gap-1">
              <LabelIcon label={l} size={12} />
              {LABEL_META[l].name}
            </span>
          ))}
        </div>
        {PHASES.map((p) => (
          <div key={p} className="col-span-2 grid grid-cols-subgrid border-t border-ink-800 py-2">
            <span className="text-ink-300">
              <span className="capitalize">{p}</span>
              {hasAcc && (
                <span
                  className="block font-mono text-xs text-ink-400 tabular"
                  title={`Accuracy in the ${p}, over ${accuracy[p].games} games`}
                >
                  {accuracy[p].accuracy == null ? '—' : `${fmt(accuracy[p].accuracy)} acc.`}
                </span>
              )}
            </span>
            <div className={cells}>
              {ERROR_LABELS.map((l) => {
                const v = profile[p][l];
                return (
                  <span key={l} className="flex items-center gap-1.5" title={`${LABEL_META[l].name} per game in the ${p}: ${v.toFixed(2)}`}>
                    <span className="sm:hidden">
                      <LabelIcon label={l} size={10} />
                    </span>
                    <span className="h-2 flex-1 overflow-hidden rounded-r bg-ink-800">
                      <span className="block h-full rounded-r" style={{ width: `${(v / max) * 100}%`, background: LABEL_META[l].color }} />
                    </span>
                    <span className="w-8 text-right font-mono text-xs tabular">{v.toFixed(2)}</span>
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Openings({ rows }: { rows: ReturnType<typeof openingTable> }) {
  const [all, setAll] = useState(false);
  const items = useTrain((s) => s.items);
  const start = useTrain((s) => s.start);
  const setView = useAccount((s) => s.setView);
  const player = useTrainPlayer();
  const openings = useLearn((s) => s.openings);
  const open = useLearn((s) => s.open);
  const load = useLearn((s) => s.load);
  useEffect(() => void load(), [load]);
  const drills = useMemo(() => drillsByOpening(items.filter((i) => i.username === player), Date.now()), [items, player]);
  const shown = all ? rows : rows.slice(0, 8);
  return (
    <section className={CARD} aria-labelledby="open-title">
      <h2 id="open-title" className="font-medium">
        Openings
      </h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-ink-400">
            <tr>
              <th className="py-1 font-normal">Opening</th>
              <th className="py-1 pl-2 font-normal">As</th>
              <th className="py-1 pl-2 sm:pl-3 text-right font-normal">
                <span className="sm:hidden">#</span>
                <span className="hidden sm:inline">Games</span>
              </th>
              <th className="hidden py-1 pl-2 sm:pl-3 text-right font-normal sm:table-cell">W–D–L</th>
              <th className="max-[359px]:hidden py-1 pl-2 sm:pl-3 text-right font-normal">Score</th>
              <th className="py-1 pl-2 sm:pl-3 text-right font-normal">
                <span className="sm:hidden">Acc.</span>
                <span className="hidden sm:inline">Accuracy</span>
              </th>
              <th className="py-1 pl-2 sm:pl-3 text-right font-normal">Train</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const ids = drills.get(openingKey(r.color, r.family));
              const book = findOpening(openings, r.family);
              return (
                <tr key={`${r.color}${r.family}`} className="border-t border-ink-800">
                  <td className="max-w-[6.5rem] truncate py-1.5 pr-2 sm:max-w-[14rem]" title={r.family}>
                    {r.family}
                  </td>
                  <td className="py-1.5 pl-2 text-ink-300">
                    <span className="sm:hidden">{r.color === 'w' ? 'W' : 'B'}</span>
                    <span className="hidden sm:inline">{r.color === 'w' ? 'White' : 'Black'}</span>
                  </td>
                  <td className="py-1.5 pl-2 sm:pl-3 text-right font-mono tabular">{r.games}</td>
                  <td className="hidden py-1.5 pl-2 sm:pl-3 text-right font-mono text-ink-300 tabular sm:table-cell">
                    {r.wins}–{r.draws}–{r.losses}
                  </td>
                  <td className="max-[359px]:hidden py-1.5 pl-2 sm:pl-3 text-right font-mono tabular">{Math.round(((r.wins + r.draws / 2) / r.games) * 100)}%</td>
                  <td className="py-1.5 pl-2 sm:pl-3 text-right font-mono tabular">{fmt(r.accuracy)}</td>
                  <td className="py-0.5 pl-2 sm:pl-3">
                    {(book || ids) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (book) open(r.family, r.color);
                        else start('opening', { ids });
                        setView('train');
                      }}
                      aria-label={`Train the ${r.family} as ${r.color === 'w' ? 'White' : 'Black'}`}
                      title={book ? 'Learn its lines' : 'Replay it to where you went wrong'}
                      className="ml-auto flex items-center justify-center rounded-md px-1.5 py-1 text-ember hover:bg-ink-800 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                    >
                      <Icon name="target" className="h-4 w-4" />
                    </button>
                  )}
                </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 8 && (
        <button type="button" onClick={() => setAll((a) => !a)} className="mt-2 text-xs text-ink-400 hover:text-ink-100">
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
      <p className="mt-2 text-xs text-ink-400">
        Train teaches an opening’s main lines, then has you play them from memory.
      </p>
    </section>
  );
}

function Problem({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
      <p className="min-w-0">{children}</p>
      {retry && (
        <button type="button" onClick={retry} className="rounded-md border border-rose-500/40 px-3 py-1 hover:bg-rose-500/10 pointer-coarse:min-h-11">
          Try again
        </button>
      )}
    </div>
  );
}

/** Sync problems only; progress shows on the games list below. */
function SyncStatus({ chesscom }: { chesscom: string }) {
  const listError = useRecent((s) => (s.listedFor === chesscom && s.status === 'error' ? s.error : null));
  const error = useAccount((s) => s.error);
  const statsFailed = useAccount((s) => s.statsStatus === 'error');
  const loadStats = useAccount((s) => s.loadStats);
  return (
    <>
      {error && <Problem retry={statsFailed ? () => void loadStats() : undefined}>{error}</Problem>}
      {listError && <Problem retry={startSync}>{listError}</Problem>}
    </>
  );
}

/** Latest rating per time control, and its change over 30 days. */
function Ratings({ chesscom }: { chesscom: string }) {
  const stats = useAccount((s) => s.stats);
  // The games themselves don't change as the queue works through them.
  const listed = useRecent(useShallow((s) => (s.listedFor === chesscom ? s.entries.map((e) => e.info) : [])));
  // Ratings from the listed games too, so they show before any stats are saved.
  const rated = useMemo(
    () =>
      ratingChanges(
        [
          ...stats,
          ...listed.map((g) => ({
            timeClass: g.timeClass,
            rating: (g.userColor === 'w' ? g.white : g.black).rating || null,
            playedAt: new Date(g.endTime * 1000).toISOString(),
          })),
        ],
        Date.now(),
      ),
    [stats, listed],
  );
  return (
    <p className="mt-0.5 min-h-10 text-sm text-ink-400 sm:min-h-5">
      Chess.com
      {rated.map((r) => (
        // The separator stays outside, so the line can break after it.
        <Fragment key={r.timeClass}>
          {' · '}
          <span className="whitespace-nowrap">
            <span className="inline-block capitalize">{r.timeClass}</span> <span className="font-mono text-ink-200 tabular">{r.rating}</span>
            {r.change !== 0 && (
              <span
                className={`ml-1 font-mono text-xs tabular ${r.change > 0 ? 'text-emerald-300' : 'text-rose-300'}`}
                title={`${r.change > 0 ? 'Up' : 'Down'} ${Math.abs(r.change)} since ${date(r.since)}`}
              >
                <span aria-hidden>{r.change > 0 ? '↑' : '↓'}</span>
                <span className="sr-only">{r.change > 0 ? 'up ' : 'down '}</span>
                {Math.abs(r.change)}
              </span>
            )}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

// ---------------------------------------------------------------------------

/** Home for a signed-in player: link step, then their games and stats. */
export function Dashboard() {
  const chesscom = useAccount((s) => s.chesscom);
  const setView = useAccount((s) => s.setView);
  const profileLoaded = useAccount((s) => s.profileLoaded);
  const stats = useAccount((s) => s.stats);
  const statsStatus = useAccount((s) => s.statsStatus);
  const listedFor = useRecent((s) => s.listedFor);
  // Not the entries themselves: they change with every position the queue analyzes.
  const empty = useRecent((s) => s.entries.length === 0);
  const filter = useGameFilter((s) => s.filter);

  // The dashboard always lists the player's own games (Analyze may have listed someone else's).
  useEffect(() => {
    if (chesscom) startSync();
  }, [chesscom]);

  const timeClasses = useMemo(() => [...new Set(stats.map((s) => s.timeClass))], [stats]);
  const listStatus = useRecent((s) => s.status);
  const flagged = useFlags((s) => s.ids);
  const shown = useMemo(() => filterStats(stats, filter, Date.now(), flagged), [stats, filter, flagged]);
  const head = useMemo(() => headline(shown), [shown]);
  const trend = useMemo(() => accuracyTrend(shown), [shown]);
  const profile = useMemo(() => errorProfile(shown), [shown]);
  const openings = useMemo(() => openingTable(shown), [shown]);
  const phaseAcc = useMemo(() => phaseAccuracy(shown), [shown]);
  const time = useMemo(() => timeManagement(shown), [shown]);
  const byResult = useMemo(() => accuracyByResult(shown), [shown]);
  const byOpponent = useMemo(() => accuracyByOpponent(shown), [shown]);
  const ratingLines = useMemo(() => ratingSeries(shown), [shown]);
  const trainItems = useTrain((s) => s.items);
  const habits = useMemo(() => {
    const ids = new Set(shown.map((s) => s.gameId));
    const own = trainItems.filter((i) => i.username === chesscom?.toLowerCase() && ids.has(i.meta.gameId));
    // The most repeated kind of mistake first: it's the one to act on.
    const repeated = repeatedMistakes(own).slice(0, 1).map((h) => ({ id: `mistake-${h.cause}`, text: habitSentence(h) }));
    return [...repeated, ...patterns(shown)];
  }, [shown, trainItems, chesscom]);
  const games = listedFor === chesscom ? <RecentList title="Your recent games" own note={false} timeClasses={timeClasses} /> : null;

  // Without a list to carry the filters, the stats still get them.
  const noList = listStatus === 'error' || (listStatus === 'ready' && empty);

  if (!profileLoaded) return <Loading label="Loading your account…" className="mt-16" />;
  if (!chesscom) {
    return (
      <div className="enter mx-auto w-full max-w-4xl px-4 py-8 sm:py-14">
        <LinkForm />
        <p className="mt-4 text-sm text-ink-400">
          Not now?{' '}
          <button type="button" onClick={() => setView('analyze')} className="text-ink-200 hover:underline">
            Analyze any game
          </button>{' '}
          without linking.
        </p>
      </div>
    );
  }

  return (
    <div className="enter mx-auto w-full max-w-4xl px-4 py-6 sm:py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{chesscom}</h1>
        <Ratings chesscom={chesscom} />
      </div>

      <div className="mt-5 space-y-4">
        <SyncStatus chesscom={chesscom} />
        <FindGame player={chesscom} />
        <FeedLink />
        <div className="grid gap-4 sm:grid-cols-2">
          <TrainCard />
          <LadderCard />
        </div>
        {/* The filters sit on the list, and the stats they also cover come after it. */}
        {games}
        {stats.length > 0 && noList && <GameFilters timeClasses={timeClasses} />}
        {statsStatus === 'loading' && stats.length === 0 ? (
          <Loading label="Loading your stats…" />
        ) : shown.length === 0 ? (
          <>
            {stats.length ? (
              <p className="text-sm text-ink-400">
                No stats match these filters. <ClearFilters />
              </p>
            ) : noList || statsStatus === 'error' ? null : (
              <div className={CARD}>
                <p className="font-medium">Your stats are on their way</p>
                <p className="mt-1 text-sm text-ink-400">
                  Each game above gets a quick analysis in your browser. As they finish, your accuracy, mistakes and openings appear here.
                  Keep this tab open.
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Tile label="Games" value={String(head.games)} />
              <Tile label="Accuracy" value={fmt(head.accuracy)} sub={`opponents ${fmt(head.opponentAccuracy)}`} />
              <Tile label="Score" value={head.score == null ? '—' : `${Math.round(head.score * 100)}%`} />
              <Tile
                label="Blunders / game"
                value={fmt(head.perGame.blunder, 2)}
                sub={`misses ${fmt(head.perGame.miss, 2)} · mistakes ${fmt(head.perGame.mistake, 2)}`}
              />
            </div>
            <Patterns items={habits} />
            {trend.length > 0 && <AccuracyChart points={trend} />}
            {ratingLines.length > 0 && <RatingChart series={ratingLines} single={filter.timeClass !== 'all'} />}
            <div className="grid gap-4 md:grid-cols-2">
              <Splits byResult={byResult} byOpponent={byOpponent} />
              <TimeManagement tm={time} />
            </div>
            <ErrorProfile profile={profile} accuracy={phaseAcc} />
            <Openings rows={openings} />
          </>
        )}
        <p className="text-xs text-ink-400">
          Accuracy and stats come from a quick pass (depth {QUICK_SETTINGS.depth}) of each game, run in your browser while ReVue is open,
          and are saved to your account. Each visit adds your latest games. Open a game for the full review.
        </p>
      </div>
    </div>
  );
}
