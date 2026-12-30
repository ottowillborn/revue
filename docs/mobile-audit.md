# Mobile layout audit

Date: 2026-12-30. Build: v0.1.3, the live release at revue-kappa.vercel.app. This session's network
can't reach the live site, so the audit ran the same code (commit 3f73ea6; v0.1.3 differs from it
only by the version number in `package.json`) as a local production build (`npm run build && npm
run preview`) in Chromium with device emulation. The Chess.com API was mocked with two games, one
with a 25-character opponent name.

Devices: iPhone SE (320×568), iPhone 13 (390×664), Pixel 7 (412×839), iPhone 13 landscape
(750×342), iPad Mini (768×1024), desktop 1024×768 and 1440×900.

No page scrolls sideways at any size. Desktop (≥1024 px, two columns) has no layout problems.

## Issues, most important first

| # | Issue | Where | Severity |
|---|-------|-------|----------|
| 1 | **Board is taller than the screen in phone landscape.** The board is 690 px tall in a 342 px viewport; you can never see the whole board and the controls together. The board's height cap (`calc(100dvh - 9.5rem)`) only applies at `lg` (≥1024 px). | Review, phone landscape | High |
| 2 | **The move explanation (Debrief) is below the fold on every phone.** Under the board come the nav buttons, then the Review / Retry switch, then Debrief. Debrief starts at 553 px on a 568 px iPhone SE and at 603 px on a 664 px iPhone 13, so you have to scroll after every move to read what happened. | Review, all phones | High |
| 3 | **The version badge covers content.** It's fixed bottom-left over whatever scrolls under it: Debrief text, the PGN box, list rows. It doesn't block taps, but it overlaps text. | All pages, phones and tablets | Medium |
| 4 | **iOS zooms in when you tap some inputs.** Safari zooms the page when it focuses a field under 16 px: the PGN text box and the three Engine setting fields are 14 px. (The username field is 16 px, which is fine.) | Home, Engine settings | Medium |
| 5 | **Recent-games rows are cramped at 320 px.** Opponent names shrink to "a_…" and "D…" because the rating and both accuracy numbers take fixed width. The second line cuts off ("Dec 29,…", "you 15…"). The list heading wraps against "accuracy: you · opponent". | Home, iPhone SE (some cut-off at 390 px too) | Medium |
| 6 | **Small tap targets.** Move-list cells are 28 px tall; "Show move breakdown", "Defaults" and "Clear saved reviews" are 16 px; the Debrief line chips are about 20 px. The usual minimum is 44 px (Apple) or 48 px (Android). | Review, Engine settings | Medium |
| 7 | **Tablet portrait gets the phone layout.** At 768 px the board fills the width (708 px) and Debrief starts at 957 px of 1024. There's room for two columns. | iPad portrait | Medium |
| 8 | **Eval bar number is clipped.** The score ("0.3", "0.4") is cut off in the narrow eval bar on phones. | Review, phones | Low |
| 9 | **"Retry mistakes (0 · 0)" wraps to two lines** at 320 px, making the switch 60 px tall. | Review, iPhone SE | Low |
| 10 | **Fast tapping Next can zoom on iOS.** Buttons have no `touch-action: manipulation`, so a quick double tap on ▶ can trigger Safari's double-tap zoom instead of two moves. Likely; not reproducible in emulation. | Review nav, iOS | Low |
| 11 | **Nested scroll in the move list.** The move list scrolls inside the page (max 256 px). On touch, a swipe that starts in it scrolls the list, not the page. | Review, phones | Low |
| 12 | **Sticky header takes 53 px**, 15% of a landscape phone screen. | Phone landscape | Low |

## What goes directly under the board on mobile

**The Debrief panel (move label + explanation).** On a phone the core loop is: tap ▶, look
at the board, read what the move was and why. Debrief is the only section that answers that
for the current move, and it's the thing you need after every tap. The others are glance-once
or occasional:

- **Eval graph:** an overview of the whole game, and handy for jumping. Useful, but it doesn't
  change as you step. Second.
- **Findings (accuracy, counts):** read once per game. You've usually already seen the accuracy
  on the games list.
- **Review / Retry switch:** used once or twice per game. It currently sits in the most valuable
  spot and pushes Debrief off screen.
- **Move list:** mostly for jumping to a move; the graph and nav cover most of that.

Recommended phone order: board → nav buttons → **Debrief** → eval graph → Findings → Review /
Retry switch → move list. Desktop stays as it is.

To keep board + nav + Debrief on one phone screen (about 664 px tall on an iPhone 13), the
Debrief should also be compact on phones: label line plus one or two lines of explanation,
with the engine line behind a tap.

## Suggested fixes

1. Cap the board's height at every size, not only `lg`, so board + nav fit the viewport; in phone
   landscape put the board and the side panel in two columns.
2. Reorder the phone layout as above (Debrief first, mode switch lower).
3. Move the version into the header (or footer only), so it never overlaps content.
4. Make all inputs at least 16 px on touch screens.
5. Recent-games rows: drop the rating on small screens or move the accuracy to its own line.
6. Raise tap targets to at least 44 px on touch (move cells, links, chips).
7. Use the two-column layout from `md` (768 px) up.
8. Add `touch-action: manipulation` to buttons; widen the eval bar or hide its number on phones.

## Status: fixed (2026-12-30)

All twelve issues are fixed on `claude/stoic-dijkstra-gtkgsn`. Re-running the same audit afterwards:
no sideways scroll at any size, no tap target under 32 px and no input under 16 px on touch
screens, and the whole board plus its controls fit on screen everywhere.

| # | Fix |
|---|-----|
| 1 | The board is capped by the viewport height at every size. Phones held sideways get the two-column layout, with the board pinned while the side column scrolls, a slimmer header and player bars, and full-width nav buttons. The whole board and controls now fit in 342 px. |
| 2 | Phone order is now board → nav → Debrief → eval graph → Findings → Review / Retry → moves (both orientations). Debrief starts at 479 px on an iPhone SE and is fully visible on an iPhone 13. In Retry mode the Retry panel sits under the board. Desktop order is unchanged. |
| 3 | The version moved into the sticky header, next to the logo. |
| 4 | Inputs are 16 px on touch screens. |
| 5 | Rows show W / L / D instead of the word, drop "you 1500" and use tighter spacing on small screens. The heading wraps cleanly. |
| 6 | Touch screens get at least 40–44 px targets on move cells, links, chips, tabs, header buttons and nav buttons. |
| 7 | Tablet portrait keeps one column (two columns at 768 px would shrink the board to about 360 px) but caps the board so the Debrief is fully on screen: it now ends at 952 px of 1024. |
| 8 | The eval bar is wider on phones, so the number fits. |
| 9 | The Retry tab reads "Retry (0 · 0)" below 360 px wide and never wraps. |
| 10 | Buttons, links and tabs use `touch-action: manipulation`. |
| 11 | The move list no longer scrolls inside the page on phones; it only does on desktop. |
| 12 | The header is slimmer on short screens. |

On phones the Debrief also got more compact: the engine line's move chips are hidden and
**Play line** steps through it on the board.
