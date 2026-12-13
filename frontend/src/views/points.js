// Points page (route #/t/{tourId}/points[/official]), two tabs:
//  - "Broadcast games": every player's result in each round and their total,
//    after the last round with results. Built from the round games (endpoint E,
//    one request per started round, through the queue) — so it counts only the
//    games Lichess broadcast, not the official standings.
//  - "Official standings": the organiser's standings page (tour.info.standings)
//    embedded in a sandboxed frame. Their page, served by them — nothing is
//    copied (chess-results' terms forbid republishing its data elsewhere).
// All names are untrusted: textContent / createElement only.
import { getTournament, getRound } from '../api/lichess.js';
import { makeFlag } from '../ui/flag.js';
import { makeAvatar } from '../ui/playerBar.js';
import { SITE_NAME } from '../config.js';
import { skeleton, errorState } from '../ui/states.js';

// A game's result from one side: 1, 0.5 or 0; null while unfinished.
const WHITE_SCORE = { '1-0': 1, '0-1': 0, '½-½': 0.5, '1/2-1/2': 0.5 };

const fmtPts = (n) => {
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  if (!half) return String(whole);
  return whole === 0 ? '½' : `${whole}½`;
};
const fmtCell = (s) => (s === 1 ? '1' : s === 0.5 ? '½' : '0');

// Only http(s) links (SPEC §5.3).
const safeHttpUrl = (url) => (typeof url === 'string' && /^https?:\/\//.test(url) ? url : null);

// Same person across rounds: FIDE id when there is one, else the name.
const playerKey = (p) => (p.fideId ? 'f' + p.fideId : 'n' + (p.name || '').trim().toLowerCase());

/**
 * Fold the rounds' games into one row per player.
 * rounds: [{ index, games[] }] → { rows[], photos }
 */
function buildTable(roundData) {
  const byKey = new Map();
  const photos = {};
  const row = (p) => {
    const k = playerKey(p);
    let r = byKey.get(k);
    if (!r) {
      r = { player: { ...p }, cells: new Map(), pts: 0, played: 0 };
      byKey.set(k, r);
    }
    // Keep the most recent rating / title / federation seen.
    for (const f of ['rating', 'title', 'fed', 'fideId']) if (p[f] != null) r.player[f] = p[f];
    return r;
  };

  for (const { index, games, photos: ph } of roundData) {
    Object.assign(photos, ph || {});
    for (const g of games || []) {
      const [w, b] = g.players || [];
      if (!w?.name || !b?.name) continue;
      const ws = WHITE_SCORE[g.status];
      for (const [me, opp, color, score] of [
        [w, b, 'White', ws],
        [b, w, 'Black', ws == null ? null : 1 - ws],
      ]) {
        const r = row(me);
        // Normally one game per round. Two means the organiser entered two
        // different people under the same name/FIDE id — keep both results
        // (so the cells still add up to the total) and flag the row.
        const list = r.cells.get(index) || [];
        list.push({ score, color, opp: opp.name });
        r.cells.set(index, list);
        if (list.length > 1) r.dup = true;
        if (score != null) {
          r.pts += score;
          r.played += 1;
        }
      }
    }
  }

  const rows = [...byKey.values()].sort(
    (a, b) =>
      b.pts - a.pts ||
      (b.player.rating || 0) - (a.player.rating || 0) ||
      (a.player.name || '').localeCompare(b.player.name || ''),
  );
  return { rows, photos };
}

function playerCell(p, photos) {
  const td = document.createElement('td');
  td.className = 'pt-player';
  const inner = document.createElement('div');
  inner.className = 'pt-player-inner';
  // Photo only when Lichess has one (no initials circle), then the title
  // (GM, IM, CM…) left of the flag, then the name.
  const avatar = makeAvatar(p, photos, { initials: false });
  if (avatar) {
    avatar.classList.add('pt-avatar');
    inner.append(avatar);
  }
  if (p.title) {
    const t = document.createElement('span');
    t.className = 'gl-title';
    t.textContent = p.title;
    inner.append(t);
  }
  inner.append(makeFlag(p.fed));
  const name = document.createElement('span');
  name.className = 'pt-name';
  name.textContent = p.name || '';
  inner.append(name);
  if (p.rating != null) {
    const r = document.createElement('span');
    r.className = 'pt-rating';
    r.textContent = String(p.rating);
    inner.append(r);
  }
  td.append(inner);
  return td;
}

function renderTable({ rounds, rows, photos }) {
  const scroll = document.createElement('div');
  scroll.className = 'pt-scroll';
  const table = document.createElement('table');
  table.className = 'points-table';

  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  const th = (text, cls, title) => {
    const el = document.createElement('th');
    el.textContent = text;
    if (cls) el.className = cls;
    if (title) el.title = title;
    return el;
  };
  hr.append(th('#', 'pt-rank'), th('Player', 'pt-player'));
  rounds.forEach((r, i) => hr.append(th('R' + (i + 1), 'pt-round', r.name || '')));
  hr.append(th('Pts', 'pt-pts'));
  thead.append(hr);

  const tbody = document.createElement('tbody');
  let rank = 0;
  let prevPts = null;
  rows.forEach((r, i) => {
    if (r.pts !== prevPts) rank = i + 1; // equal points share a rank
    prevPts = r.pts;
    const tr = document.createElement('tr');
    const tdRank = document.createElement('td');
    tdRank.className = 'pt-rank';
    tdRank.textContent = String(rank);
    tr.append(tdRank, playerCell(r.player, photos));

    rounds.forEach((_, idx) => {
      const td = document.createElement('td');
      const list = r.cells.get(idx);
      if (!list) {
        td.className = 'pt-round none';
        td.textContent = '–';
        td.title = 'Not on a broadcast board this round';
      } else {
        // Usually one game; two only for a flagged duplicate row.
        td.className = 'pt-round';
        const tips = [];
        list.forEach((c, k) => {
          const span = document.createElement('span');
          if (c.score == null) {
            span.className = 'live';
            span.textContent = '*';
            tips.push(`Playing now vs ${c.opp} (${c.color})`);
          } else {
            span.className = c.score === 1 ? 'win' : c.score === 0 ? 'loss' : 'draw';
            span.textContent = fmtCell(c.score);
            tips.push(`vs ${c.opp} (${c.color})`);
          }
          if (k) td.append(' ');
          td.append(span);
        });
        td.title = tips.join('\n');
      }
      tr.append(td);
    });

    const tdPts = document.createElement('td');
    tdPts.className = 'pt-pts';
    tdPts.textContent = fmtPts(r.pts);
    // Rounds with no broadcast game for this player: the total is a minimum,
    // so show "7+" rather than a final-looking "7".
    const missing = rounds.filter((_, idx) => !r.cells.has(idx)).length;
    if (missing) {
      tr.classList.add('pt-partial');
      const plus = document.createElement('span');
      plus.className = 'pt-plus';
      plus.textContent = '+';
      tdPts.append(plus);
      tdPts.title =
        `${missing} round${missing > 1 ? 's' : ''} not broadcast — ` +
        'the real total may be higher. See “Official standings”.';
    }
    if (r.dup) {
      tr.classList.add('pt-dup');
      const warn = document.createElement('span');
      warn.className = 'pt-dup-mark';
      warn.textContent = ' ⚠';
      tdPts.append(warn);
      const msg =
        'Two different players share this name and FIDE ID in the broadcast data, ' +
        'so their games are combined in this row.';
      tr.querySelector('.pt-name').title = msg;
      tdPts.title = tdPts.title ? `${tdPts.title}\n${msg}` : msg;
    }
    tr.append(tdPts);
    tbody.append(tr);
  });

  table.append(thead, tbody);
  scroll.append(table);
  return scroll;
}

// Standings sites confirmed (in a real browser) to refuse being framed — for
// these we show a link card instead of a broken frame. Header checks alone
// aren't reliable (info64 looks frameable to curl but Chrome blocks it).
const NO_FRAME_HOSTS = ['info64.org'];

// The official page in a frame. http → https, since an http frame inside an
// https site is blocked as mixed content. Some sites refuse to be framed, and
// the browser gives no reliable signal for that, so "Open in new tab" is always
// shown alongside.
function renderOfficial(url) {
  const box = document.createElement('div');
  box.className = 'pt-official';

  const bar = document.createElement('div');
  bar.className = 'pt-official-bar';
  const host = document.createElement('span');
  host.className = 'pt-official-host';
  let hostname = '';
  try {
    hostname = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    /* keep empty */
  }
  host.textContent = hostname ? `From ${hostname}` : 'Official standings';
  const open = document.createElement('a');
  open.href = url;
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  open.textContent = 'Open in new tab ↗';
  bar.append(host, open);

  if (NO_FRAME_HOSTS.some((h) => hostname === h || hostname.endsWith('.' + h))) {
    const card = document.createElement('div');
    card.className = 'pt-official-card';
    const p = document.createElement('p');
    p.textContent = `${hostname} doesn’t allow its standings to be shown inside other sites.`;
    const a = document.createElement('a');
    a.className = 'filter-tab active';
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = `Open standings on ${hostname} ↗`;
    card.append(p, a);
    box.append(bar, card);
    return box;
  }

  const frame = document.createElement('iframe');
  frame.className = 'pt-official-frame';
  frame.src = url.replace(/^http:\/\//, 'https://');
  frame.title = 'Official standings';
  frame.loading = 'lazy';
  frame.referrerPolicy = 'no-referrer';
  // Scripts + forms so the organiser's page works (chess-results navigates via
  // form posts); same-origin is THEIR origin, not ours. No top navigation.
  frame.setAttribute(
    'sandbox',
    'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox',
  );

  // The hint sits in the bar (not below the frame), so the frame can run to the
  // bottom of the screen.
  const hint = document.createElement('span');
  hint.className = 'pt-official-hint';
  hint.textContent = 'Blank? That site doesn’t allow being shown here — open it in a new tab.';
  open.before(hint);

  box.append(bar, frame);
  return box;
}

// Full-bleed official page: the frame leaves the centred page column, spans the
// whole width of the main area and fills it down to the bottom of the screen
// (their page scrolls inside it), so it reads as one site, not a box in a box.
function fitOfficialFrame(main, box) {
  const frame = box.querySelector('.pt-official-frame');
  if (!frame) return;
  main.append(frame);
  const fit = () => {
    if (!frame.isConnected) {
      window.removeEventListener('resize', fit);
      return;
    }
    const top = frame.getBoundingClientRect().top + window.scrollY;
    frame.style.height = Math.max(420, window.innerHeight - top) + 'px';
  };
  window.addEventListener('resize', fit);
  fit();
}

export function renderPoints(main, { tourId, tab = 'auto' }) {
  const wrap = document.createElement('div');
  wrap.className = 'tour-page points-page';
  main.append(wrap);
  let alive = true;
  window.addEventListener('hashchange', () => (alive = false), { once: true });

  load();

  function load() {
    wrap.replaceChildren(skeleton('sk-line'), skeleton('sk-line'));
    for (let i = 0; i < 6; i++) wrap.append(skeleton('sk-row'));
    getTournament(tourId)
      .then(onTournament)
      .catch((err) => {
        console.error('[points] tournament (D) failed:', err);
        if (alive) wrap.replaceChildren(errorState('Could not load this tournament.', load));
      });
  }

  async function onTournament(d) {
    if (!alive) return;
    const tour = d.tour || {};
    document.title = `Points table · ${tour.name || 'Tournament'} · ${SITE_NAME}`;

    // Header: name, then a back link to the games + the official standings.
    const header = document.createElement('div');
    header.className = 'tour-header';
    const h1 = document.createElement('h1');
    h1.className = 'tour-name';
    h1.textContent = tour.name || 'Tournament';
    const sub = document.createElement('div');
    sub.className = 'tour-info';
    sub.textContent = 'Points table';
    const links = document.createElement('div');
    links.className = 'tour-links';
    const games = document.createElement('a');
    games.href = `#/t/${tourId}`;
    games.textContent = '← Games';
    links.append(games);
    header.append(h1, sub, links);

    // Tabs: Official standings (first + default, only with a standings URL) |
    // Broadcast games (partial). The broadcast table misses every board Lichess
    // didn't broadcast, so it's never the default when official ones exist.
    const standings = safeHttpUrl(tour.info?.standings);
    const showOfficial = !!standings && tab !== 'broadcast';
    const tabs = document.createElement('div');
    tabs.className = 'pt-tabs';
    const mkTab = (label, href, active) => {
      const a = document.createElement('a');
      a.className = 'filter-tab' + (active ? ' active' : '');
      a.href = href;
      a.textContent = label;
      if (active) a.setAttribute('aria-current', 'page');
      return a;
    };
    if (standings) {
      tabs.append(mkTab('Official standings', `#/t/${tourId}/points/official`, showOfficial));
    }
    tabs.append(
      mkTab('Broadcast games (partial)', `#/t/${tourId}/points/broadcast`, !showOfficial),
    );

    if (showOfficial) {
      const official = renderOfficial(standings);
      wrap.replaceChildren(header, tabs, official);
      fitOfficialFrame(main, official);
      return; // no broadcast rounds needed on this tab
    }

    const note = document.createElement('p');
    note.className = 'pt-note';
    note.textContent =
      'Partial: counts only the games Lichess broadcast. “–” = that round’s game ' +
      'wasn’t broadcast, and a total with “+” (e.g. 7+) may be higher. ' +
      (standings
        ? 'The “Official standings” tab has the real ranking.'
        : 'This tournament has no official standings link.');

    const body = document.createElement('div');
    wrap.replaceChildren(header, tabs, note, body);

    // Rounds that have started (finished or being played) — "after the last
    // recorded round". Upcoming rounds have no results yet.
    const rounds = (d.rounds || []).filter((r) => r.finishedAt || r.ongoing);
    if (!rounds.length) {
      const msg = document.createElement('p');
      msg.className = 'state-msg';
      msg.textContent = 'No round has been played yet.';
      body.append(msg);
      return;
    }

    const progress = document.createElement('p');
    progress.className = 'state-msg';
    body.append(progress);

    const roundData = [];
    let failed = 0;
    for (let i = 0; i < rounds.length; i++) {
      progress.textContent = `Loading round ${i + 1} of ${rounds.length}…`;
      try {
        const e = await getRound(rounds[i].id); // queued, one at a time
        if (!alive) return;
        roundData.push({ index: i, games: e.games, photos: e.photos });
      } catch (err) {
        failed += 1;
        console.error(`[points] round ${rounds[i].id} (E) failed:`, err);
      }
    }
    if (!alive) return;
    if (!roundData.length) {
      body.replaceChildren(errorState('Could not load the rounds.', load));
      return;
    }

    const { rows, photos } = buildTable(roundData);
    if (!rows.length) {
      progress.textContent = 'No broadcast games with players yet.';
      return;
    }
    const last = rounds[rounds.length - 1];
    progress.className = 'pt-after';
    progress.textContent =
      `After ${last.name || 'round ' + rounds.length}` +
      (last.ongoing ? ' (in progress)' : '') +
      ` · ${rows.length} players` +
      (failed ? ` · ${failed} round(s) could not be loaded` : '');
    body.append(renderTable({ rounds, rows, photos }));
  }
}
