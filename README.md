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
  MultiPV 1), one game at a time, the ones on screen first, so its accuracy
  (you · opponent) fills in on the list. Click a game for the full review at your
  engine settings; the board starts from your side. The queue pauses while a
  game is open and resumes when you come back. Quick results are cached like
  full ones, so a revisited list fills in at once. The username is remembered
  in `localStorage`.
- **Filter and sort:** by result, time control, date played, your
  accuracy and colour; sort by date, accuracy or opponent rating. Kept while you
  open games, reset when another player is listed. On the dashboard they cover the
  stats below it as well.
- **Flags:** the flag on a game's row marks it to look at later; the flag button
  above the list shows only those. Flagged games stay listed after newer ones
  push them out of the latest 20. Kept in this browser (`localStorage`).
- **Flag from Chess.com:** a browser extension offers **Flag for ReVue** and **Review
  now** when a game ends. See [Browser extension](#browser-extension).
- **Account (optional):** with a Supabase project configured, ReVue centres
  on your account. Signed out, home explains it and offers sign-up (email and
  password). Signed in, it asks once for your Chess.com username, then home is
  your dashboard: ratings, summary, your recent games (each analyzed in the
  background and saved as one stats row), accuracy over time, mistakes per
  game by phase, and results per opening, all filterable. **Analyze** in the header looks up any other player or takes a PGN.
  Setup: [docs/supabase.md](docs/supabase.md). Without a project, home is the
  plain search-and-paste page.
- **Tutorial:** a new account gets a six-step tutorial on its first visit home,
  with a board to step through and a mate to find. It is shown once per
  browser; Settings → **How ReVue works** replays it.
- **Dashboard analytics:** rating over time (all, or a tab per time control), accuracy by
  result and by opponent strength (±50), accuracy per phase beside the mistake
  profile, time management from the PGN clocks (how often you reach time
  trouble, errors and accuracy under pressure, seconds per move by phase;
  games without clocks are skipped), and "What you keep doing": plain-sentence
  patterns shown only when 8+ games show a clear difference.
- **Import:** paste, drop a `.pgn`, open a file, or load the sample game
  (Morphy's Opera game). Clock comments (`[%clk]`), variations, NAGs, custom
  start positions (`[FEN]`, or a FEN on its own) and multi-game files (pick one)
  are supported. A file can be dropped anywhere on the page.
  Bad input gets an error naming the problem, e.g. the first illegal move, or
  that the game is a variant.
- **Review:** the board is usable immediately; the graph and labels fill in as
  positions finish. The eval bar, badges on the destination square, best-move
  arrow, graph (hover to preview, click to jump), labelled move list, **Debrief**
  panel (what went wrong, the better move, one takeaway, and buttons that play
  either line on the board with arrows; win chances and full lines are under
  **Details**) and **Findings** (accuracy, label counts, opening). A label is
  shown only once it is final; tap it for what it means. A bad move whose better
  alternative was a quiet one with no point in sight is tagged **Hard to find**:
  the label and accuracy stay, but it is left out of Train and only fills spare
  room in Key moments.
- **Ready before you open it:** once the games on screen have their quick pass,
  the queue runs the full review at your engine settings from the top of the
  list down (only while the tab is visible; games you scroll to get their quick
  pass first), so a game marked *reviewed* opens instantly. Filtering or sorting
  by accuracy runs every quick pass first. Turn it off in Engine
  settings. Bad moves are explained by rule-checked motifs (hanging piece,
  fork, pin, back-rank mate, material or a pawn lost or missed, a piece chased,
  castling given up, lost endgame); when none applies, the review says so.
  **Key moments** opens with your three biggest mistakes at most and one move
  done well (rings on the graph; K / Shift+K to jump), with your opponent's a
  click away. Your side is known for listed games, and for pasted ones when your
  username is in the PGN.
- **Retry mistakes:** starts on your side (or choose); for each of its inaccuracies, mistakes and
  blunders you get the position before the move. Your move is checked live and
  accepted if it loses less than 5 win-percentage points; a wrong try says why. Hint (highlights the
  piece), Show answer, Next mistake.
- **Train:** each listed game's quick pass (and a finished full review) turns
  the listed player's mistakes, misses and blunders into puzzles, and their
  first slip in the opening (leaving the book, or losing a mistake's worth in
  the first 12 moves) into a drill. Find the best (or book) move, or show the
  solution; a move the engine finds as good as the best one counts too, and so does any mate; the line then plays on. Leitner spaced repetition: wrong comes back
  tomorrow, right in 1, 3, 7, then 21 days; sessions of up to 10 due items.
  Kept in this browser's IndexedDB (`revue-train`), with or without an account.
  **Puzzles by kind** sorts them into missed mates, missed crushing blows (the best
  line won more than a pawn, or forked), missed defensive tactics, hanging pieces,
  endgames and better moves, each with its own session (`src/lib/train/themes.ts`);
  the list below can be narrowed to one kind. Each puzzle also records what went
  wrong; the most frequent kind of mistake found in three or more games heads
  "What you keep doing" on the dashboard.
- **Learn an opening:** under Train, or from the dashboard's Openings table.
  Pick any of the named openings (or search for a variation, like Najdorf) and a side; each new line is shown move by
  move, then you play it from memory while the app answers. Lines come back on
  the same schedule as the puzzles. The most played lines come first, and lines
  that leave your side clearly worse are left out. Progress is kept in this
  browser. The lines (`src/data/lines.json`) come from lichess-org/chess-openings
  and play counts from the Lichess database, built by `scripts/build-lines.mjs`.
- **Puzzles:** an endless feed, one puzzle per screen. Swipe up, scroll, or press ↓
  or Space for the next. 10,000 puzzles from the Lichess database in files of 100 rating
  points (`src/data/feed`, built by `scripts/build-feed.mjs`), picked so you solve
  roughly three in four: a hidden rating follows your answers, two misses in a row bring an
  easier one, and every twelfth is a tough one. Every third puzzle is one of your
  own mistakes while any are due, and counts for its schedule in Train. One try
  each; swiping past costs nothing. The filter button starts a feed of only your
  mistakes, only Lichess puzzles or one kind (forks, checkmates, endgames…,
  `src/lib/feed/filter.ts`), easier or harder than your level if you like. The
  choice is remembered. Counts your solves in a row. Needs no account;
  your level is kept in this browser.
- **Find a game:** describe what happened (“I ran the king”, “won with 2 seconds
  left”, “smothered mate in the Sicilian last year”) and get the games where it
  did, each opening at that move. The first search reads the player's whole
  Chess.com history, newest month first, and keeps it in this browser's IndexedDB
  (`revue-history`); later ones only read what is new. The text is matched to
  known moments in the browser (`src/lib/moments/query.ts`) and shown as
  chips to remove or switch sides; words it can't look for are named.
  Results are newest first, with filters for result, colour, time control and date; what the text
  says about those shows there too, and the filters stay on for the next search. Moments are found from the moves and clocks
  (`src/lib/moments/detect.ts`); brilliant moves, and comebacks that don't show in
  material, only in games the engine has analyzed.
- **Basic checkmates** (on Train)**:** two rooks, queen, rook, two bishops, and bishop and
  knight, each against a king alone, from a new position every time. The king
  answers by itself: of the engine's moves that hold out longest it takes the most
  awkward one (attacking a loose piece, setting up a stalemate), and not always the
  same. The **?** beside each says how it is done. Hints and take-backs are there,
  but only a mate without them counts as your best (`src/lib/mates/mates.ts`).
- **Ladder (signed in only):** 250 puzzles from the Lichess database, not from
  anyone's games, in 25 rungs of 10 from easy to hard. Solving one earns 100
  points plus up to 100 for speed: the full bonus within 5 seconds per move to
  find, none after 60. A wrong move adds 10 seconds; showing the solution
  earns 0 and moves on. Each puzzle counts once. Results are saved to the
  account; one that can't be sent waits in `localStorage` and is retried, and
  the clock of an unfinished puzzle survives leaving or reloading.
- **Material:** each player's bar shows the pieces they have taken and, for the
  side ahead, by how many points, in side lines and retries too.
- **Explore:** drag any legal move to branch a side line with a live
  evaluation. On every board, the king can also castle by being dropped on its
  rook, or by clicking the king and then the rook. A pawn reaching the last rank asks
  which piece it becomes. **Back to game** (or Esc) returns.
- **Keys** (review screen; `?` lists them): ← → step · Home/End first/last ·
  ↑ ↓ previous/next mistake (the side at the bottom, or either side if it made
  none) · k / Shift+K next/previous key moment · Space auto-play on/off (in
  retry: next mistake) · F flip · Esc leaves a side line or retry, else goes
  back to the list. Off while typing in a field or while a dialog is open.
- **Settings** (header): board theme (Brown, Blue, Green, Slate, Purple;
  applied at once, remembered in `localStorage`), engine depth, time per move,
  MultiPV (defaults `go depth 16 movetime 1500`, MultiPV 2; changing them
  re-analyzes), and **Install app** when the browser offers it (on iOS Safari:
  Share → Add to Home Screen).
- **Back and reload:** the browser's or phone's Back closes a game, ends a
  session or leaves a page, and a reload returns to the same page (and move).
  Kept in `history.state`, not the URL.
- **Small things on your page:** each rating's change over the last 30 days, a dot
  on games played since your last visits that you haven't opened, accuracy
  tinted when it is 3+ points above or below your average, the number due on
  the Train icon, a day streak for training (kept in this browser), and your win
  or loss streak by your name in the header (`W3`, `L2`; from two games in a row,
  any time control, ended by a draw, counted over your 20 latest games).
- **Replay:** a finished puzzle can be retried at once, and played again any time
  from Train's list or a ladder rung. The first ladder score stays, and practising
  before an item is due only changes its schedule if you miss it.
- **Step through a finished puzzle:** ‹ › or ← → go back and forward through its
  moves (Train, opening lines and the ladder).
- **Try other lines:** once a puzzle, opening line or ladder puzzle is finished,
  move any piece, for either side, from any of its positions. The engine labels
  and explains each move and draws its best reply; **Back** (or Esc) returns.
  While solving your own puzzles, a wrong try says why it fails without giving
  the answer away. Unfinished ladder puzzles get no engine help.
- **Move sounds:** synthesized in the browser; Settings turns them off.
  **Extra sounds** (off by default) swaps in recordings for check and mate, and
  plays one when you step onto the last move of a game the player won or lost
  (when the player is mated, it replaces the mate one).
  The files are in `src/assets/sounds`, assigned in `src/lib/clips.ts`.
- **Recent games:** each game says how it ended (checkmate, resignation,
  timeout…). The last fetched list shows at once and new games are added
  on top when Chess.com answers. An open list checks again every 5 minutes, and
  when you come back to the tab; sooner after a check that failed.
- **Offline:** the last fetched list and every game you open or paste are kept
  in `localStorage`. Without a connection (or when Chess.com doesn't answer)
  the list shows those saved games, marked *Offline — showing saved games*;
  they open with their cached evaluations and the local engine.

## Browser extension

`extension/` is a Manifest V3 extension for Chrome, Edge, Brave and other Chromium
browsers on a computer. It has no build step:

1. Get the folder: this repo's `extension`, or unzip
   [revue-extension.zip](https://github.com/ottowillborn/revue/releases/latest/download/revue-extension.zip),
   which the Release workflow attaches to every release.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. **Load unpacked** → choose the folder.
4. Reload any open Chess.com and ReVue tabs.

Next to the logo, **Get the extension** gives the same steps until it is installed,
and then says **Extension installed**.
Loaded this way it doesn't update by itself: replace the folder's files and reload it in
`chrome://extensions`. ReVue says **Extension update available** when the installed one is
older than the `version` in `extension/manifest.json`, so raise that with every change to it.

When a game on chess.com ends, a prompt with the blinking eye offers **Flag for
ReVue**, with Undo. The flag waits in the extension's storage until ReVue is open in
the same browser (production, or `http://localhost`), which then saves it and lists
the game as flagged. Nothing is sent anywhere else. If you reload the game's page before
answering, the prompt comes back for up to 10 minutes after the game ended.

**Review now** opens the game in a new ReVue tab straight away. The extension reads it
from the address Chess.com's own game page uses (`/callback/live/game/<id>`), which is
undocumented but has the game as soon as it is over. If that stops working, ReVue
looks the game up in the public API under your username, which can take a few minutes
to list it. Only finished games are ever read.

Games against bots have no public record, so there is no prompt. ReVue can't review
variants, so neither button does anything useful after one.

The end of a game is recognized by Chess.com's dialog, any class starting
`game-over-modal` (`GAME_OVER` in `extension/chesscom.js`). If the prompt stops
appearing, check that first.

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
    ladder/         puzzle ladder: points, rungs, unsent results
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
  data/ladder.json     picked from the Lichess puzzle database (CC0)
```

- **What is cached.** Evaluations go to IndexedDB per game and engine settings, also
  part-way through, so a reload carries on where it stopped. The newest 1,000 or so are kept. What the list shows of
  each analyzed game (accuracy, stats, *reviewed*) is in `localStorage`
  (`src/lib/analyzed.ts`), so a reload doesn't rebuild the reviews. A release that
  changes the review code rebuilds them once, from the cached evaluations.
- **Engine.** Workers load `/engine/stockfish-19-lite-single.js` directly
  (`new Worker`, not bundled). The single-threaded build needs no COOP/COEP.
  The `.wasm` is downloaded once and handed to every worker. One that crashes or stops
  answering is replaced and its position searched again.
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
  taking a piece, net of what the move captured and can capture in return), win% after ≥ 50, and a
  second-best line below 80 points. A Great move is the engine's first choice
  that either punishes an opponent move that lost ≥ 20 points, or has the
  second-best ≥ 13 points worse and is not a simple recapture. A Miss is a
  move losing ≥ 6 points right after the opponent lost ≥ 10, when the mover's
  best line was worth ≥ 54.
- **Hard to find** (`src/lib/review/hard.ts`) needs all of: the better move is no
  capture, check or promotion, and does nothing checkable within 4 plies; the
  move played doesn't hang something, run into a mate in 2, a fork or a pin, or
  lose material within 6 plies; and the second-best line is ≥ 6 points worse. The quick pass has no
  second line, so Train gets the verdict once the background full review is done.
- **Explanations** come from templates that state only facts checked in code:
  missed mate, allowed mate, hanging piece (SEE), material lost along the engine
  line (measured at a quiet point, and still lost after any recapture), fork and
  so on (`src/lib/review/explain.ts`). Taking back what was just taken is never
  called winning it. What the better move does comes from
  `purpose.ts`; takeaways and the kinds counted across games from `causes.ts`.
- **Board.** chessground is created once and updated with `api.set()`.
  Auto-repeated keys disable piece animation, so holding an arrow key never
  queues animations.
- **Offline.** At build time a small Vite plugin writes `dist/sw.js`, which
  precaches every emitted file, including the engine and the opening book; the
  **Extra sounds** are kept once they have been fetched. An update only downloads
  the files that changed, and the version before is kept for tabs still on it.
  `public/manifest.webmanifest` (id, scope, 192/512 icons plus maskable
  variants) makes it installable; `public/icon-maskable.svg` is the source of
  the maskable PNGs (the eye inside the 80% safe zone).
- **Loading.** Each page's code is its own chunk (`src/components/lazyPage.tsx`), loaded
  when first shown or once the first page is idle. If a chunk is gone after a release,
  the tab reloads once, on the same page. `vite.config.ts` leaves out the parts of
  supabase-js the app doesn't use (`src/lib/supabaseUnused.ts`).
- **Headers.** `vercel.json` sets a Content-Security-Policy that allows only this site,
  api.chess.com and `*.supabase.co`. A new host, or a Supabase custom domain, has to be added there.
- **Board themes** are two CSS custom properties per theme on
  `[data-board-theme]` (`src/index.css`, mirrored in `src/lib/boardTheme.ts`)
  painted as a conic-gradient checker, so no images are loaded.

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
`npm run build:ladder` picks the ladder's puzzles again from the Lichess dump on
stdin (command in `scripts/build-ladder.mjs`); progress is keyed by puzzle id, so this changes the ladder for
players already on it.

## Licence

GPL-3.0-or-later (see `LICENSE`), as required by Stockfish and chessground.
The opening names come from lichess-org/chess-openings (CC0) and the ladder's puzzles from the Lichess
puzzle database (CC0).

- **Pieces:** only cburnett, as shipped inside `@lichess-org/chessground`
  (Colin M.L. Burnett, GPLv2+ / CC BY-SA 3.0, compatible with this GPL-3.0
  app). No second set is bundled: the npm piece-set packages checked either
  carry non-commercial licences (Staunty in `cm-chessboard`, CC BY-NC-SA 4.0),
  repackage cburnett, or redistribute sets with unclear provenance under a
  blanket MIT licence.
- **Board themes and icons** are this project's own (CSS colours; the eye
  icon), under the same licence.
