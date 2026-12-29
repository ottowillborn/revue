// One-off: turns lichess-org/chess-openings TSVs into src/data/openings.json.
//   node scripts/build-book.mjs            (downloads a.tsv … e.tsv)
//   node scripts/build-book.mjs <dir>      (reads them from a local checkout)
// Keys are the first four FEN fields. Every position along a named line is in
// the book; positions that are themselves named carry an index into `names`.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2];
const BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';

async function readTsv(f) {
  if (src) return readFileSync(join(src, f), 'utf8');
  const res = await fetch(BASE + f);
  if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
  return res.text();
}

const key4 = (fen) => fen.split(' ').slice(0, 4).join(' ');
const names = [];
const named = new Map(); // key -> { idx, plies }
const all = new Set();

for (const f of ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv']) {
  const rows = (await readTsv(f)).trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    const hist = chess.history({ verbose: true });
    for (const m of hist) all.add(key4(m.after));
    const k = key4(chess.fen());
    const prev = named.get(k);
    // On transpositions keep the line that reaches the position soonest.
    if (!prev || hist.length < prev.plies) {
      names.push([eco, name]);
      named.set(k, { idx: names.length - 1, plies: hist.length });
    }
  }
}

// Compact: drop names that lost a transposition tie.
const used = [...new Set([...named.values()].map((v) => v.idx))].sort((a, b) => a - b);
const remap = new Map(used.map((old, i) => [old, i]));
const positions = {};
for (const k of [...all].sort()) {
  const n = named.get(k);
  positions[k] = n ? remap.get(n.idx) : -1;
}
const out = { source: 'github.com/lichess-org/chess-openings (CC0)', names: used.map((i) => names[i]), positions };
mkdirSync(join(root, 'src', 'data'), { recursive: true });
writeFileSync(join(root, 'src', 'data', 'openings.json'), JSON.stringify(out));
console.log(`openings: ${out.names.length} names, ${Object.keys(positions).length} positions`);
