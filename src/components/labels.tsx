import type { Label } from '../lib/review/config';

export interface LabelMeta {
  name: string;
  /** One plain line on what the label means. */
  means: string;
  color: string;
  /** Icon path in a 24×24 box, drawn in the badge's dark ink. */
  icon: string;
  /** Icon uses fill instead of stroke. */
  filled?: boolean;
  /** Shown as a badge on the board and in the move list. */
  prominent: boolean;
}

// ReVue's own palette and glyphs.
export const LABEL_META: Record<Label, LabelMeta> = {
  brilliant: {
    name: 'Brilliant', means: 'A good move that gives up material on purpose.',
    color: '#b794ff',
    icon: 'M12 2.5l2.3 6.6 6.7 2.4-6.7 2.4L12 20.5l-2.3-6.6L3 11.5l6.7-2.4z',
    filled: true,
    prominent: true,
  },
  great: { name: 'Great', means: 'The only good move, or one that punishes a big mistake.', color: '#5cc2f2', icon: 'M6 13l6-6 6 6M6 19l6-6 6 6', prominent: true },
  best: {
    name: 'Best', means: 'The engine’s first choice.',
    color: '#3cc9a8',
    icon: 'M12 19.5a7.5 7.5 0 100-15 7.5 7.5 0 000 15zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
    prominent: true,
  },
  excellent: { name: 'Excellent', means: 'Almost as good as the best move.', color: '#8fcf7e', icon: 'M5 12.5l4.5 4.5L19 7.5', prominent: false },
  good: { name: 'Good', means: 'A decent move, with something better available.', color: '#9aa6b4', icon: 'M7 12.5l3.5 3.5L17 9', prominent: false },
  book: {
    name: 'Book', means: 'A known opening move.',
    color: '#c9a675',
    icon: 'M4 6c2.5-1.3 5.5-1.3 8 0v13c-2.5-1.3-5.5-1.3-8 0zM12 6c2.5-1.3 5.5-1.3 8 0v13c-2.5-1.3-5.5-1.3-8 0z',
    prominent: false,
  },
  forced: { name: 'Forced', means: 'The only legal move.', color: '#8590a0', icon: 'M5 12h12M13 7l5 5-5 5', prominent: false },
  inaccuracy: { name: 'Inaccuracy', means: 'A small slip.', color: '#efcb45', icon: 'M4 13c2.7-3.5 5.3-3.5 8 0s5.3 3.5 8 0', prominent: true },
  mistake: { name: 'Mistake', means: 'It costs you real chances.', color: '#f39237', icon: 'M6 9l6 6 6-6', prominent: true },
  miss: { name: 'Miss', means: 'Your opponent slipped, and this let them off.', color: '#9887ef', icon: 'M12 18a6 6 0 100-12 6 6 0 000 12zM4 20L20 4', prominent: true },
  blunder: { name: 'Blunder', means: 'It gives away a lot of your chances.', color: '#f0506e', icon: 'M7 7l10 10M17 7L7 17', prominent: true },
};

/** Follows the move: "Nf3 is a book move". */
export const VERDICT: Record<Label, string> = {
  brilliant: 'is brilliant',
  great: 'is a great find',
  best: 'is the engine’s choice',
  excellent: 'is excellent',
  good: 'is good',
  book: 'is a book move',
  forced: 'is forced',
  inaccuracy: 'is an inaccuracy',
  mistake: 'is a mistake',
  miss: 'is a missed chance',
  blunder: 'is a blunder',
};

/** Marks a bad move whose better alternative was hard to see. */
export function HardTag() {
  return (
    <span className="shrink-0 whitespace-nowrap rounded-full bg-ink-700 px-2 py-0.5 text-xs font-medium text-ink-300">
      Hard to find
    </span>
  );
}

/** What the tag means. */
export const HARD_MEANS = 'The better move was a quiet one, and its point only shows further on. Don’t worry about missing it.';

/** Round icon chip used in the move list, summary and coach panel. */
export function LabelIcon({ label, size = 18, title }: { label: Label; size?: number; title?: string }) {
  const m = LABEL_META[label];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={title ?? m.name} className="shrink-0">
      <circle cx="12" cy="12" r="12" fill={m.color} />
      <g transform="translate(3.6 3.6) scale(0.7)">
        <path
          d={m.icon}
          fill={m.filled ? '#14171b' : 'none'}
          stroke="#14171b"
          strokeWidth={m.filled ? 0.5 : 3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

/**
 * Board badge for chessground's customSvg. Chessground's custom-SVG layer
 * maps a 100×100 viewBox exactly onto the square (0,0 = top-left corner).
 */
export function badgeSvg(label: Label): string {
  const m = LABEL_META[label];
  const path = m.filled
    ? `<path d="${m.icon}" fill="#14171b"/>`
    : `<path d="${m.icon}" fill="none" stroke="#14171b" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  return (
    `<g class="pm-badge">` +
    `<circle cx="83" cy="17" r="15.5" fill="${m.color}" stroke="#0b0d10" stroke-opacity="0.55" stroke-width="2.5"/>` +
    `<g transform="translate(73.4 7.4) scale(0.8)">${path}</g>` +
    `</g>`
  );
}
