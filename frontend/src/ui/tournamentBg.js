// Decorative 3D-piece backdrop for the tournament page (SPEC §4.1 look).
// A fixed, full-viewport layer that sits behind the content (z-index below the
// page content, see tournament.css). Purely decorative: aria-hidden and
// pointer-events:none, so it's invisible to assistive tech and never catches clicks.
//
// Images are the transparent 3D WebP pieces shipped in
// public/pieces3d/chess-3d-pieces/. Positions live in one array below.

const PIECE_DIR = '/pieces3d/chess-3d-pieces/';

// left/top are viewport percentages; height is in px; rot is the tilt in degrees.
// `core` = shown on narrow screens (king, queen, knight); the rest hide under 600px.
export const TOUR_BG_PIECES = [
  { file: 'piece-wK.webp', left: 8, top: 12, height: 300, rot: -10, core: true },
  { file: 'piece-bQ.webp', left: 78, top: 8, height: 280, rot: 8, core: true },
  { file: 'piece-wN.webp', left: 4, top: 58, height: 240, rot: -6, core: true },
  { file: 'piece-bR.webp', left: 84, top: 55, height: 220, rot: 10 },
  { file: 'piece-wB.webp', left: 38, top: 62, height: 200, rot: -4 },
  { file: 'piece-bP.webp', left: 60, top: 30, height: 170, rot: 6 },
];

// Build the decorative layer. Append it to the page; the router clears it on any
// route change, so it only ever lives on the tournament page.
export function createTournamentBg() {
  const layer = document.createElement('div');
  layer.className = 'tour-deco';
  layer.setAttribute('aria-hidden', 'true');

  for (const p of TOUR_BG_PIECES) {
    const img = document.createElement('img');
    img.className = 'tour-deco-piece' + (p.core ? ' core' : '');
    img.src = PIECE_DIR + p.file;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.style.left = p.left + '%';
    img.style.top = p.top + '%';
    img.style.height = p.height + 'px';
    img.style.setProperty('--rot', p.rot + 'deg');
    layer.append(img);
  }
  return layer;
}
