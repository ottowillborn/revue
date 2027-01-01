# Feature notes

Working notes, started 2027-01-01. Both features are built; the README says how they work. What
follows is the plan they were built from.

## Status

Decided, following the recommendations below:
- "Ran the king" is your own king, with the side switchable on the chip. Walks in games you lost rank lower.
- Search covers any listed player, one at a time.
- The feed is what the header's Puzzles link opens; Train and Ladder are linked from it. It works signed out. No timer.

Differs from the plan:
- A solved puzzle stays until you swipe: moving on by itself was tried and taken out.
- Words a search can't use are named, and never quietly dropped.
- Comebacks and lost leads are also judged by material, so they work without the engine.
- A swipe also works from empty squares of the board; only touching a piece doesn't scroll.
- Extra moments: queen lost, king and queen fork, bishop sacrifice on h7, two queens, quick win, very long game, stalemate,
  piece and exchange sacrifices, endgames by kind, discovered and double checks, en passant.

Not built:
- The language model fallback, and recording phrases that match nothing. Nobody would see a record kept in the browser.
- Measuring puzzles per session, days returned and solve rate on repeated own mistakes.
- Engine moments for games analyzed before this was released: they count once analyzed again.

Still to check: the swipe on a real phone, and the history import against the live Chess.com API
(the build machine is blocked by it; it was tested with a stand-in).

## 1. Find a game by describing a moment

> "find me a game where I ran the king"

Type what you remember; get the games where it happened, each opening at that move.

### What exists

- A parsed game has every move with piece, squares, capture, FEN before and after, and clock
  (`Ply` in `src/lib/types.ts`). Most moments can be found from that alone, without the engine.
- Detectors to reuse: forks, pins, back-rank mates, hanging pieces, endgames
  (`src/lib/review/motifs.ts`), sacrifices (`sacrificeAmount` in `review.ts`), how a game ended
  (`src/lib/ending.ts`).
- `GameFilter` already covers result, colour, time control, date and accuracy.

### What is missing

- **History.** The list loads 20 games and reads at most 3 monthly archives
  (`src/lib/chesscom.ts`). Search is only worth having over all of them, so it needs a background
  import: one month at a time (Chess.com may limit parallel requests), stored in IndexedDB.
  Finished months don't change, so each is fetched once.
- **Moment index.** Run the detectors once per game and store `{ gameId, tag, ply, side, strength }`.
  Version it, so a new detector re-indexes. Run it in a worker.

### How a search works

1. Text → structured query: `{ moments: [{ tag: 'king-march', side: 'me' }], filter: { outcome: 'win' } }`.
2. Query → index lookup, ranked by strength, then newest.
3. Show what was understood as removable chips (`King march` `You` `Won`), so a misread is easy to fix.
4. Each result: small board at the moment, one line of why ("Your king walked e1 to g6, moves 24–33"),
   tap to open the review there.

### First moments

| Moment | Example phrases | Rule, to tune on real games | Engine |
|---|---|---|---|
| King march | "ran the king", "king walk" | King reaches its 5th rank or beyond with queens still on | No |
| King hunt | "chased his king" | The other king is driven out by a run of checks | No |
| Queen sacrifice | "sacked my queen" | Queen given up for clearly less, not won back in the next few moves | No |
| Underpromotion | "promoted to a knight" | Promotion to anything but a queen | No |
| Mate pattern | "back rank", "smothered mate" | Final position | No |
| Opposite castling | "castled opposite sides" | Castling moves | No |
| Time scramble | "won with 2 seconds left" | `clockMs` | No |
| Comeback / throw | "came back from losing", "threw a win" | Win chance crosses two thresholds | Yes |
| Brilliant move | "my best move" | Review label | Yes |

Engine moments only cover analyzed games; the results must say so ("searched 84 of 1,210 games").

### Understanding the text

- **A: phrase matching in the browser.** Synonyms per moment plus filter words. Free, instant,
  offline, private. Fails on unusual wording.
- **B: a language model turns the text into the query.** Handles any wording, but needs a server
  function to hold the key, costs money per search and needs a connection. Send only the typed text,
  never games. The README's "analysis never leaves the browser" stays true, but its list of network calls changes.

Recommended: ship A. Record phrases that match nothing (locally), and add B as the fallback only if
there are many. Both produce the same query, so nothing else changes. The detectors limit what can be
found either way: B can't find a moment nobody indexed.

**Open**
- Does "ran the king" mean your own king marching, or chasing theirs? Assumed: your own, with
  king hunt offered as a chip.
- A forced king walk (you were being mated) matches too. Show it, or only ones you survived or won?
- Your own games only, or any username?

## 2. Puzzle feed

Endless puzzles, one per screen: solve, swipe, next. The goal is "one more".

### What exists

- Two players to build from: `TrainSession.tsx` (own mistakes) and `LadderPlay.tsx` (Lichess), on a
  shared `PlayBoard`.
- Spaced repetition, a day streak, sounds, move feedback, and step-through of finished puzzles.

### What breaks the flow today

- Train stops after 10 due items; the ladder has 250 puzzles in total, each scored once.
- Every puzzle needs a press of Next.

### The feed

- **One puzzle fills the screen**; the next one is already rendered below, so there is no wait.
- **Solved:** a short flash and sound, then it moves on by itself after about a second. Touching
  the screen cancels that, for anyone who wants to look.
- **Missed:** the answer plays out, then you swipe. No dead-end screen.
- **Swipe past anything.** A skip isn't a miss and doesn't touch the schedule; the puzzle may come back later.
- **The mix is the hook.** Mostly Lichess puzzles near your level, with your own mistakes mixed in:
  "You missed this against *opponent*, 3 weeks ago". No other puzzle app has those. Due ones go first.
- **Difficulty moves with you.** Aim for about 75–80% solved: a hidden rating goes up and down per
  puzzle, with an easy one after two misses in a row and an occasional hard one marked as such.
- **Reward:** a combo counter for solves in a row, a personal best, and milestones at 5, 10 and 25.
- **On return:** open straight on a puzzle, with no menu first.

### Hard parts

1. **Swiping against dragging pieces.** The board fills most of a phone's width and a drag on it moves
   a piece. Swipe only from outside the board, and leave room under it for a thumb. Prototype this
   first, on a real phone: if it feels wrong, the feature fails. Desktop: wheel, ↓ or Space.
2. **Puzzle supply.** 250 puzzles are 24 KB, so 10,000 would be about 1 MB before compression. Split
   them into files by rating, and load and cache them as needed to keep offline use. Extend
   `scripts/build-ladder.mjs` into a new output; don't touch `ladder.json`, progress is saved by its ids.
   Keep the Lichess themes, which the ladder drops, for variety.
3. **Only mount the current board and its neighbours**, or memory grows with every swipe.
4. **History.** The feed is one page to the Back button, not one entry per puzzle (`src/store/nav.ts`).

### Addictive, without making it worse

- Keep: fast restarts, combos, personal bests, your own games as content.
- Avoid: lives, guilt notifications, paying to continue. They make people leave, and don't improve play.
- Measure **puzzles per session** and **days returned**, next to **solve rate on repeated own
  mistakes**. If the first two rise and the last doesn't, it is a slot machine, not training.

**Open**
- Does the feed replace Train's session, or sit beside Train and Ladder? Recommended: make it the
  default way in, and keep both others.
- Signed out too? Recommended: yes; the Lichess puzzles need no account.
- Timer: none, or an optional rush mode? Recommended: none at first.

## Order

1. Feed prototype: swipe and auto-advance on the existing 250 puzzles. Settles the biggest risk cheaply.
2. Larger puzzle set, adaptive difficulty, own mistakes mixed in.
3. Game history import. Useful beyond search: more stats and more puzzles for the feed.
4. Moment index with the no-engine moments, phrase matching, results.
5. Engine moments; the language model only if phrases often miss.
