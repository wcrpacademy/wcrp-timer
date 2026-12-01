// Sound: the AudioContext, the sound check states, synthesized tunes, audio-clock booking, and the wake lock.
//
// What a page can know: whether its AudioContext is allowed to run (only after a tap or key press).
// What it can't: the tab's mute, Chrome's per-site Sound setting or the device volume — the context still
// reports "running" in all three. So the check is two steps: a tap plays a test beep (the browser allows
// audio), then the person says they heard it (tab, site setting and speakers are fine).
//
// Levels: none → unlocked (context running, test chime played) → confirmed (they heard it).
// state = level while the context is running, else "off". "lost" = it was on, and now it isn't.
//
// Tones are booked on the AudioContext clock, not with timers: Chrome throttles timers in hidden tabs
// (to once a minute after 5 minutes hidden), but the audio clock keeps time, so the beep lands on time.

// Digital alarm-clock beeps: short square-wave pips at 2 kHz, flat on/off like a bedside alarm.
// beeps(count, start) → `count` pips 70 ms long with 70 ms gaps, starting at `start` seconds.
const BEEP = { f: 2000, d: 0.07, gap: 0.07 };
function beeps(count, start, g) {
  return Array.from({ length: count }, (_, i) => ({ at: start + i * (BEEP.d + BEEP.gap), f: BEEP.f, d: BEEP.d, g }));
}

export const TUNES = {
  test: beeps(4, 0, 0.22), //                      beep-beep-beep-beep (what the end sounds like)
  warn: beeps(2, 0, 0.2), //                       beep-beep
  end: beeps(4, 0, 0.26), //                       the alarm: this group repeats every second until stopped
  nudge: beeps(2, 0, 0.1), //                      a soft beep-beep each minute of overtime
};

const STORE_KEY = 'wcrp-timer:sound';

// A pip: 4 ms attack, flat, 10 ms release (a click-free square wave)
function note(ctx, t, { f, d, g, type = 'square' }) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(g, t + 0.004);
  gain.gain.setValueAtTime(g, t + d - 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + d + 0.02);
  osc.onended = () => {
    try { gain.disconnect(); osc.disconnect(); } catch { /* already gone */ }
  };
  return { osc, gain };
}

function playTune(ctx, name, t) {
  return { name, startAt: t, nodes: TUNES[name].map((n) => note(ctx, t + n.at, n)) };
}

// Unstarted tunes are silenced by cutting their gain off; tunes already sounding are left alone.
function cancelTune(booking) {
  for (const { gain, osc } of booking.nodes) {
    try { gain.disconnect(); } catch { /* not connected */ }
    try { osc.stop(); } catch { /* already stopped */ }
  }
}

/**
 * Books tones at ctx.currentTime + cue.at. book() can be called as often as you like (after every start,
 * add, edit, a context resume and once a minute): a cue already booked at the same time is kept, one that
 * moved is rebooked, one no longer wanted is cancelled, and one that has started is never cut.
 */
export function createScheduler(ctx) {
  const booked = new Map(); // cue key → { name, startAt, nodes }
  const started = (b) => b.startAt <= ctx.currentTime + 0.005;

  function cancelPending() {
    for (const [key, b] of booked) {
      if (!started(b)) {
        cancelTune(b);
        booked.delete(key);
      }
    }
  }

  return {
    booked,
    book(cues) {
      const now = ctx.currentTime;
      const want = new Set(cues.map((c) => c.key));
      for (const [key, b] of booked) {
        if (!want.has(key) && !started(b)) {
          cancelTune(b);
          booked.delete(key);
        }
      }
      for (const c of cues) {
        const at = now + Math.max(0, c.at);
        const b = booked.get(c.key);
        if (b) {
          if (started(b)) {
            if (c.at <= 0.5) continue; // this one is playing or just played: don't repeat it
          } else if (Math.abs(b.startAt - at) < 0.02) {
            continue; // already booked for this moment
          } else {
            cancelTune(b);
          }
        }
        booked.set(c.key, playTune(ctx, c.tune, at));
      }
    },
    cancelPending,
    /** Silence matching tones now, even one that is sounding ("Stop alarm"). */
    stop(match) {
      for (const [key, b] of booked) {
        if (match(key)) {
          cancelTune(b);
          booked.delete(key);
        }
      }
    },
    /** Forget everything (reset): pending tones are cancelled, played ones forgotten. */
    clear() {
      cancelPending();
      booked.clear();
    },
    play(name) {
      return playTune(ctx, name, ctx.currentTime + 0.01);
    },
  };
}

function defaultContext() {
  const C = globalThis.AudioContext || globalThis.webkitAudioContext;
  return C ? new C({ latencyHint: 'interactive' }) : null;
}

/** sessionStorage, wrapped: private modes and blocked storage just mean "not remembered". */
export function sessionFlag(key = STORE_KEY) {
  return {
    get() {
      try { return globalThis.sessionStorage?.getItem(key) === 'confirmed'; } catch { return false; }
    },
    set() {
      try { globalThis.sessionStorage?.setItem(key, 'confirmed'); } catch { /* not remembered */ }
    },
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createSound({
  makeContext = defaultContext,
  storage = sessionFlag(),
  requireCheck = true,
  timeoutMs = 1500,
  onChange = () => {},
} = {}) {
  let ctx = null;
  let sched = null;
  let level = 'none';

  const running = () => Boolean(ctx) && ctx.state === 'running';
  const state = () => (running() && level !== 'none' ? level : 'off');
  const lost = () => level !== 'none' && !running();

  let last = 'off|false';
  function emit() {
    const key = `${state()}|${lost()}`;
    if (key !== last) {
      last = key;
      onChange(state());
    }
  }

  // resume() can hang when there was no user gesture, so it races a timeout.
  async function resume() {
    if (!ctx) return false;
    if (running()) return true;
    try {
      await Promise.race([ctx.resume(), wait(timeoutMs)]);
    } catch { /* refused */ }
    return running();
  }

  function ensureContext() {
    if (ctx) return ctx;
    try { ctx = makeContext(); } catch { ctx = null; }
    if (!ctx) return null;
    sched = createScheduler(ctx);
    // "suspended", or "interrupted" on iOS (a call, Siri, another app): try to get it back.
    ctx.onstatechange = () => {
      emit();
      if (!running() && ctx.state !== 'closed') resume().then(emit);
    };
    return ctx;
  }

  return {
    get state() { return state(); },
    get level() { return level; },
    get lost() { return lost(); },
    /** True when this tab already confirmed sound before (a reload): one tap is enough to turn it back on. */
    remembered: () => storage.get(),

    /** Call from a tap or key press. Creates/resumes the context and plays the test chime. */
    async unlock() {
      if (!ensureContext()) {
        emit();
        return false;
      }
      const ok = await resume();
      if (ok) {
        if (level === 'none') level = storage.get() ? 'confirmed' : 'unlocked';
        sched.play('test');
      }
      emit();
      return ok;
    },
    /** "Yes, I heard it". */
    confirm() {
      if (!running()) return false;
      level = 'confirmed';
      storage.set();
      emit();
      return true;
    },
    /** Sound is good enough for Start (before any resume attempt). */
    ready() {
      return running() && (requireCheck ? level === 'confirmed' : level !== 'none');
    },
    /** Call from the Start/Resume click. Checks the level, then makes sure the context is actually running. */
    async ensureForStart() {
      if (level === 'none' || (requireCheck && level !== 'confirmed')) return false;
      const ok = await resume();
      emit();
      return ok;
    },
    /** Tab visible again: try to resume without a gesture (works once the page has had one). */
    wake() {
      if (ctx && !running()) resume().then(emit);
    },
    book(cues) { sched?.book(cues); },
    cancelPending() { sched?.cancelPending(); },
    /** "Stop alarm": cut the alarm off at once, including the group that is sounding. */
    stopAlarm() { sched?.stop((key) => key.startsWith('end')); },
    clear() { sched?.clear(); },
    play(name) { if (running()) sched.play(name); },
  };
}

/** Keeps the screen on while the timer runs, where supported. Fails silently. */
export function createWakeLock(nav = globalThis.navigator, doc = globalThis.document) {
  const supported = Boolean(nav && 'wakeLock' in nav);
  let sentinel = null;
  let wanted = false;
  let pending = false;

  async function request() {
    wanted = true;
    if (!supported || sentinel || pending || doc?.visibilityState !== 'visible') return;
    pending = true;
    try {
      const s = await nav.wakeLock.request('screen');
      if (!wanted) {
        s.release().catch(() => {});
      } else {
        sentinel = s;
        s.addEventListener('release', () => { if (sentinel === s) sentinel = null; });
      }
    } catch {
      /* battery saver, permissions policy, or not visible */
    } finally {
      pending = false;
    }
  }

  async function release() {
    wanted = false;
    const s = sentinel;
    sentinel = null;
    try { await s?.release(); } catch { /* already released */ }
  }

  return {
    supported,
    request,
    release,
    /** The browser drops the lock when the tab is hidden: ask again when it comes back. */
    onVisible() { if (wanted) request(); },
  };
}
