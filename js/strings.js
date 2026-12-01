// Every user-facing string lives here, so French can be added later with the wheel's i18n pattern.
// English only for now (plan section 1). {name} placeholders are filled by t().

export const STRINGS = {
  defaultTitle: 'Timer',
  skip: 'Skip to content',
  tabIdle: '{title} · WCRP Academy',
  tabRunning: '{time} · {title}',
  footerCopy: '© {year} WCRP Academy. All rights reserved.',

  // Clock and direct edit
  clockHint: 'Set the time',
  setTimeLabel: 'Set time',
  setTimeHint: 'For example 10, 12:30 or 1h30m',
  setTimeError: "Couldn't read that. Try 10, 12:30 or 1h30m.",
  setTimeClamped: 'The longest timer is {max}, so it is set to that.',
  set: 'Set',
  cancel: 'Cancel',
  stillRunning: 'Still running: {time} left',

  // Status line under the clock
  statusPaused: 'Paused',
  statusWarn: 'Less than {left} left',
  statusOver: "Time's up",
  statusDone: "Time's up",

  // Buttons
  start: 'Start',
  pause: 'Pause',
  resume: 'Resume',
  startAgain: 'Start again',
  stopAlarm: 'Stop alarm',
  reset: 'Reset',
  resetLabel: 'Reset the timer',
  // Step buttons show "+2" and read "Add 2 min": hidden word and unit around the visible text (WCAG 2.5.3)
  stepUnit: 'min',
  addSign: '+',
  removeSign: '−',
  addWord: 'Add',
  removeWord: 'Remove',
  addGroup: 'Add time',
  removeGroup: 'Remove time',
  removeHint: 'Less than {n} min left',
  presetShort: '{n} min',
  presetWord: 'Set to',
  presetsGroup: 'Quick times',
  copyLink: 'Copy link',
  copied: 'Link copied. It sets up this same timer.',
  copyFailed: "Couldn't copy automatically. Copy the link below.",
  linkLabel: 'Timer link',
  fullscreen: 'Full screen',
  exitFullscreen: 'Exit full screen',

  // Sound status pill and banner
  pillOff: 'Sound not checked',
  pillOn: 'Sound on',
  pillChecked: 'Sound checked',
  pillLost: 'Sound off',
  banner: 'Sound is off. Tap to turn it back on.',

  // Sound check dialog
  checkTitle: 'Check your sound',
  checkBody: "The timer plays a chime when time is almost up and when it ends. Browsers only allow sound after you tap, so let's test it now.",
  playTest: 'Play test sound',
  playAgain: 'Play test sound again',
  heardQ: 'Did you hear the chime?',
  yes: 'Yes, I heard it',
  no: "No, I didn't",
  notNow: 'Not now',
  troubleTitle: 'Try these, then play the sound again:',
  trouble1: 'Turn up the volume and check the right speaker or headphones are selected.',
  trouble2: "Make sure this tab isn't muted: right-click the tab, then choose “Unmute site”.",
  trouble3: 'In Chrome, click the icon left of the address bar, then Site settings, then Sound, then Allow.',
  trouble4: 'On an iPhone or iPad, turn off Silent mode.',
  unlockFailed: "The browser didn't turn the sound on. Tap the button again.",
  startBlocked: 'Check your sound before starting the timer.',
  noteRunning: 'Your timer is still running.',
  notePaused: 'Your timer is paused.',
  quickTitle: 'Turn sound back on',
  quickBody: 'You already checked your sound in this tab. One tap turns it back on.',
  quickBtn: 'Turn sound on',
  fullCheck: 'Check my sound again',
  listSound: 'Sound',
  soundOff: 'Off',
  soundOn: 'On',
  soundChecked: 'Checked',
  listWake: 'Screen stays awake',
  wakeYes: 'While running',
  wakeNo: 'Not supported',

  // Live region (milestones only)
  liveStarted: 'Timer started, {dur}',
  liveResumed: 'Timer resumed, {dur} left',
  livePaused: 'Timer paused, {dur} left',
  liveReset: 'Timer reset to {dur}',
  liveWarn: '{dur} left',
  liveEnd: "Time's up",
  liveAlarmStopped: 'Alarm stopped',
  liveNow: 'Now {time}',

  // Notices about the link
  noticeT: "Couldn't read t={value}, so the timer starts at {time}.",
  noticeTClamped: 't={value} is longer than {max}, so the timer starts at {max}.',
  noticeWarn: "Couldn't read warn={value}, so the warning plays with {dur} left.",
  noticeWarnOff: "Couldn't read warn={value}, so there is no warning.",
  noticeOver: "Couldn't read over={value}, so the timer counts over time.",
  noticeOverOff: "Couldn't read over={value}, so the timer stops at 00:00.",
  noticeSteps: "Couldn't read steps={value}, so the buttons are {list} min.",
  noticeAutostart: "Couldn't read autostart={value}, so the timer waits for Start.",
  dismiss: 'Dismiss',

  // Units
  hour: '{n} hour',
  hours: '{n} hours',
  minute: '{n} minute',
  minutes: '{n} minutes',
  second: '{n} second',
  seconds: '{n} seconds',
};

/** t('footerCopy', { year: 2026 }) → the string with {year} filled in. Unknown keys return the key. */
export function t(key, vars = {}) {
  const s = STRINGS[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

const unit = (n, one, many) => t(n === 1 ? one : many, { n });

/** Spoken length: 600 → "10 minutes", 5400 → "1 hour 30 minutes", 750 → "12 minutes 30 seconds". */
export function duration(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (h) parts.push(unit(h, 'hour', 'hours'));
  if (m) parts.push(unit(m, 'minute', 'minutes'));
  if (sec || !parts.length) parts.push(unit(sec, 'second', 'seconds'));
  return parts.join(' ');
}
