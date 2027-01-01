import { memo, useState } from 'react';
import type { TrendPoint } from '../../lib/stats';
import { CARD, SERIES, TABLE_TOGGLE, date, fmt, useChartPoint, useWidth, wonLostDrew } from './shared';

const H = 220;
const PAD = { l: 32, r: 12, t: 12, b: 24 };
const ih = H - PAD.t - PAD.b;
/** Dots closer together than this (px) are drawn small, without a ring. */
const DENSE = 5;

interface Scale {
  n: number;
  width: number;
  min: number;
}
const innerWidth = (width: number) => Math.max(0, width - PAD.l - PAD.r);
const xOf = ({ n, width }: Scale, i: number) => PAD.l + (n === 1 ? innerWidth(width) / 2 : (i / (n - 1)) * innerWidth(width));
const yOf = ({ min }: Scale, v: number) => PAD.t + ih - ((v - min) / (100 - min)) * ih;

/** Everything that stays put while pointing at the chart. */
const Plot = memo(function Plot({ points, width, min, dim }: { points: TrendPoint[]; width: number; min: number; dim: boolean }) {
  const scale = { n: points.length, width, min };
  const x = (i: number) => xOf(scale, i).toFixed(1);
  const y = (v: number) => yOf(scale, v).toFixed(1);
  const ticks = Array.from({ length: Math.floor((100 - min) / 10) + 1 }, (_, i) => min + i * 10);
  const dense = innerWidth(width) / points.length < DENSE;
  const first = date(points[0]!.stat.playedAt);
  const last = date(points.at(-1)!.stat.playedAt);
  return (
    <>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--color-ink-800)" strokeWidth="1" />
          <text x={PAD.l - 6} y={yOf(scale, t) + 3.5} textAnchor="end" className="fill-ink-400 font-mono text-[10px]">
            {t}
          </text>
        </g>
      ))}
      {first === last ? (
        <text x={PAD.l + innerWidth(width) / 2} y={H - 6} textAnchor="middle" className="fill-ink-400 text-[10px]">
          {first}
        </text>
      ) : (
        <>
          <text x={PAD.l} y={H - 6} className="fill-ink-400 text-[10px]">
            {first}
          </text>
          <text x={width - PAD.r} y={H - 6} textAnchor="end" className="fill-ink-400 text-[10px]">
            {last}
          </text>
        </>
      )}
      <g opacity={dim ? 0.6 : 1}>
        {dense ? (
          // One path of round dots: hundreds of circles are slow to lay out.
          <path
            d={points.map((p, i) => `M${x(i)},${y(p.accuracy)}h0`).join('')}
            stroke="var(--color-ink-400)"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.7"
          />
        ) : (
          points.map((p, i) => (
            <circle key={p.stat.gameId} cx={x(i)} cy={y(p.accuracy)} r="4" fill="var(--color-ink-400)" stroke="var(--color-ink-900)" strokeWidth="2" />
          ))
        )}
      </g>
      <path
        d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.rolling)}`).join('')}
        fill="none"
        stroke={SERIES}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </>
  );
});

/** Accuracy of each game, and the average of the last ten. */
export function AccuracyChart({ points }: { points: TrendPoint[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [table, setTable] = useState(false);

  const n = points.length;
  const min = Math.max(0, Math.floor((Math.min(...points.map((p) => p.accuracy)) - 5) / 10) * 10);
  const scale = { n, width, min };
  const clamp = (i: number) => Math.max(0, Math.min(n - 1, i));
  const { point, svg } = useChartPoint<number>(
    (px) => (n === 1 ? 0 : clamp(Math.round(((px - PAD.l) / innerWidth(width)) * (n - 1)))),
    (from, dx) => (from === null ? n - 1 : clamp(from + dx)),
  );
  // The filters may have left fewer games.
  const i = point === null ? null : clamp(point);
  const h = i === null ? null : points[i]!;
  const now = h ?? points[n - 1]!;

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
          <button type="button" onClick={() => setTable((t) => !t)} aria-label={`Show accuracy as a ${table ? 'chart' : 'table'}`} className={TABLE_TOGGLE}>
            {table ? 'Chart' : 'Table'}
          </button>
        </div>
      </div>
      {table ? (
        <div tabIndex={0} role="region" aria-label="Accuracy table" className="scrollbar-thin mt-3 max-h-64 overflow-y-auto">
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
                  <td className="whitespace-nowrap py-1 pr-2 text-ink-300">{date(p.stat.playedAt)}</td>
                  <td className="max-w-[6rem] truncate py-1 sm:max-w-none">{p.stat.opponent}</td>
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
              {...svg}
              aria-label={`Accuracy over ${n} ${n === 1 ? 'game' : 'games'}`}
              aria-valuemin={1}
              aria-valuemax={n}
              aria-valuenow={(i ?? n - 1) + 1}
              aria-valuetext={`${date(now.stat.playedAt)}, ${wonLostDrew(now.stat.outcome)} against ${now.stat.opponent}: accuracy ${fmt(now.accuracy)}, 10-game average ${fmt(now.rolling)}`}
              className="touch-pan-y"
            >
              {i !== null && <line x1={xOf(scale, i)} x2={xOf(scale, i)} y1={PAD.t} y2={PAD.t + ih} stroke="var(--color-ink-600)" strokeWidth="1" />}
              <Plot points={points} width={width} min={min} dim={i !== null} />
              {h && (
                <>
                  <circle cx={xOf(scale, i!)} cy={yOf(scale, h.accuracy)} r="5" fill="var(--color-ink-400)" stroke="var(--color-ink-900)" strokeWidth="2" />
                  <circle cx={xOf(scale, i!)} cy={yOf(scale, h.rolling)} r="4" fill={SERIES} stroke="var(--color-ink-900)" strokeWidth="2" />
                </>
              )}
            </svg>
          )}
          {h && (
            <div
              className="pointer-events-none absolute top-0 z-10 w-44 rounded-lg border border-ink-700 bg-ink-950/95 px-3 py-2 text-xs shadow-xl"
              style={{ left: Math.min(Math.max(0, xOf(scale, i!) - 88), Math.max(0, width - 176)) }}
            >
              <p className="text-ink-400">
                {date(h.stat.playedAt)} · <span className="capitalize">{h.stat.timeClass}</span>
              </p>
              <p className="truncate text-ink-100">
                vs {h.stat.opponent} · {wonLostDrew(h.stat.outcome)}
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
