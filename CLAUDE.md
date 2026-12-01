# timer (WCRP Academy Timer)

A one-page countdown timer for WCRP Academy sessions (workshops, webinars, breakouts). On every page open it checks that sound works; Start stays blocked until it does. The timer can be set from the URL or typed straight into the clock, minutes can be added or removed while it runs, and a chime plays when time is nearly up and when it ends.

## Read first

1. `EXECUTION_PLAN.md`: decisions, sound check, URL variables, engine, look, phases. Phases 1–5 were built together at Ken's request ("finish the timer before CI/CD"); Phase 6 sign-off and the plan's retirement into this file are still to do.
2. Decisions Ken accepted on 1 Dec 2026, on top of the plan:
   - Times show as `mm:ss` everywhere (`05:00`, `+00:42`), `h:mm:ss` from one hour.
   - A disabled remove button's hint names its own step ("Less than 2 min left").
   - After a reload, if this tab already confirmed sound, the panel offers one "Turn sound back on" tap, not the full check.
   - Digit shortcuts match the step values 1–9; steps of 10+ have no shortcut.
   - Adding time during overtime adds from zero (+2 at `+00:42` → `02:00`) and goes back to running.
   - The progress bar's total resets to the new remaining time on every add, remove or edit.
   - Warning rule (`createWarn`): it plays only if there was more than warn + 1 min left at some point since it last played, so a 2-minute timer never warns and adding time re-arms it. The pollen-tint card follows the same rule (no tint for short timers).
   - A remove or edit that jumps past the warning point plays the warning straight away.
   - Parser: `75:00` = 75 min, `1:75:00` invalid, decimals in units (`1.5h`), `parse()` returns `{ seconds, clamped }`.
   - The engine calls the reset target `durationMs`; edits after the first Start don't change it.
   - With `requireSoundCheck: false` the panel still opens, but Start works once audio is unlocked.
   - Full screen is hidden where `requestFullscreen` is missing (iPhone); the sound banner lives inside the full-screen area.
   - Audio-clock booking is built in Phase 2 with `sound.js`; tones are rebooked when the AudioContext resumes.
3. Choices made while building (Ken to review):
   - Layout (Ken, 1 Dec 2026): one centred column at every width, the clock as the hero, everything else under it and quiet: Start/Pause + a round Reset icon, then −5 −3 −2 | +2 +3 +5 chips, then presets and Copy link (both only before Start). No kicker; the h1 shows only when the link sets a title. The status line only speaks up for Paused, the warning and Time's up.
   - Add/remove also work while idle (they change the starting time, like the presets).
   - Step chips show "+2" and are named "Add 2 min" / "Remove 2 min"; presets are "Set to 15 min" (hidden words around the visible text). Not "Add 2 minutes": axe flags a name that doesn't contain the visible text (WCAG 2.5.3, label in name).
   - Sounds (Ken, 1 Dec 2026): digital alarm-clock beeps, 2 kHz square-wave pips. Test = 4 pips, warning = 2, overtime reminder = 2 soft pips.
   - Looping alarm (Ken, 1 Dec 2026): at zero, the 4-pip group repeats every second until "Stop alarm" (the main button while ringing, or Escape), like a phone alarm: no limit by default (`alarmLoopSeconds: 0`); a number of seconds makes it stop by itself. Booked on the audio clock 120 s ahead and topped up by the once-a-minute rebook, so it also rings in a hidden tab. Stop cuts it off at once; overtime keeps counting; putting time back on the clock re-arms it. Overtime nudges only play after the alarm ends or is stopped.
   - Copy link keeps `autostart=1` when the timer was opened with it, so the link reproduces the same timer.
   - A 4th troubleshooting step: "On an iPhone or iPad, turn off Silent mode" (Web Audio is silent with the switch on).
   - The address bar only changes once the time is changed before Start; an untouched link stays exactly as typed.
   - Sound pill text is white on navy with a coloured dot (red error text on navy would fail contrast).

## Rules

- Static HTML/CSS/vanilla JS (ES modules). No framework, no bundler, no CDN, no external requests at runtime (fonts are self-hosted). The CSP meta in `index.html` enforces this; keep it.
- Everything that may change on the day lives in `config.js`. Every user-facing string lives in `js/strings.js`.
- `js/parse.js`, `js/timer.js` and `js/url.js` stay pure (no DOM; `now` injected) so `node --test` covers them.
- Count down from timestamps on every frame, never by counting intervals. Book tones on the AudioContext clock.
- Show URL values with `textContent` only.
- WCAG 2.2 AA. Brand tokens in `css/tokens.css` (copied from `wcrp-values-card-sort`; only the header comment changed). Never green, cyan or yellow text on light backgrounds; text on green is navy.
- Mark guesses with `// ASSUMPTION` for Ken to confirm.
- Node 24 (`.nvmrc`), tooling only.

## Commands

- `npm run preview`: the site on http://127.0.0.1:4173/
- `npm test`: unit tests (`node --test`: parser, engine, URL, sound with a fake AudioContext), then Playwright (flow at 360/720/1440px with a fake clock, axe).
- Playwright tips: freeze time with `openFrozen()` and move it with `page.clock.fastForward()` (not `runFor`, which steps every animation frame). axe needs a flowing clock (`openFlowing()`), because it uses `setTimeout`.
- `npm run lint`

## Hosting

- Planned: https://timer.wcrp-academy.org (Infomaniak static, behind Cloudflare), GitHub repo `wcrpacademy/timer`. ASSUMPTION: Ken to confirm the subdomain. A push to `main` runs the tests and deploys; the upload is skipped until the SFTP secrets are set.

## Git

- Default branch `main`; work on `feat/*` branches. Commit or push only when Ken asks.

## Secrets

- None in this repo. SFTP credentials live in GitHub repository secrets (names only in `deploy.yml`): `SFTP_HOST`, `SFTP_PORT`, `SFTP_USER`, `SFTP_PASSWORD`, `SFTP_PATH`.
