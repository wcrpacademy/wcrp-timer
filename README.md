# WCRP Academy Timer

A one-page countdown timer for WCRP Academy sessions: workshops, webinars and breakouts.

It checks that sound works when the page opens, can be set from the link or typed straight into the clock, lets you add or remove minutes while it runs, and plays a chime when time is nearly up and when it ends.

## How to make a timer link

Start from `https://timer.wcrp-academy.org/` and add settings after a `?`, joined with `&`:

| Setting | Example | What it does |
|---|---|---|
| `t` | `t=10`, `t=90s`, `t=1h30m`, `t=12:30` | Starting time. A plain number is minutes. Up to 6 hours. |
| `title` | `title=Breakout%20room%201` | Name shown above the clock and in the browser tab (up to 80 characters). Use `%20` for spaces. |
| `warn` | `warn=2`, `warn=0` | One chime when this many minutes are left. `0` = no warning. Default 1. |
| `over` | `over=0` | `0` stops at 00:00. Default: counts over time in red. |
| `steps` | `steps=1,5,10` | The add/remove buttons, in minutes (1 to 4 numbers, 1–60). Default 2, 3, 5. |
| `autostart` | `autostart=1` | Starts by itself as soon as the sound check is done. |

Examples:

- 10-minute breakout: `https://timer.wcrp-academy.org/?t=10&title=Breakout%20room%201`
- 45-minute panel, warning at 5 minutes: `https://timer.wcrp-academy.org/?t=45&title=Panel&warn=5`
- 3-minute lightning talks that stop at zero: `https://timer.wcrp-academy.org/?t=3&title=Lightning%20talk&over=0&steps=1`

The easy way: open the timer, tap the time to set it, then press **Copy link**. The link holds the time, title and settings.

If a setting can't be read, the page says so and uses the default for that one setting. The rest still apply.

## Running a session

- **Sound check:** the page asks you to play a test chime and confirm you heard it. Start stays blocked until you do, because browsers only allow sound after a tap. If the sound drops later (for example after switching audio devices), a red bar asks you to tap to turn it back on.
- **Change the time:** tap the clock and type `10`, `12:30` or `1h30m`, then press Enter. This also works while the timer runs. Escape cancels.
- **Time's up:** an alarm beeps every second until you press **Stop alarm** (or Escape), like a phone alarm. Over time keeps counting in red. (To make it stop by itself after a while, set `alarmLoopSeconds` in `config.js`.)
- **Add or remove time:** use the buttons. Remove is greyed out when it would take the time below zero.
- **Full screen:** the button at the top right shows just the title, clock and Start/Pause. Esc exits. (Not available on iPhone.)
- **Reloading** keeps a running timer running. The sound needs one tap to come back.
- **Keyboard:** Space start/pause (or stop the alarm) · Esc stop the alarm · E set the time · R reset · 2, 3, 5 add minutes · Shift + 2, 3, 5 remove them.

## Settings for the day

Edit `config.js`: default length, add/remove steps, presets, warning time, how long the alarm loops, overtime reminders and the sound check. Change one line, save, reload.

## Run it locally

Needs Node 24 (see `.nvmrc`), for tooling and tests only. The site itself is plain HTML, CSS and JavaScript.

```sh
npm install
npm run preview   # http://127.0.0.1:4173/
npm test          # unit tests, then Playwright using your installed Google Chrome
npm run lint
```

## Live site

Planned at https://timer.wcrp-academy.org (Infomaniak static hosting, behind Cloudflare). GitHub repo: `wcrpacademy/timer`.

A push to `main` runs the tests in GitHub Actions and then uploads the site over SFTP. The upload is skipped until these repository secrets are set (Settings → Secrets and variables → Actions). The names must match exactly:

| Secret | Value |
|---|---|
| `SFTP_HOST` | Infomaniak SFTP host |
| `SFTP_PORT` | usually `22` |
| `SFTP_USER` | SFTP user |
| `SFTP_PASSWORD` | SFTP password |
| `SFTP_PATH` | `sites/timer.wcrp-academy.org` (no leading slash) |

Only `index.html`, `config.js`, `css/`, `js/`, `fonts/` and `img/` are uploaded.

## Credits

Plus Jakarta Sans is used under the SIL Open Font License (`fonts/OFL.txt`).
