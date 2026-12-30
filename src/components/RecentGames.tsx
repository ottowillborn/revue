import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { QUICK_SETTINGS, useRecent, type RecentEntry } from '../store/recent';
import { isValidUsername } from '../lib/chesscom';
import { SPRING } from './motion';
import { useAccount } from '../store/account';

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

function Accuracy({ value, dim }: { value: number | null | undefined; dim?: boolean }) {
  return (
    <span className={`font-mono tabular ${dim ? 'text-ink-400' : 'text-ink-100'}`}>
      {value != null ? value.toFixed(1) : '—'}
    </span>
  );
}

function AccuracyCell({ entry }: { entry: RecentEntry }) {
  const me = entry.info.userColor;
  const them = me === 'w' ? 'b' : 'w';
  if (entry.status === 'done' && entry.accuracy) {
    return (
      <span className="flex items-baseline gap-1 text-sm sm:gap-1.5" title="Your accuracy · opponent’s accuracy (quick pass)">
        <Accuracy value={entry.accuracy[me]} />
        <span className="text-ink-600">·</span>
        <Accuracy value={entry.accuracy[them]} dim />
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

function Row({ entry, onOpen }: { entry: RecentEntry; onOpen: () => void }) {
  const { info } = entry;
  const opp = info.userColor === 'w' ? info.black : info.white;
  const mine = info.userColor === 'w' ? info.white : info.black;
  return (
    <li className="border-b border-ink-800 last:border-0">
      <button
        type="button"
        disabled={!entry.game}
        onClick={onOpen}
        className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 text-left hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-60"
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
            <span className="shrink-0 font-mono text-xs text-ink-400 tabular">({opp.rating})</span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-ink-400">
            <span className="capitalize">{info.timeClass}</span>
            {info.rated ? '' : ' · unrated'} · {formatDate(info.endTime)}
            <span className="hidden sm:inline"> · you {mine.rating}</span>
          </span>
        </span>
        <AccuracyCell entry={entry} />
      </button>
    </li>
  );
}

/** The listed player's games with their quick-pass accuracy; click one for the full review. */
export function RecentList({ title }: { title?: string }) {
  const status = useRecent((s) => s.status);
  const entries = useRecent((s) => s.entries);
  const listedFor = useRecent((s) => s.listedFor);
  const open = useRecent((s) => s.open);
  const analyzed = entries.filter((e) => e.status === 'done').length;
  const analyzable = entries.filter((e) => e.game).length;

  if (status === 'loading') return <p className="mt-4 text-sm text-ink-400">Loading games from Chess.com…</p>;
  if (status !== 'ready') return null;
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} className="mt-4">
      {entries.length === 0 ? (
        <p className="text-sm text-ink-400">No recent standard games for {listedFor}.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <h2 className="text-sm font-medium text-ink-300">{title ?? `Recent games · ${listedFor}`}</h2>
            <span className="text-xs text-ink-400 tabular">
              {analyzed < analyzable ? `quick analysis ${analyzed}/${analyzable}` : 'accuracy: you · opponent'}
            </span>
          </div>
          <ul className="scrollbar-thin mt-2 max-h-[28rem] overflow-y-auto rounded-xl border border-ink-700 bg-ink-900">
            {entries.map((e) => (
              <Row key={e.info.id} entry={e} onOpen={() => open(e.info.id)} />
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-400">
            Accuracy here is a quick pass (depth {QUICK_SETTINGS.depth}). Open a game for the full review.
          </p>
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
  const accountError = useAccount((s) => s.error);
  const [name, setName] = useState(saved);

  // Follow the list: signing in with a linked account lists that player's games.
  useEffect(() => {
    if (listedFor) setName(listedFor);
  }, [listedFor]);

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
          disabled={!valid || status === 'loading'}
          className="rounded-lg bg-ember px-4 py-2 font-medium text-ink-950 transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {status === 'loading' ? 'Searching…' : 'Find games'}
        </button>
      </form>

      <AnimatePresence>
        {status === 'error' && error && (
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

      {linked && listedFor !== linked && status !== 'loading' && (
        <button type="button" onClick={() => void search(linked)} className="mt-2 text-sm text-ink-300 hover:text-ink-100 hover:underline">
          Show my games ({linked})
        </button>
      )}
      {accountError && (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          Account: {accountError}
        </p>
      )}
      <RecentList title={linked && listedFor === linked ? 'Your recent games' : undefined} />
    </section>
  );
}
