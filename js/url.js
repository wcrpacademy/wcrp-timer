// URL variables and settings. Pure: takes the query string and config, never reads `location` itself.
//
//   ?t=10&title=Breakout%20room%201&autostart=1&warn=2&over=0&steps=1,5,10
//
// Parameter names are case-insensitive. A value that can't be read is ignored and reported as a notice;
// the other parameters still apply.
import { parse, compact } from './parse.js';

const TRUE = new Set(['1', 'true', 'yes', 'on']);
const FALSE = new Set(['0', 'false', 'no', 'off']);
const TITLE_MAX = 80;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** config.js values, checked, with the plan's defaults for anything missing or out of range. */
export function normalizeConfig(c = {}) {
  const num = (v, d, min, max) => (isNum(v) && v >= min && v <= max ? v : d);
  const maxMinutes = num(c.maxMinutes, 360, 1, 1440);
  return {
    defaultMinutes: num(c.defaultMinutes, 5, 1 / 60, maxMinutes),
    maxMinutes,
    steps: (Array.isArray(c.steps) && parseSteps(c.steps.join(','))) || [2, 3, 5],
    presets: Array.isArray(c.presets)
      ? c.presets.filter((n) => isNum(n) && n > 0 && n <= maxMinutes).slice(0, 8)
      : [5, 10, 15, 30],
    warnMinutes: num(c.warnMinutes, 1, 0, 60),
    overtime: c.overtime !== false,
    overtimeBeepEvery: num(c.overtimeBeepEvery, 60, 0, 3600),
    overtimeBeepMax: Math.round(num(c.overtimeBeepMax, 5, 0, 60)),
    alarmLoopSeconds: num(c.alarmLoopSeconds, 0, 0, 3600),
    requireSoundCheck: c.requireSoundCheck !== false,
  };
}

/** "1,5,10" → [1, 5, 10]: 1 to 4 whole numbers from 1 to 60, sorted, no repeats. Otherwise null. */
export function parseSteps(value) {
  const parts = String(value).split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 1 || parts.length > 4 || !parts.every((p) => /^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  if (!nums.every((n) => n >= 1 && n <= 60)) return null;
  return [...new Set(nums)].sort((a, b) => a - b);
}

/** Plain text, control characters removed, spaces collapsed, at most 80 characters. */
export function cleanTitle(value) {
  const s = String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(); // eslint-disable-line no-control-regex
  return Array.from(s).slice(0, TITLE_MAX).join('').trim();
}

function readBool(v) {
  const s = v.trim().toLowerCase();
  if (TRUE.has(s)) return true;
  if (FALSE.has(s)) return false;
  return null;
}

/**
 * @returns {{ settings: { seconds, title, autostart, warnMinutes, overtime, steps },
 *             notices: Array<{ param: string, value: string, kind: 'invalid' | 'clamped' }> }}
 */
export function readParams(search, cfg) {
  const params = new Map();
  for (const [k, v] of new URLSearchParams(search)) {
    const key = k.toLowerCase();
    if (!params.has(key)) params.set(key, v);
  }
  const maxSeconds = Math.round(cfg.maxMinutes * 60);
  const settings = {
    seconds: Math.min(Math.max(1, Math.round(cfg.defaultMinutes * 60)), maxSeconds),
    title: '',
    autostart: false,
    warnMinutes: cfg.warnMinutes,
    overtime: cfg.overtime,
    steps: [...cfg.steps],
  };
  const notices = [];
  const bad = (param, value, kind = 'invalid') => notices.push({ param, value, kind });

  if (params.has('t')) {
    const v = params.get('t');
    const r = parse(v, maxSeconds);
    if (!r) bad('t', v);
    else {
      settings.seconds = r.seconds;
      if (r.clamped) bad('t', v, 'clamped');
    }
  }
  if (params.has('title')) settings.title = cleanTitle(params.get('title'));
  if (params.has('autostart')) {
    const b = readBool(params.get('autostart'));
    if (b === null) bad('autostart', params.get('autostart'));
    else settings.autostart = b;
  }
  if (params.has('warn')) {
    const v = params.get('warn').trim();
    if (/^(\d+(\.\d+)?|\.\d+)$/.test(v) && Number(v) <= 60) settings.warnMinutes = Number(v);
    else bad('warn', params.get('warn'));
  }
  if (params.has('over')) {
    const b = readBool(params.get('over'));
    if (b === null) bad('over', params.get('over'));
    else settings.overtime = b;
  }
  if (params.has('steps')) {
    const s = parseSteps(params.get('steps'));
    if (!s) bad('steps', params.get('steps'));
    else settings.steps = s;
  }
  return { settings, notices };
}

/**
 * The link that reproduces a timer. t is always included; the rest only when they differ from config.js.
 * base is an absolute URL or a path ("/" or "https://timer.wcrp-academy.org/").
 */
export function buildLink(base, s, cfg) {
  const q = new URLSearchParams();
  q.set('t', compact(s.seconds));
  if (s.title) q.set('title', s.title);
  if (s.warnMinutes !== cfg.warnMinutes) q.set('warn', String(s.warnMinutes));
  if (s.overtime !== cfg.overtime) q.set('over', s.overtime ? '1' : '0');
  if (s.steps.join(',') !== cfg.steps.join(',')) q.set('steps', s.steps.join(','));
  if (s.autostart) q.set('autostart', '1');
  return `${base}?${q.toString().replace(/\+/g, '%20')}`;
}
