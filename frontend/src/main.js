// Chess Live — app shell + hash router (SPEC §2).
import 'flag-icons/css/flag-icons.min.css';
import './styles/theme.css';
import './styles/home.css';
import './styles/tournament.css';
import './styles/game.css';
import './styles/states.css';
import { onStatus, searchBroadcasts } from './api/lichess.js';
import { searchLoadedTours } from './lib/tourIndex.js';
import { SITE_NAME, DEFAULT_TOUR } from './config.js';
import { renderHome } from './views/home.js';
import { renderTournament } from './views/tournament.js';
import { renderGame } from './views/game.js';
import { renderPoints } from './views/points.js';
import { renderAbout } from './views/about.js';

const app = document.getElementById('app');

// --- Build the static shell once -------------------------------------------
const header = document.createElement('header');
header.className = 'site-header';

// Back arrow (top-left) — only shown on tournament/game pages.
const back = document.createElement('a');
back.className = 'site-back';
back.textContent = '←'; // ←
back.title = 'Back';
back.setAttribute('aria-label', 'Back'); // the glyph alone is not a clear name for screen readers
back.hidden = true;

// The back arrow retraces the user's own in-app steps, like the browser's back
// button (e.g. round 5 → the round 2 they were on before). `navIdx` is the
// forward depth from the first page loaded this session; when it's 0 there's
// nothing in-app to go back to, so the anchor's href (the logical parent) runs.
let navIdx = 0;
back.addEventListener('click', (e) => {
  if (navIdx > 0) {
    e.preventDefault();
    history.back();
  }
});

const brand = document.createElement('a');
brand.className = 'brand';
brand.href = '#/';
brand.textContent = SITE_NAME;

// Tournament search (shown in the header on the home page). Instant matches from
// the loaded tours (tourIndex) plus Lichess's broadcast search for anything else.
const headerSearch = document.createElement('div');
headerSearch.className = 'header-search';
headerSearch.hidden = true;
const searchInput = document.createElement('input');
searchInput.type = 'search';
searchInput.className = 'header-search-input';
searchInput.placeholder = 'Search tournaments…';
searchInput.setAttribute('aria-label', 'Search tournaments');
const searchResults = document.createElement('ul');
searchResults.className = 'header-search-results';
headerSearch.append(searchInput, searchResults);
wireHeaderSearch();

const nav = document.createElement('nav');

// Theme (dark/light) slide switch, styled like the Analyze toggle. Default is
// dark; the choice persists in localStorage and is applied before first paint by
// a small inline script in index.html. Sun ☀ (light) and moon ☾ (dark) sit at the
// two ends; the knob slides to the active side.
const themeToggle = document.createElement('button');
themeToggle.type = 'button';
themeToggle.className = 'theme-switch';
themeToggle.setAttribute('role', 'switch');
const themeSun = document.createElement('span');
themeSun.className = 'theme-switch-ico sun';
themeSun.textContent = '☀';
const themeMoon = document.createElement('span');
themeMoon.className = 'theme-switch-ico moon';
themeMoon.textContent = '☾';
const themeKnob = document.createElement('span');
themeKnob.className = 'theme-switch-knob';
themeToggle.append(themeSun, themeMoon, themeKnob);

const currentTheme = () =>
  document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('theme', theme);
  } catch (e) {
    /* storage unavailable (private mode) — theme still applies for this session */
  }
  themeToggle.classList.toggle('light', theme === 'light');
  themeToggle.setAttribute('aria-checked', theme === 'light' ? 'true' : 'false');
  const title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  themeToggle.title = title;
  themeToggle.setAttribute('aria-label', title);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#efece6' : '#161512');
}
themeToggle.addEventListener('click', () => {
  applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
});
applyTheme(currentTheme());

const navAbout = document.createElement('a');
navAbout.href = '#/about';
navAbout.textContent = 'About';
nav.append(themeToggle, navAbout);

header.append(back, brand, headerSearch, nav);

// Status banner (e.g. "Lichess is busy — retrying in 60 s").
const banner = document.createElement('div');
banner.className = 'status-banner';
banner.setAttribute('role', 'status'); // politely announce "Lichess is busy…" to screen readers
banner.hidden = true;
onStatus((message) => {
  if (message) {
    banner.textContent = message;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
});

const main = document.createElement('main');
main.className = 'site-main';
main.id = 'main';
main.tabIndex = -1; // programmatic focus target (skip link + route changes)

const footer = document.createElement('footer');
footer.className = 'site-footer';
footer.append('Live games via the free Lichess broadcast service · ');
const footerPrivacy = document.createElement('a');
footerPrivacy.href = '/privacy.html';
footerPrivacy.textContent = 'Privacy';
footer.append(footerPrivacy);

// Skip link: first thing a keyboard user tabs to, jumps past the header to the
// content. Uses JS focus (not an href fragment) so it doesn't touch the hash router.
const skip = document.createElement('a');
skip.className = 'skip-link';
skip.href = '#main';
skip.textContent = 'Skip to content';
skip.addEventListener('click', (e) => {
  e.preventDefault();
  main.focus();
  main.scrollIntoView();
});

app.append(skip, header, banner, main, footer);

// --- Hash router ------------------------------------------------------------
// #/                              -> home
// #/t/{tourId}                    -> tournament (default round)
// #/t/{tourId}/{roundId}          -> tournament (that round)
// #/t/{tourId}/{roundId}/{gameId} -> game viewer
// #/t/{tourId}/points             -> points table (round IDs are 8 chars, so
//                                    "points" can't collide with one)
// #/t/{tourId}/points/official    -> points page, official-standings tab
// #/t/{tourId}/points/broadcast   -> points page, broadcast-games tab
//   (bare /points opens Official when the tour has standings, else Broadcast)
// #/about                         -> about
function parseHash() {
  const raw = location.hash.replace(/^#/, '');
  const parts = raw.split('/').filter(Boolean); // drop empty segments
  // Single-tournament build: the home path lands on the configured tournament.
  const homeRoute = () =>
    DEFAULT_TOUR
      ? { name: 'tournament', tourId: DEFAULT_TOUR, isHome: true }
      : { name: 'home' };
  if (parts.length === 0) return homeRoute();
  if (parts[0] === 'about') return { name: 'about' };
  if (parts[0] === 't' && parts[1] && parts[2] === 'points' && parts.length <= 4) {
    const tab = parts[3] === 'official' || parts[3] === 'broadcast' ? parts[3] : 'auto';
    return { name: 'points', tourId: parts[1], tab };
  }
  if (parts[0] === 't' && parts[1]) {
    return {
      name: parts.length >= 4 ? 'game' : 'tournament',
      tourId: parts[1],
      roundId: parts[2],
      gameId: parts[3],
      // The default tournament with no round selected IS the landing page.
      isHome: !!DEFAULT_TOUR && parts[1] === DEFAULT_TOUR && parts.length < 3,
    };
  }
  return homeRoute();
}

function setActiveNav(name) {
  navAbout.classList.toggle('active', name === 'about');
}

// On tournament/game pages, show a back arrow (top-left) and centre the Home
// brand. The href is the logical parent — used as a fallback when there's no
// in-app history to step back through (e.g. a shared/reloaded URL).
function setHeaderChrome(route) {
  // The single-tournament landing looks like a home page (brand left, no back).
  const sub =
    (route.name === 'tournament' || route.name === 'game' || route.name === 'points') &&
    !route.isHome;
  header.classList.toggle('subpage', sub);
  back.hidden = !sub;
  if (route.name === 'game') {
    back.href = `#/t/${route.tourId}/${route.roundId}`;
  } else if (route.name === 'points') {
    back.href = `#/t/${route.tourId}`;
  } else if (route.name === 'tournament') {
    back.href = '#/';
  }
  // Search lives in the header on the home page only.
  headerSearch.hidden = route.name !== 'home';
  if (headerSearch.hidden) {
    searchInput.value = '';
    searchResults.replaceChildren();
  }
}

// Selecting a search result: if that tournament's bar is on the home graph,
// scroll to it and flash it (staying on the home page); otherwise open its page.
function selectTour(id) {
  const onHome = parseHash().name === 'home';
  const item = onHome
    ? document.querySelector(`.timeline .tl-item[data-tour-id="${CSS.escape(id)}"]`)
    : null;
  if (!item) {
    location.hash = '#/t/' + id;
    return;
  }
  const tl = item.closest('.timeline');
  if (tl) {
    const left = item.offsetLeft - tl.clientWidth / 2 + item.offsetWidth / 2;
    tl.dataset.userScrolled = '1'; // keep this spot across re-renders
    tl.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
  item.classList.remove('tl-flash');
  void item.offsetWidth; // restart the animation if clicked twice
  item.classList.add('tl-flash');
  setTimeout(() => item.classList.remove('tl-flash'), 1800);
}

// Header tournament search: a live autocomplete dropdown. Instant client-side
// matches from the loaded tours, then merged with the Lichess search API.
function wireHeaderSearch() {
  let timer = null;
  let seq = 0;

  const dedupe = (tours) => {
    const seen = new Set();
    const out = [];
    for (const t of tours) {
      if (t?.id && !seen.has(t.id)) {
        seen.add(t.id);
        out.push(t);
      }
    }
    return out;
  };

  const render = (tours) => {
    searchResults.replaceChildren();
    for (const t of tours) {
      const li = document.createElement('li');
      const loc = t.info?.location;
      li.textContent = loc ? `${t.name} · ${loc}` : t.name || '';
      // mousedown (not click) fires before the input's blur clears the list.
      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        searchInput.value = '';
        searchResults.replaceChildren();
        selectTour(t.id);
      });
      searchResults.append(li);
    }
  };

  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim();
    clearTimeout(timer);
    if (q.length < 2) {
      searchResults.replaceChildren();
      return;
    }
    const local = searchLoadedTours(q);
    render(dedupe(local).slice(0, 10));
    if (q.length < 3) return; // Lichess search wants 3+ characters
    timer = setTimeout(async () => {
      const mine = ++seq;
      try {
        const res = await searchBroadcasts(q);
        if (mine !== seq) return; // superseded by a newer keystroke
        const api = (res.currentPageResults || []).map((r) => r.tour);
        render(dedupe([...local, ...api]).slice(0, 12));
      } catch (err) {
        console.error('[header-search] failed:', err);
      }
    }, 350);
  });

  // Clear the dropdown when focus leaves (after a click has had a chance to run).
  searchInput.addEventListener('blur', () => {
    setTimeout(() => searchResults.replaceChildren(), 150);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      searchInput.value = '';
      searchResults.replaceChildren();
      searchInput.blur();
    }
  });
}

// A default per-route title; the tournament/game views refine it after loading.
const ROUTE_TITLES = {
  home: SITE_NAME,
  about: `About · ${SITE_NAME}`,
  tournament: `Tournament · ${SITE_NAME}`,
  game: `Game · ${SITE_NAME}`,
  points: `Points table · ${SITE_NAME}`,
};

let hasRendered = false;
function render() {
  const route = parseHash();
  main.replaceChildren(); // clear previous view
  // On a route change (not the first paint), move focus into the new view so
  // keyboard and screen-reader users aren't stranded on the removed element.
  if (hasRendered) main.focus({ preventScroll: true });
  hasRendered = true;
  setActiveNav(route.name);
  setHeaderChrome(route);
  // The CSS chessboard backdrop is the home page only — cleared on every other route.
  main.classList.toggle('home-bg', route.name === 'home');
  // The single-tournament landing (and the views, once loaded) use SITE_NAME.
  document.title = route.isHome ? SITE_NAME : ROUTE_TITLES[route.name] || SITE_NAME;
  switch (route.name) {
    case 'about':
      renderAbout(main);
      break;
    case 'tournament':
      renderTournament(main, route);
      break;
    case 'game':
      renderGame(main, route);
      break;
    case 'points':
      renderPoints(main, route);
      break;
    case 'home':
    default:
      renderHome(main);
      break;
  }
}

// Track in-app navigation so the back arrow can retrace it. A fresh forward
// navigation (a link or `location.hash =`) creates a history entry with no
// state, which we stamp with the next index; back/forward restores a stamped
// index, letting us know when we're back at the first page (navIdx 0).
window.addEventListener('hashchange', () => {
  if (history.state && typeof history.state.navIdx === 'number') {
    navIdx = history.state.navIdx; // user went back/forward
  } else {
    navIdx += 1; // a new forward navigation
    history.replaceState({ navIdx }, '');
  }
  render();
});

// Normalise an empty hash to #/ so every view has a shareable URL, then stamp
// the initial entry as index 0. replaceState (not location.hash =) avoids an
// extra hashchange and a double render.
if (!location.hash) history.replaceState(null, '', '#/');
history.replaceState({ navIdx: 0 }, '');
render();

// --- Service worker (PWA) ---------------------------------------------------
// Registered in production builds only, so it never interferes with the dev
// server / HMR. It caches our own app files for fast, offline-capable loads and
// never touches Lichess (see public/sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.error('[sw] registration failed:', err);
    });
  });
}
