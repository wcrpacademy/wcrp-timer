# WCRP Academy Timer — execution plan for Claude Code

This is the build plan for a one-page countdown timer for WCRP Academy sessions such as workshops, webinars and breakouts. When the page opens, it checks that sound works. The timer can be set from the URL or typed directly, and minutes can be added or removed while it runs. A chime plays when time is nearly up and when it ends.

Plan written 1 Dec 2026. Read this whole file before writing code. Then reply with your review: risks, anything unclear, and the order you'll work in. Wait for Ken's go-ahead before Phase 1.

---

## 0. Decisions already made (do not reopen)

| Area | Decision |
|---|---|
| Scope | **One countdown timer.** No agenda, segments, accounts, backend or analytics. |
| Sound check | It runs **on every page open**. **Start stays blocked** until sound is confirmed (section 2). Every Start and Resume checks again, and if sound isn't running the timer does not start. |
| URL variables | The timer can be fully set from the query string (section 3). The same parser reads the URL and typed input. |
| Direct edit | Tapping the clock turns it into a text field. Typing `10`, `12:30` or `1h30m` sets the time. This works when idle, paused or running. |
| Add / remove | **+2, +3 and +5 min** and **−2, −3 and −5 min** buttons. They work while running or paused, and the steps can be changed through `config.js` and the URL. |
| Look | WCRP Academy brand, using the same tokens, font, header, footer and buttons as **wheelpower.wcrp-academy.org** and **values.wcrp-academy.org** (section 6). |
| Stack | Same as `wcrp-values-card-sort` and `wcrp-wheel-of-power`: static HTML/CSS/vanilla JS (ES modules), no framework, bundler or CDN, and no external requests at runtime. Plus Jakarta Sans is self-hosted. Day-of settings live in `config.js`. Node 24 is used for tooling and tests only. |
| Timing | The countdown is computed from timestamps on every frame, never by counting intervals. Beeps are booked on the **AudioContext clock** so they fire on time in a background tab (section 5). |

## 1. Assumptions (Ken to confirm; marked in code with `// ASSUMPTION`)

- **Repo and host:** `wcrpacademy/wcrp-timer`, served at `timer.wcrp-academy.org` from Infomaniak static hosting behind Cloudflare. Deploys reuse the wheel's `deploy.yml` with the same secret names, and `SFTP_PATH` is `sites/timer.wcrp-academy.org`.
- **Remove below zero:** a remove button that would take the time under 0:01 is disabled, with the hint "Less than 5 min left". This protects against ending a live session by accident. Reset and direct edit are still available.
- **At zero:** the end chime plays (3 beeps), the label reads "Time's up", and the clock counts **overtime** upward in `--error` red, as `+0:42`. A soft reminder beep plays every minute of overtime, up to 5 times. Both can be configured, and `over=0` stops at 0:00 instead.
- **Warning:** a single chime plays and the card turns pollen-tint when **1 minute** is left. The warning is skipped if the timer was set to 2 minutes or less.
- **Editing while running:** the countdown keeps going while the field is open. On Enter, the new value replaces the **remaining** time and the timer keeps running. Escape cancels.
- **Reload:** a running or paused timer survives a reload (`sessionStorage`, wrapped in try/catch). The sound check reopens with the text "Your timer is still running."
- **Language:** English only. All strings live in `js/strings.js` so French can be added later with the wheel's i18n pattern.
- **Design reference hosts:** Ken wrote "value.wcrp-academy.org". The live site is **values.wcrp-academy.org** (repo `wcrp-values-card-sort`).

## 2. Sound check (the core requirement)

### What a page can and cannot know

- No web API reads Chrome's per-site **Sound** setting, a muted tab, or the device volume. In all three cases a page's `AudioContext` still reports `running`.
- What a page *can* know is whether its `AudioContext` is allowed to run. Under Chrome's autoplay policy, it can only start after a user tap or key press.
- So validation has two steps:
  1. A tap resumes the `AudioContext` and plays a test chime. This proves the browser allows audio.
  2. The person confirms "Yes, I heard it". This proves the tab, site setting and speakers are all fine.
- `navigator.getAutoplayPolicy()` is not in Chrome; use it only if present, as an early hint. Never use it in place of step 2.

### States (`js/sound.js`)

`off` (no context, or not running) → `unlocked` (running and test chime played) → `confirmed` (person heard it).

- Start and Resume require `confirmed`. If `config.requireSoundCheck` is `false`, `unlocked` is enough.
- In the Start click handler, if the context isn't running, call `ctx.resume()` there, since the click counts as a user gesture. Race it against a 1.5 s timeout, because `resume()` can hang when there was no gesture. If it still isn't running, don't start and reopen the panel with the message "Check your sound before starting the timer."
- On `ctx.onstatechange` (`suspended`, or `interrupted` on iOS) and on `visibilitychange` back to visible: try `resume()`.
  - If it fails, drop to `off`, turn the status pill red, and show a slim banner "Sound is off. Tap to turn it back on."
  - A running timer keeps running.
- Keep `confirmed` in `sessionStorage` for this tab only. A new visit always checks again.

### Panel copy and flow

A `<dialog>` opened with `showModal()` on load. It is styled like the wheel's "Before you start" card: a white card with the navy top border and `--radius-card`.

1. Title **"Check your sound"**. Body: "The timer plays a chime when time is almost up and when it ends. Browsers only allow sound after you tap, so let's test it now."
2. Primary button **"Play test sound"**. It unlocks the context and plays the test chime.
3. Then the question **"Did you hear the chime?"** with **"Yes, I heard it"** (primary) and **"No, I didn't"** (ghost).
4. "No" opens a short list, followed by a "Play test sound again" button:
   1. Turn up the volume and check the right speaker or headphones are selected.
   2. Make sure this tab isn't muted: right-click the tab, then choose "Unmute site".
   3. In Chrome, click the icon left of the address bar, then Site settings, then Sound, then **Allow**.
5. "Not now" closes the panel. Start stays blocked and the status pill reads **"Sound not checked"**.
6. Status list inside the panel: Sound (Off / On / Checked) and Screen stays awake (While running / Not supported).

## 3. URL variables

Read with `URLSearchParams` from the **query string**. All parameters are optional and case-insensitive. Values are shown with `textContent` only.

| Param | Example | Meaning | Default |
|---|---|---|---|
| `t` | `t=10`, `t=90s`, `t=1h30m`, `t=12:30`, `t=1:05:00` | Starting time. Uses the parser below. | `config.defaultMinutes` (5) |
| `title` | `title=Breakout%20room%201` | Label shown above the clock and in the tab title. Plain text, trimmed, max 80 chars. | "Timer" |
| `autostart` | `autostart=1` | Starts by itself **after** the sound check is confirmed. It never starts before, because browsers block audio without a tap. | off |
| `warn` | `warn=2`, `warn=0` | Minutes left when the warning plays. `0` turns the warning off. | `config.warnMinutes` (1) |
| `over` | `over=0` | `1` counts overtime; `0` stops at 0:00. | `1` |
| `steps` | `steps=1,5,10` | Add/remove buttons: 1–4 whole numbers from 1 to 60. | `config.steps` (2,3,5) |

- An invalid value is ignored and shows a dismissible notice, for example "Couldn't read t=abc, so the timer starts at 5:00." The other parameters still apply.
- **Copy link** button: builds the URL from the current title, starting time, warn, over and steps, then copies it with `navigator.clipboard.writeText` inside the click handler. Show the URL as text as a fallback.
- Before Start, `history.replaceState` keeps the address bar in step with edits so the link can be copied straight from it. Once running, leave the URL alone.

### Duration parser (`js/parse.js`, pure, shared by URL and typing)

Accepted forms:

- a bare number, read as **minutes** (decimals allowed)
- `NhNmNs` units in any combination
- `m:ss`
- `h:mm:ss`

Whitespace is trimmed. The result is clamped to 1 s – `config.maxMinutes` (360). Anything else, or a value ≤ 0, is invalid (`null`).

| Input | Seconds |
|---|---|
| `10` | 600 |
| `0.5` | 30 |
| `90s` | 90 |
| `45m30s` | 2730 |
| `1h` | 3600 |
| `1h30m` | 5400 |
| `12:30` | 750 |
| `1:05:00` | 3900 |
| ` 7 ` | 420 |
| `999h` | 21600 (clamped, with notice) |
| `0`, `-5`, `abc`, `1:75`, empty | `null` |

`format(ms)`:

- `mm:ss` under one hour (`05:00`, `00:59`), `h:mm:ss` from one hour (`1:05:00`).
- Countdown rounds **up** to the second, so 0:01 shows until zero.
- Overtime rounds down and is prefixed `+`.

## 4. Timer engine (`js/timer.js`, pure, `now` injected)

```
state  = { status: idle | running | paused | done, startMs, remainingMs, endAt }
remaining(now) = status === running ? endAt - now : remainingMs
start(now)     → endAt = now + remainingMs; status = running
pause(now)     → remainingMs = endAt - now;  status = paused
add(ms, now)   → running: endAt += ms; else remainingMs += ms   (clamp to max)
remove(ms,now) → allowed only if remaining(now) - ms >= 1000     (else no-op, button disabled)
set(ms, now)   → replaces remaining in any status (running keeps running)
reset()        → remainingMs = startMs; status = idle            (startMs = URL/edited value before first Start)
tick(now)      → remaining <= 0: overtime ? stay running, report over : status = done
```

- Use `performance.now()` for the running clock. Use `Date.now()` only to save and restore across a reload.
- Paint loop: `requestAnimationFrame` while the tab is visible, plus a 250 ms `setInterval` fallback. Write to the DOM only when the shown text changes.
- Tab title while running: `12:34 · Breakout room 1`. Otherwise use the plain title.

## 5. Sound engine (`js/sound.js`)

- Tones are synthesized with Web Audio (oscillator plus gain envelope), so there are no audio files. Tunes:
  - **test**: two rising notes
  - **warn**: one note
  - **end**: three beeps, louder
  - **nudge**: two soft notes for overtime
- **Scheduling:**
  - While running, book the warning and end tones at `ctx.currentTime + remaining / 1000`.
  - Rebook after every start, pause, add, remove, edit or reset, and once a minute to correct drift.
  - To cancel, disconnect the gain of nodes that haven't started yet and leave sounding ones alone.
- **Why:** Chrome throttles timers in hidden tabs, to as little as once a minute after 5 minutes hidden. The audio clock is not throttled, so the beep lands on time even when the tab is in the background.
- When a remove or edit takes the time straight to zero, play the end tune immediately.
- Keep the screen awake while running with `navigator.wakeLock` where supported. Release it on pause and reset, ask again when the tab becomes visible, and fail silently.

## 6. Look and layout (match the two live apps)

Reference repos (public, `wcrpacademy` org): `wcrp-wheel-of-power` (wheelpower.wcrp-academy.org) and `wcrp-values-card-sort` (values.wcrp-academy.org). **Copy, don't reinvent:**

- `css/tokens.css`: copy it verbatim from `wcrp-values-card-sort`, without the wheel's section colours.
- `fonts/`: the three Plus Jakarta Sans woff2 files (400/600/700) and `OFL.txt`.
- `img/`: `academy-logo-light.png` (111×40, shown 36px tall), the favicons and `apple-touch-icon.png`.
- From the wheel's `css/app.css` and `css/site.css`: base styles, `.skip`, `.topbar` with its **4px green → cyan → green rule**, `.card`, `.btn` variants, `:focus-visible`, the `.site-bottom` footer (logo, "A hub for climate science training", social links, ©), and the SVG symbol sprite pattern for icons.

| Token | Hex | Use in the timer |
|---|---|---|
| `--navy` | `#232C3D` | header, footer, clock numerals, text, add buttons |
| `--blue` | `#0069A9` | links, kicker, "Copy link" |
| `--green` | `#85E885` | Start/Resume (navy text), progress fill, "Sound checked" dot |
| `--pollen-tint` | `#FBF8DC` | clock card background in the last minute (text stays navy) |
| `--paper` | `#F1F1F1` | page background |
| `--white` | `#FFFFFF` | cards |
| `--metal` / `--metal-tint` | `#737D84` / `#E3E6E8` | ghost button borders / progress track, disabled |
| `--ink-soft` | `#5E676E` | hints, meta |
| `--error` | `#C8102E` | overtime numerals, "Sound not checked", errors |
| `--cyan` | `#06FAEA` | header rule decoration only |

Rules carried over:

- WCAG 2.2 AA.
- **Never** green, cyan or yellow text on light backgrounds; text on green is navy.
- Pill buttons with `--tap` 48px targets and 8px+ between them.
- Radii: card 16, field 12.
- `--shadow-card` on cards.
- `theme-color` `#232C3D`.
- `prefers-reduced-motion` removes transitions.

### Screen (phone-first from 360px; one page)

```
┌ navy topbar: logo ··························· [● Sound checked] [⛶] ┐
├ 4px green→cyan→green rule ─────────────────────────────────────────┤
│ paper background                                                   │
│  KICKER "WCRP ACADEMY TIMER"  (blue, as .kicker)                   │
│  h1  Breakout room 1          (title param)                        │
│ ┌ white card ────────────────────────────────────────────────────┐ │
│ │                    12:34          ← tap to edit                │ │
│ │  ███████████████░░░░░░░  progress (green on metal-tint)        │ │
│ │  "1 minute left" / "Time's up" / "Over time"  status line      │ │
│ └────────────────────────────────────────────────────────────────┘ │
│  [ +2 min ] [ +3 min ] [ +5 min ]     navy pills                   │
│  [ −2 min ] [ −3 min ] [ −5 min ]     ghost pills                  │
│  [        ▶ Start (green, wide)       ] [ ↺ Reset ]                │
│  presets when idle: 5 · 10 · 15 · 30 min      Copy link            │
├ navy footer (.site-bottom), hidden in full screen ──────────────────┤
```

- **Clock:**
  - Plus Jakarta Sans 700 with `font-variant-numeric: tabular-nums`, sized `clamp(4.5rem, 22vw, 14rem)`.
  - The `h:mm:ss` state uses a smaller clamp so it never widens a 360px screen.
  - It is a `<button>` that swaps to `<input inputmode="text" autocomplete="off">` with a visible label "Set time", for example "10, 12:30 or 1h30m". Enter commits and Escape cancels.
  - A wrong value shows inline error text in `--error` and keeps the old time.
- **States on `<body data-state>`:** `idle`, `running`, `paused`, `warn`, `over`, `done`. CSS keys off these and tests assert them.
- **Full screen** (topbar button): calls `requestFullscreen()` on the clock area, which then shows only the title, clock, progress and a Start/Pause button. The clock grows to `min(28vw, 40vh)`. Esc exits.
- **Desktop at 900px and up:** the main column widens to 64rem. The adjust buttons and actions sit beside the card, or below it if that reads better. Ken decides at the Phase 3 review.

### Keyboard and accessibility

- Space: start/pause. `E`: edit time. `R`: reset.
- `2`, `3`, `5`: add those minutes. Shift plus the digit (use `e.code`): remove them.
- Shortcuts are ignored while typing in a field or when a dialog is open.
- The clock has `role="timer"` and is **not** a live region. A separate polite live region announces only milestones: "Timer started, 10 minutes", "1 minute left", "Time's up", "Now 12:00".
- Every button has a full accessible name, for example "Add 2 minutes" and "Remove 5 minutes".

## 7. Files

```
index.html          one page, SVG icon sprite, <dialog> sound check
config.js           window.TIMER_CONFIG (below)
css/tokens.css      copied verbatim
css/app.css         base, topbar, card, buttons, footer (trimmed from the wheel)
css/timer.css       clock, progress, states, full screen
js/app.js           DOM wiring, keyboard, paint loop, storage
js/parse.js         parse(), format()            pure
js/timer.js         engine                        pure
js/url.js           readParams(), buildLink()     pure apart from location
js/sound.js         AudioContext, check states, tunes, scheduling, wake lock
js/strings.js       every user-facing string
fonts/, img/        copied from the reference repos
tests/parse.test.mjs, tests/timer.test.mjs, tests/url.test.mjs   node --test
tests/sound.test.mjs        fake AudioContext records booked times
tests/flow.spec.mjs, tests/a11y.spec.mjs                         Playwright + axe
tests/serve.mjs             static server on 127.0.0.1:4173
CLAUDE.md, README.md, .nvmrc (24), eslint.config.mjs, package.json
.github/workflows/deploy.yml   copied from the wheel; host comment changed
```

```js
window.TIMER_CONFIG = {
  defaultMinutes: 5,
  maxMinutes: 360,
  steps: [2, 3, 5],              // add/remove buttons
  presets: [5, 10, 15, 30],      // shown when idle; [] hides them
  warnMinutes: 1,                // 0 = no warning
  overtime: true,                // false = stop at 0:00
  overtimeBeepEvery: 60,         // seconds; 0 = no nudges
  overtimeBeepMax: 5,
  requireSoundCheck: true,       // false = a tap that unlocks audio is enough
  publicUrl: "timer.wcrp-academy.org" // ASSUMPTION
};
```

## 8. Tests

- **Unit** (`node --test`):
  - every parser row in section 3, plus `format()` edges: 59.4 s left shows `01:00`, 0.2 s left shows `00:01`, and `00:60` never appears
  - every engine transition in section 4 with an injected clock, including add or remove while running and paused, remove disabled near zero, set while running, overtime vs `over=0`, and reset after edits
  - `buildLink()` round-trips through `readParams()`
  - the scheduler books warn/end at the right offsets and rebooks after add/remove
- **Playwright** (Chromium, `page.clock` for time):
  - Opening the page shows the panel, and Start is blocked (`data-sound="off"`).
  - "Play test sound" → `data-sound="unlocked"`; "Yes" → `confirmed`; Start works.
  - "Not now" then Start → the panel reopens and the timer stays idle.
  - `?t=10` shows `10:00`. `?t=abc` shows `05:00` and the notice. `?t=1h30m&title=Panel` shows `1:30:00` and "Panel". `?steps=1,5,10` relabels the buttons.
  - `?autostart=1` starts only after "Yes, I heard it".
  - Start, run 60 s → `09:00`. +3 → `12:00`. −5 → `07:00`. At 4:30 left, −5 is disabled.
  - Edit `12:30` while running → `12:30` and still running. Escape keeps the old value.
  - At zero → `data-state="over"` with `+00:05` after 5 s. With `over=0` → `done` at `00:00`.
  - Reloading mid-run keeps the time and reopens the panel with "Your timer is still running".
  - Keyboard shortcuts work.
  - No horizontal scroll at 360px. axe reports no serious or critical issues.
- **Manual on real devices** (Chrome desktop and Android, Safari iOS):
  - With the tab hidden for 10 minutes, the end beep lands within ±1 s.
  - Muting the tab and answering "No" shows the troubleshooting steps.

## 9. Phases and done-when

Stop after each phase for Ken's check.

| Phase | Work | Done when |
|---|---|---|
| 0 | Repo from the wheel's conventions: `CLAUDE.md`, `.nvmrc`, `config.js`, copied tokens, fonts, logo, topbar and footer, ESLint, Playwright, deploy workflow | CI is green on the branded empty page, and the deploy to `timer.wcrp-academy.org` works |
| 1 | `parse.js`, `timer.js`, `url.js` with unit tests | Every row in sections 3–4 passes |
| 2 | `sound.js` and the sound check dialog | Chime on tap; Start blocked until "Yes"; troubleshooting path; the pill and banner react to a suspended context |
| 3 | Clock UI: start, pause, resume, reset, add/remove, direct edit, presets, states | Playwright flow passes at 360, 720 and 1440px |
| 4 | URL parameters, notices, Copy link, reload restore, autostart | The URL tests pass, and a copied link reproduces the same timer |
| 5 | Background reliability: audio-clock booking, wake lock, tab title, full screen | Manual device checks in section 8 pass |
| 6 | Accessibility pass, copy check, README "How to make a timer link", retire this plan into `CLAUDE.md` | axe is clean, and Ken signs off the wording |

## 10. Out of scope

- Multi-segment agendas or run sheets. An earlier one-file prototype with those features exists as a Claude artifact; borrow only its audio-clock scheduling idea, not its scope or look.
- Browser notifications. Sound only for now.
- Accounts, a backend, analytics, cookies and any external request.
- Syncing or remote-controlling a timer across devices.
- Custom or uploaded sounds.
- Languages other than English. Strings are kept in one file for later.

## 11. First reply to Ken

Before coding, send:

1. Your review of this plan: risks, gaps and anything to change.
2. Confirmation or questions on the assumptions in section 1, especially the subdomain and the remove-below-zero rule.
3. Your phase order. Stop after each phase for Ken's check.
