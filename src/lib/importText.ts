import { validateFen } from 'chess.js';

/**
 * What pasted text holds: a PGN as it is, or a bare FEN as a PGN that starts
 * there. Throws for a link, which can't be read from here.
 */
export function pgnFromText(text: string): string {
  const t = text.trim();
  if (/^https?:\/\/\S+$/i.test(t)) throw new Error('That’s a link. Copy the game’s PGN from its page (usually under Share) and paste that.');
  if (/^[1-8a-z]+(\/[1-8a-z]+){7}\s/i.test(t) && !t.includes('\n')) {
    // The move counters are often left out.
    const fen = t.split(/\s+/);
    const full = [...fen, ...['w', '-', '-', '0', '1'].slice(fen.length - 1)].join(' ');
    const v = validateFen(full);
    if (!v.ok) throw new Error(`That FEN is not a valid position. ${v.error ?? ''}`.trim());
    return `[SetUp "1"]\n[FEN "${full}"]\n\n*`;
  }
  return text;
}
