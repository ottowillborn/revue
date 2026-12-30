import { PHASES, TROUBLE_SECONDS, type TimeManagement as TM } from '../../lib/stats';
import { CARD, SERIES, fmt } from './shared';

const secs = (x: number | null) => (x == null ? '—' : x < 10 ? `${x.toFixed(1)} s` : `${Math.round(x)} s`);

/** How often the player gets low on time, how they play then, and where the clock goes. */
export function TimeManagement({ tm }: { tm: TM }) {
  const maxSec = Math.max(0.0001, ...PHASES.map((p) => tm.secPerMove[p] ?? 0));
  const rows: { label: string; trouble: string; calm: string }[] = [
    { label: 'Accuracy', trouble: fmt(tm.trouble.accuracy), calm: fmt(tm.calm.accuracy) },
    { label: 'Errors / game', trouble: fmt(tm.trouble.errorsPerGame, 2), calm: fmt(tm.calm.errorsPerGame, 2) },
    { label: 'Errors / 10 moves', trouble: fmt(tm.trouble.errorsPer10, 2), calm: fmt(tm.calm.errorsPer10, 2) },
    { label: 'Moves', trouble: String(tm.trouble.moves), calm: String(tm.calm.moves) },
  ];
  return (
    <section className={CARD} aria-labelledby="time-title">
      <h2 id="time-title" className="font-medium">
        Time management
      </h2>
      {tm.games === 0 ? (
        <p className="mt-1 text-sm text-ink-400">No clock data in these games.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-300">
            Low on time in{' '}
            <span className="font-mono text-ink-100 tabular">{tm.troubleGames}</span> of{' '}
            <span className="font-mono text-ink-100 tabular">{tm.games}</span>{' '}
            games <span className="font-mono text-ink-400 tabular">({Math.round((tm.troubleGames / tm.games) * 100)}%)</span>
          </p>
          <p className="text-xs text-ink-400">Under 10% of your starting time, or under {TROUBLE_SECONDS} s in faster games.</p>
          <table className="mt-3 w-full text-sm">
            <thead className="text-xs text-ink-400">
              <tr>
                <th className="py-1 text-left font-normal">
                  <span className="sr-only">Measure</span>
                </th>
                <th className="py-1 text-right font-normal">Low on time</th>
                <th className="py-1 pl-3 text-right font-normal">Otherwise</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-t border-ink-800">
                  <td className="py-1.5 text-ink-300">{r.label}</td>
                  <td className="py-1.5 text-right font-mono tabular">{r.trouble}</td>
                  <td className="py-1.5 pl-3 text-right font-mono tabular">{r.calm}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="mt-4 text-xs text-ink-400">Time per move</h3>
          <div className="mt-1.5 space-y-1.5 text-sm">
            {PHASES.map((p) => {
              const v = tm.secPerMove[p];
              return (
                <div key={p} className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-2">
                  <span className="capitalize text-ink-300">{p}</span>
                  <span className="h-2 overflow-hidden rounded-r bg-ink-800">
                    <span className="block h-full rounded-r" style={{ width: `${((v ?? 0) / maxSec) * 100}%`, background: SERIES }} />
                  </span>
                  <span className="text-right font-mono text-xs tabular">{secs(v)}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
      {tm.noClock > 0 && tm.games > 0 && (
        <p className="mt-3 text-xs text-ink-400">
          {tm.noClock} {tm.noClock === 1 ? 'game' : 'games'} without clock data left out.
        </p>
      )}
    </section>
  );
}
