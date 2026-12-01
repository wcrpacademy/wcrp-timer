/*
 * WCRP Academy Timer settings: the only file to edit on the day.
 * Change one line, save, reload the page. No code changes needed.
 * Most of these can also be set per timer from the link (?t=10&title=...&warn=2&over=0&steps=1,5,10).
 */
window.TIMER_CONFIG = {
  defaultMinutes: 5,             // starting time when the link has no t=
  maxMinutes: 360,               // longest timer (6 hours)
  steps: [2, 3, 5],              // add/remove buttons, in minutes (1 to 4 whole numbers from 1 to 60)
  presets: [5, 10, 15, 30],      // quick picks shown when idle; [] hides them
  warnMinutes: 1,                // one chime when this many minutes are left; 0 = no warning
  overtime: true,                // after zero, count up in red; false = stop at 0:00
  alarmLoopSeconds: 0,           // at zero the alarm rings until someone presses Stop alarm; a number of seconds = stop by itself after that
  overtimeBeepEvery: 60,         // seconds between soft reminders in overtime, once the alarm is over; 0 = none
  overtimeBeepMax: 5,            // most reminders to play
  requireSoundCheck: true,       // false = a tap that turns sound on is enough, no "Did you hear it?"
  publicUrl: "timer.wcrp-academy.org" // ASSUMPTION: Ken to confirm the subdomain
};
