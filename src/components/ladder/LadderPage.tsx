import { useEffect, useMemo, useState } from 'react';
import { Loading } from '../Eye';
import { Icon } from '../icons';
import { useLadder } from '../../store/ladder';
import { COMPLETION_POINTS, MAX_POINTS, MISTAKE_MS, RUNG_SIZE, SPEED_POINTS, rungs, type Rung } from '../../lib/ladder/score';
import { LABEL_META } from '../labels';
import { CARD, PRIMARY, SECONDARY } from '../train/shared';
import { LadderPlay } from './LadderPlay';

/** One bar per puzzle of a rung: solved, solution shown, or still to do. */
export function Pips({ rung, current }: { rung: Rung; current?: string }) {
  return (
    <span className="flex gap-1" aria-hidden>
      {rung.results.map((r, k) => {
        const id = rung.puzzles[k]!.id;
        return (
          <span
            key={id}
            className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${!r && id === current ? 'bg-ink-400' : 'bg-ink-700'}`}
            style={r ? { background: LABEL_META[r.solved ? 'best' : 'blunder'].color } : undefined}
          />
        );
      })}
    </span>
  );
}

function RungRow({ rung, current }: { rung: Rung; current: boolean }) {
  const [open, setOpen] = useState(false);
  const replay = useLadder((s) => s.replay);
  const locked = !current && rung.done === 0;
  const ratings = rung.puzzles.map((p) => p.rating);
  return (
    <li className={`px-4 py-3 ${locked ? 'opacity-50' : ''}`} aria-current={current ? 'step' : undefined}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-ink-100">
          Rung <span className="font-mono tabular">{rung.number}</span>
          <span className="ml-2 text-xs text-ink-400">
            rated {Math.min(...ratings)}–{Math.max(...ratings)}
          </span>
        </span>
        <span className="text-xs text-ink-400">
          {locked ? (
            'Locked'
          ) : (
            <>
              <span className="font-mono text-ink-100 tabular">{rung.points.toLocaleString()}</span> /{' '}
              <span className="font-mono tabular">{(rung.puzzles.length * MAX_POINTS).toLocaleString()}</span> pts
            </>
          )}
        </span>
      </div>
      <div className="mt-2">
        <Pips rung={rung} />
      </div>
      {rung.done > 0 && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="mt-1.5 flex items-center gap-1 rounded-md py-1 text-xs text-ink-400 hover:text-ink-100 pointer-coarse:min-h-11"
        >
          <Icon name="refresh" className="h-3.5 w-3.5" />
          {open ? 'Hide puzzles' : 'Replay puzzles'}
        </button>
      )}
      {open && (
        <div className="enter mt-1 grid grid-cols-5 gap-1.5 sm:grid-cols-10" role="group" aria-label={`Replay rung ${rung.number}`}>
          {rung.puzzles.map((p, k) => {
            const r = rung.results[k];
            return (
              <button
                key={p.id}
                type="button"
                disabled={!r}
                onClick={() => replay(p)}
                aria-label={r ? `Replay puzzle ${k + 1}, ${r.solved ? `solved for ${r.points} points` : 'not solved'}` : `Puzzle ${k + 1}, not played yet`}
                title={r ? (r.solved ? `${r.points} points` : 'Not solved') : 'Not played yet'}
                className="h-9 rounded-md border border-ink-700 font-mono text-sm tabular hover:bg-ink-800 disabled:opacity-40 disabled:hover:bg-transparent pointer-coarse:h-11"
                style={r ? { color: LABEL_META[r.solved ? 'best' : 'blunder'].color } : undefined}
              >
                {k + 1}
              </button>
            );
          })}
        </div>
      )}
      <span className="sr-only">
        {rung.done} of {rung.puzzles.length} done
      </span>
    </li>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-400">{label}</dt>
      <dd className="font-mono text-xl text-ink-100 tabular">{value}</dd>
    </div>
  );
}

export function LadderPage() {
  const load = useLadder((s) => s.load);
  const status = useLadder((s) => s.status);
  const error = useLadder((s) => s.error);
  const puzzles = useLadder((s) => s.puzzles);
  const results = useLadder((s) => s.results);
  const pending = useLadder((s) => s.pending.length);
  const flush = useLadder((s) => s.flush);
  const playing = useLadder((s) => s.playing);
  const play = useLadder((s) => s.play);
  const round = useLadder((s) => s.round);
  const stop = useLadder((s) => s.stop);
  const all = useMemo(() => rungs(puzzles, results), [puzzles, results]);

  useEffect(() => void load(), [load]);
  // Leaving the page closes the puzzle; its clock is kept.
  useEffect(() => stop, [stop]);

  // The wrapper outlives each puzzle, so only entering the ladder fades, not every "Next".
  if (playing)
    return (
      <div key="play" className="enter-fade">
        <LadderPlay key={`${playing.id}:${round}`} puzzle={playing} rungs={all} />
      </div>
    );

  const current = all.find((r) => r.done < r.puzzles.length);
  const total = all.reduce((n, r) => n + r.points, 0);
  const solved = [...results.values()].filter((r) => r.solved).length;

  return (
    <div key="overview" className="enter mx-auto w-full max-w-4xl px-4 py-6 sm:py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Puzzle ladder</h1>
      <p className="mt-0.5 max-w-2xl text-sm text-ink-400">
        {RUNG_SIZE} puzzles a rung, each rung harder than the last. Solving one earns {COMPLETION_POINTS} points, plus up to{' '}
        {SPEED_POINTS} for speed. A wrong move adds {MISTAKE_MS / 1000} seconds; seeing the solution earns nothing. Finished puzzles can be replayed; the first score stays.
      </p>

      {status === 'error' ? (
        <div className={`${CARD} mt-5 max-w-xl`} role="alert">
          <h2 className="text-base font-medium">Couldn’t load your ladder</h2>
          <p className="mt-1 text-sm text-ink-400">{/fetch|network|load failed/i.test(error ?? '') ? 'Your account couldn’t be reached. Check your connection.' : error}</p>
          <button type="button" onClick={() => void load()} className={`${SECONDARY} mt-3`}>
            Try again
          </button>
        </div>
      ) : status !== 'ready' ? (
        <Loading label="Loading your progress…" className="mt-5" />
      ) : (
        <>
          <section className={`${CARD} mt-5 flex flex-wrap items-center justify-between gap-4`} aria-label="Your progress">
            <dl className="flex gap-6">
              <Figure label="Points" value={total.toLocaleString()} />
              <Figure label="Rung" value={`${current?.number ?? all.length} / ${all.length}`} />
              <Figure label="Solved" value={`${solved} / ${puzzles.length}`} />
            </dl>
            {current ? (
              <button type="button" onClick={play} className={PRIMARY}>
                {results.size ? 'Continue' : 'Start climbing'}
              </button>
            ) : (
              <p className="text-sm text-ink-100">You’ve reached the top.</p>
            )}
          </section>
          {pending > 0 && error && <Unsaved count={pending} onRetry={() => void flush()} />}
          <ol className="mt-5 divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-700 bg-ink-900" aria-label="Rungs">
            {all.map((r) => (
              <RungRow key={r.number} rung={r} current={r === current} />
            ))}
          </ol>
          <p className="mt-2 text-xs text-ink-400">Puzzles from the Lichess puzzle database (CC0).</p>
        </>
      )}
    </div>
  );
}

export function Unsaved({ count, onRetry }: { count: number; onRetry: () => void }) {
  return (
    <p className="mt-3 text-xs text-ink-300" role="status">
      {count === 1 ? '1 result isn’t' : `${count} results aren’t`} in your account yet. Kept in this browser until{' '}
      {count === 1 ? 'it is' : 'they are'}.{' '}
      <button type="button" onClick={onRetry} className="underline hover:text-ink-100">
        Retry
      </button>
    </p>
  );
}
