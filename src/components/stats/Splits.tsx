import { RATING_BAND, type Band, type SplitRow } from '../../lib/stats';
import type { Outcome } from '../../lib/chesscom';
import { CARD, SERIES, fmt } from './shared';

const RESULT: Record<Outcome, string> = { win: 'Wins', draw: 'Draws', loss: 'Losses' };
const BAND: Record<Band, string> = { higher: 'Higher', similar: 'Similar', lower: 'Lower' };

function Rows<K extends string>({ rows, name, score }: { rows: SplitRow<K>[]; name: (k: K) => string; score?: boolean }) {
  return (
    <div className="mt-1.5 space-y-1.5 text-sm">
      {rows.map((r) => (
        <div
          key={r.key}
          className="grid grid-cols-[6rem_1fr_2.5rem] items-center gap-2"
          title={`${name(r.key)}: ${r.games} games, accuracy ${fmt(r.accuracy)}${score && r.score != null ? `, score ${Math.round(r.score * 100)}%` : ''}`}
        >
          <span className="truncate text-ink-300">
            {name(r.key)} <span className="font-mono text-xs text-ink-400 tabular">{r.games}</span>
          </span>
          <span className="h-2 overflow-hidden rounded-r bg-ink-800">
            <span className="block h-full rounded-r" style={{ width: `${r.accuracy ?? 0}%`, background: SERIES }} />
          </span>
          <span className="text-right font-mono text-xs tabular">{fmt(r.accuracy)}</span>
        </div>
      ))}
    </div>
  );
}

/** Accuracy by result and by the opponent's rating relative to yours. */
export function Splits({ byResult, byOpponent }: { byResult: SplitRow<Outcome>[]; byOpponent: SplitRow<Band>[] }) {
  return (
    <section className={CARD} aria-labelledby="split-title">
      <h2 id="split-title" className="font-medium">
        Accuracy by result and opponent
      </h2>
      <p className="mt-0.5 text-xs text-ink-400">Bars are accuracy out of 100; small numbers are games.</p>
      <h3 className="mt-3 text-xs text-ink-400">Result</h3>
      <Rows rows={byResult} name={(k) => RESULT[k]} />
      <h3 className="mt-4 text-xs text-ink-400">Opponent rated vs you (±{RATING_BAND})</h3>
      <Rows rows={byOpponent} name={(k) => BAND[k]} score />
      <p className="mt-2 text-xs text-ink-400">
        Score:{' '}
        {byOpponent.map((r, i) => (
          <span key={r.key}>
            {i > 0 && ' · '}
            {BAND[r.key]} <span className="font-mono tabular">{r.score == null ? '—' : `${Math.round(r.score * 100)}%`}</span>
          </span>
        ))}
      </p>
    </section>
  );
}
