// Move list (SPEC §5.4). Two modes over the game tree (Phase 5):
//   - following the mainline → a compact window of the last ~7 move rows
//   - exploring a variation  → the full flowing tree (mainline + parenthesised
//     variations, recursive), like Lichess.
// A finished game shows its result beneath. All move text via textContent.

const WINDOW_ROWS = 7; // move-number rows shown in the compact (following) view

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

// --- Compact mainline window (following) -----------------------------------
function renderCompact(list, mainlineNodes, currentNode, onPick) {
  const totalRows = Math.ceil((mainlineNodes.length - 1) / 2);
  const curPly = currentNode.ply;
  const curRow = curPly > 0 ? Math.ceil(curPly / 2) : 0;

  let startRow = 1;
  let endRow = totalRows;
  if (totalRows > WINDOW_ROWS) {
    endRow = totalRows;
    startRow = Math.max(1, endRow - WINDOW_ROWS + 1);
    if (curRow < startRow) {
      startRow = Math.max(1, curRow - 1);
      endRow = Math.min(totalRows, startRow + WINDOW_ROWS - 1);
    }
  }

  if (startRow > 1) {
    const more = document.createElement('div');
    more.className = 'ml-more';
    more.textContent = '…';
    more.title = 'Earlier moves — use ◀ or Home';
    list.append(more);
  }

  for (let i = startRow - 1; i < endRow; i++) {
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

// --- Full flowing tree (exploring) -----------------------------------------
function appendNum(container, node, forceBlack) {
  const whiteMove = node.ply % 2 === 1;
  if (!whiteMove && !forceBlack) return;
  const num = document.createElement('span');
  num.className = 'ml-tnum';
  num.textContent = node.moveNumber + (whiteMove ? '.' : '…');
  container.append(num);
}

// Render the line that begins at `node`, following first-children to its end,
// emitting any variations (later children) as parenthesised sub-lines.
function renderLineFrom(container, node, currentNode, onPick, forceNum) {
  let cur = node;
  let force = forceNum;
  while (cur) {
    appendNum(container, cur, force);
    container.append(moveToken(cur, currentNode, onPick, false));
    const kids = cur.children;
    if (kids.length === 0) break;
    if (kids.length > 1) {
      for (let k = 1; k < kids.length; k++) {
        const v = document.createElement('span');
        v.className = 'ml-var';
        v.append(document.createTextNode('('));
        renderLineFrom(v, kids[k], currentNode, onPick, true);
        v.append(document.createTextNode(')'));
        container.append(v);
      }
      cur = kids[0];
      force = true; // reprint the number after the variation block
    } else {
      cur = kids[0];
      force = false;
    }
  }
}

function renderTree(list, root, currentNode, onPick) {
  const tree = document.createElement('div');
  tree.className = 'ml-tree';

  const start = document.createElement('span');
  start.className = 'ml-move ml-start' + (root === currentNode ? ' current' : '');
  start.textContent = '⟲';
  start.title = 'Start position';
  start.addEventListener('click', () => onPick(root));
  tree.append(start);

  if (root.children[0]) renderLineFrom(tree, root.children[0], currentNode, onPick, true);
  for (let k = 1; k < root.children.length; k++) {
    const v = document.createElement('span');
    v.className = 'ml-var';
    v.append(document.createTextNode('('));
    renderLineFrom(v, root.children[k], currentNode, onPick, true);
    v.append(document.createTextNode(')'));
    tree.append(v);
  }
  list.append(tree);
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
