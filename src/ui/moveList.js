// Move list (SPEC §5.4). Two modes over the game tree (Phase 5):
//   - following the mainline → the mainline rows in a scrollable box,
//     auto-scrolled to the current move
//   - exploring a variation  → the full flowing tree (mainline + parenthesised
//     variations, recursive), like Lichess.
// A finished game shows its result beneath. All move text via textContent.

function fmtEval(ev) {
  if (ev && typeof ev === 'object' && 'mate' in ev) return '#' + ev.mate;
  const n = Number(ev);
  return (n >= 0 ? '+' : '') + n.toFixed(1);
}

function moveToken(node, currentNode, onPick, withEval) {
  const tok = document.createElement('span');
  tok.className = 'ml-move' + (node === currentNode ? ' current' : '');
  tok.dataset.nodeId = node.id;
  tok._node = node; // for the viewer's right-click (variation ops, Phase 5b)
  const s = document.createElement('span');
  s.className = 'ml-san';
  s.textContent = node.san;
  tok.append(s);
  if (withEval && node.eval != null) {
    const e = document.createElement('span');
    e.className = 'ml-eval';
    e.textContent = fmtEval(node.eval);
    tok.append(e);
  }
  tok.addEventListener('click', () => onPick(node));
  return tok;
}

// Score + word shown under the move list when the game is finished.
function resultFooter(result) {
  const map = {
    '1-0': ['1–0', 'White wins'],
    '0-1': ['0–1', 'Black wins'],
    '½-½': ['½–½', 'Draw'],
    '1/2-1/2': ['½–½', 'Draw'],
  };
  const pair = map[result];
  if (!pair) return null;
  const box = document.createElement('div');
  box.className = 'ml-result';
  const score = document.createElement('div');
  score.className = 'ml-result-score';
  score.textContent = pair[0];
  const word = document.createElement('div');
  word.className = 'ml-result-word';
  word.textContent = pair[1];
  box.append(score, word);
  return box;
}

// --- Compact mainline (following) ------------------------------------------
// All mainline rows, in the bounded scrollable box, auto-scrolled to the
// current move (see renderMoveList's scrollIntoView).
function renderCompact(list, mainlineNodes, currentNode, onPick) {
  const totalRows = Math.ceil((mainlineNodes.length - 1) / 2);

  for (let i = 0; i < totalRows; i++) {
    const row = document.createElement('div');
    row.className = 'ml-row';
    const num = document.createElement('span');
    num.className = 'ml-num';
    num.textContent = i + 1 + '.';
    row.append(num);

    const wNode = mainlineNodes[i * 2 + 1];
    row.append(moveToken(wNode, currentNode, onPick, true));

    const bNode = mainlineNodes[i * 2 + 2];
    if (bNode) {
      row.append(moveToken(bNode, currentNode, onPick, true));
    } else {
      const empty = document.createElement('span');
      empty.className = 'ml-move empty';
      row.append(empty);
    }
    list.append(row);
  }
}

// --- Full tree (exploring), in the same two-column row format as the mainline;
// variations are indented sub-blocks of the same rows. -----------------------
function twoColRow(list, numText, depth) {
  const row = document.createElement('div');
  row.className = 'ml-row' + (depth > 0 ? ' ml-rowvar' : '');
  if (depth > 0) row.style.paddingLeft = depth * 14 + 'px';
  const num = document.createElement('span');
  num.className = 'ml-num';
  num.textContent = numText;
  row.append(num);
  list.append(row);
  return row;
}

function emptyCell() {
  const e = document.createElement('span');
  e.className = 'ml-move empty';
  return e;
}

// Render one line (a node and its first-child chain) as two-column rows, with
// each move's alternatives (its siblings) emitted right after it as indented
// sub-blocks — the Lichess order (mainline move first, then its variations).
function renderLineRows(list, firstNode, currentNode, onPick, depth) {
  let node = firstNode;
  let row = null;
  let awaitingBlack = false;

  const closeRow = () => {
    if (row && awaitingBlack) row.append(emptyCell());
    row = null;
    awaitingBlack = false;
  };

  while (node) {
    if (node.ply % 2 === 1) {
      closeRow();
      row = twoColRow(list, node.moveNumber + '.', depth);
      row.append(moveToken(node, currentNode, onPick, true));
      awaitingBlack = true;
    } else {
      if (!row) {
        row = twoColRow(list, node.moveNumber + '…', depth);
        row.append(emptyCell());
      }
      row.append(moveToken(node, currentNode, onPick, true));
      row = null;
      awaitingBlack = false;
    }

    // Alternatives to this move = its siblings (parent's later children).
    const parent = node.parent;
    if (parent && parent.children[0] === node && parent.children.length > 1) {
      closeRow();
      for (let k = 1; k < parent.children.length; k++) {
        renderLineRows(list, parent.children[k], currentNode, onPick, depth + 1);
      }
    }

    node = node.children[0] || null;
  }
  closeRow();
}

function renderTree(list, root, currentNode, onPick) {
  const startRow = document.createElement('div');
  startRow.className = 'ml-row ml-startrow';
  const btn = document.createElement('span');
  btn.className = 'ml-move ml-start' + (root === currentNode ? ' current' : '');
  btn.textContent = '⟲ Start';
  btn.title = 'Start position';
  btn.addEventListener('click', () => onPick(root));
  startRow.append(btn);
  list.append(startRow);

  if (root.children[0]) renderLineRows(list, root.children[0], currentNode, onPick, 0);
}

/**
 * opts: { root, mainlineNodes, currentNode, onPick(node), result?, exploring? }
 * exploring=false → compact mainline window; true → full tree.
 */
export function renderMoveList(
  container,
  { root, mainlineNodes, currentNode, onPick, result, exploring = false },
) {
  const list = document.createElement('div');
  list.className = 'move-list';

  if (exploring) renderTree(list, root, currentNode, onPick);
  else renderCompact(list, mainlineNodes, currentNode, onPick);

  const footer = result && result !== '*' ? resultFooter(result) : null;
  if (footer) list.append(footer);

  container.replaceChildren(list);
  const cur = list.querySelector('.ml-move.current');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
}
