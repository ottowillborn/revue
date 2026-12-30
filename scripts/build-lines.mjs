// One-off: builds src/data/lines.json, the opening lines Train teaches.
//   zstdcat <games.pgn.zst> | node scripts/build-lines.mjs <tsv dir>
// <tsv dir>: a.tsv … e.tsv from github.com/lichess-org/chess-openings (CC0).
// <games.pgn.zst>: a month of rated games from database.lichess.org (CC0).
//
// Named lines often stop where the name is earned (the Ruy Lopez at 3. Bb5), so
// short ones are extended with the moves strong players usually choose, checked
// by Stockfish, which also picks the move where too few such games remain. A line
// is named after the deepest named position it reaches. Lines that leave one side
// clearly worse are flagged, so that side isn't taught them.
import { fork } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

/** Named lines played less often than this are left out. */
const MIN_GAMES = 100;
/** Lines are extended to this many moves (counting both sides)… */
const TARGET_PLIES = 12;
/** …from games where both players have at least this rating, while enough of them remain. */
const STRONG = 1800;
const MIN_STRONG_GAMES = 10;
/** A continuation must be played in this share of those games, and lose no more than this to the best such move. */
const MIN_SHARE = 0.15;
const MAX_LOSS_CP = 40;
/** Centipawns behind at the end of a line that make it a bad one to learn. */
const WORSE_CP = 90;
const DEPTH = 14;

const boardAfter = (moves) => {
  const chess = new Chess();
  for (const san of moves) chess.move(san);
  return chess;
};

// ---------------------------------------------------------------------------
// Child process: extends and scores its share of the lines.

if (process.argv[2] === '--worker') {
  let onLine = () => {};
  const engine = createRequire(import.meta.url)('stockfish')('lite-single', (l) => onLine(l));
  await new Promise((res) => {
    onLine = (l) => l === 'uciok' && res();
    engine.processCommand('uci');
  });
  const cache = new Map();
  /** Centipawns for White, and the engine's move. */
  const evaluate = (moves) =>
    new Promise((res) => {
      const chess = boardAfter(moves);
      const fen = chess.fen();
      const sign = chess.turn() === 'w' ? 1 : -1;
      if (chess.isCheckmate()) return res({ cp: -sign * 10_000 });
      if (cache.has(fen)) return res(cache.get(fen));
      let cp = 0;
      onLine = (l) => {
        const m = / score (cp|mate) (-?\d+)/.exec(l);
        if (m && !/bound/.test(l)) cp = sign * (m[1] === 'cp' ? Number(m[2]) : Math.sign(Number(m[2])) * 10_000);
        if (!l.startsWith('bestmove')) return;
        const uci = l.split(' ')[1];
        const best = uci === '(none)' ? null : chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
        cache.set(fen, { cp, best });
        res({ cp, best });
      };
      engine.processCommand(`position fen ${fen}`);
      engine.processCommand(`go depth ${DEPTH}`);
    });
  process.on('message', async ({ lines, tree }) => {
    const next = new Map(tree);
    for (const line of lines) {
      while (line.moves.length < TARGET_PLIES) {
        const options = next.get(line.moves.join(' '));
        if (!options) {
          const { best } = await evaluate(line.moves);
          if (!best) break;
          line.moves.push(best);
          continue;
        }
        const sign = line.moves.length % 2 ? -1 : 1;
        const scored = [];
        for (const san of options) scored.push([san, options.length > 1 ? sign * (await evaluate([...line.moves, san])).cp : 0]);
        const best = Math.max(...scored.map((s) => s[1]));
        line.moves.push(scored.find((s) => s[1] >= best - MAX_LOSS_CP)[0]);
      }
      const { cp } = await evaluate(line.moves);
      line.weak = cp <= -WORSE_CP ? 'w' : cp >= WORSE_CP ? 'b' : '';
    }
    process.send(lines, () => process.exit(0));
  });
  process.send('ready');
} else {
  const lines = [];
  const prefixes = new Map(); // SAN prefix of a named line -> games
  let longest = 0;
  for (const f of ['a', 'b', 'c', 'd', 'e']) {
    for (const row of readFileSync(join(process.argv[2], `${f}.tsv`), 'utf8').trim().split('\n').slice(1)) {
      const [, name, pgn] = row.split('\t');
      const moves = pgn.replace(/\d+\.+\s*/g, '').trim().split(/\s+/);
      // "Italian Game: Two Knights Defense", or "London System, with Bd3".
      const [, family, variation = ''] = /^(.*?)(?:(?:: |, )(.*))?$/.exec(name);
      lines.push({ family, name: variation, moves, key: moves.join(' ') });
      longest = Math.max(longest, moves.length);
      for (let i = 1; i <= moves.length; i++) prefixes.set(moves.slice(0, i).join(' '), 0);
    }
  }

  const strong = new Map(); // SAN prefix -> games between strong players
  let games = 0;
  let elo = [];
  for await (const row of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    const e = /^\[(?:White|Black)Elo "(\d+)/.exec(row);
    if (e) elo.push(Number(e[1]));
    if (row.startsWith('[Event ')) elo = [];
    if (!row.startsWith('1. ')) continue;
    games++;
    const isStrong = elo.length === 2 && Math.min(...elo) >= STRONG;
    // Movetext: drop comments, move numbers, suffixes and the result.
    const sans = row.slice(0, 4000).replace(/\{[^}]*\}?/g, '').replace(/\d+\.+\s*/g, '').replace(/[?!]/g, '').trim().split(/\s+/);
    let key = '';
    let named = true;
    for (let i = 0; i < sans.length && i < longest; i++) {
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(sans[i])) break;
      key = key ? `${key} ${sans[i]}` : sans[i];
      if (named && prefixes.has(key)) prefixes.set(key, prefixes.get(key) + 1);
      else named = false;
      if (isStrong && i < TARGET_PLIES) strong.set(key, (strong.get(key) ?? 0) + 1);
      else if (!named) break;
    }
  }

  // Continuations worth considering after each position, most played first.
  const after = new Map();
  for (const [key, n] of strong) {
    const cut = key.lastIndexOf(' ');
    const total = cut < 0 ? 0 : strong.get(key.slice(0, cut));
    if (total < MIN_STRONG_GAMES || n < total * MIN_SHARE) continue;
    const parent = key.slice(0, cut);
    after.set(parent, [...(after.get(parent) ?? []), [key.slice(cut + 1), n]]);
  }
  const tree = [...after].map(([k, v]) => [k, v.sort((a, b) => b[1] - a[1]).map((m) => m[0])]);
  const kept = lines.map((l) => ({ ...l, games: prefixes.get(l.key) })).filter((l) => l.games >= MIN_GAMES);
  console.log(`${games} games, ${kept.length} named lines`);

  // Sorted by moves and dealt in runs, so lines sharing positions share a worker's cache.
  kept.sort((a, b) => (a.key < b.key ? -1 : 1));
  const n = availableParallelism();
  const size = Math.ceil(kept.length / n);
  const done = (
    await Promise.all(
      Array.from({ length: n }, (_, i) => {
        const child = fork(fileURLToPath(import.meta.url), ['--worker']);
        return new Promise((res, rej) => {
          child.on('message', (m) => (m === 'ready' ? child.send({ lines: kept.slice(i * size, (i + 1) * size), tree }) : res(m)));
          child.on('exit', (code) => code && rej(new Error(`worker exited with ${code}`)));
        });
      }),
    )
  ).flat();

  const families = new Map();
  for (const l of done) families.set(l.family, [...(families.get(l.family) ?? []), l]);
  const root = new Map([...families].map(([f, ls]) => [f, ls.reduce((a, b) => (b.key.length < a.key.length ? b : a)).key]));
  const byKey = new Map(lines.map((l) => [l.key, l]));
  const label = (text, f) => {
    const moves = text.split(' ');
    while (!byKey.has(moves.join(' '))) moves.pop();
    const l = byKey.get(moves.join(' '));
    return l.family === f ? l.name : [l.family, l.name].filter(Boolean).join(': ');
  };
  const book = [...families.keys()].map((f) => {
    // An opening at least 3 moves deep also covers the openings that grow out of it:
    // the Queen's Gambit has its Declined, Accepted and Slav lines. The London is
    // filed under whatever Black plays, so it is gathered by name.
    const from = root.get(f);
    const own = done.filter(
      (l) =>
        l.family === f ||
        (from.split(' ').length >= 3 && l.key.startsWith(`${from} `)) ||
        (f === 'London System' && /London System/.test(l.name)),
    );
    // Most played first. A line contained in another passes its play count on to it.
    const unique = [];
    for (const l of own.map((o) => ({ text: o.moves.join(' '), games: o.games, weak: o.weak })).sort((a, b) => b.text.length - a.text.length || b.games - a.games)) {
      const longer = unique.filter((o) => o.text === l.text || o.text.startsWith(`${l.text} `)).sort((a, b) => b.games - a.games)[0];
      if (longer) longer.games = Math.max(longer.games, l.games);
      else unique.push(l);
    }
    return {
      name: f,
      games: Math.max(...own.map((l) => l.games)),
      root: from,
      lines: unique.sort((a, b) => b.games - a.games).map((l) => [label(l.text, f), l.text, l.games, l.weak]),
    };
  });
  const out = {
    source: 'lines: github.com/lichess-org/chess-openings (CC0); play counts and continuations: database.lichess.org (CC0)',
    families: book.sort((a, b) => b.games - a.games).map(({ name, root: r, lines: ls }) => ({ name, root: r, lines: ls })),
  };
  writeFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'lines.json'), JSON.stringify(out));
  const all = book.flatMap((f) => f.lines);
  console.log(`${book.length} openings, ${all.length} lines, ${all.filter((l) => l[3]).length} flagged`);
}
