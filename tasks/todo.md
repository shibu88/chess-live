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
