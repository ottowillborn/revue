export interface OpeningBookData {
  names: [string, string][];
  /** First four FEN fields -> index into names, or -1 for an unnamed book position. */
  positions: Record<string, number>;
}

export interface Opening {
  eco: string;
  name: string;
}

export const bookKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export class OpeningBook {
  constructor(private readonly data: OpeningBookData) {}

  has(fen: string): boolean {
    return bookKey(fen) in this.data.positions;
  }

  name(fen: string): Opening | null {
    const i = this.data.positions[bookKey(fen)];
    if (i === undefined || i < 0) return null;
    const n = this.data.names[i];
    return n ? { eco: n[0], name: n[1] } : null;
  }
}

/** A book with no positions, for when the book has not loaded. */
export const EMPTY_BOOK = new OpeningBook({ names: [], positions: {} });

let loaded: Promise<OpeningBook> | null = null;
/** The committed lichess-openings book, loaded lazily as its own chunk. */
export function loadOpeningBook(): Promise<OpeningBook> {
  loaded ??= import('../../data/openings.json').then((m) => new OpeningBook((m.default ?? m) as unknown as OpeningBookData));
  return loaded;
}
