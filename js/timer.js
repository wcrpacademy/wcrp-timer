// Countdown engine. Pure: no DOM and no clock of its own. Every call gets `now` (performance.now() in the page),
// and the time left is always worked out from timestamps, never by counting ticks.
//
// status: idle (not started since the last reset) | running | paused | done (reached 0:00 with overtime off)
// Running past zero with overtime on stays "running"; remaining() is then negative.

const MIN_MS = 1000;

export function createTimer({ durationMs, maxMs = 360 * 60_000, overtime = true }) {
  const clamp = (ms) => Math.min(Math.max(ms, MIN_MS), maxMs);
  // durationMs: what Reset goes back to (set before the first Start). totalMs: the progress bar's full width.
  const s = { status: 'idle', durationMs: clamp(durationMs), remainingMs: 0, totalMs: 0, endAt: 0 };
  s.remainingMs = s.totalMs = s.durationMs;

  const remaining = (now) => (s.status === 'running' ? s.endAt - now : s.remainingMs);
  function put(ms, now) {
    if (s.status === 'running') s.endAt = now + ms;
    else s.remainingMs = ms;
  }
  // After add/remove/set: idle edits change what Reset goes back to; the bar restarts from the new time.
  function changed(next) {
    if (s.status === 'idle') s.durationMs = next;
    s.totalMs = next;
  }

  function canAdd(now) { return remaining(now) < maxMs; }
  function canRemove(ms, now) { return remaining(now) - ms >= MIN_MS; }

  return {
    get status() { return s.status; },
    get durationMs() { return s.durationMs; },
    get totalMs() { return s.totalMs; },
    get overtime() { return overtime; },
    remaining,
    progress(now) {
      if (s.status === 'idle') return 1;
      return Math.min(1, Math.max(0, remaining(now) / s.totalMs));
    },
    start(now) {
      if (s.status !== 'idle' && s.status !== 'paused') return false;
      s.endAt = now + s.remainingMs;
      s.status = 'running';
      return true;
    },
    pause(now) {
      if (s.status !== 'running') return false;
      s.remainingMs = s.endAt - now;
      s.status = 'paused';
      return true;
    },
    canAdd,
    /** In overtime or after "Time's up", adding counts from zero (+2 at +0:42 → 2:00) and keeps or restarts the run. */
    add(ms, now) {
      if (!canAdd(now)) return false;
      const r = remaining(now);
      const next = Math.min(r > 0 ? r + ms : ms, maxMs);
      if (s.status === 'done') {
        s.status = 'running';
        s.endAt = now + next;
      } else {
        put(next, now);
      }
      changed(next);
      return true;
    },
    canRemove,
    /** Never takes the time under 0:01, so a tap can't end a live session by accident. */
    remove(ms, now) {
      if (!canRemove(ms, now)) return false;
      const next = remaining(now) - ms;
      put(next, now);
      changed(next);
      return true;
    },
    /** Replaces the time left in any status. Running keeps running; after "Time's up" it waits paused. */
    set(ms, now) {
      const next = clamp(ms);
      if (s.status === 'done') s.status = 'paused';
      put(next, now);
      changed(next);
      return true;
    },
    reset() {
      s.status = 'idle';
      s.remainingMs = s.totalMs = s.durationMs;
      s.endAt = 0;
    },
    /** Call every frame. With overtime off, a run that reaches zero becomes "done". */
    tick(now) {
      if (s.status === 'running' && !overtime && s.endAt - now <= 0) {
        s.status = 'done';
        s.remainingMs = 0;
        s.doneAt = s.endAt;
        return 'done';
      }
      return null;
    },
    /** How long ago the time ran out (0 while there is time left). Works for overtime and for "done". */
    overMs(now) {
      if (s.status === 'done') return Math.max(0, now - s.doneAt);
      return Math.max(0, -remaining(now));
    },
    snapshot(now) {
      return { status: s.status, durationMs: s.durationMs, remainingMs: remaining(now), totalMs: s.totalMs };
    },
    load({ status, remainingMs, totalMs }, now) {
      s.status = status;
      s.totalMs = totalMs;
      if (status === 'running') s.endAt = now + remainingMs;
      else s.remainingMs = remainingMs;
    },
  };
}

/**
 * Rebuild a running or paused timer after a reload. elapsedMs is wall-clock time since the snapshot (Date.now()).
 * Returns null for anything that doesn't look like a valid snapshot.
 */
export function restoreTimer(snap, opts, now, elapsedMs) {
  if (!snap || (snap.status !== 'running' && snap.status !== 'paused')) return null;
  if (!['durationMs', 'remainingMs', 'totalMs'].every((k) => Number.isFinite(snap[k]))) return null;
  const maxMs = opts.maxMs ?? 360 * 60_000;
  if (snap.durationMs < MIN_MS || snap.totalMs <= 0 || snap.remainingMs > maxMs) return null;
  const timer = createTimer({ ...opts, durationMs: snap.durationMs });
  const remainingMs = snap.status === 'running' ? snap.remainingMs - Math.max(0, elapsedMs) : snap.remainingMs;
  if (remainingMs < -maxMs) return null; // a stale tab from long ago
  timer.load({ status: snap.status, remainingMs, totalMs: Math.min(snap.totalMs, maxMs) }, now);
  timer.tick(now);
  return timer;
}

/**
 * The "time is almost up" warning. It is armed while there is more than warnMs + leadMs left, and fires once
 * when the time left drops to warnMs or less. So a 2-minute timer with a 1-minute warning never warns,
 * and adding time back above the lead re-arms it.
 */
export function createWarn(warnMs, leadMs = 60_000) {
  let armed = false;
  let fired = false; // the warning played and time hasn't gone back above it: the card shows the warn colour
  return {
    get armed() { return armed; },
    set armed(v) { armed = Boolean(v) && warnMs > 0; },
    get fired() { return fired; },
    set fired(v) { fired = Boolean(v) && warnMs > 0; },
    /** @returns {boolean} true when this call crossed the warning point */
    update(remainingMs) {
      if (warnMs <= 0) return false;
      if (remainingMs > warnMs) fired = false;
      if (remainingMs > warnMs + leadMs) armed = true;
      else if (remainingMs <= warnMs && armed) {
        armed = false;
        fired = true;
        return true;
      }
      return false;
    },
  };
}

export const ALARM_PERIOD = 1; // seconds between the starts of two alarm groups (beep-beep-beep-beep, pause)

/** How long the alarm rings if nobody stops it, in ms. 0 = until someone presses Stop alarm (like a phone alarm). */
export function alarmWindowMs(alarmLoopMs) {
  return alarmLoopMs > 0 ? alarmLoopMs : Infinity;
}

/**
 * Which tones to book on the audio clock, in seconds from now.
 * remainingMs is negative once time is up (for "done", pass minus timer.overMs()).
 *
 * - warn: once, at the warning point, if armed.
 * - end0, end1, …: the alarm, one group per second from zero until it is stopped (silenced), or until the
 *   optional loop window ends. Only groups within `horizonS` are booked; calling again (once a minute) books more.
 *   The first group keeps a short grace window so it still plays when sound comes back just after zero.
 * - nudge1…: soft reminders every nudgeEvery seconds of overtime, once the alarm is over or stopped.
 */
export function buildCues({
  remainingMs, warnArmed, warnMs, overtime, nudgeEvery = 0, nudgeMax = 0,
  alarmLoopMs = 0, silenced = false, horizonS = 120,
}) {
  const r = remainingMs / 1000;
  const cues = [];
  if (warnArmed && warnMs > 0 && remainingMs > warnMs) cues.push({ key: 'warn', tune: 'warn', at: (remainingMs - warnMs) / 1000 });
  const windowMs = alarmWindowMs(alarmLoopMs);
  if (!silenced) {
    const groups = Math.ceil(windowMs / 1000 / ALARM_PERIOD);
    for (let k = 0; k < groups; k++) {
      const at = r + k * ALARM_PERIOD;
      if (at > horizonS) break;
      if (at > 0) cues.push({ key: `end${k}`, tune: 'end', at });
      else if (k === 0 && at > -ALARM_PERIOD) cues.push({ key: 'end0', tune: 'end', at: 0 });
    }
  }
  if (overtime && nudgeEvery > 0) {
    for (let k = 1; k <= nudgeMax; k++) {
      const at = r + k * nudgeEvery;
      const afterAlarm = silenced || k * nudgeEvery * 1000 >= windowMs;
      if (at > 0 && at <= horizonS && afterAlarm) cues.push({ key: `nudge${k}`, tune: 'nudge', at });
    }
  }
  return cues;
}
