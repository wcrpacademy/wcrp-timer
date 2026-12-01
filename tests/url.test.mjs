import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readParams, buildLink, normalizeConfig, parseSteps, cleanTitle } from '../js/url.js';

const CFG = normalizeConfig({ defaultMinutes: 5, maxMinutes: 360, steps: [2, 3, 5], warnMinutes: 1, overtime: true });

test('no parameters → config defaults', () => {
  const { settings, notices } = readParams('', CFG);
  assert.deepEqual(settings, { seconds: 300, title: '', autostart: false, warnMinutes: 1, overtime: true, steps: [2, 3, 5] });
  assert.deepEqual(notices, []);
});

test('all parameters, any case', () => {
  const { settings, notices } = readParams('?T=1h30m&Title=Breakout%20room%201&AUTOSTART=1&warn=2&over=0&steps=1,5,10', CFG);
  assert.deepEqual(settings, { seconds: 5400, title: 'Breakout room 1', autostart: true, warnMinutes: 2, overtime: false, steps: [1, 5, 10] });
  assert.deepEqual(notices, []);
});

test('a bad value is ignored with a notice; the rest still apply', () => {
  const { settings, notices } = readParams('?t=abc&title=Panel&steps=0,99', CFG);
  assert.equal(settings.seconds, 300);
  assert.equal(settings.title, 'Panel');
  assert.deepEqual(settings.steps, [2, 3, 5]);
  assert.deepEqual(notices, [
    { param: 't', value: 'abc', kind: 'invalid' },
    { param: 'steps', value: '0,99', kind: 'invalid' },
  ]);
});

test('t too long is clamped with a notice', () => {
  const { settings, notices } = readParams('?t=999h', CFG);
  assert.equal(settings.seconds, 21600);
  assert.deepEqual(notices, [{ param: 't', value: '999h', kind: 'clamped' }]);
});

test('warn, over and autostart values', () => {
  assert.equal(readParams('?warn=0', CFG).settings.warnMinutes, 0);
  assert.equal(readParams('?warn=0.5', CFG).settings.warnMinutes, 0.5);
  assert.equal(readParams('?warn=-1', CFG).notices[0].param, 'warn');
  assert.equal(readParams('?warn=61', CFG).notices[0].param, 'warn');
  assert.equal(readParams('?over=1', CFG).settings.overtime, true);
  assert.equal(readParams('?over=false', CFG).settings.overtime, false);
  assert.equal(readParams('?over=maybe', CFG).notices[0].param, 'over');
  assert.equal(readParams('?autostart=yes', CFG).settings.autostart, true);
  assert.equal(readParams('?autostart=2', CFG).notices[0].param, 'autostart');
});

test('steps: 1–4 whole numbers from 1 to 60, sorted, no repeats', () => {
  assert.deepEqual(parseSteps('10,1,5'), [1, 5, 10]);
  assert.deepEqual(parseSteps(' 2 , 2 ,3'), [2, 3]);
  assert.deepEqual(parseSteps('60'), [60]);
  for (const bad of ['', '0', '61', '1,2,3,4,5', '1.5', 'a', '-1', '1,,x']) assert.equal(parseSteps(bad), null, bad);
});

test('title: plain text, trimmed, spaces collapsed, at most 80 characters', () => {
  assert.equal(cleanTitle('  Breakout \n\t room  1 '), 'Breakout room 1');
  assert.equal(cleanTitle('<b>x</b>'), '<b>x</b>', 'kept as text; the page only ever uses textContent');
  assert.equal(cleanTitle('a'.repeat(100)).length, 80);
  assert.equal(Array.from(cleanTitle('🌍'.repeat(90))).length, 80, 'counts characters, not UTF-16 units');
  assert.equal(readParams('?title=%20%20', CFG).settings.title, '');
});

test('buildLink(): t always, the rest only when not the default', () => {
  const base = { seconds: 300, title: '', autostart: false, warnMinutes: 1, overtime: true, steps: [2, 3, 5] };
  assert.equal(buildLink('/', base, CFG), '/?t=5');
  assert.equal(
    buildLink('https://timer.wcrp-academy.org/', { ...base, seconds: 750, title: 'Room 1 & 2+', warnMinutes: 2, overtime: false, steps: [1, 5, 10], autostart: true }, CFG),
    'https://timer.wcrp-academy.org/?t=12m30s&title=Room%201%20%26%202%2B&warn=2&over=0&steps=1%2C5%2C10&autostart=1',
  );
});

test('buildLink() round-trips through readParams()', () => {
  const cases = [
    { seconds: 600, title: 'Breakout room 1', autostart: false, warnMinutes: 1, overtime: true, steps: [2, 3, 5] },
    { seconds: 5400, title: 'Panel: Q&A + "wrap-up" 50%', autostart: true, warnMinutes: 0, overtime: false, steps: [1, 5, 10] },
    { seconds: 61, title: 'Café ☕ #1', autostart: false, warnMinutes: 2.5, overtime: true, steps: [15] },
    { seconds: 21600, title: '', autostart: false, warnMinutes: 1, overtime: true, steps: [1, 2, 3, 4] },
  ];
  for (const s of cases) {
    const url = new URL(buildLink('https://timer.wcrp-academy.org/', s, CFG));
    const { settings, notices } = readParams(url.search, CFG);
    assert.deepEqual(settings, s, url.href);
    assert.deepEqual(notices, []);
  }
});

test('normalizeConfig falls back to the plan defaults for bad values', () => {
  const c = normalizeConfig({ defaultMinutes: -1, steps: [0, 100], presets: 'x', warnMinutes: 99, overtime: 'no', requireSoundCheck: false });
  assert.equal(c.defaultMinutes, 5);
  assert.deepEqual(c.steps, [2, 3, 5]);
  assert.deepEqual(c.presets, [5, 10, 15, 30]);
  assert.equal(c.warnMinutes, 1);
  assert.equal(c.overtime, true, 'only false turns overtime off');
  assert.equal(c.requireSoundCheck, false);
  assert.deepEqual(normalizeConfig({ presets: [] }).presets, []);
  assert.equal(normalizeConfig({}).alarmLoopSeconds, 0, 'the alarm rings until stopped by default');
});
