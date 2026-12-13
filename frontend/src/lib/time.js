// Time + clock formatting (SPEC §5.3, §5.4). Dates render in the visitor's
// local timezone. Reused by the tournament page, game viewer and live phases.

/**
 * Format a chess clock. `centis` = centiseconds (Lichess `clock` / `[%clk]`).
 * `h:mm:ss` from one hour up, else `mm:ss`. Never below 0:00.
 * The caller decides when to colour it red (< 10 s).
 */
export function formatClock(centis) {
  let s = Math.max(0, Math.floor((centis ?? 0) / 100));
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * Live ticking clock: a side's remaining centiseconds now, counting down from
 * `baseCentis` (its last known time) by the time since `lastUpdateAt` (ms).
 * Never below 0.
 */
export function liveCentis(baseCentis, lastUpdateAt) {
  if (baseCentis == null) return null;
  return Math.max(0, baseCentis - (Date.now() - lastUpdateAt) / 10);
}

/** Humanise an elapsed duration in seconds: "45s", "12m", or "1h 5m". */
export function formatThinkTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Local date + time, e.g. "17 Nov 2026, 14:30". */
export function formatDateTime(ms) {
  if (ms == null) return '';
  return new Date(ms).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Local date only, e.g. "17 Nov 2026". */
export function formatDate(ms) {
  if (ms == null) return '';
  return new Date(ms).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Format a tour's `dates` ([start] or [start, end], ms) as a local range.
 * Single day → one date; a range → "start – end".
 */
export function formatDateRange(dates) {
  if (!dates || dates[0] == null) return '';
  const start = formatDate(dates[0]);
  if (dates[1] == null || dates[1] === dates[0]) return start;
  return `${start} – ${formatDate(dates[1])}`;
}

/** Compact local "Nov 11 – Nov 15" (no year); single day → "Nov 11". */
export function formatShortRange(dates) {
  if (!dates || dates[0] == null) return '';
  const short = (ms) =>
    new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const start = short(dates[0]);
  if (dates[1] == null || dates[1] === dates[0]) return start;
  return `${start} – ${short(dates[1])}`;
}

/**
 * Date + time in a specific IANA time zone, e.g. formatInZone(ms, 'Asia/Kolkata')
 * → "25 Nov 2026, 01:00". Pass `timeZone` undefined for the visitor's local zone.
 */
export function formatInZone(ms, timeZone) {
  if (ms == null) return '';
  return new Date(ms).toLocaleString(undefined, {
    timeZone, // undefined → the viewer's local zone
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Countdown to `targetMs` as "1d 4h 23m" (seconds added under a day: "4h 23m 10s").
 * Returns "" once the target has passed.
 */
export function formatCountdown(targetMs, now = Date.now()) {
  if (targetMs == null) return '';
  let s = Math.floor((targetMs - now) / 1000);
  if (s <= 0) return '';
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (d || h) parts.push(`${h}h`);
  parts.push(`${m}m`);
  if (!d) parts.push(`${s}s`); // seconds only when under a day
  return parts.join(' ');
}

/** Relative start: "today" / "in 1 day" / "in N days" (past → ""). */
export function relativeDays(ms, now) {
  if (ms == null) return '';
  const startDay = new Date(ms); startDay.setHours(0, 0, 0, 0);
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const days = Math.round((startDay - today) / 86400000);
  if (days < 0) return '';
  if (days === 0) return 'today';
  return days === 1 ? 'in 1 day' : `in ${days} days`;
}
