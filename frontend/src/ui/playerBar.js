// Player bar for the game viewer (SPEC §5.4): flag · title · name · rating,
// with the frozen clock at the current ply and a result box when finished.
import { makeFlag } from './flag.js';
import { formatClock } from '../lib/time.js';

function resultFor(status, color) {
  if (status === '1-0') return color === 'white' ? '1' : '0';
  if (status === '0-1') return color === 'white' ? '0' : '1';
  if (status === '½-½' || status === '1/2-1/2') return '½';
  return null;
}

// Up to two initials from a player's (untrusted) name, for the photo fallback.
// "Gukesh D" → "GD"; "Sindarov, Javokhir" → "SJ".
function initialsOf(name) {
  const parts = (name || '').split(/[^\p{L}]+/u).filter(Boolean);
  return (parts.slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase();
}

// A circular avatar: the Lichess broadcast photo when there is one, else an
// initials placeholder. `photos` is endpoint E's map (fideId → { small, medium }).
// Also used by the points table, with { initials: false }: no photo → null
// (and a photo that fails to load is just removed), no initials circle.
export function makeAvatar(player, photos, { initials = true } = {}) {
  const name = player.name || '';
  const placeholder = () => {
    if (!initials) return null;
    const span = document.createElement('span');
    span.className = 'pb-avatar placeholder';
    span.textContent = initialsOf(name);
    span.setAttribute('aria-hidden', 'true');
    return span;
  };

  const entry = photos && player.fideId != null ? photos[String(player.fideId)] : null;
  const url = entry && (entry.medium || entry.small);
  if (typeof url !== 'string' || !url.startsWith('https://image.lichess.org/')) {
    return placeholder();
  }

  const img = document.createElement('img');
  img.className = 'pb-avatar';
  img.src = url;
  img.alt = '';
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  img.draggable = false;
  img.addEventListener(
    'error',
    () => {
      const ph = placeholder();
      if (ph) img.replaceWith(ph);
      else img.remove();
    },
    { once: true },
  );
  return img;
}

/**
 * opts: { player, status, color: 'white'|'black', clock: centis|null, photos? }
 * `photos` = endpoint E's photo map (fideId → { small, medium }); optional.
 * Returns a player-bar element.
 */
export function renderPlayerBar({ player, status, color, clock, photos }) {
  const p = player || {};
  const bar = document.createElement('div');
  bar.className = 'player-bar';

  const left = document.createElement('div');
  left.className = 'pb-left';
  left.append(makeAvatar(p, photos), makeFlag(p.fed));
  if (p.title) {
    const t = document.createElement('span');
    t.className = 'pb-title';
    t.textContent = p.title;
    left.append(t);
  }
  const name = document.createElement('span');
  name.className = 'pb-name';
  name.textContent = p.name || '';
  left.append(name);
  if (p.rating != null) {
    const r = document.createElement('span');
    r.className = 'pb-rating';
    r.textContent = String(p.rating);
    left.append(r);
  }

  const right = document.createElement('div');
  right.className = 'pb-right';
  if (status && status !== '*') {
    const r = resultFor(status, color);
    if (r != null) {
      const box = document.createElement('span');
      box.className = 'pb-result ' + (r === '1' ? 'win' : r === '0' ? 'loss' : 'draw');
      box.textContent = r;
      right.append(box);
    }
  }
  if (clock != null) {
    const c = document.createElement('span');
    c.className = 'pb-clock' + (clock < 1000 ? ' low' : '');
    c.textContent = formatClock(clock);
    right.append(c);
  }

  bar.append(left, right);
  return bar;
}
