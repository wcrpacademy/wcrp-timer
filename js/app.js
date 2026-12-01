// DOM wiring: settings, the clock and its controls, the sound check dialog, keyboard shortcuts,
// the paint loop, tone booking, wake lock, full screen and reload restore.
import { parse, format } from './parse.js';
import { createTimer, restoreTimer, createWarn, buildCues, alarmWindowMs } from './timer.js';
import { readParams, buildLink, normalizeConfig } from './url.js';
import { createSound, createWakeLock } from './sound.js';
import { t, duration } from './strings.js';

const STATE_KEY = 'wcrp-timer:state';
const $ = (id) => document.getElementById(id);
const nowMs = () => performance.now();

// ---------- Settings: config.js first, then the link ----------
const CFG = normalizeConfig(window.TIMER_CONFIG);
const { settings: S, notices: NOTICES } = readParams(location.search, CFG);
const TITLE = S.title || t('defaultTitle');
const MAX_MS = CFG.maxMinutes * 60_000;
const WARN_MS = S.warnMinutes * 60_000;
const STEPS = S.steps;

// ---------- Engine ----------
let timer = createTimer({ durationMs: S.seconds * 1000, maxMs: MAX_MS, overtime: S.overtime });
const warn = createWarn(WARN_MS);
let restored = null; // 'running' | 'paused' after a reload, until sound is back on
let autostartPending = S.autostart;
let editing = false;
let busy = false;
let alarmSilenced = false; // "Stop alarm" pressed for this run; cleared when time is put back on the clock
const ALARM_MS = alarmWindowMs(CFG.alarmLoopSeconds * 1000);

/** The alarm is ringing: time is up, nobody pressed Stop alarm, and the loop window hasn't run out. */
function ringing(now = nowMs()) {
  const st = timer.status;
  if (alarmSilenced || (st !== 'running' && st !== 'done')) return false;
  if (st === 'running' && timer.remaining(now) > 0) return false;
  return timer.overMs(now) < ALARM_MS;
}

const sound = createSound({ requireCheck: CFG.requireSoundCheck, onChange: onSoundChange });
const wake = createWakeLock();

// ---------- Elements ----------
const body = document.body;
const el = {
  title: $('title'), notices: $('notices'), stage: $('stage'),
  clock: $('clock'), clockText: $('clock-text'), fill: $('progress-fill'), status: $('status'),
  edit: $('edit'), editInput: $('edit-input'), editHint: $('edit-hint'), editError: $('edit-error'),
  primary: $('primary-btn'), primaryIcon: $('primary-icon'), primaryText: $('primary-text'), reset: $('reset-btn'),
  addRow: $('add-row'), removeRow: $('remove-row'), removeHint: $('remove-hint'), presets: $('presets'),
  share: $('share'), copy: $('copy-btn'), copyStatus: $('copy-status'), linkBox: $('link-box'), linkOut: $('link-out'),
  pill: $('sound-pill'), pillText: $('pill-text'), banner: $('sound-banner'), fs: $('fs-btn'), fsIcon: $('fs-icon'),
  live: $('live'),
  dlg: $('sound-dialog'), sdTitle: $('sd-title-text'), sdNote: $('sd-note'), sdMsg: $('sd-msg'),
  sdSound: $('sd-sound'), sdWake: $('sd-wake'),
};

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function applyStrings() {
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t);
  for (const node of document.querySelectorAll('[data-t-label]')) node.setAttribute('aria-label', t(node.dataset.tLabel));
  $('footer-copy').textContent = t('footerCopy', { year: new Date().getFullYear() });
  el.title.textContent = TITLE;
  el.title.classList.toggle('visually-hidden', !S.title); // no title in the link: nothing extra on screen
  el.sdWake.textContent = wake.supported ? t('wakeYes') : t('wakeNo');
}

function announce(text) {
  // The same message twice in a row still gets read out
  el.live.textContent = el.live.textContent === text ? text + String.fromCharCode(160) : text;
}

// ---------- Notices about the link ----------
function noticeText({ param, value, kind }) {
  const v = Array.from(value).length > 40 ? `${Array.from(value).slice(0, 40).join('')}…` : value;
  switch (param) {
    case 't':
      return kind === 'clamped'
        ? t('noticeTClamped', { value: v, max: format(MAX_MS) })
        : t('noticeT', { value: v, time: format(S.seconds * 1000) });
    case 'warn':
      return S.warnMinutes > 0 ? t('noticeWarn', { value: v, dur: duration(S.warnMinutes * 60) }) : t('noticeWarnOff', { value: v });
    case 'over':
      return S.overtime ? t('noticeOver', { value: v }) : t('noticeOverOff', { value: v });
    case 'steps':
      return t('noticeSteps', { value: v, list: STEPS.join(', ') });
    default:
      return t('noticeAutostart', { value: v });
  }
}

function renderNotices() {
  for (const n of NOTICES) {
    const box = document.createElement('div');
    box.className = 'notice';
    box.innerHTML = '<svg class="icon" aria-hidden="true" focusable="false"><use href="#i-alert"/></svg><p class="notice__text"></p>'
      + '<button type="button" class="notice__close"><svg class="icon" aria-hidden="true" focusable="false"><use href="#i-close"/></svg></button>';
    box.querySelector('.notice__text').textContent = noticeText(n);
    const close = box.querySelector('.notice__close');
    close.setAttribute('aria-label', t('dismiss'));
    close.addEventListener('click', () => {
      box.remove();
      el.primary.focus();
    });
    el.notices.append(box);
  }
}

// ---------- Buttons built from the settings ----------
const addBtns = [];
const removeBtns = [];

// Visible "+2", spoken "Add 2 min": [hidden word] [visible sign (not spoken) + text] [hidden unit]
function makeButton(className, { word, sign = '', text, unit = '' }, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  const hidden = document.createElement('span');
  hidden.className = 'visually-hidden';
  hidden.textContent = `${word} `;
  const shown = document.createElement('span'); // one flex item, so the sign sits right against the number
  if (sign) {
    const s = document.createElement('span');
    s.setAttribute('aria-hidden', 'true');
    s.textContent = sign;
    shown.append(s);
  }
  shown.append(text);
  b.append(hidden, shown);
  if (unit) {
    const u = document.createElement('span');
    u.className = 'visually-hidden';
    u.textContent = ` ${unit}`;
    b.append(u);
  }
  b.addEventListener('click', () => {
    if (b.getAttribute('aria-disabled') !== 'true') onClick();
  });
  return b;
}

function buildControls() {
  // −5 −3 −2 | +2 +3 +5: removes mirror the adds, smallest steps nearest the middle
  for (const n of STEPS) {
    const text = String(n);
    const unit = t('stepUnit');
    const add = makeButton('chip', { word: t('addWord'), sign: t('addSign'), text, unit }, () => onAdd(n));
    const rem = makeButton('chip', { word: t('removeWord'), sign: t('removeSign'), text, unit }, () => onRemove(n));
    add.dataset.step = rem.dataset.step = String(n);
    addBtns.push(add);
    removeBtns.push(rem);
    el.addRow.append(add);
    el.removeRow.prepend(rem);
  }
  if (!CFG.presets.length) el.presets.remove();
  for (const n of CFG.presets) {
    el.presets.append(makeButton('chip chip--preset', { word: t('presetWord'), text: t('presetShort', { n }) }, () => onPreset(n)));
  }
}

// ---------- Painting ----------
const last = { text: '', frac: -1, title: '' };
let prevRemaining = 0;

function uiState(status, r) {
  if (status === 'idle') return 'idle';
  if (status === 'done') return 'done';
  if (r <= 0) return 'over';
  if (status === 'paused') return 'paused';
  if (warn.fired) return 'warn'; // only when the warning applies (not for a 2-minute timer)
  return 'running';
}

function statusText(state) {
  switch (state) {
    case 'paused': return t('statusPaused');
    case 'warn': return t('statusWarn', { left: duration(S.warnMinutes * 60) });
    case 'over': return t('statusOver');
    case 'done': return t('statusDone');
    default: return ''; // idle and running: the clock says it all
  }
}

function setDisabled(btn, off, describedBy) {
  const v = off ? 'true' : 'false';
  if (btn.getAttribute('aria-disabled') === v) return;
  btn.setAttribute('aria-disabled', v);
  if (off && describedBy) btn.setAttribute('aria-describedby', describedBy);
  else btn.removeAttribute('aria-describedby');
}

function paint(now = nowMs()) {
  const status = timer.status;
  const r = timer.remaining(now);
  const text = format(r);
  if (text !== last.text) {
    last.text = text;
    el.clockText.textContent = text;
    el.clock.dataset.len = String(text.length);
  }
  const state = uiState(status, r);
  if (body.dataset.state !== state) body.dataset.state = state;

  const frac = timer.progress(now);
  if (Math.abs(frac - last.frac) > 0.0005) {
    last.frac = frac;
    el.fill.style.transform = `scaleX(${frac.toFixed(4)})`;
  }
  setText(el.status, editing && status === 'running' ? t('stillRunning', { time: text }) : statusText(state));

  const ring = ringing(now);
  if (body.dataset.alarm !== (ring ? '1' : '')) body.dataset.alarm = ring ? '1' : '';
  const [icon, label] = ring ? ['#i-bell-off', 'stopAlarm']
    : status === 'running' ? ['#i-pause', 'pause']
    : status === 'paused' ? ['#i-play', 'resume']
      : status === 'done' ? ['#i-play', 'startAgain'] : ['#i-play', 'start'];
  if (el.primaryIcon.getAttribute('href') !== icon) el.primaryIcon.setAttribute('href', icon);
  setText(el.primaryText, t(label));

  let smallestBlocked = 0;
  for (const b of removeBtns) {
    const n = Number(b.dataset.step);
    const off = !timer.canRemove(n * 60_000, now);
    if (off && r > 0 && !smallestBlocked) smallestBlocked = n;
    setDisabled(b, off, 'remove-hint');
  }
  setText(el.removeHint, smallestBlocked ? t('removeHint', { n: smallestBlocked }) : '');
  const canAdd = timer.canAdd(now);
  for (const b of addBtns) setDisabled(b, !canAdd);
  if (el.presets.isConnected) el.presets.hidden = status !== 'idle';
  el.share.hidden = status !== 'idle';

  const title = status === 'running' ? t('tabRunning', { time: text, title: TITLE }) : t('tabIdle', { title: TITLE });
  if (title !== last.title) {
    last.title = title;
    document.title = title;
  }
}

// Every frame (rAF while visible, 250 ms interval as a fallback): run the engine and watch for milestones.
// Sounds don't come from here: they are booked on the audio clock so they also land in a hidden tab.
function frame() {
  const now = nowMs();
  const ended = timer.tick(now);
  const r = timer.remaining(now);
  if (warn.update(r) && timer.status === 'running') announce(t('liveWarn', { dur: duration(S.warnMinutes * 60) }));
  if (prevRemaining > 0 && r <= 0 && (timer.status === 'running' || ended)) {
    announce(t('liveEnd'));
    if (ended) {
      wake.release();
      save();
    }
  }
  prevRemaining = r;
  paint(now);
}

function loop() {
  frame();
  requestAnimationFrame(loop);
}

// ---------- Tones on the audio clock ----------
function rebook() {
  const st = timer.status;
  if (st !== 'running' && st !== 'done') {
    sound.cancelPending();
    return;
  }
  const now = nowMs();
  sound.book(buildCues({
    remainingMs: st === 'done' ? -timer.overMs(now) : timer.remaining(now), // "done" keeps ringing too
    warnArmed: st === 'running' && warn.armed,
    warnMs: WARN_MS,
    overtime: st === 'running' && S.overtime,
    nudgeEvery: CFG.overtimeBeepEvery,
    nudgeMax: CFG.overtimeBeepMax,
    alarmLoopMs: CFG.alarmLoopSeconds * 1000,
    silenced: alarmSilenced,
  }));
}

function stopAlarm() {
  alarmSilenced = true;
  sound.stopAlarm();
  rebook();
  save();
  paint();
  announce(t('liveAlarmStopped'));
}

// After every action: warning bookkeeping, tones, wake lock, storage, the address bar, then paint.
function afterChange() {
  const now = nowMs();
  const r = timer.remaining(now);
  if (r > 0) alarmSilenced = false; // time back on the clock: the next zero rings again
  // A remove or edit that jumps past the warning point plays it straight away
  if (warn.update(r) && timer.status === 'running') sound.play('warn');
  prevRemaining = r;
  rebook();
  if (timer.status === 'running') wake.request();
  else wake.release();
  syncUrl();
  save();
  paint(now);
}

// ---------- Actions ----------
async function onPrimary() {
  if (ringing()) {
    stopAlarm();
    return;
  }
  if (timer.status === 'running') {
    const now = nowMs();
    timer.pause(now);
    afterChange();
    announce(t('livePaused', { dur: duration(Math.max(0, timer.remaining(now)) / 1000) }));
    return;
  }
  if (busy) return;
  busy = true;
  try {
    // The click counts as a user gesture, so this is the moment to (re)start the AudioContext.
    if (!(await sound.ensureForStart())) {
      openDialog({ message: t('startBlocked') });
      return;
    }
    if (timer.status === 'done') timer.reset();
    const fresh = timer.status === 'idle';
    const now = nowMs();
    if (!timer.start(now)) return;
    if (editing) closeEdit(false);
    afterChange();
    const left = duration(Math.max(0, timer.remaining(now)) / 1000);
    announce(fresh ? t('liveStarted', { dur: left }) : t('liveResumed', { dur: left }));
  } finally {
    busy = false;
  }
}

function onReset() {
  if (editing) closeEdit(false);
  timer.reset();
  sound.clear();
  afterChange();
  announce(t('liveReset', { dur: duration(timer.durationMs / 1000) }));
}

function announceNow() {
  announce(t('liveNow', { time: format(timer.remaining(nowMs())) }));
}

function onAdd(n) {
  if (!timer.add(n * 60_000, nowMs())) return;
  afterChange();
  announceNow();
}

function onRemove(n) {
  if (!timer.remove(n * 60_000, nowMs())) return;
  afterChange();
  announceNow();
}

function onPreset(n) {
  timer.set(n * 60_000, nowMs());
  afterChange();
  announceNow();
}

// ---------- Direct edit: tap the clock, type 10, 12:30 or 1h30m ----------
function openEdit() {
  if (editing) return;
  editing = true;
  const r = timer.remaining(nowMs());
  el.editInput.value = r > 0 ? format(r) : '';
  el.editError.hidden = true;
  el.editInput.removeAttribute('aria-invalid');
  el.clock.hidden = true;
  el.edit.hidden = false;
  el.editInput.focus();
  el.editInput.select();
  paint();
}

function closeEdit(focusClock = true) {
  editing = false;
  el.edit.hidden = true;
  el.clock.hidden = false;
  if (focusClock) el.clock.focus();
  paint();
}

function commitEdit() {
  const p = parse(el.editInput.value, MAX_MS / 1000);
  if (!p) {
    el.editError.textContent = t('setTimeError');
    el.editError.hidden = false;
    el.editInput.setAttribute('aria-invalid', 'true');
    el.editInput.focus();
    return;
  }
  timer.set(p.seconds * 1000, nowMs());
  closeEdit();
  afterChange();
  announce(p.clamped ? t('setTimeClamped', { max: format(MAX_MS) }) : t('liveNow', { time: format(timer.remaining(nowMs())) }));
}

// ---------- Link: address bar before Start, Copy link ----------
function linkSettings() {
  return {
    seconds: Math.round(timer.durationMs / 1000), title: S.title, warnMinutes: S.warnMinutes,
    overtime: S.overtime, steps: STEPS, autostart: S.autostart,
  };
}

let urlTouched = false; // the address bar is left exactly as typed until the time is changed
function syncUrl() {
  if (timer.status !== 'idle') return;
  const seconds = Math.round(timer.durationMs / 1000);
  if (!urlTouched && seconds === S.seconds) return;
  urlTouched = true;
  const next = buildLink(location.pathname, linkSettings(), CFG);
  if (next !== location.pathname + location.search) {
    try { history.replaceState(history.state, '', next); } catch { /* sandboxed */ }
  }
}

async function onCopy() {
  const url = buildLink(location.origin + location.pathname, linkSettings(), CFG);
  el.linkOut.value = url;
  try {
    await navigator.clipboard.writeText(url);
    el.linkBox.hidden = true;
    el.copyStatus.textContent = t('copied');
  } catch {
    el.linkBox.hidden = false;
    el.copyStatus.textContent = t('copyFailed');
    el.linkOut.focus();
    el.linkOut.select();
  }
}

// ---------- Reload: a running or paused timer survives (this tab only) ----------
function save() {
  try {
    if (timer.status === 'running' || timer.status === 'paused') {
      sessionStorage.setItem(STATE_KEY, JSON.stringify({
        v: 1, ...timer.snapshot(nowMs()), warnArmed: warn.armed, warnFired: warn.fired, alarmSilenced, savedAt: Date.now(), search: location.search,
      }));
    } else {
      sessionStorage.removeItem(STATE_KEY);
    }
  } catch { /* storage blocked: no restore */ }
}

function tryRestore() {
  let snap = null;
  try { snap = JSON.parse(sessionStorage.getItem(STATE_KEY)); } catch { /* none */ }
  // Only for the same link: opening a different timer link in this tab starts fresh
  if (!snap || snap.v !== 1 || snap.search !== location.search) return;
  const r = restoreTimer(snap, { maxMs: MAX_MS, overtime: S.overtime }, nowMs(), Date.now() - snap.savedAt);
  if (!r || r.status === 'done') return;
  timer = r;
  warn.armed = snap.warnArmed;
  warn.fired = snap.warnFired;
  alarmSilenced = Boolean(snap.alarmSilenced);
  restored = r.status;
  autostartPending = false;
  urlTouched = true;
}

// ---------- Sound check dialog ----------
let returnFocus = null;

function showView(name) {
  for (const v of el.dlg.querySelectorAll('[data-view]')) v.hidden = v.dataset.view !== name;
  el.sdTitle.textContent = name === 'quick' ? t('quickTitle') : t('checkTitle');
  const first = { check: 'sd-play', quick: 'sd-quick', ask: 'sd-yes', trouble: 'sd-again' }[name];
  if (el.dlg.open) $(first).focus();
}

function setDialogMsg(text) {
  el.sdMsg.textContent = text;
  el.sdMsg.hidden = !text;
}

function paintDialogNote() {
  const note = restored && sound.level === 'none' && (timer.status === 'running' || timer.status === 'paused')
    ? (timer.status === 'running' ? t('noteRunning') : t('notePaused')) : '';
  el.sdNote.textContent = note;
  el.sdNote.hidden = !note;
}

function openDialog({ message = '' } = {}) {
  setDialogMsg(message);
  paintDialogNote();
  showView(sound.level === 'none' && sound.remembered() ? 'quick' : 'check');
  if (!el.dlg.open) {
    returnFocus = document.activeElement;
    el.dlg.showModal();
  }
  el.dlg.querySelector('.sd-view:not([hidden]) .btn').focus();
}

async function onPlayTest() {
  if (!(await sound.unlock())) {
    setDialogMsg(t('unlockFailed'));
    return;
  }
  setDialogMsg('');
  showView('ask');
}

async function onQuick() {
  if (!(await sound.unlock())) {
    setDialogMsg(t('unlockFailed'));
    return;
  }
  el.dlg.close();
}

function onHeard() {
  sound.confirm();
  el.dlg.close();
}

function onDialogClose() {
  setDialogMsg('');
  if (sound.state !== 'off') restored = null;
  const target = returnFocus && returnFocus.isConnected && returnFocus !== body ? returnFocus : el.primary;
  returnFocus = null;
  target.focus();
  maybeAutostart();
}

// autostart=1: starts by itself once sound is checked, never before (browsers block audio without a tap)
function maybeAutostart() {
  if (!autostartPending || timer.status !== 'idle' || !sound.ready()) return;
  autostartPending = false;
  onPrimary();
}

function onSoundChange(state) {
  body.dataset.sound = state;
  const pill = state === 'confirmed' ? 'pillChecked' : state === 'unlocked' ? 'pillOn' : sound.lost ? 'pillLost' : 'pillOff';
  setText(el.pillText, t(pill));
  el.sdSound.textContent = t(state === 'confirmed' ? 'soundChecked' : state === 'unlocked' ? 'soundOn' : 'soundOff');
  el.banner.hidden = !sound.lost;
  paintDialogNote();
  // The audio clock stood still while suspended: book the tones again from the real time left
  if (state !== 'off') rebook();
}

async function onBanner() {
  if (!(await sound.unlock()) || sound.state === 'off') openDialog({ message: t('unlockFailed') });
}

// ---------- Full screen ----------
function setupFullscreen() {
  if (!document.fullscreenEnabled || !el.stage.requestFullscreen) return; // iPhone: no element full screen
  el.fs.hidden = false;
  el.fs.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el.stage.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  });
  document.addEventListener('fullscreenchange', () => {
    const on = Boolean(document.fullscreenElement);
    el.fsIcon.setAttribute('href', on ? '#i-compress' : '#i-expand');
    el.fs.setAttribute('aria-label', t(on ? 'exitFullscreen' : 'fullscreen'));
    body.dataset.fullscreen = on ? '1' : '';
  });
}

// ---------- Keyboard ----------
// Space: start/pause. E: edit. R: reset. A step digit adds it; Shift + digit removes it (by key position).
function onKey(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (el.dlg.open || editing) return;
  if (e.key === 'Escape' && ringing()) {
    e.preventDefault();
    stopAlarm();
    return;
  }
  if (e.target.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
  if (e.code === 'Space') {
    if (e.target.closest?.('button, a, summary')) return; // the focused control handles Space itself
    e.preventDefault();
    onPrimary();
  } else if (e.code === 'KeyE') {
    e.preventDefault();
    openEdit();
  } else if (e.code === 'KeyR') {
    e.preventDefault();
    onReset();
  } else {
    const m = /^Digit([1-9])$/.exec(e.code);
    const n = m && Number(m[1]);
    if (n && STEPS.includes(n)) {
      e.preventDefault();
      if (e.shiftKey) {
        const b = removeBtns.find((x) => x.dataset.step === String(n));
        if (b.getAttribute('aria-disabled') !== 'true') onRemove(n);
      } else {
        onAdd(n);
      }
    }
  }
}

// ---------- Start ----------
function init() {
  applyStrings();
  renderNotices();
  buildControls();
  tryRestore();
  prevRemaining = timer.remaining(nowMs());
  warn.update(prevRemaining);
  body.dataset.ready = '1';

  el.primary.addEventListener('click', onPrimary);
  el.reset.addEventListener('click', onReset);
  el.clock.addEventListener('click', openEdit);
  el.edit.addEventListener('submit', (e) => {
    e.preventDefault();
    commitEdit();
  });
  $('edit-cancel').addEventListener('click', () => closeEdit());
  el.editInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeEdit();
    }
  });
  el.copy.addEventListener('click', onCopy);
  el.pill.addEventListener('click', () => openDialog());
  el.banner.addEventListener('click', onBanner);

  $('sd-play').addEventListener('click', onPlayTest);
  $('sd-again').addEventListener('click', onPlayTest);
  $('sd-quick').addEventListener('click', onQuick);
  $('sd-full').addEventListener('click', () => showView('check'));
  $('sd-yes').addEventListener('click', onHeard);
  $('sd-no').addEventListener('click', () => showView('trouble'));
  $('sd-later').addEventListener('click', () => el.dlg.close());
  el.dlg.addEventListener('close', onDialogClose);

  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      sound.wake();
      wake.onVisible();
      rebook();
      frame();
    } else {
      save();
    }
  });
  window.addEventListener('pagehide', save);

  setupFullscreen();
  setInterval(frame, 250);
  setInterval(rebook, 60_000); // correct drift between the page clock and the audio clock
  paint();
  requestAnimationFrame(loop);
  if (timer.status === 'running') wake.request();

  // The sound check runs on every page open
  openDialog();
}

init();
