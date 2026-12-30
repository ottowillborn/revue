// One-off: picks the ladder's puzzles from the Lichess puzzle database (CC0)
// into src/data/ladder.json. Reads the CSV from stdin; the dump is ~300 MB of
// multi-frame zstd, which Node's own decompressor stops after one frame of:
//   curl -sSf https://database.lichess.org/lichess_db_puzzle.csv.zst | zstd -dc | npm run build:ladder
// Progress is saved by puzzle id: rebuilding changes the ladder under players
// who are on it, so don't do it lightly.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Chess } from 'chess.js';

const RUNGS = 25;
const PER_RUNG = 10;
const FIRST = 600; // rating at the middle of rung 1
const STEP = 75;
const HALF = 35; // rating spread either side
const MAX_PER_MOTIF = 2; // per rung, so a rung isn't ten back-rank mates

// Themes that say how long or how good a puzzle is, not what it is about.
const NOT_MOTIFS = new Set(
  'opening middlegame endgame short long veryLong oneMove crushing advantage equality mate master masterVsMaster superGM'.split(' '),
);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const rungs = Array.from({ length: RUNGS }, () => []);
const order = (id) => createHash('sha256').update(id).digest('hex');
let rows = 0;
// PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (rows++ === 0) continue;
  const [id, fen, moves, rating, deviation, popularity, plays, themes] = line.split(',');
  const r = Number(rating);
  const k = Math.round((r - FIRST) / STEP);
  if (k < 0 || k >= RUNGS || Math.abs(r - FIRST - k * STEP) > HALF) continue;
  // Well-tested puzzles that people liked, with a settled rating.
  if (Number(deviation) > 90 || Number(popularity) < 85 || Number(plays) < 1000) continue;
  const motif = themes.split(' ').find((t) => !NOT_MOTIFS.has(t)) ?? 'none';
  rungs[k].push({ id, fen, moves, rating: r, motif, order: order(id) });
}

const puzzles = rungs.flatMap((all, k) => {
  // Hash order: a fixed but arbitrary pick.
  all.sort((a, b) => (a.order < b.order ? -1 : 1));
  const motifs = new Map();
  const picked = [];
  for (const p of all) {
    if (picked.length === PER_RUNG) break;
    const n = motifs.get(p.motif) ?? 0;
    if (n >= MAX_PER_MOTIF) continue;
    motifs.set(p.motif, n + 1);
    const chess = new Chess(p.fen);
    for (const m of p.moves.split(' ')) chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); // throws if illegal
    picked.push(p);
  }
  if (picked.length < PER_RUNG) throw new Error(`rung ${k + 1}: only ${picked.length} of ${all.length} candidates fit`);
  return picked.sort((a, b) => a.rating - b.rating).map((p) => [p.id, p.fen, p.moves, p.rating]);
});

const out = { source: 'database.lichess.org puzzles (CC0)', puzzles };
writeFileSync(join(root, 'src', 'data', 'ladder.json'), JSON.stringify(out));
console.log(`ladder: ${puzzles.length} puzzles from ${rows - 1} rows, rated ${puzzles[0][3]}–${puzzles.at(-1)[3]}`);
