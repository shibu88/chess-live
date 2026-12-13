# Task — Light theme (Lichess-style) + keep earlier main moves

Goal (from the two reference pics):
1. Analyze/explore view must NOT hide the earlier main moves (Untitled.png showed them
   collapsed to "… Earlier moves — use ◀ or Home"). Show the full mainline like Lichess.
2. Switch the whole app to Lichess's light colour scheme (Untitled2.png): light panels,
   brown board, blue current-move highlight.

## Checklist
- [x] `src/ui/moveList.js` — explore tree starts at the first mainline move; remove the
      branch-jump + "… earlier moves" hint so all earlier main moves stay visible.
- [x] `src/styles/theme.css` — light palette (page/panel/text/border), a:hover, shadow.
- [x] `src/styles/home.css` — timeline grid/past greys for light bg; `--nav-pill` → blue;
      white text on active nav/filter/`.tc-pill`.
- [x] `src/styles/tournament.css` — mini eval bar, flag-code box, white text on active
      round pill + current game row.
- [x] `src/styles/game.css` — brown board + coords, eval bar, player bar gradient/shadow,
      move-list zebra/variation bg, white text on current move + start, toggle off-track.
- [x] `index.html` — `theme-color` meta → light page colour.
- [x] `docs/SPEC.md` — §1, §4.1, §4.2, §4.3 updated to the light scheme (keep spec truthful).
- [x] `npm run build` passes.
- [x] Verify in browser: full move list in Analyze, brown board, light panels, blue current move.

## Review

### What changed
**Part 1 — keep earlier main moves (`src/ui/moveList.js`).** In the explore/analyze tree
(`renderTree`) the view used to jump to the side line's branch and show a "… Earlier moves —
use ◀ or Home" hint, hiding moves 1..branch. Now it renders the whole mainline from
`root.children[0]`; variations still render inline where they branch. The current move is
highlighted and scrolled into view as before. (This reverses commit 0f3fccf's behaviour.)

**Part 2 — light theme like Lichess (CSS + meta only, no logic change).** The theme is
driven by CSS variables, so most of this was redefining tokens in `theme.css`
(page `#e9e6e1`, panels `#fff`, text `#262320`/`#55504a`, border `#d4d0c9`) plus:
- board → Lichess brown: light sq `#f0d9b5`, dark sq `#b58863`, frame `#8a6a4b`, coords flipped.
- accent `--nav-pill` → Lichess blue `#3692e7`; every active pill / current move / current
  game row now gets explicit white text so it stays legible on the blue.
- eval bars, flag-code box, player-bar gradient, move-list zebra + variation backgrounds, and
  box-shadows all retuned for a light background; engine toggle off-track darkened for contrast.
- `index.html` `theme-color` and `docs/SPEC.md` §1/§4.1/§4.2/§4.3 updated to match.

### How to test
`npm run dev`, open a game, e.g. `#/t/qfkdt8mn/wIwJtPqz/IriXvwPw`.
- App is light; board is brown; current move / active pills are blue with white text.
- Turn on **Analyze**, step to a mid-game move, play an off-mainline move → the move list
  shows the FULL game from move 1 (with "⟲ Start") and the variation inline — no "earlier
  moves hidden" collapse. Verified; no console errors. `npm run build` passes.

### Left / notes
- Superseded by the follow-up below: dark is back as the default, light is a toggle.

---

## Follow-up — dark/light toggle (dark is the default)

### What changed
- `src/styles/theme.css` — `:root` now holds the **dark** palette (default) plus a set of
  semantic surface tokens (`--zebra`, `--varline-bg`, `--eval-black/white`, `--mini-eval-black`,
  `--pbar-top/bottom`, `--toggle-off`, `--flag-box`, `--shadow`, `--link-hover`, `--nav-pill`).
  A `:root[data-theme='light']` block overrides only what a light background needs. Added
  `.theme-toggle` button styling.
- `src/styles/home.css` — timeline greys back to dark defaults, with a `[data-theme='light']`
  override for the lighter grid/past; shadow uses `var(--shadow)`.
- `src/styles/game.css` + `tournament.css` — the board-background-dependent colours now read
  from the tokens above, so both themes are correct. **Board stays Lichess brown in both
  themes** (Lichess uses a brown board in its dark theme too); accent stays blue in both.
- `index.html` — `theme-color` back to dark `#161512`; a tiny inline `<head>` script applies a
  saved `light`/`dark` choice before first paint (no flash). No saved choice → dark.
- `src/main.js` — a theme control in the header (left of About). Saves to `localStorage`
  (try/catch), updates the `theme-color` meta.

### Follow-up 2 — theme control as a slide switch (like Analyze)
- `src/main.js` + `src/styles/theme.css` — replaced the single icon button with a
  `.theme-switch` slider styled like `.engine-switch`: ☀ (sun) and ☾ (moon) at the two ends
  and a `.theme-switch-knob` that slides. Dark (default) = knob on the moon/right side;
  light = knob slides to the sun/left side. `role="switch"` + `aria-checked` for a11y.
  Verified it slides both ways and switches the whole app; build passes.

### How to test
- Fresh load (no saved choice) → **dark**. Board is brown; current move / active pills blue.
- Click ☀ in the header → switches to light instantly; reload → stays light (persisted);
  click ☾ → back to dark. Verified on home + game views, both themes. `npm run build` passes;
  no app console errors (the 4 "message channel closed" lines are from a Chrome extension).

### Notes
- If you'd rather the dark theme use the original **green** board + purple accent instead of
  brown + blue, that's a quick change — say the word.

---

## Follow-up 3 — cap the move list to ~10 rows (scrollable) in every game

### What changed
- `src/styles/game.css` — `.gv-moves` now has `max-height: 270px` (≈ 10 rows at ~27px each)
  on top of its existing `overflow-y: auto`. Before, the box was only bounded by the column
  height, so a finished/long game's full move list grew to ~17 rows down the column. Now it
  stays a short scrollable box in both the compact (following) and explore (Analyze) views;
  shorter games still size to their content.

### How to test
`npm run dev`, open a finished game (e.g. `#/t/qfkdt8mn/wIwJtPqz/IriXvwPw`). The move list
shows ~10 rows with a scrollbar; scroll to see the rest of the game (and the result footer).
Verified in-browser: box height 270px, exactly 10 rows visible, scrolls the full 984px list.
`npm run build` passes.

---

## Task — black/grey + orange theme (XenoTech-style), clickable cards

Goal (from `Untitled.jpg`): near-black warm background, dark-grey cards with subtle
borders, a vivid **orange** accent (replacing the blue) with a soft glow, and panels/rows
that read as clickable "boxes" (hover lift + accent border). Keep the dark/light toggle.

### Checklist
- [x] `theme.css` — new dark palette (near-black page `#0f0e0d`, grey cards `#1a1917`),
      one `--accent` orange token (`#f5831f`) + `--accent-bright`/`--accent-glow`;
      `--nav-pill` → `var(--accent)`; `--radius` 6px + new `--radius-lg` 12px. Light
      override keeps orange accent. App-wide accent focus ring + search-input focus glow.
- [x] `home.css` — dropped the local blue `--nav-pill`; `.tc-card` / `.filter-tab` hover
      lift + accent border; active nav / filter pills get the glow.
- [x] `game.css` — current move gets accent bg + glow; `.gv-btn` hover → accent border/text;
      blue fallbacks → orange. Board stays Lichess brown (flagged).
- [x] `tournament.css` — active round pill + glow, row hover gets an inset accent edge.
- [x] `index.html` + `src/main.js` — `theme-color` → `#0f0e0d` (dark) / `#efece6` (light).
- [x] `docs/SPEC.md` §4.1/§4.2 — rewritten to the dark-default black/grey + orange scheme.
- [x] `npm run build` passes; verified in browser — home + game, dark + light.

### Review

**What changed.** Re-tinted the whole UI to the XenoTech black/grey + orange scheme, driven
from a single `--accent` token in `theme.css`. Dark (default) is now a near-black warm page
with dark-grey cards and subtle warm-grey borders; the old blue accent is gone everywhere —
active nav/filter/round pills, the current move, the selected game row, focus rings and the
search field all use orange, with a soft `--accent-glow` halo on active controls. Clickable
cards/rows (`.tc-card`, `.round-pill`, `.gl-row`, `.gv-btn`, `.filter-tab`) now have hover
feedback (accent border / lift / inset edge). Corners softened to 6px (12px token for big
cards). The light toggle is unchanged in behaviour and also carries the orange accent.

**Decisions / notes.**
- ~~Board stays Lichess brown~~ — superseded: board is now green marble (see follow-up).
- **Timeline status colours kept** (past grey · live red · upcoming blue): they're a Gantt
  legend conveying meaning, not UI chrome, so re-tinting them orange would lose information.
  Say the word if you want those on-brand too.

**Follow-up — green marble board + readable selected game row.**
- `game.css` — board ported from the chess-vs-stockfish project: white `#ffffff` / green
  `#739a5c` squares with gradient marble veins, frame `#3f5f37`, green/white coords. Last-move
  and selected highlights switched from lime to yellow so they read on green + white.
- `tournament.css` + `theme.css` — the selected game row is no longer solid orange (red "0" /
  green "1" were unreadable on it). It's now dark brown `--current-row: #2e2014` with a 3px
  orange left edge; scores, names and titles all read clearly.
- `docs/SPEC.md` §4.3 updated. Build passes; verified in browser.

**Follow-up — timeline window per tab + no top-10 cap.**
- `src/views/home.js` — calendar window is per tab: **Main** 3 months back / 3 forward,
  **Lower tier** 4 back / 2 forward (was ±2 for both). Fetched today's month first, then
  outwards. Removed the newest-first top-10 cap (`needCap` → false; user's choice) — it was
  cutting almost all history. Events that don't overlap the window are dropped (some
  multi-year series are dated back to 2019), and bars are clamped to the window edges.
- `src/ui/timeline.js` — `renderTimeline` takes an optional fixed `range`, so the axis is
  exactly the window (Main Sep→Mar, Lower Aug→Feb today) instead of growing to fit bars.
- `docs/SPEC.md` §5.1 data bullet updated.
- Verified: Main 72 events Sep 2026→Mar 2027; Lower tier ~610 events Aug 2026→Feb 2027.
- ~~Note: no cap anywhere~~ — superseded by the follow-up below.

**Follow-up — Top vs All, scrolling chart, Bihar.**
- **Top = top 10 in both tabs** (`needCap` → `!country && quantity === 'top'`). Ranked by
  Lichess tier, then nearest to today (running events first), so it shows what's relevant
  now rather than only upcoming. Only events inside the window are candidates.
- **All + Lower tier** → `.timeline.tl-fixed` (`max-height: 460px; overflow-y: auto`), so the
  ~610-event chart scrolls inside its own box. Applies whenever Lower tier is uncapped
  (All, a country, or a state).
- **India → Bihar → Lower tier** → window widens to 12 months back / 2 forward (15 calendar
  calls), and a state filter no longer also requires an "India" word. Checked against live
  Lichess data: Bihar has 7 events in that span, and all 7 now show (was 3).
- Verified: Top·Main 10 (Sep→Mar) · Top·Lower 10 (Aug→Feb) · All·Lower 610, fixed 460px +
  scrolls · Bihar·Lower 7 (Dec 2025→Feb 2027). Build passes.
- Upstream limit: some calendar months return exactly 200 events (looks like a Lichess cap),
  so a few lower-tier events may be missing from the API itself.

---

## Task — "Points table" per tournament

User choices: data from round games (endpoint E, already in the spec — no new endpoint);
one result column per round. Lichess broadcasts only some boards, so this counts broadcast
games only — not official standings (the table says so and links to them).

### Checklist
- [x] `src/main.js` — route `#/t/{tourId}/points` → `points` view; back arrow → tournament.
- [x] `src/views/tournament.js` — "Points table" link, right of Standings, always shown.
- [x] `src/views/points.js` (new) — D for rounds, then E per started round (queued, with a
      progress line); aggregate per player (fideId, else name); render the table.
- [x] `src/ui/playerBar.js` — export `makeAvatar` for reuse.
- [x] `src/styles/tournament.css` — table styles (scrolls sideways, sticky player column).
- [x] `docs/SPEC.md` §2 route + new §5.3a.
- [x] Build passes; verified on Bihar State Senior (9 rounds, 60 players) + the World
      Championship match (photos).

### Review
**What changed.** New in-app points table at `#/t/{tourId}/points`, linked as "Points
table" right of "Standings" on every tournament page. It loads the tournament (D), then each
started round's games (E) one at a time with a progress line, and shows rank · photo · flag
· title · name · rating · a result per round · total points. Ranks are shared on equal
points; hover a result for opponent and colour. The player column stays pinned while the
round columns scroll sideways (checked at 375px — no page-level sideways scroll).

**Findings while testing.**
- Lichess broadcasts only some boards (Bihar Senior: 10 of ~30 per round), so the table
  counts broadcast games only. It says so and links to the official standings.
- Bihar Senior has a data error from the organiser: two different people entered as "Shubham
  Kumar" with the same FIDE ID 25191934 (both play R4–R9). They can't be told apart, so that
  row keeps both results per cell (e.g. `0 0`) and is marked ⚠ with a tooltip. Lichess's own
  player list merges them the same way.
- Checks: all 60 rows' cells add up to their totals; points sum to 90 = 90 games; World
  Championship shows both photos and "After Game 6", Sindarov 4 – Gukesh 2.
- The non-`/api/` `/broadcast/{id}/players` path *does* send CORS headers today (the spec
  says it doesn't). Not used, as agreed; noted in case the spec should be corrected.

---

## Task — official standings on the Points page (option A: embed)

User asked for both A (embed the official page) and B (scrape chess-results via a Netlify
Function). **B is on hold:** chess-results' terms (Impressum §3) forbid copying tournament
data and publishing it on other sites, except by the organiser. It would need written
permission from chess-results. A shows their own page, served by them, and copies nothing.

### Checklist
- [x] `src/main.js` — route `#/t/{tourId}/points/official` (shareable tab).
- [x] `src/views/points.js` — tabs "Broadcast games" | "Official standings" (2nd only when
      the tour has an http(s) standings URL). Official tab: sandboxed iframe of that URL
      (http → https to avoid mixed content), plus "Open in new tab" + a note for sites
      that refuse to be framed. Broadcast rounds are only fetched on the broadcast tab.
- [x] Hosts that refuse framing (`NO_FRAME_HOSTS` = info64.org) → a link card instead.
- [x] `src/styles/tournament.css` — tab, frame and card styles.
- [x] `netlify.toml` CSP — add `frame-src https:` (standings sites vary).
- [x] `docs/SPEC.md` §2 / §5.3a / CSP note.
- [x] Build passes; verified both tabs on chess-results, vesus.org and info64.

### Review
**What changed.** The Points page has two tabs. "Broadcast games" is the existing table.
"Official standings" embeds the organiser's own standings page (their server, their
branding), with "Open in new tab ↗". Sites known to refuse framing get a clean link card.
The tab is in the URL (`…/points/official`), so it can be shared. The CSP now allows
https frames (`frame-src https:`); nothing else in it changed.

**Verified.** chess-results (Bihar Senior "Final Ranking after 9 Rounds") and vesus.org
(Campionato Italiano U20) render in the frame. info64.org shows the card. Ran the real
`netlify.toml` headers via `netlify dev`: the frame loads with no CSP errors, and the
broadcast tab (Lichess API + photos) still works. A tour without a standings URL shows only
the broadcast tab.

**Follow-up — standings discrepancy (Md Tabsheer Alam 7 here vs 8 official).** His R1 game
wasn't on a broadcast board, so the broadcast table missed a win. Fixes:
1. Official standings is now the first tab and the default (`#/t/{id}/points` → Official
   when the tour has a standings link; `/points/broadcast` and `/points/official` explicit).
2. Totals with any missing round show as a minimum, e.g. `7+`, with a tooltip.
3. Tab renamed "Broadcast games (partial)"; the note explains `–` and `+`.
Verified: Bihar Senior opens on Official; broadcast tab shows Tabsheer 7+, Praneet 4+,
Kishan 7½ (all 9 rounds broadcast, matches official 7.5); 53 of 60 rows are partial. The
World Championship (no standings link) opens on Broadcast. Build passes.

**Follow-up — full names for grouped sections.** "Group A - Open" is a section of the Lichess
group "XXIII Gran Hotel Bali Festival 2026"; the organiser didn't repeat the event name in
the section name. `withGroupName` (`src/lib/name.js`) prefixes the group when it's missing,
applied to calendar (A) and broadcast (B) tours in `home.js`. Graph label → "XXIII Gran Hotel
Bali Festival"; Now card → "XXIII Gran Hotel Bali Festival 2026 | Group A - Open". Verified no
doubled names across 88 Main events (London/Prague/Kazakhstan unchanged). Build passes.

**Not built — option B (scraping into our own table).** chess-results' terms forbid copying
tournament data and publishing it on other sites (only the organiser may). It would need
written permission from chess-results (Heinz Herzog) first; other sites' terms are unchecked.

**Notes.** curl header checks aren't a reliable framing test (info64 looks frameable to
curl, Chrome blocks it), so the block list comes from real browser checks. The embedded
page is light-themed (it's theirs). On chess-results, events finished more than 5 days ago
need a "Show tournament details" click — that's their server-load measure.

**How to test.** Open `#/t/H7gH1UJp` → click "Points table". Expect "After Round 9 · 60
players", Kishan Kumar on top with 7½, and the ⚠ row. Narrow the window: the player column
stays pinned while R1…R9 scroll.

**How to test.** `npm run build`, then `npx vite preview`. Home: near-black bg, grey cards,
orange "Main" pill + "today" badges, cards lift on hover. Open a game: orange current move
(with glow), orange selected game card, brown board. Click ☀/☾ to confirm both themes keep
the orange accent.

## Graph labels without edition numbers

- [x] `shortTourName` drops ordinals ("5th", "1st", "23rd") and upper-case Roman numerals of 2+ letters ("XXIII", "II")
- [x] Tidy leftover spacing/punctuation ("London Chess Classic : Masters" → "London Chess Classic: Masters")
- [x] `npm run build` passes

### Review
- What changed: graph labels only (`src/lib/name.js`). Past/Now/Upcoming cards and bar tooltips still show the full name.
- How to test: Home → Main/Lower. "XXIII Gran Hotel Bali Festival 2026 | Group A - Open" shows as "Gran Hotel Bali Festival"; "5th Bihar State Open 2026" as "Bihar State Open".
- Left: single-letter Roman numerals ("V", "X") are kept on purpose, since they're often a group or section letter.

## Graph cut at +1 month; country view merges tiers

- [x] Graph axis ends one month after today; a running tournament that ends later stretches it (capped at the fetched window)
- [x] Top 10 ranked within that range, so every Top event is on the chart
- [x] Events after the cut stay in the Upcoming column (All / country views)
- [x] Country / state view: Main + Lower tier merged (all tiers fetched), tabs hidden
- [x] `npm run build` passes

### Review
- What changed: `src/views/home.js` (`graphRange`, tier gate/window for country), `src/ui/filterMenu.js` (tabs hidden for country/state), `src/styles/home.css` (`.filter-qty[hidden]`).
- How to test: Home → Top/Main: axis ends at "Jan 2027" (on 1 Dec 2026). Country → India → Bihar: no Main/Lower tabs; all Bihar events show.
- Left: a running event that ends after the fetched window (e.g. a season-long league) is drawn clamped at the window's end.

## Always show upcoming events

- [x] Top 10 always includes the next 3 upcoming events (replacing the lowest-ranked others)
- [x] Graph cut stretches past +1 month when fewer than 3 events start in that month
- [x] `npm run build` passes

### Review
- What changed: `src/views/home.js` (`MIN_UPCOMING`, `computeTopIds`, `graphRange`).
- How to test: Home → Top → Main and Lower tier: Upcoming column and blue bars show 3 events (on 1 Dec 2026: Freestyle WCh Qualifier, Argentine Superior final, European Rapid & Blitz).
- Left: Top still holds 10 events, so 3 upcoming slots can push some recent past events out.

## Graph forward edge = end of next month (drop upcoming stretch)

- [x] `graphRange` base edge = first day of the month after next (end of next month), so at 8 Dec the axis shows through 31 Jan and no longer drifts an extra month near month-ends
- [x] Removed the `MIN_UPCOMING` upcoming-events stretch that was pushing the edge into Feb/Mar
- [x] Kept the running-tournament stretch (a live event ending later still extends the axis, capped at the fetched window)
- [x] `npm run build` passes

### Review
- What changed: `src/views/home.js` (`graphRange` only). Base forward edge is now `new Date(y, month + 2, 1)`; the upcoming-events stretch block was deleted.
- How to test: Home → Top → Main (on 8 Dec 2026): the axis ends at the Jan/Feb boundary — Dec and Jan are shown, no Feb/Mar. Upcoming events (Prague Feb, XI Open Mar) still appear in the Upcoming column, just not as bars on the graph.
- Left: `MIN_UPCOMING` is still used by `computeTopIds` (it keeps the next 3 upcoming events in the Top-10 list); only its effect on the graph width was removed.

## Official standings full-bleed

- [x] Organiser's page leaves the page column: full width of the main area, borderless, white, down to the screen bottom (height refit on resize); it scrolls inside
- [x] "Blank? …" hint moved into the bar above the frame
- [x] Broadcast games tab unchanged
- [x] `npm run build` passes

### Review
- What changed: `src/views/points.js` (`fitOfficialFrame`, hint in bar), `src/styles/tournament.css` (`.pt-official-frame` edge-to-edge, phone margins).
- How to test: any tournament → Points table → Official standings: the white page spans the whole width, no box border, reaches the bottom of the window; resize keeps it fitted.
- Left: the organiser's page itself (e.g. chess-results, ~700px wide) still lays out at its own width on the left of the white area — its content can't be restyled from here.

---

## Task — room for 4 "insight" features (layout + placeholders only)

Scaffolding only: a Win Chances bar, a tabbed right panel, placeholder cards, a per-feature
settings row, and one shared engine-access module. No feature logic yet. Everything that
works today (Analyze, MultiPV, move list, nav, live follow, clocks, keyboard, flip) stays
working. Confirmed with the user: 4 toggles (Win Chances, Predicted move, Mind Reader,
Stats); a toggle hides/shows its placeholder live now + persists to localStorage.

> Spec note: these features + the engine queue are new work beyond `docs/SPEC.md` Phase 5;
> SPEC is not edited in this phase.

### Checklist
- [x] `src/insights/engineQueue.js` (new) — shared wrapper over the existing `Engine`:
      `createEngineQueue()` → `onInfo`, `ensureReady`, `analyse` (newest-wins token),
      `stop`, `terminate`. One job at a time; stale results ignored.
- [x] `src/views/game.js` — reroute Analyze through the queue (`new Engine()`→queue,
      `engine.*`→`queue.*`); behaviour unchanged. Swapped the import.
- [x] `src/views/game.js` + `game.css` — Win Chances bar: grey `.win-bar` placeholder with
      `—`, far-left of the board on desktop, same height.
- [x] `src/views/game.js` + `game.css` — tabbed right panel: Moves (default, existing nodes
      moved in unchanged) · Insights · Stats; `setTab()` switcher.
- [x] `src/views/game.js` + `game.css` — Insights pane: settings row (4 switches) + cards
      "Predicted move", "Mind Reader"; local prefs under `cl:insights` (try/catch),
      default all on, hide/show placeholders live on toggle.
- [x] `src/views/game.js` + `game.css` — Stats pane: 4 placeholder cards (Time graph,
      Longest thinks, Top engine moves, Tension).
- [x] `game.css` `@media (max-width: 900px)` — tabs stack below the board; Win Chances
      becomes a thin horizontal bar above the board; no horizontal scroll at 375px.
- [x] `npm run build` passes.
- [x] Verify in browser (Analyze unchanged; bar; tabs; toggles persist; 375px).

### Review

**What changed (layout + placeholders only — no feature logic).**
- **New `src/insights/engineQueue.js`** — `createEngineQueue()`, a shared wrapper over the
  existing `Engine`. It lazily inits one worker, fans engine `info` out to all subscribers,
  and serialises analysis: `analyse()` carries a `seq` token so the newest request for the
  current position wins and a superseded result is ignored (stale jobs are cancelled with the
  engine's built-in `stop`). This is the one shared entry point the future insight features
  will use so they don't clash over the worker.
- **`src/views/game.js`** — Analyze now goes through the queue instead of a raw `Engine`
  (`ensureEngine`/`scheduleAnalyse`/`runSweep`/toggle-off/cleanup all call `engineQueue.*`).
  The live-headline → background-sweep orchestration is unchanged — only the engine handle
  moved. Added: the Win Chances bar node in `.board-row`; a tab strip + three panes
  (`setTab`); the Insights settings row (4 checkboxes) + two placeholder cards; the Stats
  pane's four placeholder cards; `insightCard()` helper and `loadInsightPrefs`/
  `saveInsightPrefs` (try/catch, key `cl:insights`, default all on) with `applyInsightPrefs()`
  that hides/shows each placeholder live. The existing engine box, Live button, nav controls
  and move list were moved into the Moves pane unchanged.
- **`src/styles/game.css`** — `.win-bar*`, `.gv-tabs`/`.gv-tab`, `.gv-pane[.active]`,
  `.insight-settings`/`.insight-set`, `.insight-card*`, a wider `.board-row` max-width, and
  phone rules in the existing `@media (max-width: 900px)` block (tabs stack below the board;
  the Win Chances bar wraps to a thin full-width horizontal bar above the board). All new
  styling uses existing theme tokens, so the light theme inherits automatically.
- No new dependencies; `docs/SPEC.md`, `src/main.js` and other views untouched.

**How to test.** `npm run dev`, open a game (e.g. `#/t/qfkdt8mn/wIwJtPqz/IriXvwPw`).
- Moves tab (default): Analyze still works — big eval + depth 22, 3 MultiPV lines, eval bar,
  move-list sweep evals; nav arrows, click-to-jump, flip and ←/→/Home/End all work.
- Win Chances: grey vertical bar at the board's left (shows `—`).
- Insights tab: 4 toggles + Predicted move / Mind Reader cards. Turning one off hides its
  placeholder immediately (Win Chances → bar; cards → card; Stats → the Stats tab) and the
  choice survives a reload. Stats off while on the Stats tab falls back to Moves.
- Stats tab: Time graph · Longest thinks · Top engine moves · Tension cards.
- Phone (forced `max-width:900px` block at 375px): single column, Win Chances becomes a
  thin horizontal bar above the board, tabs stack below the board, 0px horizontal overflow.

**Verified.** `npm run build` passes; browser checks above all pass; no console errors.

**Left for the feature phases.** Every placeholder is inert — the toggles only show/hide.
Future features read the current position and call `engineQueue.analyse(fen, …)` /
subscribe via `engineQueue.onInfo(...)`; they can also read the saved `cl:insights` prefs to
respect the on/off switches. The Win Chances bar and the cards are where their output goes.

---

## Task — Mind Reader card (Insights tab)

During a live game, watch how long the side to move has been thinking; past a threshold,
show the engine's top-3 lines + a mini board that auto-plays the selected line, and flag
which line was played. Inert outside a live game; respects the toggle and `document.hidden`.

Decisions: think time = `now - liveEntry.lastUpdateAt`; `THINK_THRESHOLD_SEC = 180`; engine
request `{depth:18, multipv:3, movetime:4000}`; Mind Reader issues its own search only when
Analyze is off and no sweep runs (otherwise reuses Analyze's stream) so the shared queue
never has two different jobs; header avoids a gendered pronoun.

### Checklist
- [x] `src/engine/engine.js` — add optional `movetime` to `analyse()` (`go depth D movetime M`).
- [x] `src/lib/pgn.js` — add `pvToFens(fen, pvUci, maxPlies)` beside `pvToSan`.
- [x] `src/lib/time.js` — add `formatThinkTime(sec)` (`45s` / `12m` / `1h 5m`).
- [x] `src/insights/mindReader.js` (new) — `createMindReader(cardEl, { engineQueue, getContext })`
      → `{ onLiveMove, destroy }`: 1 s tick, `onInfo` subscription filtered by tip fen, threshold
      logic, 3 lines, auto-playing read-only mini board, matched-line banner (10 s), state messages.
- [x] `src/views/game.js` — instantiate Mind Reader with a live `getContext` closure; call
      `onLiveMove(spineTip(tree))` in the live `onGame`; push `destroy` to `cleanups`.
- [x] `src/styles/game.css` — `.mr-*` styles (header, line rows, mini board, banner).
- [x] `npm run build` passes.
- [x] Verify on a real live game (Analyze still works; toggle/`document.hidden` gates).

### Review

**What changed.**
- **`src/insights/mindReader.js` (new)** — `createMindReader(cardEl, { engineQueue, getContext })`.
  A 1 s tick reads live context; when the round is live, the viewer is at the live tip, and the
  side to move has been thinking ≥ `THINK_THRESHOLD_SEC` (180), it shows a header
  ("{name} is thinking for {t} — may be calculating:"), the engine's top-3 lines (eval + SAN),
  and a read-only mini board that auto-plays the selected line one ply/second and loops. Clicking
  a line selects it. When a move lands, `onLiveMove` compares it to each line's first UCI and, on
  a match, shows "✓ Line N played" for 10 s before resetting. States: non-live → "works during a
  live game"; not at tip → "go to the latest move"; below threshold → "Waiting for a long think…".
- **Engine coordination** — subscribes to `engineQueue.onInfo` (keeps lines whose `fen` matches
  the live tip) and issues its **own** `engineQueue.analyse(fen, {depth:18, multipv:3, movetime:4000})`
  only when Analyze is off and no sweep runs (`!analyzeOn && !allRunning`); when Analyze is on it
  reuses Analyze's stream. So the shared queue never has two different jobs at once. No engine runs
  when the toggle is off or `document.hidden`.
- **`src/engine/engine.js`** — `analyse()` takes an optional `movetime` (`go depth D movetime M`,
  Stockfish stops at whichever first). Additive; existing callers unchanged.
- **`src/lib/pgn.js`** — new `pvToFens(fen, pvUci, maxPlies)` (the mini board's per-ply positions).
- **`src/lib/time.js`** — new `formatThinkTime(sec)` (`45s` / `12m` / `1h 5m`).
- **`src/views/game.js`** — instantiates Mind Reader with a live `getContext` closure, calls
  `mindReader.onLiveMove(spineTip(tree))` after each live move, and adds `destroy` to `cleanups`.
- **`src/styles/game.css`** — `.mr-*` styles (header, selectable line rows, mini-board wrapper,
  green matched banner), stacking on narrow widths. All theme-token based.

**Deviation from the brief.** The header does **not** hardcode a gendered pronoun ("he") — it reads
"{name} is thinking for {t} — may be calculating:" so it never misgenders a real player.

**How to test.** `npm run dev`, open a live broadcast game whose side to move has been thinking a
while (home → a red/live tournament → an ongoing board), Insights tab → Mind Reader.

**Verified on a real live game** (sachy.cz Extraliga, round 3): header with the real player name +
think time; 3 lines with eval + SAN; mini board rendered and **auto-played** (4 distinct frames over
~4 s); line selection highlighted; **position change → re-analysis** when a move landed (e.g. Brozka
→ Paseka); "Waiting for a long think…" under the threshold; the think timer incremented in real time
(2m→3m→4m); Analyze (Moves tab) still works; **no app console errors** (only the known Chrome-extension
"message channel closed" noise). `npm run build` passes.

**Not captured as a screenshot: the "✓ Line N played" banner.** Catching a *live* move that matches
one of the three shown lines inside its 10 s window proved impractical (classical thinks run many
minutes), and a late Lichess rate-limit on the one-off round-PGN endpoint (from repeated reloads)
then stopped game data from loading, so a deterministic simulated-move test couldn't run either. The
banner path is verified by inspection (a 6-line from/to+promo comparison against each line's first
UCI, rendered via the same proven DOM branch) and the real position-advance path (`onLiveMove`) was
observed firing. Worth a quick live confirm next time a broadcast move matches a shown line.

**Limitations / notes.**
- Mind Reader issues its own search only when Analyze is off (otherwise it reuses Analyze's stream),
  so it never fights the shared engine; it needs a live game at the tip to do anything.
- `docs/SPEC.md` not edited — this remains new work beyond its documented phases.

---

## Task — fill the Win Chances bar (WDL + adjustments + sparkline)

Read Stockfish WDL for the shown position, convert to White/Draw/Black %, nudge for clock
pressure and elite-draw tendency (pure, unit-tested `adjustWinChances`), render a 3-segment
animated bar with a tooltip, and a White-win% line chart under the Moves tab. Runs live and
when browsing, via the shared engineQueue (coordinated by a new `getActiveFen`). Respects the
toggle and `document.hidden`.

Decisions: enable `UCI_ShowWDL` globally; Win Chances drives its own depth-16 search only when
the queue isn't already analysing the shown FEN and no sweep runs (else reuses others' WDL);
chart is eval-based (`evalToWhitePct(node.eval)`); tests via Node's built-in `node --test`.

### Checklist
- [x] `src/engine/engine.js` — `setoption name UCI_ShowWDL value true` in init; parse `wdl` in
      `parseInfoLine`; add `wdl` to the `onInfo` payload.
- [x] `src/insights/engineQueue.js` — track `activeFen` + `getActiveFen()`.
- [x] `src/insights/winChances.js` (new) — constants + pure `wdlToWhite` / `adjustWinChances`
      (clock + elite-draw), plus `createWinChances` factory (bar + chart + engine driving).
- [x] `src/insights/winChances.test.js` (new) — node:test unit tests for the pure functions.
- [x] `src/views/game.js` — 3-segment win bar; chart in Moves pane; instantiate
      `createWinChances` with a `getContext` closure; add `destroy` to `cleanups`.
- [x] `src/styles/game.css` — segment + animation + chart styles; widen the win bar.
- [x] `package.json` — add `"test": "node --test"`.
- [x] `npm run build` passes; `npm test` passes.
- [x] Accessibility tune — win bar is `role="img"` with a full `aria-label` (White/draw/Black %),
      since the per-segment labels hide below 12%.
- [x] Verify in browser — bar + tooltip + aria-label render; chart renders under Moves;
      toggling Win Chances off/on hides/shows the bar; no console errors.
- [x] Fix: toggling Win Chances off didn't hide the bar — `.win-bar-wrap { display: flex }`
      beat the UA `[hidden]` rule; added `.win-bar-wrap[hidden] { display: none; }` in
      `src/styles/game.css`.

### Review

**What changed.** The feature was already implemented in the working tree from an earlier
session; this pass reviewed it against the spec and verified it. Behaviour confirmed correct:
WDL is parsed per-mille from the side to move and converted to White POV (`wdlToWhite`); the
bar runs its own depth-16 search through the shared `engineQueue` only when no one else is on
that FEN (else it reads their WDL via `onInfo`), so it works both live and while browsing;
`adjustWinChances` applies the clock-pressure and elite-draw nudges with tunable named
constants; the 3-segment bar animates and the tooltip reads
`Engine eval +X · adjusted for clocks & player level`; the White-win% chart (`evalToWhitePct`)
sits under the move list; the `cl:insights` → `winChances` toggle gates both search and render.
The chart x-axis was checked for an off-by-one — none (`mainlineNodes[p].ply === p`).

Code changes this pass:
1. `src/insights/winChances.js` now sets `role="img"` and an `aria-label` with the full
   White/draw/Black split on the win bar, because segment labels under 12% are hidden and were
   invisible to screen readers.
2. `src/styles/game.css` — bug fix found during the browser check: toggling Win Chances off in
   the Insights tab left the bar on screen. `applyInsightPrefs` sets `winBarWrap.hidden`, but
   `.win-bar-wrap { display: flex }` (an author rule) overrode the UA `[hidden] { display:none }`,
   so the attribute had no effect. Added `.win-bar-wrap[hidden] { display: none; }` (higher
   specificity, declared later) — fixes it in both the desktop and responsive layouts. The
   sibling insight cards use default block display, so they were unaffected.

**How to test.** `npm test` → 7 pure-maths cases pass. `npm run build` → passes. In the browser,
open a live broadcast game: the bar shows three segments with %, animates on move navigation,
and the tooltip shows the eval; switching Win Chances off in the Insights tab hides the bar and
stops its search; the chart fills in under Moves once evals exist.

**Update (later redesign).** Per request, Win Chances moved off the board into the Insights tab:
the vertical 3-segment bar and the White-win% line chart were removed (the win predictor existed
in two places), and `createWinChances` now renders a **card at the top of the Insights pane** —
three named results (White player / Draw / Black player) with %, a thin White/Draw/Black bar, and
the engine-eval line. The pure `wdlToWhite`/`adjustWinChances` maths and their 7 tests are
unchanged; it drives its own depth-16 search only while the Insights tab is open (`active`).

**Left / notes.** The browser check was done on a finished game (Carlsen–Stanton, London 2026).
The chart is eval-based, so it only draws once nodes have evals (PGN `[%eval]` or the Analyze
sweep) — otherwise it shows "No evaluations yet"; this is by design. While Analyze is on and a
background sweep is running, the bar briefly holds its last value for an already-swept shown
position and self-heals when the live analysis resumes — finite, not a stall. `docs/SPEC.md`
remains unedited; this is still new work beyond its documented phases.

---

## Task — fill the Stats tab cards (time graph, longest thinks, top engine moves, tension, trap)

Replace the four "Coming soon" placeholder cards in the Stats pane with real insights, all from
data we already have (PGN moves + `[%clk]`/`[%eval]`, chess.js, shared `engineQueue`). Plain SVG,
no chart library; must look fine at 375px; respects the `cl:insights` → `stats` toggle. New work
beyond `docs/SPEC.md` (no Stats section / Phase E; SPEC not edited).

Decisions: one `createStats` controller owns all four cards (mirrors createWinChances/MindReader);
pure maths split into `tension.js` + `timeStats.js` with node:test; the "hidden trap" warning is
folded into the Top engine moves card (shared MultiPV); think-time uses the TimeControl increment;
the engine card drives its own depth search only when the Stats tab is active and the engine is
idle, else it reuses the shared info stream; no predictor exists, so the trap uses a natural-move
(recapture/capture) heuristic and consults a predictor only "if available".

### Checklist
- [x] `src/insights/tension.js` (new) — pure `computeTension(fen)` + exported constants + label.
- [x] `src/insights/tension.test.js` (new) — node:test for the pure tension maths (8 cases).
- [x] `src/insights/timeStats.js` (new) — pure `moveTimes(mainlineNodes, incrementCentis)` + `longestThinks`.
- [x] `src/insights/timeStats.test.js` (new) — node:test for think-time computation (5 cases).
- [x] `src/insights/stats.js` (new) — `createStats({ pane, engineQueue, getContext })`:
      Time graph (SVG, 2 clock lines + >10min markers), Longest thinks (top 5), Top engine moves
      (MultiPV 3, shared/own search), Tension gauge, trap banner. Returns `{ destroy }`.
- [x] `src/views/game.js` — pane filled by `createStats`; `getContext` with
      enabled/active/fen/mainlineNodes/currentNode/orientation/players/increment/analyzeOn/allRunning;
      increment parsed from `TimeControl`; `stats.destroy()` in the teardown closure.
- [x] `src/styles/game.css` — stats chart/legend/rows/gauge/trap-banner styles; verified at ≤375px.
- [x] `npm test` passes (7 existing + 8 tension + 5 timeStats = 20); `npm run build` passes.
- [x] Verify in browser (Stats tab: all four cards render with real data; 3 engine lines; tension
      gauge + label; toggle hides the tab; 343px no overflow; no app console errors).

### Review

**What changed.** Replaced the four Stats-pane placeholders with a single `createStats`
controller (mirrors `createWinChances`/`createMindReader`), backed by two pure, unit-tested
modules:
- `tension.js` — `computeTension(fen)` scores sharpness 0–100 from chess.js (attacked /
  attacked-and-undefended pieces + available captures + checks for both sides), with tunable
  `export const` weights and a Calm/Tense/Explosive label. `tensionScore`/`tensionLabel` are
  separately testable.
- `timeStats.js` — `moveTimes`/`longestThinks`, think time = prev same-side clock − current +
  increment (increment parsed from the `TimeControl` header), clamped ≥0.
- `stats.js` renders all four cards in plain SVG: a two-line clock **Time graph** with dots for
  moves that used >10 min, **Longest thinks** (top 5), **Top engine moves** (MultiPV-3 for the
  shown position via the shared queue), a semicircle **Tension gauge**, and the **hidden-trap**
  banner folded into the Top engine moves card. The trap compares the engine's best move to the
  natural recapture/capture (predictor used only if one ever exists) and flags a ≥1.5-pawn gap,
  using a line's eval when the natural move is in the MultiPV set, else one short idle search of
  the reply.

**Engine coordination fix (found in the browser).** The Top engine moves card first showed only
1 line: Win Chances' own depth-16 **MultiPV-1** search kept superseding the stats MultiPV-3
search (newest-wins queue). Fixed by having stats request its MultiPV-3 once per position and
allow it to supersede a same-FEN single-line search (Win Chances then reads line 1 + WDL from
the shared stream). After the fix the card shows 3 lines and Win Chances still works.

**How to test.** `npm test` (20 pass) · `npm run build` (passes) · browser: open a game → Stats
tab. Verified on Carlsen–Stanton (London 2026): time graph with two clock lines + legend;
longest-thinks list; 3 engine lines with evals (e.g. +2.41/+2.64/+3.44 mid-game, mate scores at
the end); tension gauge 53/Tense mid-game and 100/Explosive at the mate; toggling Stats off
hides the tab; no overflow at a 343px column; only the benign Chrome-extension console warning.

**Left / notes.** The engine Top-moves card only runs while the Stats tab is visible (`active`),
to save CPU. The trap banner is best-effort (needs engine evals; depends on the natural-move
heuristic) and didn't trigger in the sampled positions — not a defect, just no trap there. The
full phone layout (<900px) relies on the existing responsive block; `resize_window` couldn't
shrink the test viewport, so the 375px check was done by constraining the column width and
confirming no horizontal overflow. `docs/SPEC.md` unedited — new work beyond its phases.

---

## Task — build the "Predicted move" card (Maia-2 human-move model, in-browser)

Predict the move a *human* is most likely to play (not Stockfish's best), using the MIT-licensed
Maia-2 model via onnxruntime-web in its own Web Worker. Research confirmed: Maia-2 code + weights
are MIT (ONNX redistribution allowed with attribution); model I/O documented by IndieFoundry/
maia2-onnx (inputs boards[1,18,8,8] + elo_self/elo_oppo buckets 0..10; outputs logits_move[1880]
+ value; mirror for Black; masked-softmax). No prebuilt ONNX → generate from the MIT weights.
Single-thread wasm → no COOP/COEP, everything same-origin → no CSP change.

Decisions: own Web Worker (Vite module worker); lazy-load the model only when the Insights tab is
open with Predictor on, with a download progress bar + Cache API; reuse (vendor) IndieFoundry's
MIT encode/decode; scoring uses the existing `onLiveMove` hook; attribution on the About page;
model committed to `public/models/` (not bundled into JS).

### Checklist
- [x] Generate `public/models/maia2-rapid.fp16.onnx` (~42 MB) from MIT weights via IndieFoundry
      `export_onnx.py` (+ `NOTICE`); documented in `scripts/export-maia2.md`. (fp16, not int8-fp16:
      the main export script produces fp16 directly, full accuracy.)
- [x] `npm i onnxruntime-web`; extend `scripts/copy-engine.js` to copy ORT wasm/mjs → `public/ort/`.
- [x] Vendor IndieFoundry encode/decode → `src/insights/maia2/` (ported to JS, `NOTICE` kept);
      encode validated 64/64 against the repo's golden `encoding.json` fixture.
- [x] `src/insights/predictor.worker.js` — ORT (wasm-only) + maia2; Cache API load w/ progress; predict.
- [x] `src/insights/predictor.js` — `createPredicted(card, {engineQueue, getContext})`:
      lazy worker, progress bar, top-3 SAN+%, "Engine prefers X", running score, elite note.
- [x] `src/insights/predictScore.js` (+ `.test.js`) — pure `classifyPrediction` top1/top3/miss (6 tests).
- [x] `src/views/game.js` — instantiate `createPredicted`; `onLiveMove` + `destroy` wiring.
- [x] `src/styles/game.css` — predictor card styles (progress bar, moves, score, note).
- [x] About page — Maia-2 (CSSLab, MIT) + onnxruntime attribution.
- [x] `vite.config.js` (new) — select ORT's external-wasm build so the wasm isn't bundled;
      `.gitignore` adds `public/ort/` (regenerated by postinstall); `public/models/` committed.
- [x] `npm run build` passes (no onnx/wasm in `dist/assets`; model+ort are static assets); `npm test` passes (26).
- [x] Verify in browser (predictions render; engine-prefers; toggle hides card + terminates worker; Cache stores model).

### Review

**What changed.** The "Predicted move" placeholder is now a working Maia-2 human-move card.
- Research first confirmed Maia-2 (code + weights) is **MIT** and ONNX redistribution is allowed
  with attribution; the model I/O is documented by IndieFoundry/maia2-onnx. No prebuilt ONNX
  exists, so the **fp16 (~42 MB) model is generated from the MIT weights** (one-time Python export;
  steps in `scripts/export-maia2.md`) and committed to `public/models/`.
- `src/insights/maia2/` vendors IndieFoundry's MIT encode/decode (ported to plain JS, `NOTICE`
  kept). The encode port is validated 64/64 against the upstream golden fixture.
- `predictor.worker.js` runs ORT (single-thread wasm — no COOP/COEP) in its own worker, loading
  the model once via the Cache API with byte-progress. `predictor.js` renders a "What will
  <side> <player> play?" header (with a side-to-move colour chip) and one row per predicted move —
  SAN · a proportional bar (top move in accent) · the % — plus Stockfish's best move for
  comparison, a running hit/miss score (`predictScore.js`, pure + unit-tested, driven by
  `onLiveMove`), and the elite-accuracy note.
- Ratings come from the broadcast (side-to-move → `elo_self`, opponent → `elo_oppo`), bucketed
  by Maia (floor 1100 / cap 2000).

**Build/bundling.** `onnxruntime-web` added; `vite.config.js` selects the `onnxruntime-web-use-extern-wasm`
export condition so the ~15–30 MB wasm is **not** bundled — it (and the model) ship as static
assets from `public/ort/` and `public/models/`. `copy-engine.js` copies the ORT wasm/mjs on
postinstall (mirrors Stockfish). The CSP is unchanged (everything same-origin).

**How to test.** `npm test` → 26 pass. `npm run build` → passes, `dist/assets` has no `.onnx`/`.wasm`.
Browser (verified on Carlsen–Stanton, London 2026): Insights tab → Predictor loads the model
(cached after first load — confirmed the 42 MB entry in the `maia2-model` cache) → shows e.g.
`b4 70% · g4 14% · Bxf5 8%`, `Engine prefers b4`, and the note; toggling Predictor off hides the
card and terminates the worker; no app console errors.

**Left / notes.** The download **progress bar** is implemented but loaded too fast on localhost to
capture; it will show on a real network. **Live scoring** (top1/top3/miss + running tally) is
unit-tested and wired to `onLiveMove`, but a visual demo needs a live game (the sampled game is
finished). Maia-2 caps at 2000 Elo, so for 2700+ broadcast players the note is apt (the prediction
is still plausible). `misc/docs/SPEC.md` unedited — new work beyond its phases.

---

## Task — UI tweaks: Win Chances relocation + Predicted-move layout

Follow-up UI requests after the Insights work:
- Removed the Win Chances line chart (sparkline under Moves) and the vertical Win Chances bar
  beside the board (win predictor was duplicated).
- Win Chances is now a **card at the top of the Insights pane** (above Predicted move): three
  named results (White player / Draw / Black player) with %, a thin bar, and the engine-eval line.
  Title shows the move it's for, e.g. **"Win Chances (for move 27)"**.
- Predicted move card: restyled into a "What will <player> play?" header + one bar row per move
  (SAN · proportional bar · %, top move in accent); removed the "Maia-2 is trained…" note.

Files: `src/insights/winChances.js` (bar/chart → card; pure maths + 7 tests unchanged),
`src/insights/predictor.js` (bar-row layout; dropped the note), `src/views/game.js` (win-bar/chart
DOM removed; Win Chances card added to Insights pane; `ply` passed for the move label),
`src/styles/game.css` (removed win-bar/chart styles; added card + bar-row styles).
Verified in the browser (live games) + `npm run build` + `npm test` (26 pass).

---

## Task — reorganize folders (frontend / backend / misc)

Reorganize the flat repo into a clean layout **without changing how the site looks or works and
without rewriting code** — only move files and fix the paths that break (`git mv` to keep history).

Final layout:
```
chess-live/
  frontend/   index.html, src/, public/, package.json, package-lock.json, vite.config.js,
              .env.wcc, .gitignore   (+ node_modules, dist, .netlify — git-ignored)
  backend/    README.md ("No backend: the site calls the Lichess API directly from the browser.")
  misc/
    docs/     SPEC.md, DEPLOY.md, fide-feds.json
    tasks/    todo.md
    tools/    copy-engine.js, build-feds.js, export-maia2.md
  netlify.toml, README.md, .claude/   (root)
```

### Checklist
- [x] `git mv` the website into `frontend/` (index.html, src/, public/, package.json,
      package-lock.json, vite.config.js, .env.wcc) + move node_modules/.netlify; `scripts/`→`tools/`.
- [x] `git mv` `docs/`, `tasks/`, `tools/` into `misc/` (57 renames; history preserved).
- [x] `backend/README.md` + root `README.md` created.
- [x] Deleted stale root `dist/` and `dist-wcc/` (git-ignored build output).
- [x] Path fixes: `tools/copy-engine.js` root → `frontend/` (now `../../frontend` from `misc/tools`);
      `package.json` postinstall → `../misc/tools/copy-engine.js`; `build-feds.js` unchanged
      (`../docs` → `misc/docs`); `netlify.toml` `base = "frontend"`.
- [x] Ignore rules moved into `frontend/.gitignore` (relative); root `.gitignore` removed; the
      42 MB `frontend/public/models/` model stays tracked (not ignored).
- [x] Prose updated for new paths: `.claude/CLAUDE.md`, `misc/docs/SPEC.md`, `README.md`.
- [x] Verified: `npm install` (postinstall copy-engine) + `npm run build` + `npm test` (26 pass)
      from `frontend/`; browser check — tournament list, tournament page, live board, **Analyze**
      (Stockfish from `/engine/`), **Insights** (Win Chances + Predicted move; Maia model from
      `/models/`). No new console errors; CSP unchanged.

### Review
Pure relocation — `src/` is self-contained (no import climbs out of it) and runtime asset URLs
(`/engine/`, `/ort/`, `/models/`, `/favicon.svg`) kept working because `public/` moved with the
app. The site behaves exactly as before. `docs/fide-feds.json` stayed in `misc/docs/` because the
app bundles its own copy at `frontend/src/data/fide-feds.json`; `netlify.toml` stayed at the root
because Netlify reads it there to discover `base = "frontend"`. Nothing committed yet.
