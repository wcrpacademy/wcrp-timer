import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, format, compact } from '../js/parse.js';

// Plan section 3: every row of the parser table
const ROWS = [
  ['10', 600],
  ['0.5', 30],
  ['90s', 90],
  ['45m30s', 2730],
  ['1h', 3600],
  ['1h30m', 5400],
  ['12:30', 750],
  ['1:05:00', 3900],
  [' 7 ', 420],
];
for (const [input, seconds] of ROWS) {
  test(`parse(${JSON.stringify(input)}) = ${seconds} s`, () => {
    assert.deepEqual(parse(input), { seconds, clamped: false });
  });
}

test('999h is clamped to 6 hours, with a flag for the notice', () => {
  assert.deepEqual(parse('999h'), { seconds: 21600, clamped: true });
});

for (const input of ['0', '-5', 'abc', '1:75', '', '   ', null, undefined, '0:00', '0h0m', 'h', '1:2', '1:75:00', '5x', '1 30', '12:30:', ':30']) {
  test(`parse(${JSON.stringify(input)}) is invalid`, () => {
    assert.equal(parse(input), null);
  });
}

test('agreed extras: 75:00, decimals in units, spaces, case, word units', () => {
  assert.equal(parse('75:00').seconds, 4500);
  assert.equal(parse('1.5h').seconds, 5400);
  assert.equal(parse('1H30M').seconds, 5400);
  assert.equal(parse('1h 30m').seconds, 5400);
  assert.equal(parse('2 min').seconds, 120);
  assert.equal(parse('30 sec').seconds, 30);
  assert.equal(parse('1 hour').seconds, 3600);
  assert.equal(parse('.5').seconds, 30);
});

test('tiny positive values round up to 1 s; maxSeconds is respected', () => {
  assert.equal(parse('0.001').seconds, 1);
  assert.deepEqual(parse('20', 600), { seconds: 600, clamped: true });
  assert.deepEqual(parse('10', 600), { seconds: 600, clamped: false });
});

test('format: mm:ss under an hour, h:mm:ss from an hour', () => {
  assert.equal(format(300_000), '05:00');
  assert.equal(format(59_000), '00:59');
  assert.equal(format(3_900_000), '1:05:00');
  assert.equal(format(3_600_000), '1:00:00');
  assert.equal(format(3_599_500), '1:00:00');
  assert.equal(format(0), '00:00');
});

test('format rounds the countdown up: 59.4 s → 01:00, 0.2 s → 00:01, never 00:60', () => {
  assert.equal(format(59_400), '01:00');
  assert.equal(format(200), '00:01');
  for (let ms = 0; ms <= 7_200_000; ms += 137) assert.doesNotMatch(format(ms), /:60/);
});

test('format: overtime rounds down with a +', () => {
  assert.equal(format(-400), '+00:00');
  assert.equal(format(-5_000), '+00:05');
  assert.equal(format(-42_900), '+00:42');
  assert.equal(format(-3_700_000), '+1:01:40');
});

test('compact() round-trips through parse()', () => {
  for (const s of [1, 30, 60, 90, 600, 750, 3600, 3900, 5400, 21600, 3661]) {
    assert.equal(parse(compact(s)).seconds, s, `compact(${s}) = ${compact(s)}`);
  }
  assert.equal(compact(600), '10');
  assert.equal(compact(5400), '1h30m');
  assert.equal(compact(90), '1m30s');
});
