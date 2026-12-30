/** "1. e4 e5 2. Nf3" */
export const numbered = (moves: readonly string[]) => moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(' ');
