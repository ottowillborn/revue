import type { Game, Side } from '../lib/types';

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** The player's clock after their latest move at or before `index`. */
export function clockAt(game: Game, side: Side, index: number): number | undefined {
  for (let i = Math.min(index, game.plies.length) - 1; i >= 0; i--) {
    const p = game.plies[i]!;
    if (p.color === side && p.clockMs !== undefined) return p.clockMs;
  }
  // Before their first move: show their first recorded clock, if any.
  return game.plies.find((p) => p.color === side && p.clockMs !== undefined)?.clockMs;
}

export function PlayerBar({ game, side, index, toMove }: { game: Game; side: Side; index: number; toMove: boolean }) {
  const name = side === 'w' ? game.white : game.black;
  const elo = game.headers[side === 'w' ? 'WhiteElo' : 'BlackElo'];
  const clock = clockAt(game, side, index);
  return (
    <div className="flex h-9 items-center short:h-7 justify-between gap-2 px-1 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`h-3 w-3 shrink-0 rounded-[3px] border ${side === 'w' ? 'border-ink-300 bg-[#e9e6df]' : 'border-ink-600 bg-[#2a2f36]'}`}
          aria-hidden="true"
        />
        <span className="truncate font-medium">{name}</span>
        {elo && elo !== '?' && <span className="shrink-0 text-ink-400 tabular">{elo}</span>}
      </div>
      {clock !== undefined && (
        <span
          className={`rounded px-2 py-0.5 font-mono tabular transition-colors duration-150 ${toMove ? 'bg-ink-100 text-ink-950' : 'bg-ink-800 text-ink-300'}`}
          aria-label={`${name} clock`}
        >
          {formatClock(clock)}
        </span>
      )}
    </div>
  );
}
