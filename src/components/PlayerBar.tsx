import { createElement } from 'react';
import type { PieceSymbol } from 'chess.js';
import type { Game, Side } from '../lib/types';
import { NAME } from '../lib/review/board';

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

/** The pieces a side has taken, and its lead in points if it is ahead. */
function Captured({ side, taken, lead }: { side: Side; taken: PieceSymbol[]; lead: number }) {
  if (!taken.length && lead <= 0) return null;
  const color = side === 'w' ? 'black' : 'white';
  const label = [taken.length ? `Captured: ${taken.map((t) => NAME[t]).join(', ')}` : '', lead > 0 ? `up ${lead} in material` : '']
    .filter(Boolean)
    .join('; ');
  return (
    <span className="flex shrink-0 items-center" role="img" aria-label={label} title={label}>
      {/* chessground's piece images are scoped to .cg-wrap. */}
      <span className="cg-wrap captured">
        {taken.map((t, i) => createElement('piece', { key: i, className: `${NAME[t]} ${color}${i > 0 && taken[i - 1] !== t ? ' next-kind' : ''}` }))}
      </span>
      {lead > 0 && <span className="ml-1 text-xs text-ink-300 tabular">+{lead}</span>}
    </span>
  );
}

interface PlayerBarProps {
  game: Game;
  side: Side;
  index: number;
  toMove: boolean;
  taken: PieceSymbol[];
  /** This side's material minus the other's. */
  lead: number;
}

export function PlayerBar({ game, side, index, toMove, taken, lead }: PlayerBarProps) {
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
        {elo && elo !== '?' && <span className={`shrink-0 text-ink-400 tabular ${taken.length > 6 ? 'max-[479px]:hidden' : ''}`}>{elo}</span>}
        <Captured side={side} taken={taken} lead={lead} />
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
