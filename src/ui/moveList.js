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

// --- Full tree (exploring): mainline as two-column rows; each variation as one
// inline flowing grey row, with nested sub-variations in parentheses (Lichess). ---
function twoColRow(list, numText) {
  const row = document.createElement('div');
  row.className = 'ml-row';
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

// Inline move number inside a variation line ("9." or "9…").
function appendVnum(container, node, forceBlack) {
  const white = node.ply % 2 === 1;
  if (!white && !forceBlack) return;
  const n = document.createElement('span');
  n.className = 'ml-vnum';
  n.textContent = node.moveNumber + (white ? '.' : '…');
  container.append(n);
}

// Flowing render of a line, following first-children; nested sub-variations in ().
function renderVarFlow(container, node, currentNode, onPick, forceNum) {
  let cur = node;
  let force = forceNum;
  while (cur) {
    appendVnum(container, cur, force);
    container.append(moveToken(cur, currentNode, onPick, true));
    const kids = cur.children;
    if (kids.length === 0) break;
    if (kids.length > 1) {
      for (let k = 1; k < kids.length; k++) {
        const paren = document.createElement('span');
        paren.className = 'ml-paren';
        paren.append(document.createTextNode(' ('));
        renderVarFlow(paren, kids[k], currentNode, onPick, true);
        paren.append(document.createTextNode(')'));
        container.append(paren);
      }
      cur = kids[0];
      force = true; // reprint the number after the parenthesised block
    } else {
      cur = kids[0];
      force = false;
    }
  }
}

// One variation = one indented, grey, full-width flowing row.
function varLineRow(list, startNode, currentNode, onPick) {
  const row = document.createElement('div');
  row.className = 'ml-varline';
  renderVarFlow(row, startNode, currentNode, onPick, true);
  list.append(row);
}

function renderTree(list, root, mainlineNodes, currentNode, onPick) {
  const startRow = document.createElement('div');
  startRow.className = 'ml-row ml-startrow';
  const btn = document.createElement('span');
  btn.className = 'ml-move ml-start' + (root === currentNode ? ' current' : '');
  btn.textContent = '⟲ Start';
  btn.title = 'Start position';
  btn.addEventListener('click', () => onPick(root));
  startRow.append(btn);
  list.append(startRow);

  // Start the list at the branch of the current side line — don't list the whole
  // mainline history before it. Branch = the mainline move the variation leaves from.
  const onSpine = (x) => mainlineNodes[x.ply] === x;
  let b = currentNode;
  while (b.parent && !onSpine(b)) b = b.parent;
  let node = (b.children[0] || root.children[0]) || null;

  // Hint that earlier moves are hidden (reach them with ◀ / Home).
  if (node && node.parent && node.parent !== root) {
    const more = document.createElement('div');
    more.className = 'ml-more';
    more.textContent = '…';
    more.title = 'Earlier moves — use ◀ or Home';
    list.append(more);
  }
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
      row = twoColRow(list, node.moveNumber + '.');
      row.append(moveToken(node, currentNode, onPick, true));
      awaitingBlack = true;
    } else {
      if (!row) {
        row = twoColRow(list, node.moveNumber + '…');
        row.append(emptyCell());
      }
      row.append(moveToken(node, currentNode, onPick, true));
      row = null;
      awaitingBlack = false;
    }

    const parent = node.parent;
    if (parent && parent.children[0] === node && parent.children.length > 1) {
      closeRow();
      for (let k = 1; k < parent.children.length; k++) {
        varLineRow(list, parent.children[k], currentNode, onPick);
      }
    }

    node = node.children[0] || null;
  }
  closeRow();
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

  if (exploring) renderTree(list, root, mainlineNodes, currentNode, onPick);
  else renderCompact(list, mainlineNodes, currentNode, onPick);

  const footer = result && result !== '*' ? resultFooter(result) : null;
  if (footer) list.append(footer);

  container.replaceChildren(list);
  const cur = list.querySelector('.ml-move.current');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
}
