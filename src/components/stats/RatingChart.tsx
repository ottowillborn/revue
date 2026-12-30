import { useMemo, useState } from 'react';
import type { RatingPoint, ratingSeries } from '../../lib/stats';
import { CARD, SERIES, SERIES_COLORS, date, useWidth } from './shared';

const H = 200;
const PAD = { l: 40, r: 12, t: 12, b: 24 };
/** One colour per series; past this many the rest are left out (pick one with the time-control filter). */
const MAX_SERIES = SERIES_COLORS.length;

/** A round tick step giving at most 5 gridlines over `span`. */
function tickStep(span: number): number {
  for (const s of [10, 25, 50, 100, 200, 250, 500, 1000]) if (span / s <= 4) return s;
  return 2000;
}

type Series = ReturnType<typeof ratingSeries>[number] & { color: string };

/** Rating after each game, one line per time control. `single` when one time control is filtered. */
export function RatingChart({ series: all, single }: { series: ReturnType<typeof ratingSeries>; single: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ s: number; i: number } | null>(null);
  const [table, setTable] = useState(false);

  const series: Series[] = useMemo(
    () => all.slice(0, single ? 1 : MAX_SERIES).map((s, i) => ({ ...s, color: single ? SERIES : SERIES_COLORS[i]! })),
    [all, single],
  );
  const hidden = all.length - series.length;
  const pts = series.flatMap((s) => s.points);
  const ratings = pts.map((p) => p.rating);
  const times = pts.map((p) => Date.parse(p.stat.playedAt));
  const step = tickStep(Math.max(...ratings) - Math.min(...ratings));
  const lo = Math.floor((Math.min(...ratings) - step / 4) / step) * step;
  const hi = Math.ceil((Math.max(...ratings) + step / 4) / step) * step;
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const iw = Math.max(0, width - PAD.l - PAD.r);
  const ih = H - PAD.t - PAD.b;
  const x = (p: RatingPoint) => PAD.l + (t1 === t0 ? iw / 2 : ((Date.parse(p.stat.playedAt) - t0) / (t1 - t0)) * iw);
  const y = (v: number) => PAD.t + ih - ((v - lo) / (hi - lo)) * ih;
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const h = hover ? { s: series[hover.s]!, p: series[hover.s]!.points[hover.i]! } : null;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    // Nearest point, mostly by date; height breaks ties between series.
    let best = { s: 0, i: 0, d: Infinity };
    series.forEach((s, si) =>
      s.points.forEach((p, i) => {
        const d = Math.abs(x(p) - px) + Math.abs(y(p.rating) - py) / 8;
        if (d < best.d) best = { s: si, i, d };
      }),
    );
    setHover(best.d < Infinity ? { s: best.s, i: best.i } : null);
  }

  const latest = series.map((s) => `${s.timeClass} ${s.points.at(-1)!.rating}`).join(', ');
  const rows = useMemo(
    () =>
      series
        .flatMap((s) => s.points.map((p) => ({ ...p, timeClass: s.timeClass })))
        .sort((a, b) => b.stat.playedAt.localeCompare(a.stat.playedAt)),
    [series],
  );

  return (
    <section className={CARD} aria-labelledby="rating-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="rating-title" className="font-medium">
          Rating
        </h2>
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-400">
          {series.map((s) => (
            <span key={s.timeClass} className="flex items-center gap-1.5 whitespace-nowrap capitalize">
              <svg width="16" height="10" aria-hidden="true">
                <path d="M1 5h14" stroke={s.color} strokeWidth="2" strokeLinecap="round" />
              </svg>
              {s.timeClass}
            </span>
          ))}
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
                <th className="py-1 font-normal">Time control</th>
                <th className="py-1 font-normal">Opponent</th>
                <th className="py-1 text-right font-normal">Rating</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.stat.gameId} className="border-t border-ink-800">
                  <td className="py-1 text-ink-300">{date(p.stat.playedAt)}</td>
                  <td className="py-1 capitalize text-ink-300">{p.timeClass}</td>
                  <td className="max-w-[6rem] truncate py-1">{p.stat.opponent}</td>
                  <td className="py-1 text-right font-mono tabular">{p.rating}</td>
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
              aria-label={`Rating over time; latest ${latest}`}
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
                {date(new Date(t0).toISOString())}
              </text>
              <text x={width - PAD.r} y={H - 6} textAnchor="end" className="fill-ink-400 text-[10px]">
                {date(new Date(t1).toISOString())}
              </text>
              {h && <line x1={x(h.p)} x2={x(h.p)} y1={PAD.t} y2={PAD.t + ih} stroke="var(--color-ink-600)" strokeWidth="1" />}
              {series.map((s, si) => (
                <g key={s.timeClass} opacity={hover === null || hover.s === si ? 1 : 0.45}>
                  {s.points.length > 1 ? (
                    <path
                      d={s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)},${y(p.rating).toFixed(1)}`).join('')}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  ) : (
                    <circle cx={x(s.points[0]!)} cy={y(s.points[0]!.rating)} r="3" fill={s.color} />
                  )}
                </g>
              ))}
              {h && <circle cx={x(h.p)} cy={y(h.p.rating)} r="4" fill={h.s.color} stroke="var(--color-ink-900)" strokeWidth="2" />}
            </svg>
          )}
          {h && (
            <div
              className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg border border-ink-700 bg-ink-950/95 px-3 py-2 text-xs shadow-xl"
              style={{ left: Math.min(Math.max(0, x(h.p) - 88), Math.max(0, width - 176)) }}
            >
              <p className="text-ink-400">
                {date(h.p.stat.playedAt)} · <span className="capitalize">{h.s.timeClass}</span>
              </p>
              <p className="truncate text-ink-100">
                vs {h.p.stat.opponent} · {h.p.stat.outcome === 'win' ? 'won' : h.p.stat.outcome === 'loss' ? 'lost' : 'draw'}
              </p>
              <p className="mt-1 flex justify-between">
                <span className="text-ink-400">Rating</span>
                <span className="font-mono tabular">{h.p.rating}</span>
              </p>
            </div>
          )}
        </div>
      )}
      {hidden > 0 && (
        <p className="mt-2 text-xs text-ink-400">
          Showing your {series.length} most-played time controls; pick one above to see the others.
        </p>
      )}
    </section>
  );
}
