import { memo, useMemo, useState } from 'react';
import { byTimeClass, type ratingSeries } from '../../lib/stats';
import { Chips } from '../GameFilters';
import { CARD, SERIES, SERIES_COLORS, TABLE_TOGGLE, date, useChartPoint, useWidth, wonLostDrew } from './shared';

const H = 200;
const PAD = { l: 40, r: 12, t: 12, b: 24 };
const ih = H - PAD.t - PAD.b;
/** One colour per series; past this many the rest are left out of the chart of all (each has its tab). */
const MAX_SERIES = SERIES_COLORS.length;

/** A round tick step giving at most 5 gridlines over `span`. */
function tickStep(span: number): number {
  for (const s of [10, 25, 50, 100, 200, 250, 500, 1000]) if (span / s <= 4) return s;
  return 2000;
}

type Series = ReturnType<typeof ratingSeries>[number] & { color: string };

interface PlotData {
  y: (rating: number) => number;
  ticks: number[];
  /** First and last date. */
  from: string;
  to: string;
  lines: { x: number; y: number }[][];
}

/** Everything that stays put while pointing at the chart; `only`: the series pointed at. */
const Plot = memo(function Plot({ plot: { y, ticks, from, to, lines }, series, width, only }: { plot: PlotData; series: Series[]; width: number; only: number | null }) {
  return (
    <>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--color-ink-800)" strokeWidth="1" />
          <text x={PAD.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-ink-400 font-mono text-[10px]">
            {t}
          </text>
        </g>
      ))}
      {from === to ? (
        <text x={(PAD.l + width - PAD.r) / 2} y={H - 6} textAnchor="middle" className="fill-ink-400 text-[10px]">
          {from}
        </text>
      ) : (
        <>
          <text x={PAD.l} y={H - 6} className="fill-ink-400 text-[10px]">
            {from}
          </text>
          <text x={width - PAD.r} y={H - 6} textAnchor="end" className="fill-ink-400 text-[10px]">
            {to}
          </text>
        </>
      )}
      {series.map((s, si) => (
        <g key={s.timeClass} opacity={only === null || only === si ? 1 : 0.45}>
          {lines[si]!.length > 1 ? (
            <path
              d={lines[si]!.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')}
              fill="none"
              stroke={s.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : (
            <circle cx={lines[si]![0]!.x} cy={lines[si]![0]!.y} r="3" fill={s.color} />
          )}
        </g>
      ))}
    </>
  );
});

/** A time control's line in the chart, beside its name. */
function Swatch({ color }: { color: string }) {
  return (
    <svg width="12" height="10" aria-hidden="true" className="shrink-0">
      <path d="M1 5h10" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Rating after each game, one line per time control, with a tab for each. */
export function RatingChart({ series: given }: { series: ReturnType<typeof ratingSeries> }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [table, setTable] = useState(false);

  const [picked, setPicked] = useState('all');

  // A time control keeps its colour on its own tab.
  const all: Series[] = useMemo(() => given.map((s, i) => ({ ...s, color: SERIES_COLORS[i] ?? SERIES })), [given]);
  // The filters may have left no games of the one picked.
  const tab = all.some((s) => s.timeClass === picked) ? picked : 'all';
  const chosen = useMemo(() => (tab === 'all' ? all : all.filter((s) => s.timeClass === tab)), [all, tab]);
  const series = useMemo(() => chosen.slice(0, MAX_SERIES), [chosen]);
  const hidden = chosen.length - series.length;
  const tabs = useMemo(
    () => [
      ['all', 'All'] as const,
      ...[...all]
        .sort((a, b) => byTimeClass(a.timeClass, b.timeClass))
        .map(
          (s) =>
            [
              s.timeClass,
              <span className="flex items-center gap-1.5">
                {all.indexOf(s) < MAX_SERIES && <Swatch color={s.color} />}
                {s.timeClass}
              </span>,
            ] as const,
        ),
    ],
    [all],
  );
  /** Scales, and each point's place on the chart. */
  const plot = useMemo(() => {
    const pts = series.flatMap((s) => s.points);
    const ratings = pts.map((p) => p.rating);
    const times = pts.map((p) => Date.parse(p.stat.playedAt));
    const step = tickStep(Math.max(...ratings) - Math.min(...ratings));
    const lo = Math.floor((Math.min(...ratings) - step / 4) / step) * step;
    const hi = Math.ceil((Math.max(...ratings) + step / 4) / step) * step;
    const t0 = Math.min(...times);
    const t1 = Math.max(...times);
    const iw = Math.max(0, width - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + ih - ((v - lo) / (hi - lo)) * ih;
    const x = (at: number) => PAD.l + (t1 === t0 ? iw / 2 : ((at - t0) / (t1 - t0)) * iw);
    return {
      y,
      ticks: Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step),
      from: date(t0),
      to: date(t1),
      lines: series.map((s) => s.points.map((p) => ({ x: x(Date.parse(p.stat.playedAt)), y: y(p.rating) }))),
    };
  }, [series, width]);
  const { lines } = plot;

  const nearest = (px: number, py: number, only?: number) => {
    // Mostly by date; height breaks ties between series.
    let best = { s: 0, i: 0, d: Infinity };
    lines.forEach((line, s) => {
      if (only !== undefined && s !== only) return;
      line.forEach((p, i) => {
        const d = Math.abs(p.x - px) + Math.abs(p.y - py) / 8;
        if (d < best.d) best = { s, i, d };
      });
    });
    return best.d < Infinity ? { s: best.s, i: best.i } : null;
  };
  const { point, svg } = useChartPoint<{ s: number; i: number }>(nearest, (from, dx, dy) => {
    const p = from && lines[from.s]?.[from.i];
    if (!p) return { s: 0, i: lines[0]!.length - 1 };
    if (dy) {
      const s = from.s + dy;
      return lines[s] ? nearest(p.x, p.y, s) : from;
    }
    return { s: from.s, i: Math.max(0, Math.min(lines[from.s]!.length - 1, from.i + dx)) };
  });
  // The filters may have left fewer games.
  const hover = point && lines[point.s]?.[point.i] ? point : null;
  const at = hover && lines[hover.s]![hover.i]!;
  const h = hover ? { s: series[hover.s]!, p: series[hover.s]!.points[hover.i]! } : null;

  const shown = h ?? { s: series[0]!, p: series[0]!.points.at(-1)! };
  const latest = series.map((s) => `${s.timeClass} ${s.points.at(-1)!.rating}`).join(', ');
  const rows = useMemo(
    () =>
      chosen
        .flatMap((s) => s.points.map((p) => ({ ...p, timeClass: s.timeClass })))
        .sort((a, b) => b.stat.playedAt.localeCompare(a.stat.playedAt)),
    [chosen],
  );

  return (
    <section className={CARD} aria-labelledby="rating-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="rating-title" className="font-medium">
          Rating
        </h2>
        {all.length > 1 && (
          // Phones: on a row of their own.
          <div className="max-sm:order-last max-sm:basis-full sm:ml-auto">
            <Chips label="Rating time control" value={tab} options={tabs} onChange={setPicked} />
          </div>
        )}
        <div className="flex items-center gap-3 text-xs text-ink-400">
          {all.length === 1 && (
            <span className="flex items-center gap-1.5 whitespace-nowrap capitalize">
              <Swatch color={all[0]!.color} />
              {all[0]!.timeClass}
            </span>
          )}
          <button type="button" onClick={() => setTable((t) => !t)} aria-label={`Show rating as a ${table ? 'chart' : 'table'}`} className={TABLE_TOGGLE}>
            {table ? 'Chart' : 'Table'}
          </button>
        </div>
      </div>
      {table ? (
        <div tabIndex={0} role="region" aria-label="Rating table" className="scrollbar-thin mt-3 max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-400">
              <tr>
                <th className="py-1 font-normal">Date</th>
                {chosen.length > 1 && <th className="py-1 font-normal">Time control</th>}
                <th className="py-1 font-normal">Opponent</th>
                <th className="py-1 text-right font-normal">Rating</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.stat.gameId} className="border-t border-ink-800">
                  <td className="whitespace-nowrap py-1 pr-2 text-ink-300">{date(p.stat.playedAt)}</td>
                  {chosen.length > 1 && <td className="py-1 capitalize text-ink-300">{p.timeClass}</td>}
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
              {...svg}
              aria-label={`Rating over time; latest ${latest}`}
              aria-valuemin={1}
              aria-valuemax={shown.s.points.length}
              aria-valuenow={(hover ? hover.i : shown.s.points.length - 1) + 1}
              aria-valuetext={`${date(shown.p.stat.playedAt)}, ${shown.s.timeClass}, ${wonLostDrew(shown.p.stat.outcome)} against ${shown.p.stat.opponent}: rating ${shown.p.rating}`}
              className="touch-pan-y"
            >
              {at && <line x1={at.x} x2={at.x} y1={PAD.t} y2={PAD.t + ih} stroke="var(--color-ink-600)" strokeWidth="1" />}
              <Plot plot={plot} series={series} width={width} only={hover ? hover.s : null} />
              {h && <circle cx={at!.x} cy={at!.y} r="4" fill={h.s.color} stroke="var(--color-ink-900)" strokeWidth="2" />}
            </svg>
          )}
          {h && (
            <div
              className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg border border-ink-700 bg-ink-950/95 px-3 py-2 text-xs shadow-xl"
              style={{ left: Math.min(Math.max(0, at!.x - 88), Math.max(0, width - 176)) }}
            >
              <p className="text-ink-400">
                {date(h.p.stat.playedAt)} · <span className="capitalize">{h.s.timeClass}</span>
              </p>
              <p className="truncate text-ink-100">
                vs {h.p.stat.opponent} · {wonLostDrew(h.p.stat.outcome)}
              </p>
              <p className="mt-1 flex justify-between">
                <span className="text-ink-400">Rating</span>
                <span className="font-mono tabular">{h.p.rating}</span>
              </p>
            </div>
          )}
        </div>
      )}
      {hidden > 0 && !table && (
        <p className="mt-2 text-xs text-ink-400">
          Showing your {series.length} most-played time controls; pick one above to see the others.
        </p>
      )}
    </section>
  );
}
