// Green chess board (SPEC §4.3). Renders a position from a FEN with last-move
// highlight and check glow. Pieces: cburnett SVGs from /piece/cburnett/.
// When `interactive` with an `onMove` callback, pieces can be moved by click or
// drag (legal moves only, via chess.js) to explore variations (Phase 5).
import { Chess } from 'chess.js';

// THE single square-colour function (SPEC §4.3): a1 = (0,0) is dark/green,
// h1 = (7,0) is light/white. Keep this definition in one place.
export function isLightSquare(file, rank) {
  return (file + rank) % 2 === 1;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function fenToPieces(fen) {
  if (!fen) return {}; // no position yet → render an empty board, never crash
  const rows = fen.split(' ')[0].split('/'); // rows[0] = rank 8
  const pieces = {};
  for (let r = 0; r < 8; r++) {
    const rankNum = 8 - r;
    let file = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) {
        file += Number(ch);
      } else {
        const code = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
        pieces[FILES[file] + rankNum] = code;
        file++;
      }
    }
  }
  return pieces;
}

// Preload the 12 piece SVGs once and inline them as data URIs, so later board
// re-renders (and the live stream, which redraws on every move) never re-fetch
// from the server. A brief network blip or a restarting dev server can no longer
// blank the board — once loaded, the pieces are self-contained.
const PIECE_CODES = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];
const pieceDataUri = Object.create(null);
for (const code of PIECE_CODES) {
  fetch(`/piece/cburnett/${code}.svg`)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((svg) => {
      pieceDataUri[code] = 'data:image/svg+xml,' + encodeURIComponent(svg);
    })
    .catch(() => {}); // leave unset → pieceImg falls back to the URL
}

function pieceImg(code) {
  const img = document.createElement('img');
  img.className = 'piece';
  img.src = pieceDataUri[code] || `/piece/cburnett/${code}.svg`;
  img.alt = '';
  img.draggable = false;
  return img;
}

/**
 * Render a board into `container`.
 * opts: { fen, orientation: 'white'|'black', lastMove: {from,to}|null,
 *         checkSquare: 'e1'|null, interactive?: bool, onMove?: (from,to,promotion)=>void }
 */
export function renderBoard(container, opts) {
  const {
    fen,
    orientation = 'white',
    lastMove,
    checkSquare,
    interactive = false,
    onMove = null,
  } = opts;
  const pieces = fenToPieces(fen);

  const displayRanks =
    orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const displayFiles = orientation === 'white' ? FILES : [...FILES].reverse();
  const leftFile = displayFiles[0];
  const bottomRank = displayRanks[7];

  const board = document.createElement('div');
  board.className = 'board';

  const squares = {}; // square -> element
  for (const rankNum of displayRanks) {
    for (const fileCh of displayFiles) {
      const fileIdx = fileCh.charCodeAt(0) - 97;
      const rankIdx = rankNum - 1;
      const light = isLightSquare(fileIdx, rankIdx);
      const square = fileCh + rankNum;

      const sq = document.createElement('div');
      sq.className = 'sq ' + (light ? 'light' : 'dark');
      sq.dataset.square = square;
      if (lastMove && (lastMove.from === square || lastMove.to === square)) {
        sq.classList.add('lastmove');
      }
      if (checkSquare === square) sq.classList.add('check');

      // Coordinates: rank numbers on the left file (top-left), file letters on
      // the bottom rank (bottom-right). Text colour = opposite square colour.
      if (fileCh === leftFile) {
        const c = document.createElement('span');
        c.className = 'coord rank';
        c.textContent = String(rankNum);
        sq.append(c);
      }
      if (rankNum === bottomRank) {
        const c = document.createElement('span');
        c.className = 'coord file';
        c.textContent = fileCh;
        sq.append(c);
      }

      const code = pieces[square];
      if (code) sq.append(pieceImg(code));

      board.append(sq);
      squares[square] = sq;
    }
  }

  container.replaceChildren(board);

  if (interactive && onMove) {
    wireInteraction(board, squares, fen, onMove, orientation);
  }
}

// --- Click / drag interaction (Phase 5) ------------------------------------
function wireInteraction(board, squares, fen, onMove, orientation) {
  const chess = new Chess(fen);
  const turn = chess.turn(); // 'w' | 'b'
  let selected = null; // square string
  let picker = null; // open promotion picker element

  const legalFrom = (sq) => {
    try {
      return chess.moves({ square: sq, verbose: true });
    } catch {
      return [];
    }
  };

  const clearPicker = () => {
    if (picker) {
      picker.remove();
      picker = null;
    }
  };

  const clearSelection = () => {
    if (selected && squares[selected]) squares[selected].classList.remove('selected');
    for (const el of board.querySelectorAll('.move-target, .move-capture')) {
      el.classList.remove('move-target', 'move-capture');
    }
    selected = null;
  };

  const select = (sq) => {
    clearSelection();
    const moves = legalFrom(sq);
    if (!moves.length) return;
    selected = sq;
    squares[sq].classList.add('selected');
    for (const m of moves) {
      const t = squares[m.to];
      if (t) t.classList.add(m.flags.includes('c') || m.flags.includes('e') ? 'move-capture' : 'move-target');
    }
  };

  const hasOwnPiece = (sq) => {
    const p = chess.get(sq);
    return p && p.color === turn;
  };

  // Does from→to need a promotion choice?
  const promotionMoves = (from, to) =>
    legalFrom(from).filter((m) => m.to === to && m.promotion);

  const doMove = (from, to) => {
    const promos = promotionMoves(from, to);
    clearSelection();
    if (promos.length) {
      openPromotion(from, to);
      return;
    }
    const legal = legalFrom(from).some((m) => m.to === to);
    if (legal) onMove(from, to, undefined);
  };

  function openPromotion(from, to) {
    clearPicker();
    const color = turn; // the side moving promotes
    picker = document.createElement('div');
    picker.className = 'promo-picker';
    for (const pc of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-choice';
      btn.append(pieceImg(color + pc.toUpperCase()));
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        clearPicker();
        onMove(from, to, pc);
      });
      picker.append(btn);
    }
    const cancel = (ev) => {
      ev.stopPropagation();
      clearPicker();
    };
    picker.addEventListener('click', cancel);
    board.append(picker);
  }

  // Click-to-move.
  board.addEventListener('click', (ev) => {
    if (picker) return; // picker handles its own clicks
    const sqEl = ev.target.closest('.sq');
    if (!sqEl) return;
    const sq = sqEl.dataset.square;
    if (selected && sq !== selected) {
      if (legalFrom(selected).some((m) => m.to === sq)) {
        doMove(selected, sq);
        return;
      }
    }
    if (hasOwnPiece(sq)) select(sq);
    else clearSelection();
  });

  // Native drag-to-move: make this side's pieces draggable.
  for (const [sq, el] of Object.entries(squares)) {
    const img = el.querySelector('.piece');
    if (img && hasOwnPiece(sq)) {
      img.draggable = true;
      img.addEventListener('dragstart', (ev) => {
        clearPicker();
        select(sq);
        ev.dataTransfer?.setData('text/plain', sq);
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
      });
      img.addEventListener('dragend', () => clearSelection());
    }
  }
  board.addEventListener('dragover', (ev) => {
    if (selected) ev.preventDefault(); // allow drop
  });
  board.addEventListener('drop', (ev) => {
    ev.preventDefault();
    const from = ev.dataTransfer?.getData('text/plain') || selected;
    const sqEl = ev.target.closest('.sq');
    if (!from || !sqEl) return;
    const to = sqEl.dataset.square;
    if (from !== to && legalFrom(from).some((m) => m.to === to)) doMove(from, to);
    else clearSelection();
  });
}
