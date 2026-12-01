// Duration parser and formatter. Pure: shared by the URL reader and the clock's text field.
//
// parse('10') → { seconds: 600, clamped: false }   bare number = minutes (decimals allowed)
// parse('1h30m'), parse('90s'), parse('1.5h')       h/m/s units in any combination ("min", "sec", "hours" work too)
// parse('12:30') → 750                              m:ss (minutes may be 60 or more: '75:00' = 75 min)
// parse('1:05:00') → 3900                           h:mm:ss
// Anything else, or a value ≤ 0, gives null. Results are clamped to 1 s … maxSeconds.

const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const BARE = new RegExp(`^${NUM}$`);
const UNITS = new RegExp(`^(?:${NUM}h)?(?:${NUM}m)?(?:${NUM}s)?$`);
const MSS = /^(\d+):([0-5]\d)$/;
const HMMSS = /^(\d+):([0-5]\d):([0-5]\d)$/;

export const DEFAULT_MAX_SECONDS = 360 * 60;

function toSeconds(input) {
  let s = String(input ?? '').trim().toLowerCase();
  if (!s) return null;
  let m;
  if ((m = BARE.exec(s))) return Number(m[1]) * 60;
  if ((m = MSS.exec(s))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = HMMSS.exec(s))) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  if (!/[a-z]/.test(s)) return null;
  s = s
    .replace(/\s+/g, '')
    .replace(/hours?|hrs?/g, 'h')
    .replace(/minutes?|mins?/g, 'm')
    .replace(/seconds?|secs?/g, 's');
  m = UNITS.exec(s);
  if (!m || (m[1] === undefined && m[2] === undefined && m[3] === undefined)) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** @returns {{ seconds: number, clamped: boolean } | null} */
export function parse(input, maxSeconds = DEFAULT_MAX_SECONDS) {
  const total = toSeconds(input);
  if (total === null || !Number.isFinite(total) || !(total > 0)) return null;
  const seconds = Math.max(1, Math.round(total));
  return seconds > maxSeconds ? { seconds: maxSeconds, clamped: true } : { seconds, clamped: false };
}

const pad = (n) => String(n).padStart(2, '0');

/**
 * Clock text. mm:ss under an hour, h:mm:ss from an hour.
 * Counting down rounds up (0.2 s left shows 00:01); overtime (negative ms) rounds down and gets a "+".
 */
export function format(ms) {
  const over = ms < 0;
  const total = over ? Math.floor(-ms / 1000) : Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const body = h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  return over ? `+${body}` : body;
}

/** Short form for links that parse() reads back: 600 → "10", 5400 → "1h30m", 90 → "1m30s". */
export function compact(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (!h && !s) return String(m);
  return `${h ? `${h}h` : ''}${m ? `${m}m` : ''}${s ? `${s}s` : ''}`;
}
