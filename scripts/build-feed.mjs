// One-off: picks the puzzle feed's puzzles from the Lichess puzzle database
// (CC0) into src/data/feed/<rating>.json, one file per 100 rating points so the
// feed only loads the ones near the player. Reads the CSV from stdin, see
// build-ladder.mjs:
//   curl -sSf https://database.lichess.org/lichess_db_puzzle.csv.zst | zstd -dc | npm run build:feed
// The ladder's own puzzles are left out.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';

const FIRST = 500;
const BANDS = 20;
const PER_BAND = 500;
/** Of a band, so a run of puzzles isn't all back-rank mates. */
const MAX_PER_MOTIF = 60;
const MAX_MOVES = 8; // half-moves: a feed wants short puzzles

// Themes that say how long or how good a puzzle is, not what it is about.
const NOT_MOTIFS = new Set(
  'opening middlegame endgame short long veryLong oneMove crushing advantage equality mate mateIn1 mateIn2 mateIn3 mateIn4 mateIn5 master masterVsMaster superGM'.split(' '),
);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ladder = new Set(JSON.parse(readFileSync(join(root, 'src', 'data', 'ladder.json'), 'utf8')).puzzles.map((p) => p[0]));

const bands = Array.from({ length: BANDS }, () => []);
let rows = 0;
// PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (rows++ === 0) continue;
  const [id, fen, moves, rating, deviation, popularity, plays, themes] = line.split(',');
  const k = Math.floor((Number(rating) - FIRST) / 100);
  if (k < 0 || k >= BANDS || ladder.has(id)) continue;
  // Well-tested puzzles that people liked, with a settled rating.
  if (Number(deviation) > 90 || Number(popularity) < 90 || Number(plays) < 500) continue;
  if (moves.split(' ').length > MAX_MOVES) continue;
  const all = themes.split(' ');
  const motif = all.find((t) => !NOT_MOTIFS.has(t)) ?? all.find((t) => t.startsWith('mateIn')) ?? 'none';
  // Hash order: a fixed but arbitrary pick.
  bands[k].push({ id, fen, moves, rating: Number(rating), motif, order: createHash('sha256').update(id).digest('hex').slice(0, 16) });
}

const dir = join(root, 'src', 'data', 'feed');
mkdirSync(dir, { recursive: true });
bands.forEach((all, k) => {
  all.sort((a, b) => (a.order < b.order ? -1 : 1));
  const motifs = new Map();
  const picked = [];
  for (const p of all) {
    if (picked.length === PER_BAND) break;
    const n = motifs.get(p.motif) ?? 0;
    if (n >= MAX_PER_MOTIF) continue;
    const chess = new Chess(p.fen);
    for (const m of p.moves.split(' ')) chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); // throws if illegal
    motifs.set(p.motif, n + 1);
    picked.push([p.id, p.fen, p.moves, p.rating, p.motif]);
  }
  if (picked.length < PER_BAND / 4) throw new Error(`band ${FIRST + k * 100}: only ${picked.length} of ${all.length} candidates fit`);
  writeFileSync(join(dir, `${FIRST + k * 100}.json`), JSON.stringify({ source: 'database.lichess.org puzzles (CC0)', puzzles: picked }));
  console.log(`${FIRST + k * 100}: ${picked.length} of ${all.length}`);
});
