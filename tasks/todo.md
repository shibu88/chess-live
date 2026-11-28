# Phase 5b — variation ops

Right-click a variation move to Promote / Make main line / Delete. Ops are
live-safe: the broadcast mainline (`mainlineNodes` "spine") is fixed and still
drives the compact view, reconcile and "back to live"; promote/delete only
reorder the display children.
Design: `docs/superpowers/specs/2026-11-28-game-viewer-ui-upgrades-design.md` §5 Phase 5 (5b).

## 1. Tree ops (`src/lib/gameTree.js`)
- [x] `isOnMainline(tree, node)` = `mainlineNodes[node.ply] === node` (spine membership, O(1))
- [x] `spineTip(tree)` = last spine node
- [x] `promote(tree, node)` — move node to front of its parent's children
- [x] `promoteToMainline(tree, node)` — do that for node and every ancestor
- [x] `deleteFrom(tree, node)` — remove node+subtree (detach `parent`); refuse on root or a spine move
- [x] `isAttached(tree, node)` — still connected to the root?

## 2. Viewer wiring (`src/views/game.js`)
- [x] Use `isOnMainline(tree, state.node)`; replace `mainlineTip(tree.root)` with `spineTip(tree)` everywhere (live clock, follow-live, back-to-game, init)
- [x] Right-click a variation move → menu Promote / Make main line / Delete; op + redraw; if the current node was deleted, fall back to its parent
- [x] Close the menu on draw, on any click, and on route-change teardown

## 3. Move list (`src/ui/moveList.js`)
- [x] Set `tok._node` on each move token for the viewer's contextmenu handler

## 4. Styles (`src/styles/game.css`)
- [x] `.ctx-menu` / `.ctx-item`

## Wrap-up
- [x] Menu labels via `textContent`
- [x] `npm run build` passes
- [x] Review section added

## Review

**What changed**

1. **Tree ops (`src/lib/gameTree.js`).** `isOnMainline` is now `isOnMainline(tree, node)` =
   `tree.mainlineNodes[node.ply] === node` — membership in the broadcast *spine*, so it
   stays correct after the display children are reordered. `spineTip(tree)` returns the
   last spine node. `promote` moves a node to the front of its parent's children;
   `promoteToMainline` does so up every ancestor; `deleteFrom` removes a node + subtree
   (and nulls its `parent`) but refuses the root and any spine move. `isAttached` reports
   whether a node is still connected to the root. Crucially, **none of these touch
   `mainlineNodes`** — the spine is immutable — so the compact view, live `reconcileMainline`
   and "back to live" keep following the real broadcast even after you reshape your
   analysis.

2. **Viewer (`src/views/game.js`).** All "latest broadcast move" logic now uses
   `spineTip(tree)` (init, live clock tick, follow-live, "back to game"), and the
   compact-vs-tree decision uses `isOnMainline(tree, state.node)`. A right-click on a
   *variation* move opens a small context menu (Promote / Make main line / Delete from
   here); the chosen op runs, the menu closes and the viewer redraws. If the shown node
   was in a deleted subtree, it falls back to the deleted node's parent. The menu closes
   on any draw, any document click, and on route-change teardown.

3. **Move list (`src/ui/moveList.js`).** Each move token carries a `_node` reference so
   the viewer's delegated `contextmenu` handler can find the node it was fired on.

4. **Styles (`src/styles/game.css`).** `.ctx-menu` (fixed, elevated) + `.ctx-item`.

**Bug found & fixed during verification**
- Delete left the viewer on an *orphaned* position: `deleteFrom` removed the node from its
  parent's `children` but didn't clear the node's own `parent`, so `isAttached` still
  walked up to the root and reported it attached — the fallback-to-parent never ran.
  Fixed by nulling `node.parent` in `deleteFrom`. Re-verified: delete now returns to the
  parent move and the compact view.

**How to test**
- `npm run dev`, open a game, play a non-mainline move to make a variation, then
  **right-click** that move: Promote (brings it ahead of its siblings in the tree),
  Make main line (makes its whole line the displayed main line), Delete from here
  (removes it and returns you to the parent). Right-clicking a mainline move does nothing.
  "↩ Back to game" still returns to the real latest broadcast move and the compact list.
- Verified in-browser this session: menu opens only on variation moves; Promote reorders
  the display (spine untouched); Delete removes the line and falls back to the parent +
  compact view; no console errors; build passes.

**Left / notes**
- "Make main line" uses the same splice mechanism as Promote, applied up the ancestors;
  exercised via Promote (one level) this session — the multi-level path is the same loop.
- Still worth a manual pass (carried over from 5a): **promotion** of a pawn in explore,
  and **live reconcile** while sitting in a variation (the variation should survive; the
  spine advances). Both are code-complete and, now with the spine/display split, promote
  and delete made during a live game are preserved across updates by design.
