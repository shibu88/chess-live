// Shared access to the Stockfish worker for the game page. Several "insight"
// features (and the Analyze box) need to analyse the current position; routing
// every request through one queue stops them clashing: one job at a time, the
// newest request wins, a superseded job is cancelled with `stop`.
//
// This wraps the existing Engine (src/engine/engine.js) — it does NOT re-speak
// UCI. Engine.analyse() already sends `stop` + awaits `bestmove` before a new
// search, so one-job-at-a-time is enforced at the worker; the queue adds shared
// ownership, newest-request-wins, info fan-out and clean teardown.
import { Engine } from '../engine/engine.js';

export function createEngineQueue() {
  let engine = null;
  let initPromise = null;
  let seq = 0; // bumped per analyse() call; only the newest request's result counts
  let activeFen = null; // FEN of the search currently in flight (else null)
  const infoCbs = new Set();

  // Lazily start the worker and finish the UCI handshake, once. Concurrent
  // callers share the same init promise.
  function ensureReady() {
    if (!initPromise) {
      engine = new Engine();
      initPromise = engine.init().then(() => {
        // Fan one engine info stream out to every subscriber.
        engine.onInfo((info) => {
          for (const cb of [...infoCbs]) cb(info);
        });
      });
    }
    return initPromise.then(() => engine);
  }

  // Analyse `fen`. Cancels any running/queued job (newest wins) and resolves
  // with the final { depth, score, pvUci, fen }, or null if a newer request
  // superseded this one (its result is then ignored).
  async function analyse(fen, opts = {}) {
    const token = ++seq;
    const e = await ensureReady();
    if (token !== seq) return null; // superseded while the engine was starting
    activeFen = fen;
    try {
      const info = await e.analyse(fen, opts);
      return token === seq ? info : null;
    } finally {
      if (token === seq) activeFen = null; // don't clobber a newer job's activeFen
    }
  }

  // Stop the active search (its `bestmove` still arrives).
  async function stop() {
    seq++; // whatever was running is now stale
    activeFen = null;
    if (engine) await engine.stop();
  }

  // Subscribe to streamed info lines; returns an unsubscribe fn.
  function onInfo(cb) {
    infoCbs.add(cb);
    return () => infoCbs.delete(cb);
  }

  // Quit the worker and drop subscribers (viewer teardown).
  function terminate() {
    seq++;
    activeFen = null;
    infoCbs.clear();
    if (engine) engine.terminate();
    engine = null;
    initPromise = null;
  }

  // The FEN of the search currently in flight (null if idle). Lets another
  // feature avoid starting a duplicate search for a position already being
  // analysed, and instead read its info via onInfo.
  function getActiveFen() {
    return activeFen;
  }

  return { ensureReady, analyse, stop, onInfo, terminate, getActiveFen };
}
