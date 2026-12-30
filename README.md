# ReVue

A local-first chess game reviewer. Search a Chess.com username or paste a PGN;
Stockfish 19 analyzes it in your browser; step through an animated, interactive
review, retry your mistakes, and explore side lines. Analysis never leaves the
browser. Runtime network calls are Chess.com's public API (when you search or
sync) and, if you sign in, Supabase for your account and saved stats. Once
loaded, the production build works offline, engine included.

Not affiliated with Chess.com or Lichess.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (+ one test against the real engine)
npm run typecheck
npm run build      # typecheck + production build in dist/
npm run preview    # serve dist/ (service worker active)
```

`predev`/`prebuild` copy `stockfish-19-lite-single.js` and `.wasm` from
`node_modules/stockfish/bin/` to `public/engine/` (names unchanged: the JS finds
the WASM by name). No other Stockfish build is shipped.

## Using it

- **Chess.com:** enter a username to list that player's 20 most recent
  standard games (from the public API's newest monthly archives; variants are
  skipped). Each game gets a quick background pass (`depth 12 movetime 250`,
  MultiPV 1), one game at a time, newest first, so its accuracy (you ·
  opponent) fills in on the list. Click a game for the full review at your
  engine settings; the board starts from your side. The queue pauses while a
  game is open and resumes when you come back. Quick results are cached like
  full ones, so a revisited list fills in at once. The username is remembered
  in `localStorage`.
- **Account (optional):** with a Supabase project configured, ReVue centres
  on your account. Signed out, home explains it and offers sign-up (email and
  password). Signed in, it asks once for your Chess.com username, then home is
  your dashboard: ratings, summary, your recent games (each analyzed in the
  background and saved as one stats row), accuracy over time, mistakes per
  game by phase, and results per opening, filtered by time control and
  colour. **Analyze** in the header looks up any other player or takes a PGN.
  Setup: [docs/supabase.md](docs/supabase.md). Without a project, home is the
  plain search-and-paste page.
- **Import:** paste, drop a `.pgn`, open a file, or load the sample game
  (Morphy's Opera game). Clock comments (`[%clk]`), variations, NAGs, custom
  start positions (`[FEN]`) and multi-game files (pick one) are supported.
  Bad input gets an error naming the problem, e.g. the first illegal move.
- **Review:** the board is usable immediately; the graph and labels fill in as
  positions finish. The eval bar, badges on the destination square, best-move
  arrow, graph (hover to preview, click to jump), labelled move list, **Debrief**
  panel (explanation and a playable engine line) and **Findings** (accuracy,
  label counts, opening).
- **Ready before you open it:** once every listed game has its quick pass,
  the queue runs the full review at your engine settings (newest first, only
  while no game is open and the tab is visible; new games' quick passes go
  first), so a game marked *reviewed* opens instantly. Turn it off in Engine
  settings. Bad moves are explained by rule-checked motifs (hanging piece,
  fork, pin, back-rank mate, material lost or missed, lost endgame), and
  **Key moments** lists the 3–5 plies where the game turned (rings on the
  graph; K / Shift+K to jump).
- **Retry mistakes:** choose a side; for each of its inaccuracies, mistakes and
  blunders you get the position before the move. Your move is checked live and
  accepted if it loses less than 5 win-percentage points. Hint (highlights the
  piece), Show answer, Next mistake.
- **Explore:** drag any legal move to branch a side line with a live
  evaluation. **Back to game** (or Esc) returns.
- **Keys:** ← → step · Home/End · F flip · Space next key moment · Esc leave line/retry.
- **Engine settings** (header): depth, time per move, MultiPV. Defaults are
  `go depth 16 movetime 1500`, MultiPV 2. Changing them re-analyzes.

## Deploy

- **CI** (`.github/workflows/ci.yml`) runs typecheck, tests and the build on
  every push and pull request. It never deploys.
- **Release** (`.github/workflows/release.yml`) is the only way to production.
  Go to Actions → Release → Run workflow on `main` and choose `patch`, `minor`
  or `major`. It re-runs the checks, runs `npm version` (a commit plus a `vX.Y.Z`
  tag), pushes both, publishes a GitHub release with generated notes, and then
  deploys that tag to Vercel production with the Vercel CLI. The version is
  shown in the lower-left corner of the app.
- **Previews:** Vercel's git integration builds a preview deployment for every
  push to a branch other than `main`, at its own URL. `main` is excluded
  (`git.deploymentEnabled: { "main": false }` in `vercel.json`), so production
  still only ships through the Release workflow. This requires the Vercel
  project to be connected to the GitHub repo (Project → Settings → Git).

One-time setup, in the GitHub repo under Settings → Secrets and variables → Actions:

- secret `VERCEL_TOKEN`: a token from vercel.com/account/tokens
- variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`: from the Vercel project's
  settings (or `.vercel/project.json` after `vercel link`)

Without them the Release workflow still tags and releases, and its deploy job fails naming what is missing.

## How it works

```
src/
  lib/            pure TypeScript, no React
    pgn.ts          PGN tokenizer/parser (main line + clocks), multi-game split
    chesscom.ts     Chess.com public API: archives → recent standard games
    stats.ts        per-game player stats, DB rows, trend/mistake/opening aggregates
    supabase.ts     Supabase client (null when not configured)
    review/         win%, accuracy, SEE, labels, opening book, explanations
  engine/
    uci.ts          typed UCI wrapper (handshake, one search per engine, stop→bestmove)
    score.ts        the single side-to-move → White POV conversion
    pool.ts         clamp(hardwareConcurrency − 1, 1, 4) single-threaded workers
    analyze.ts      cache → terminal positions → pool, streaming, run IDs
    live.ts         one superseding engine for explore/retry
    cache.ts        IndexedDB, keyed by engine + settings + start FEN + moves
  store/          zustand: game, analysis, derived review, ui (side lines), retry,
                  recent (Chess.com list + background quick-accuracy queue),
                  account (auth, linked username, stats sync)
  components/     React UI; Chessboard.tsx is a thin chessground wrapper
  data/openings.json   built from lichess-org/chess-openings (CC0)
```

- **Engine.** Workers load `/engine/stockfish-19-lite-single.js` directly
  (`new Worker`, not bundled). The single-threaded build needs no COOP/COEP.
  Each run has an ID; cancelling sends `stop`, waits for `bestmove`, and drops
  stale results. Loading a new game mid-analysis cancels the old run.
  `lowerbound`/`upperbound` info lines are ignored. Checkmate, stalemate and
  dead positions are assigned without searching.
- **Scores.** cp is clamped to ±1000 and mate counts as ±1000.
  `win = 100 / (1 + e^(−0.00368208·cp))`. `loss = max(0, winBefore − winAfter)`
  for the mover, and 0 when the engine's first choice was played.
  `moveAccuracy = clamp(103.1668·e^(−0.04354·loss) − 3.1669, 0, 100)`. Game
  accuracy is the mean of the volatility-weighted mean and the harmonic mean
  of move accuracies.
- **Labels** (thresholds in `src/lib/review/config.ts`, checked in order) are
  graded in expected points, `100 / (1 + e^(−0.0025·cp))`, a flatter curve
  than win% that was tuned against Chess.com Game Review on club games.
  Book → Forced → Brilliant → Great → Best → Excellent (<2) / Good (<6) /
  Miss / Inaccuracy (<7.4) / Mistake (<15) / Blunder. A Brilliant move needs
  loss < 2, a piece sacrifice (SEE says the opponent can win ≥ 1 point by
  taking a piece, net of what the move captured), win% after ≥ 50, and a
  second-best line below 80 points. A Great move is the engine's first choice
  that either punishes an opponent move that lost ≥ 20 points, or has the
  second-best ≥ 13 points worse and is not a simple recapture. A Miss is a
  move losing ≥ 6 points right after the opponent lost ≥ 10, when the mover's
  best line was worth ≥ 54.
- **Explanations** come from templates that state only facts checked in code:
  missed mate, allowed mate, hanging piece (SEE), material lost along the engine
  line (measured at a quiet point), fork, and missed better move, with the
  engine line and win% as a fallback. They sit behind the `Explainer` interface
  (`src/lib/review/explain.ts`), so an LLM-backed version can be added later.
- **Board.** chessground is created once and updated with `api.set()`.
  Auto-repeated keys disable piece animation, so holding an arrow key never
  queues animations.
- **Offline.** At build time a small Vite plugin writes `dist/sw.js`, which
  precaches every emitted file, including the engine and the opening book.

## Tests

`npm test` runs the unit suites. They cover PGN edge cases, UCI parsing,
White-POV normalization for both colours and mates, terminal positions, the
pool and cancellation, the cache, formulas, label boundaries, SEE and
explanations. Engine-dependent tests replay `src/test/fixtures/morphy-uci.json`,
raw UCI output recorded with:

```sh
node scripts/record-engine.mjs game.pgn src/test/fixtures/morphy-uci.json 16 1500
```

`src/engine/real-engine.test.ts` is the one test that runs the real engine in
Node: it checks the Qb8+ position (mate in 2 with b3b8).

To rebuild the opening book: `npm run build:book` (downloads the TSVs once).

## Licence

GPL-3.0-or-later (see `LICENSE`), as required by Stockfish and chessground.
The opening names come from lichess-org/chess-openings (CC0).
