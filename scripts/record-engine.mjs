// Records raw UCI output for every position of a PGN, for use as test fixtures.
//   node scripts/record-engine.mjs <file.pgn|-> <out.json> [depth] [movetime]
// For each position it keeps the final exact `info` line per MultiPV slot and
// the `bestmove` line, exactly as the engine printed them.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const require = createRequire(import.meta.url);
const [, , pgnPath, outPath, depth = '16', movetime = '1500'] = process.argv;
const pgn = pgnPath === '-' ? readFileSync(0, 'utf8') : readFileSync(pgnPath, 'utf8');

const chess = new Chess();
chess.loadPgn(pgn);
const sans = chess.history({ verbose: true });
const fens = [sans[0]?.before ?? chess.fen(), ...sans.map((m) => m.after)];

let onLine = () => {};
const engine = require('stockfish')('lite-single', (line) => onLine(line));
const send = (c) => engine.processCommand(c);
const waitFor = (pred) =>
  new Promise((res) => {
    onLine = (l) => {
      if (pred(l)) res(l);
    };
  });

const uciok = waitFor((l) => l === 'uciok');
send('uci');
await uciok;
send('setoption name MultiPV value 2');
send('setoption name Hash value 16');
const ready = waitFor((l) => l === 'readyok');
send('isready');
await ready;

const out = [];
for (const fen of fens) {
  const c = new Chess(fen);
  if (c.isGameOver()) {
    out.push({ fen, terminal: true, lines: [] });
    continue;
  }
  const last = new Map();
  const r = waitFor((l) => l === 'readyok');
  send('ucinewgame');
  send('isready');
  await r;
  send(`position fen ${fen}`);
  const done = new Promise((res) => {
    onLine = (l) => {
      if (l.startsWith('info ') && / pv /.test(l) && !/bound/.test(l)) {
        const mpv = Number(/ multipv (\d+)/.exec(l)?.[1] ?? 1);
        last.set(mpv, l);
      }
      if (l.startsWith('bestmove')) res(l);
    };
  });
  send(`go depth ${depth} movetime ${movetime}`);
  const best = await done;
  out.push({ fen, lines: [...last.keys()].sort().map((k) => last.get(k)), bestmove: best });
  process.stderr.write('.');
}
engine.terminate();
writeFileSync(outPath, JSON.stringify({ depth: Number(depth), movetime: Number(movetime), multipv: 2, positions: out }, null, 1));
process.stderr.write(`\nwrote ${out.length} positions to ${outPath}\n`);
process.exit(0);
