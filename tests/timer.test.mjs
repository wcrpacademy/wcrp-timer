import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimer, restoreTimer, createWarn, buildCues } from '../js/timer.js';

const MIN = 60_000;
const make = (min = 10, opts = {}) => createTimer({ durationMs: min * MIN, maxMs: 360 * MIN, overtime: true, ...opts });

test('idle → running → paused → running, from timestamps', () => {
  const t = make(10);
  assert.equal(t.status, 'idle');
  assert.equal(t.remaining(0), 10 * MIN);
  assert.equal(t.start(1000), true);
  assert.equal(t.status, 'running');
  assert.equal(t.remaining(61_000), 9 * MIN);
  t.pause(61_000);
  assert.equal(t.status, 'paused');
  assert.equal(t.remaining(999_999), 9 * MIN, 'paused time does not move');
  t.start(100_000);
  assert.equal(t.remaining(130_000), 9 * MIN - 30_000);
  assert.equal(t.start(130_000), false, 'start while running is a no-op');
});

test('add and remove while running and paused', () => {
  const t = make(10);
  t.start(0);
  t.add(3 * MIN, 60_000); // 9:00 + 3 = 12:00
  assert.equal(t.remaining(60_000), 12 * MIN);
  t.remove(5 * MIN, 60_000);
  assert.equal(t.remaining(60_000), 7 * MIN);
  t.pause(60_000);
  t.add(2 * MIN, 70_000);
  assert.equal(t.remaining(70_000), 9 * MIN);
  t.remove(3 * MIN, 80_000);
  assert.equal(t.remaining(80_000), 6 * MIN);
  assert.equal(t.durationMs, 10 * MIN, 'edits after Start do not change what Reset goes back to');
});

test('remove is refused near zero: at 4:30 left, −5 is disabled and does nothing', () => {
  const t = make(10);
  t.start(0);
  const now = 10 * MIN - 270_000; // 4:30 left
  assert.equal(t.canRemove(5 * MIN, now), false);
  assert.equal(t.remove(5 * MIN, now), false);
  assert.equal(t.remaining(now), 270_000);
  assert.equal(t.canRemove(3 * MIN, now), true);
  // exactly 0:01 left after removing is allowed, 0:00.999 is not
  const t2 = make(3);
  assert.equal(t2.canRemove(2 * MIN, 0), true);
  t2.start(0);
  assert.equal(t2.canRemove(2 * MIN, 59_001), false);
  assert.equal(t2.canRemove(2 * MIN, 59_000), true);
});

test('add is capped at the maximum', () => {
  const t = createTimer({ durationMs: 358 * MIN, maxMs: 360 * MIN });
  t.add(5 * MIN, 0);
  assert.equal(t.remaining(0), 360 * MIN);
  assert.equal(t.canAdd(0), false);
  assert.equal(t.add(2 * MIN, 0), false);
});

test('set while running keeps running; set while idle changes the reset target', () => {
  const t = make(10);
  t.set(12.5 * MIN, 0);
  assert.equal(t.durationMs, 12.5 * MIN);
  t.start(0);
  t.set(3 * MIN, 30_000);
  assert.equal(t.status, 'running');
  assert.equal(t.remaining(30_000), 3 * MIN);
  assert.equal(t.remaining(90_000), 2 * MIN);
  t.reset();
  assert.equal(t.status, 'idle');
  assert.equal(t.remaining(0), 12.5 * MIN, 'reset goes back to the value set before Start');
});

test('set clamps to 1 s … max', () => {
  const t = make(10);
  t.set(0, 0);
  assert.equal(t.remaining(0), 1000);
  t.set(9999 * MIN, 0);
  assert.equal(t.remaining(0), 360 * MIN);
});

test('idle add/remove change the reset target', () => {
  const t = make(5);
  t.add(5 * MIN, 0);
  assert.equal(t.durationMs, 10 * MIN);
  t.remove(3 * MIN, 0);
  assert.equal(t.durationMs, 7 * MIN);
  t.start(0);
  t.reset();
  assert.equal(t.remaining(0), 7 * MIN);
});

test('overtime on: stays running past zero with negative remaining', () => {
  const t = make(1);
  t.start(0);
  assert.equal(t.tick(MIN + 5000), null);
  assert.equal(t.status, 'running');
  assert.equal(t.remaining(MIN + 5000), -5000);
});

test('overtime off: becomes done at zero and stays at 0', () => {
  const t = make(1, { overtime: false });
  t.start(0);
  assert.equal(t.tick(MIN - 1), null);
  assert.equal(t.tick(MIN), 'done');
  assert.equal(t.status, 'done');
  assert.equal(t.remaining(MIN + 99_000), 0);
  assert.equal(t.start(MIN + 1), false, 'done needs a reset (or add) before it can run again');
});

test('adding in overtime counts from zero and keeps running', () => {
  const t = make(1);
  t.start(0);
  const now = MIN + 42_000; // +0:42
  t.add(2 * MIN, now);
  assert.equal(t.status, 'running');
  assert.equal(t.remaining(now), 2 * MIN);
});

test('adding after "Time\'s up" (overtime off) starts running again from zero', () => {
  const t = make(1, { overtime: false });
  t.start(0);
  t.tick(MIN + 10);
  t.add(2 * MIN, MIN + 5000);
  assert.equal(t.status, 'running');
  assert.equal(t.remaining(MIN + 5000), 2 * MIN);
});

test('set after "Time\'s up" waits paused', () => {
  const t = make(1, { overtime: false });
  t.start(0);
  t.tick(MIN);
  t.set(5 * MIN, MIN + 1000);
  assert.equal(t.status, 'paused');
  assert.equal(t.remaining(MIN + 99_000), 5 * MIN);
});

test('pausing in overtime keeps the overtime', () => {
  const t = make(1);
  t.start(0);
  t.pause(MIN + 30_000);
  assert.equal(t.remaining(0), -30_000);
});

test('progress: full when idle, resets its total on every change', () => {
  const t = make(10);
  assert.equal(t.progress(0), 1);
  t.start(0);
  assert.equal(t.progress(5 * MIN), 0.5);
  t.add(5 * MIN, 5 * MIN); // 10:00 left, new total
  assert.equal(t.progress(5 * MIN), 1);
  assert.equal(t.progress(10 * MIN), 0.5);
  assert.equal(t.progress(99 * MIN), 0);
});

test('reset after edits', () => {
  const t = make(10);
  t.start(0);
  t.add(5 * MIN, 1000);
  t.remove(2 * MIN, 2000);
  t.set(1 * MIN, 3000);
  t.reset();
  assert.equal(t.status, 'idle');
  assert.equal(t.remaining(0), 10 * MIN);
  assert.equal(t.progress(0), 1);
});

test('snapshot and restore across a reload', () => {
  const t = make(10);
  t.start(0);
  const snap = t.snapshot(60_000); // 9:00 left
  const r = restoreTimer(snap, { maxMs: 360 * MIN, overtime: true }, 500, 30_000); // 30 s later on the wall clock
  assert.equal(r.status, 'running');
  assert.equal(r.remaining(500), 8.5 * MIN);
  assert.equal(r.durationMs, 10 * MIN);

  t.pause(60_000);
  const p = restoreTimer(t.snapshot(60_000), { maxMs: 360 * MIN }, 0, 999_999);
  assert.equal(p.status, 'paused');
  assert.equal(p.remaining(0), 9 * MIN);
});

test('restore with overtime off past zero is done; junk is rejected', () => {
  const t = make(1, { overtime: false });
  t.start(0);
  const r = restoreTimer(t.snapshot(30_000), { overtime: false }, 0, 60_000);
  assert.equal(r.status, 'done');
  assert.equal(restoreTimer(null, {}, 0, 0), null);
  assert.equal(restoreTimer({ status: 'idle', durationMs: 1, remainingMs: 1, totalMs: 1 }, {}, 0, 0), null);
  assert.equal(restoreTimer({ status: 'running', durationMs: 'x', remainingMs: 1, totalMs: 1 }, {}, 0, 0), null);
  assert.equal(restoreTimer({ status: 'running', durationMs: MIN, remainingMs: MIN, totalMs: MIN }, { maxMs: 360 * MIN }, 0, 999 * MIN), null);
});

test('warning: fires once at the warning point, skipped for short timers, re-arms when time is added', () => {
  const w = createWarn(MIN);
  assert.equal(w.update(10 * MIN), false);
  assert.equal(w.armed, true);
  assert.equal(w.update(61_000), false);
  assert.equal(w.update(60_000), true);
  assert.equal(w.update(59_000), false, 'only once');
  assert.equal(w.update(2.5 * MIN), false, 'adding back above warn + 1 min re-arms');
  assert.equal(w.update(MIN), true);

  const short = createWarn(MIN);
  assert.equal(short.update(2 * MIN), false, 'a 2-minute timer never warns');
  assert.equal(short.update(MIN), false);

  const off = createWarn(0);
  assert.equal(off.update(10 * MIN), false);
  assert.equal(off.update(0), false);
});

const keyAt = (cues) => cues.map((c) => [c.key, c.at]);

test('cues: warn and the alarm at the right offsets; by default the alarm never runs out', () => {
  const cues = buildCues({ remainingMs: 100_000, warnArmed: true, warnMs: MIN, overtime: false });
  assert.deepEqual(keyAt(cues.slice(0, 3)), [['warn', 40], ['end0', 100], ['end1', 101]]);
  assert.deepEqual(keyAt(cues.slice(-1)), [['end20', 120]], 'booked up to the 120 s horizon');
  const hourLater = buildCues({ remainingMs: -3_600_000, warnArmed: false, warnMs: MIN, overtime: false });
  assert.equal(hourLater[0].key, 'end3601', 'still ringing an hour later if nobody stopped it');
  assert.equal(hourLater.length, 120);
});

test('cues: the alarm loops every second for the loop window, booked 120 s ahead', () => {
  const at = (remainingMs, extra = {}) => buildCues({ remainingMs, warnArmed: false, warnMs: MIN, overtime: false, alarmLoopMs: 300_000, ...extra });
  const start = at(10_000);
  assert.equal(start[0].key, 'end0');
  assert.equal(start.at(-1).at <= 120, true, 'only within the horizon');
  assert.deepEqual(keyAt(start.slice(0, 3)), [['end0', 10], ['end1', 11], ['end2', 12]]);
  const later = at(-200_500); // 200.5 s into the alarm: groups 201…299 are left
  assert.equal(later[0].key, 'end201');
  assert.equal(later.at(-1).key, 'end299');
  assert.deepEqual(at(-301_000), [], 'the loop window is over');
  assert.deepEqual(at(-5000, { silenced: true }), [], 'Stop alarm');
});

test('cues: grace for the first ring only; nudges once the alarm is over or stopped', () => {
  const grace = buildCues({ remainingMs: -500, warnArmed: false, warnMs: MIN, overtime: false, alarmLoopMs: 1000 });
  assert.deepEqual(keyAt(grace), [['end0', 0]]);
  const nudges = (extra) => buildCues({ remainingMs: -90_000, warnArmed: false, warnMs: MIN, overtime: true, nudgeEvery: 60, nudgeMax: 5, horizonS: 9999, ...extra });
  assert.deepEqual(nudges({ alarmLoopMs: 0 }).filter((c) => c.key.startsWith('nudge')), [], 'ringing until stopped: no nudges');
  assert.deepEqual(keyAt(nudges({ alarmLoopMs: 0, silenced: true })), [['nudge2', 30], ['nudge3', 90], ['nudge4', 150], ['nudge5', 210]]);
  assert.deepEqual(nudges({ alarmLoopMs: 300_000 }).filter((c) => c.key.startsWith('nudge')).map((c) => c.key), ['nudge5'], 'while the alarm rings, no nudges');
  assert.deepEqual(keyAt(nudges({ alarmLoopMs: 300_000, silenced: true })), [['nudge2', 30], ['nudge3', 90], ['nudge4', 150], ['nudge5', 210]]);
});

test('overMs: how long ago time ran out, for overtime and for done', () => {
  const t = make(1);
  t.start(0);
  assert.equal(t.overMs(30_000), 0);
  assert.equal(t.overMs(MIN + 4000), 4000);
  const d = make(1, { overtime: false });
  d.start(0);
  d.tick(MIN + 100);
  assert.equal(d.overMs(MIN + 7000), 7000);
});

test('warning colour: on from the warning point until time goes back above it', () => {
  const w = createWarn(MIN);
  w.update(5 * MIN);
  assert.equal(w.fired, false);
  w.update(MIN);
  assert.equal(w.fired, true);
  w.update(30_000);
  assert.equal(w.fired, true);
  w.update(MIN + 1000);
  assert.equal(w.fired, false);
  const short = createWarn(MIN);
  short.update(30_000);
  assert.equal(short.fired, false, 'a short timer never shows the warning colour');
});
