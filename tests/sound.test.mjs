// Sound engine with a fake AudioContext that records when each oscillator was booked to start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler, createSound, TUNES } from '../js/sound.js';
import { buildCues } from '../js/timer.js';

class FakeParam {
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
  linearRampToValueAtTime() {}
}
class FakeNode {
  constructor(ctx) { this.ctx = ctx; this.connected = false; }
  connect() { this.connected = true; }
  disconnect() { this.connected = false; }
}
class FakeOsc extends FakeNode {
  constructor(ctx) { super(ctx); this.frequency = new FakeParam(); this.startAt = null; this.stopped = false; }
  start(t) { this.startAt = t; this.ctx.oscs.push(this); }
  stop(t) { if (t === undefined) this.stopped = true; }
}
class FakeGain extends FakeNode {
  constructor(ctx) { super(ctx); this.gain = new FakeParam(); }
}
class FakeContext {
  constructor({ resumes = true } = {}) {
    this.currentTime = 0;
    this.state = 'suspended';
    this.destination = {};
    this.oscs = [];
    this.resumes = resumes;
    this.onstatechange = null;
  }
  createOscillator() { return new FakeOsc(this); }
  createGain() { return new FakeGain(this); }
  resume() {
    if (this.resumes === 'hang') return new Promise(() => {});
    if (this.resumes) this.setState('running');
    return Promise.resolve();
  }
  setState(s) {
    if (this.state === s) return;
    this.state = s;
    this.onstatechange?.();
  }
}
const r3 = (n) => +n.toFixed(3);
const live = (ctx) => ctx.oscs.filter((o) => !o.stopped).map((o) => r3(o.startAt));
/** Start times of every pip of a tune booked at `at` */
const pips = (name, at) => TUNES[name].map((n) => r3(at + n.at));

const MIN = 60_000;
// alarmLoopMs: 1000 → a single alarm group, which keeps these timing tests readable
const cues = (remainingMs, extra = {}) => buildCues({ remainingMs, warnArmed: true, warnMs: MIN, overtime: false, alarmLoopMs: 1000, horizonS: 9999, ...extra });

test('books warn and end at ctx.currentTime + remaining', () => {
  const ctx = new FakeContext();
  ctx.currentTime = 100;
  const s = createScheduler(ctx);
  s.book(cues(10 * MIN));
  assert.deepEqual(live(ctx), [...pips('warn', 640), ...pips('end', 700)]); // warn at +540, end at +600
});

test('rebooks after add/remove: moved tones are cancelled and booked again', () => {
  const ctx = new FakeContext();
  const s = createScheduler(ctx);
  s.book(cues(10 * MIN));
  ctx.currentTime = 60;
  s.book(cues(12 * MIN)); // +3 min at 9:00 left
  assert.deepEqual(live(ctx), [...pips('warn', 720), ...pips('end', 780)]);
  s.book(cues(7 * MIN)); // −5
  assert.deepEqual(live(ctx), [...pips('warn', 420), ...pips('end', 480)]);
});

test('the same booking twice does not duplicate tones (drift correction once a minute)', () => {
  const ctx = new FakeContext();
  const s = createScheduler(ctx);
  s.book(cues(10 * MIN));
  const before = ctx.oscs.length;
  ctx.currentTime = 60;
  s.book(cues(9 * MIN + 5)); // 5 ms of drift: kept
  assert.equal(ctx.oscs.length, before);
  s.book(cues(9 * MIN - 500)); // half a second of drift: rebooked
  assert.deepEqual(live(ctx), [...pips('warn', 539.5), ...pips('end', 599.5)]);
});

test('a tune that has started is never cut or repeated', () => {
  const ctx = new FakeContext();
  const s = createScheduler(ctx);
  s.book(cues(10_000, { warnArmed: false }));
  ctx.currentTime = 10.5; // end tune playing (later pips still to come)
  s.book(cues(-500, { warnArmed: false })); // grace window → at 0, but it already started
  s.cancelPending();
  assert.deepEqual(live(ctx), pips('end', 10));
});

test('pause cancels pending tones; reset forgets played ones', () => {
  const ctx = new FakeContext();
  const s = createScheduler(ctx);
  s.book(cues(10 * MIN));
  s.cancelPending();
  assert.deepEqual(live(ctx), []);
  s.book(cues(5000, { warnArmed: false }));
  ctx.currentTime = 6;
  s.clear();
  s.book(cues(-500, { warnArmed: false })); // after clear, the grace end plays again
  assert.deepEqual(live(ctx).slice(-TUNES.end.length), pips('end', 6));
});

test('a new cycle after adding in overtime books the end tone again', () => {
  const ctx = new FakeContext();
  const s = createScheduler(ctx);
  s.book(cues(5000, { warnArmed: false }));
  ctx.currentTime = 20; // end played at 5
  s.book(cues(2 * MIN, { warnArmed: false }));
  assert.deepEqual(live(ctx).slice(-TUNES.end.length), pips('end', 140));
});

test('overtime nudges are booked every minute, at most 5', () => {
  const ctx = new FakeContext();
  const s = createScheduler(ctx);
  s.book(buildCues({ remainingMs: 1000, warnArmed: false, warnMs: MIN, overtime: true, nudgeEvery: 60, nudgeMax: 5, alarmLoopMs: 1000, horizonS: 999 }));
  const starts = [...s.booked.entries()].map(([k, b]) => [k, b.startAt]);
  assert.deepEqual(starts, [['end0', 1], ['nudge1', 61], ['nudge2', 121], ['nudge3', 181], ['nudge4', 241], ['nudge5', 301]]);
});

// ---------- Sound check states ----------
function memoryFlag(initial = false) {
  let v = initial;
  return { get: () => v, set: () => { v = true; } };
}

test('off → unlocked → confirmed; Start needs confirmed', async () => {
  const ctx = new FakeContext();
  const changes = [];
  const flag = memoryFlag();
  const s = createSound({ makeContext: () => ctx, storage: flag, onChange: (st) => changes.push(st) });
  assert.equal(s.state, 'off');
  assert.equal(await s.ensureForStart(), false);
  assert.equal(await s.unlock(), true);
  assert.equal(s.state, 'unlocked');
  assert.equal(ctx.oscs.length, TUNES.test.length, 'test chime played');
  assert.equal(await s.ensureForStart(), false, 'heard-it confirmation still needed');
  s.confirm();
  assert.equal(s.state, 'confirmed');
  assert.equal(flag.get(), true, 'remembered for this tab');
  assert.equal(await s.ensureForStart(), true);
  assert.deepEqual(changes, ['unlocked', 'confirmed']);
});

test('requireSoundCheck false: unlocked is enough', async () => {
  const ctx = new FakeContext();
  const s = createSound({ makeContext: () => ctx, storage: memoryFlag(), requireCheck: false });
  await s.unlock();
  assert.equal(await s.ensureForStart(), true);
});

test('a tab that already confirmed goes straight to confirmed after one tap (reload)', async () => {
  const s = createSound({ makeContext: () => new FakeContext(), storage: memoryFlag(true) });
  assert.equal(s.remembered(), true);
  assert.equal(s.state, 'off');
  await s.unlock();
  assert.equal(s.state, 'confirmed');
});

test('resume() that hangs times out and Start is refused', async () => {
  const ctx = new FakeContext({ resumes: 'hang' });
  const s = createSound({ makeContext: () => ctx, storage: memoryFlag(), timeoutMs: 20 });
  assert.equal(await s.unlock(), false);
  assert.equal(s.state, 'off');
  assert.equal(s.lost, false, 'never on, so not "lost"');
});

test('a suspended context drops to off and "lost"; it comes back to the same level', async () => {
  const ctx = new FakeContext();
  const changes = [];
  const s = createSound({ makeContext: () => ctx, storage: memoryFlag(), timeoutMs: 20, onChange: (st) => changes.push(st) });
  await s.unlock();
  s.confirm();
  ctx.resumes = false; // the browser won't let it resume without a tap
  ctx.setState('suspended');
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(s.state, 'off');
  assert.equal(s.lost, true);
  assert.equal(await s.ensureForStart(), false);
  ctx.resumes = true;
  assert.equal(await s.unlock(), true); // the banner tap
  assert.equal(s.state, 'confirmed');
  assert.equal(s.lost, false);
  assert.deepEqual(changes, ['unlocked', 'confirmed', 'off', 'confirmed']);
});

test('iOS "interrupted" counts as not running and resumes on its own when allowed', async () => {
  const ctx = new FakeContext();
  const s = createSound({ makeContext: () => ctx, storage: memoryFlag() });
  await s.unlock();
  s.confirm();
  ctx.setState('interrupted');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(s.state, 'confirmed', 'onstatechange resumed it');
});

test('no Web Audio at all: unlock fails cleanly', async () => {
  const s = createSound({ makeContext: () => null, storage: memoryFlag() });
  assert.equal(await s.unlock(), false);
  assert.equal(s.state, 'off');
  s.book([{ key: 'end', tune: 'end', at: 1 }]); // no-op, no throw
  s.play('end');
});

test('tunes are digital alarm beeps: square wave pips; the alarm group is 4 pips', () => {
  assert.equal(TUNES.end.length, 4);
  assert.equal(TUNES.warn.length, 2);
  for (const tune of Object.values(TUNES)) for (const n of tune) assert.ok(n.d <= 0.1 && n.f >= 1000);
  const ctx = new FakeContext();
  createScheduler(ctx).play('warn');
  assert.ok(ctx.oscs.every((o) => o.type === 'square'));
});

test('the alarm loops once a second, and Stop alarm cuts it off at once, even mid-group', () => {
  const ctx = new FakeContext();
  const s = createScheduler(ctx);
  s.book(buildCues({ remainingMs: 2000, warnArmed: false, warnMs: MIN, overtime: true, alarmLoopMs: 300_000 }));
  const groups = [...s.booked.keys()].filter((k) => k.startsWith('end'));
  assert.equal(groups.length, 119, 'groups up to the 120 s horizon (2 s + 118) are booked; later ones come with the next rebook');
  ctx.currentTime = 3.05; // group end1 is sounding
  s.stop((k) => k.startsWith('end'));
  assert.equal([...s.booked.keys()].some((k) => k.startsWith('end')), false);
  assert.ok(ctx.oscs.filter((o) => o.startAt >= 3).every((o) => o.stopped), 'everything from now on is silenced');
});

test('sound.stopAlarm() leaves other tones alone', async () => {
  const ctx = new FakeContext();
  const s = createSound({ makeContext: () => ctx, storage: memoryFlag() });
  await s.unlock();
  s.book([{ key: 'end0', tune: 'end', at: 5 }, { key: 'nudge1', tune: 'nudge', at: 65 }]);
  s.stopAlarm();
  const live = ctx.oscs.filter((o) => !o.stopped && o.startAt >= 5).map((o) => r3(o.startAt));
  assert.deepEqual(live, pips('nudge', 65));
});
