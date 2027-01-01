import { useEffect, useMemo, useState, type FormEvent } from 'react';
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
  type TrendPoint,
} from '../lib/stats';
import { LABEL_META, LabelIcon } from './labels';
import { RecentList } from './RecentGames';
import { CARD, SERIES, date, fmt, useWidth } from './stats/shared';
import { RatingChart } from './stats/RatingChart';
import { TimeManagement } from './stats/TimeManagement';
import { Splits } from './stats/Splits';
import { habitSentence, habits as repeatedMistakes } from '../lib/train/habits';
import { Patterns } from './stats/Patterns';
import { useGameFilter } from '../store/gameFilter';
import { useFlags } from '../store/flags';
import { filterStats } from '../lib/gameFilter';
import { GameFilters } from './GameFilters';
import { useTrain, useTrainPlayer } from '../store/train';
import { drillsByOpening, openingKey } from '../lib/train/openings';
import { findOpening } from '../lib/learn/lines';
import { useLearn } from '../store/learn';
import { Loading } from './Eye';
import { Icon } from './icons';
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

const H = 220;
const PAD = { l: 32, r: 12, t: 12, b: 24 };

function AccuracyChart({ points }: { points: TrendPoint[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const min = Math.max(0, Math.floor((Math.min(...points.map((p) => p.accuracy)) - 5) / 10) * 10);
  const iw = Math.max(0, width - PAD.l - PAD.r);
  const ih = H - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => PAD.t + ih - ((v - min) / (100 - min)) * ih;
  const ticks = Array.from({ length: Math.floor((100 - min) / 10) + 1 }, (_, i) => min + i * 10);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.rolling).toFixed(1)}`).join('');
  const h = hover != null ? points[hover] : null;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = points.length === 1 ? 0 : Math.round(((px - PAD.l) / iw) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  }

  return (
    <section className={CARD} aria-labelledby="acc-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="acc-title" className="font-medium">
          Accuracy
        </h2>
        <div className="flex items-center gap-3 whitespace-nowrap text-xs text-ink-400">
          <span className="flex items-center gap-1.5">
            <svg width="10" height="10" aria-hidden="true">
              <circle cx="5" cy="5" r="4" fill="var(--color-ink-400)" />
            </svg>
            each game
          </span>
          <span className="flex items-center gap-1.5">
            <svg width="16" height="10" aria-hidden="true">
              <path d="M1 5h14" stroke={SERIES} strokeWidth="2" strokeLinecap="round" />
            </svg>
            10-game average
          </span>
          <button type="button" onClick={() => setTable((t) => !t)} className="underline-offset-2 hover:text-ink-100 hover:underline">
            {table ? 'Chart' : 'Table'}
          </button>
        </div>
      </div>
      {table ? (
        <div className="scrollbar-thin mt-3 max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-400">
              <tr>
                <th className="py-1 font-normal">Date</th>
                <th className="py-1 font-normal">Opponent</th>
                <th className="py-1 text-right font-normal">Accuracy</th>
                <th className="py-1 text-right font-normal">10-game avg</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p) => (
                <tr key={p.stat.gameId} className="border-t border-ink-800">
                  <td className="py-1 text-ink-300">{date(p.stat.playedAt)}</td>
                  <td className="truncate py-1">{p.stat.opponent}</td>
                  <td className="py-1 text-right font-mono tabular">{fmt(p.accuracy)}</td>
                  <td className="py-1 text-right font-mono text-ink-300 tabular">{fmt(p.rolling)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative mt-3">
          {width > 0 && (
            <svg
              width={width}
              height={H}
              role="img"
              aria-label={`Accuracy over ${points.length} games; latest 10-game average ${fmt(points.at(-1)?.rolling)}`}
              onPointerMove={onMove}
              onPointerLeave={() => setHover(null)}
              className="touch-pan-y"
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--color-ink-800)" strokeWidth="1" />
                  <text x={PAD.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-ink-400 font-mono text-[10px]">
                    {t}
                  </text>
                </g>
              ))}
              <text x={PAD.l} y={H - 6} className="fill-ink-400 text-[10px]">
                {date(points[0]!.stat.playedAt)}
              </text>
              <text x={width - PAD.r} y={H - 6} textAnchor="end" className="fill-ink-400 text-[10px]">
                {date(points.at(-1)!.stat.playedAt)}
              </text>
              {h && <line x1={x(hover!)} x2={x(hover!)} y1={PAD.t} y2={PAD.t + ih} stroke="var(--color-ink-600)" strokeWidth="1" />}
              {points.map((p, i) => (
                <circle
                  key={p.stat.gameId}
                  cx={x(i)}
                  cy={y(p.accuracy)}
                  r={hover === i ? 5 : 4}
                  fill="var(--color-ink-400)"
                  stroke="var(--color-ink-900)"
                  strokeWidth="2"
                  opacity={hover === null || hover === i ? 1 : 0.6}
                />
              ))}
              <path d={line} fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {h && <circle cx={x(hover!)} cy={y(h.rolling)} r="4" fill={SERIES} stroke="var(--color-ink-900)" strokeWidth="2" />}
            </svg>
          )}
          {h && (
            <div
              className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg border border-ink-700 bg-ink-950/95 px-3 py-2 text-xs shadow-xl"
              style={{ left: Math.min(Math.max(0, x(hover!) - 88), Math.max(0, width - 176)) }}
            >
              <p className="text-ink-400">
                {date(h.stat.playedAt)} · <span className="capitalize">{h.stat.timeClass}</span>
              </p>
              <p className="truncate text-ink-100">
                vs {h.stat.opponent} · {h.stat.outcome === 'win' ? 'won' : h.stat.outcome === 'loss' ? 'lost' : 'draw'}
              </p>
              <p className="mt-1 flex justify-between">
                <span className="text-ink-400">Accuracy</span>
                <span className="font-mono tabular">{fmt(h.accuracy)}</span>
              </p>
              <p className="flex justify-between">
                <span className="text-ink-400">10-game avg</span>
                <span className="font-mono tabular">{fmt(h.rolling)}</span>
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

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

/** Sync problems only; progress shows on the games list below. */
function SyncStatus({ chesscom }: { chesscom: string }) {
  const listedFor = useRecent((s) => s.listedFor);
  const status = useRecent((s) => s.status);
  const recentError = useRecent((s) => s.error);
  const error = useAccount((s) => s.error);
  if (error) return <p className="text-xs text-rose-300">{error}</p>;
  if (listedFor === chesscom && status === 'error') return <p className="text-xs text-rose-300">{recentError}</p>;
  return null;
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
  const entries = useRecent((s) => s.entries);
  const filter = useGameFilter((s) => s.filter);

  // The dashboard always lists the player's own games (Analyze may have listed someone else's).
  useEffect(() => {
    if (chesscom) startSync();
  }, [chesscom]);

  const timeClasses = [...new Set(stats.map((s) => s.timeClass))];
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
  // Ratings from the listed games too, so they show before any stats are saved.
  const rated = useMemo(() => {
    const listed =
      listedFor === chesscom
        ? entries.map((e) => ({
            timeClass: e.info.timeClass,
            rating: (e.info.userColor === 'w' ? e.info.white : e.info.black).rating || null,
            playedAt: new Date(e.info.endTime * 1000).toISOString(),
          }))
        : [];
    return ratingChanges([...stats, ...listed], Date.now());
  }, [stats, entries, listedFor, chesscom]);
  const games = listedFor === chesscom ? <RecentList title="Your recent games" own note={false} timeClasses={timeClasses} /> : null;

  // Without a list to carry the filters, the stats still get them.
  const noList = listStatus === 'error' || (listStatus === 'ready' && entries.length === 0);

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
        <p className="mt-0.5 min-h-10 text-sm text-ink-400 sm:min-h-5">
          Chess.com
          {rated.map((r) => (
            <span key={r.timeClass} className="whitespace-nowrap">
              {' · '}
              <span className="capitalize">{r.timeClass}</span> <span className="font-mono text-ink-200 tabular">{r.rating}</span>
              {r.change !== 0 && (
                <span
                  className={`ml-1 font-mono text-xs tabular ${r.change > 0 ? 'text-emerald-300' : 'text-rose-300'}`}
                  title={`${r.change > 0 ? 'Up' : 'Down'} ${Math.abs(r.change)} since ${new Date(r.since).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
                >
                  <span aria-hidden>{r.change > 0 ? '↑' : '↓'}</span>
                  <span className="sr-only">{r.change > 0 ? 'up ' : 'down '}</span>
                  {Math.abs(r.change)}
                </span>
              )}
            </span>
          ))}
        </p>
      </div>

      <div className="mt-5 space-y-4">
        <SyncStatus chesscom={chesscom} />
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
              <p className="text-sm text-ink-400">No stats match these filters.</p>
            ) : (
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
