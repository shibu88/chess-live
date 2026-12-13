# Game-viewer UI upgrades — design

Date: 2026-11-28
Status: awaiting approval
Scope: the game viewer (`#/t/{tourId}/{roundId}/{gameId}`) only. No API, routing, or home/tournament changes.

## 1. Intent & why

The game viewer works but reads as a static "stepping through a PGN" tool. The six
changes make it feel like Lichess's broadcast + analysis board: a one-switch engine
with a live eval number, a compact move view that fits on one screen with the nav
controls always reachable, the ability to grab a piece and explore your own lines
(full variation tree), the result shown when a game ends, and player bars with real
headshots in a rounded card. The reference screenshots the user supplied are all
Lichess broadcast UI; the target look is "like Lichess".

## 2. Goals / non-goals / anti-goals

**Goals**
1. One green/grey slide switch replaces the *Analyze* + *Analyze all moves* buttons; ON = evaluate every played move (fills the list) **and** run live analysis of the shown position, with the current position's eval shown as a live number beside the switch.
2. Compact move view: while following the game, show only the last ~7 plies, not the whole game.
3. Nav arrows (`⏮ ◀ ▶ ⏭` + flip) always visible regardless of move-list scroll; engine + moves + arrows fit on one screen (best-effort on mobile).
4. Explore mode: drag/drop (and click-click) pieces to play your own moves from any position, recorded as a full Lichess-style variation tree (branch anywhere, nested sub-lines, promote, delete). With analyze on, the eval bar/number follow the explored position.
5. Game result shown under the move list when finished (`½–½ · Draw`, `1–0 · White wins`, …).
6. Player bar: rounded card with a photo (Lichess broadcast headshot), title, name, rating, flag, and clock/result.

**Non-goals**
- No engine/opening/cloud-eval beyond the existing local Stockfish.
- No saving/sharing of user variations (session-only, cleared on reload — like Lichess for an anonymous viewer).
- No changes to the home timeline, tournament page, game list, or API layer (beyond reading the already-fetched `photos` field).
- Not hunting external "stock photos" of players (copyright + wrong-person risk); photos come only from Lichess's broadcast `photos` map.

**Anti-goals (would make this a failure even if it "works")**
- Breaking live-follow: a new broadcast move must still appear within seconds, and must not yank the board away while the user is exploring a variation.
- Breaking the existing eval-bar / MultiPV behavior or the §4.3 board correctness (square colours, last-move, check glow).
- Adding a dependency, backend, token, or secret. Rendering any untrusted text via `innerHTML`.

## 3. Constraints

- **Stack (unchanged):** Vite + plain ES-module JS + CSS; `chess.js`, `flag-icons`, Stockfish 19 lite in a Worker. No new libraries — so the variation tree is built on `chess.js`, not chessops.
- **API/data rules (unchanged):** all data via `src/api/lichess.js`; one request at a time; no polling. Player names/photos are untrusted — render via `textContent`/`createElement`, never `innerHTML`.
- **Photos:** endpoint E already returns a `photos` map; `getRound` returns the raw E object, so `e.photos` is available in `game.js` with no API change. Shape confirmed against live data: `{ "<fideId>": { small, medium, ... } }`, URLs on `https://image.lichess.org/...`. Many events (e.g. junior) have an empty map → placeholder needed. **Builder must verify any CSP `img-src` allows `image.lichess.org`** (and only use photo URLs that start with `https://image.lichess.org/`; otherwise fall back to the placeholder).
- **One-screen on mobile is best-effort:** board + two bars + engine + moves + arrows is tall. The move area is the single scrolling element; the page itself should not need scrolling on desktop and should stay as short as possible on a 375px phone. This is explicitly a "get it as tight as possible", not a hard guarantee.
- Each phase ends with `npm run build` passing and a Review section appended to `tasks/todo.md` (project rule). This design doc is the umbrella; each phase gets its own `tasks/todo.md` checklist when it starts.

## 4. Approaches considered (for #4, the variation tree)

The other five features are localized edits; the one architecturally significant choice is how to model variations. Today navigation is an integer `state.ply` indexing parallel arrays (`fens[]`, `sans[]`, `lastMove[]`, `check[]`, `clockWhite/Black[]`, `evals[]`), and a live update replaces `parsed` and bumps `n`.

- **A — Hybrid (arrays + side tree).** Keep the flat arrays for the live mainline; hang user variations off a separate structure. Least change to the live path, but two parallel models — nested sub-lines, promote/delete get messy at the seam, and bugs hide there. Rejected.
- **B — One game tree (CHOSEN).** Replace the index model with a node tree built with chess.js. Mainline = chain of first-children; a user move appends a child (a variation); nesting/promote/delete are natural. Live updates extend the mainline chain while keeping variations hanging off existing nodes. Complexity is localized to a new `src/lib/gameTree.js` + a rewritten move-list renderer. Only option that gives true Lichess behavior cleanly without a new dependency.
- **C — Add chessops.** Lichess's own library models this perfectly, but it's a new dependency (against the stack rule) and B reaches the same place without it. Rejected.

**Decision: B.** Confirmed with the user.

## 5. Per-feature design

### Phase 1 — Player bar + photos (#6)
- `game.js`: pass `e.photos` (map) into the player-bar renderer along with each `player` (which carries `fideId`, `fed`, `title`, `name`, `rating`).
- `playerBar.js` / `playerBar` DOM: add a circular avatar at the left of the existing `.pb-left`. Avatar src = `photos[player.fideId]?.small` (or `.medium` for crispness on hi-dpi) **only if** it starts with `https://image.lichess.org/`; else a placeholder (player initials in a neutral circle). `img` with `loading="lazy"`, `referrerpolicy="no-referrer"`, `alt=""`, `draggable=false`.
- Rounded card: increase `.player-bar` corner radius and give it a slightly raised, pill-ish look matching `Untitled.png`; keep flag · title · name · rating on the left line, clock/result on the right. Avatar ~40–44px.
- Mobile: unchanged layout, avatar scales.
- Done when: a round that has photos shows headshots; one without shows initials; names still via `textContent`; build green.

### Phase 2 — Engine toggle switch + live eval (#1)
- Replace `.analyze-btn` and `.analyze-all-btn` with a single slide **switch** (styled checkbox: green track ON, grey OFF) in an engine header row: `[switch]  [big eval number]  …  [SF 19 lite · Depth N]`, mirroring the screenshots.
- The big eval number (`.eval-text`) is the **shown position's** eval, updating live from line 1 — moved up beside the switch. The MultiPV lines and eval bar keep their current behavior.
- Toggle ON:
  1. Start live analysis of the shown position immediately (headline number + 3 lines + eval bar) — existing `scheduleAnalyse` path.
  2. Also kick off a one-pass **analyze-all** sweep (depth 12, MultiPV 1) that fills the move-list evals — existing `analyzeAll`, now triggered by the switch instead of its own button. It yields to the live analysis (existing `allRunning` pause/resume logic) and is cancelled if the switch goes OFF.
- Toggle OFF: stop the engine, hide the eval bar, clear the headline number — existing teardown.
- Keep the existing stale-FEN guard and 150ms debounce.
- Done when: flipping the switch on from the start position shows ~+0.2…+0.4 live, the list fills with per-move evals, and flipping off tears down cleanly; build green.

### Phase 3 — Pin nav arrows + one-screen layout (#3)
- Make the right column a flex column whose height tracks the board/viewport: engine box (auto height, compact) + a **sticky controls bar** + the move list as the single `flex:1; overflow-y:auto` element. Controls (`⏮ ◀ ▶ ⏭ ⇅`, plus the result footer from Phase 4) stay visible while the move list scrolls. Matches `freez.png` (controls pinned, list scrolls).
- Desktop: the whole `.game-view` should fit without page scroll at a normal laptop height; only the move list scrolls internally.
- Mobile (<900px): keep the §5.4 stack order; make the move list the one scrolling element and keep everything else compact. Best-effort no-scroll (see constraints).
- "move chart" in the request is read as the move list (builder's-call interpretation; noted below).
- Done when: with a 100+ move game, the arrows never scroll out of view and the page doesn't scroll on desktop; build green.

### Phase 4 — Compact move window + result footer (#2, #5)
- Compact window (following view only): render a window of the last ~7 plies ending at the current ply (current ply always included). `⏮`/`End`/`Home` and `←`/`→` still navigate; stepping moves the window. The full list appears in explore mode (Phase 5). Exact window size tunable by the builder.
- Result footer (#5): below the move list, when the game is finished, show the result + word: `1–0 · White wins` / `0–1 · Black wins` / `½–½ · Draw`, in the §4.1 result colours, styled like `move show.jpg`. Hidden while ongoing/unstarted.
- Done when: a live/followed game shows only the last few moves; a finished game shows the result line; build green.

### Phase 5 — Full variation tree + explore mode (#4)
- **New `src/lib/gameTree.js`:** node = `{ id, parent, children[], san, uci, from, to, fen, check, clkWhite, clkBlack, eval, ply }`. `buildFromParsed(parsed)` creates the mainline chain from the existing arrays. Helpers: `mainlineTip(root)`, `pathTo(node)`, `addMove(node, chessMove)` (reuse existing child or append a variation), `promote(node)`, `promoteToMainline(node)`, `deleteFrom(node)`, `reconcileMainline(root, newParsed)` (extend the mainline with new live moves, preserving variations hung off existing nodes; if nodes diverge from a correction, re-key the mainline while keeping orphaned user lines attached where possible).
- **`game.js` navigation:** replace `state.ply` with `state.node`. `go(prev/next)` walks the current line; `Home`→root, `End`→mainline tip, `←/→` step, `f` flip. Live-follow: if `state.node` is the mainline tip, advance to the new tip on update; if the user is in a variation (off mainline), stay put and show the red `● Live` jump button.
- **Board interactivity (`board.js`):** add drag/drop + click-click. On a drag/drop or two-click that is a legal move from the shown node's FEN (validated by `chess.js`), call `addMove`; if it's a promotion, show a small Q/R/B/N picker. Legal-move hints (dots) optional. The board must not auto-advance while a drag is in progress.
- **Move list (rewrite `moveList.js`):** render the tree — mainline inline (compact window on mainline, full on a variation), variations shown Lichess-style indented/parenthesized under their branch move, current node highlighted, click any node to jump. Per-move eval shown when known (PGN `[%eval]`, analyze-all, or a node eval captured during explore).
- **Variation ops:** right-click a variation move → context menu: *Promote*, *Make mainline*, *Delete from here*. (Minimal set; styling builder's call.)
- **Analyze in explore:** the headline eval, 3 lines, and eval bar already key on the shown FEN, so they follow the explored position automatically; additionally stash each analyzed node's eval so it shows beside the variation move in the list.
- **Explore ↔ follow:** off-mainline → "explore" layout (full tree) + a "← back to live" / "back to game" control that returns to the mainline tip (and the compact window). On-mainline → compact window (Phase 4).
- Variations are session-only; reload clears them. A trash control deletes a variation.
- Done when: from any position you can drag a piece, see the move added as a variation, branch/nest/promote/delete it, jump around the tree, and (analyze on) see your explored positions evaluated; live moves still arrive and don't disturb an active exploration; build green.

## 6. Order & phasing

1 → 2 → 3 → 4 → 5, as above. Each is independently shippable with `npm run build` green and a `tasks/todo.md` Review section. Confirmed with the user.

## 7. Builder's-call decisions made in this doc (for the user to sanity-check)

- **Photo source = Lichess `photos` map only** (never scraped stock images), with an initials placeholder when absent. URLs restricted to `https://image.lichess.org/`.
- **"Analyze on" runs the analyze-all sweep every time**, yielding to live analysis and cancelable — per the explicit request; it can be CPU-heavy on very long live games, mitigated by depth-12 + yield + cancel-on-off.
- **"move chart"** in request #3 is interpreted as the move list.
- **Compact window ≈ 7 plies**, exact size tunable.
- **Variation ops = promote / make-mainline / delete-from-here** via right-click menu (not the full Lichess keyboard set).
- **Variations are session-only** (cleared on reload), like Lichess for an anonymous viewer.
- **Promotion picker** = minimal Q/R/B/N chooser.

## 8. Left to the builder

- Exact compact-window size and how far it looks ahead/behind the current ply.
- Visual details of the avatar placeholder, the rounded bar, the switch, the variation indentation, the context menu, and the promotion picker (follow the §4.1 theme and the reference screenshots).
- Mobile fit tuning within the best-effort constraint.
- Whether to also show a per-node eval beside every explored variation move or only on request.
