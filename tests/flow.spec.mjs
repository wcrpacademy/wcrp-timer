// End-to-end flow (plan section 8). Runs at 360, 720 and 1440px. Time is a frozen fake clock where it matters.
import { test, expect } from '@playwright/test';
import { open, openFrozen, confirmSound, clock, state, primary } from './helpers.mjs';

test.describe('page', () => {
  test('branded page loads with header, title and footer, without errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await open(page);
    await expect(page).toHaveTitle('Timer · WCRP Academy');
    await expect(page.locator('.topbar img[alt="WCRP Academy"]')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Timer');
    await expect(page.getByRole('heading', { level: 1 })).toHaveClass(/visually-hidden/); // no title in the link
    await expect(page.locator('#footer-copy')).toHaveText(`© ${new Date().getFullYear()} WCRP Academy. All rights reserved.`);
    expect(await page.evaluate(() => document.fonts.check('700 16px "Plus Jakarta Sans"'))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('makes no requests outside this server', async ({ page, baseURL }) => {
    const outside = [];
    page.on('request', (r) => { if (!r.url().startsWith(baseURL) && !r.url().startsWith('data:')) outside.push(r.url()); });
    await open(page);
    await confirmSound(page);
    await primary(page).click();
    await page.waitForLoadState('networkidle');
    expect(outside).toEqual([]);
  });
});

test.describe('sound check', () => {
  test('opens on load; Start is blocked until "Yes, I heard it"', async ({ page }) => {
    await open(page);
    await expect(page.locator('#sound-dialog')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Check your sound' })).toBeVisible();
    await expect(state(page)).toHaveAttribute('data-sound', 'off');
    await expect(page.locator('#pill-text')).toHaveText('Sound not checked');
    await confirmSound(page);
    await expect(page.locator('#pill-text')).toHaveText('Sound checked');
    await primary(page).click();
    await expect(state(page)).toHaveAttribute('data-state', 'running');
  });

  test('"Not now" then Start: the panel reopens and the timer stays idle', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(page.locator('#sound-dialog')).toBeHidden();
    await primary(page).click();
    await expect(page.locator('#sound-dialog')).toBeVisible();
    await expect(page.locator('#sd-msg')).toHaveText('Check your sound before starting the timer.');
    await expect(state(page)).toHaveAttribute('data-state', 'idle');
  });

  test('heard it played but not confirmed: Start still blocked', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Play test sound' }).click();
    await expect(state(page)).toHaveAttribute('data-sound', 'unlocked');
    await page.keyboard.press('Escape');
    await primary(page).click();
    await expect(page.locator('#sound-dialog')).toBeVisible();
    await expect(state(page)).toHaveAttribute('data-state', 'idle');
  });

  test('"No, I didn\'t" shows the troubleshooting steps and a replay button', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Play test sound' }).click();
    await page.getByRole('button', { name: "No, I didn't" }).click();
    await expect(page.locator('.steps li')).toHaveCount(4);
    await expect(page.locator('.steps li').nth(1)).toContainText('Unmute site');
    await page.getByRole('button', { name: 'Play test sound again' }).click();
    await expect(page.getByRole('button', { name: 'Yes, I heard it' })).toBeVisible();
  });

  test('pill and banner react to a suspended context that will not resume', async ({ page }) => {
    await page.addInitScript(() => {
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor(...a) { super(...a); window.__ctx = this; }
      };
    });
    await openFrozen(page);
    await confirmSound(page);
    await primary(page).click();
    await page.evaluate(async () => {
      window.__ctx.resume = () => Promise.resolve(); // the browser refuses without a tap
      await window.__ctx.suspend();
    });
    await page.clock.fastForward(2000); // the 1.5 s resume timeout
    await expect(state(page)).toHaveAttribute('data-sound', 'off');
    await expect(page.locator('#pill-text')).toHaveText('Sound off');
    await expect(page.locator('#sound-banner')).toBeVisible();
    await expect(state(page)).toHaveAttribute('data-state', 'running', { timeout: 1000 }); // keeps running
    await page.evaluate(() => { delete window.__ctx.resume; });
    await page.locator('#sound-banner').click();
    await expect(state(page)).toHaveAttribute('data-sound', 'confirmed');
    await expect(page.locator('#sound-banner')).toBeHidden();
  });
});

test.describe('URL variables', () => {
  test('?t=10 shows 10:00', async ({ page }) => {
    await open(page, '/?t=10');
    await expect(clock(page)).toHaveText('10:00');
  });

  test('?t=abc shows 05:00 and a dismissible notice', async ({ page }) => {
    await open(page, '/?t=abc');
    await expect(clock(page)).toHaveText('05:00');
    await page.getByRole('button', { name: 'Not now' }).click();
    const notice = page.locator('.notice');
    await expect(notice).toHaveText("Couldn't read t=abc, so the timer starts at 05:00.");
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    await expect(notice).toHaveCount(0);
  });

  test('?t=1h30m&title=Panel shows 1:30:00 and "Panel"', async ({ page }) => {
    await open(page, '/?t=1h30m&title=Panel');
    await expect(clock(page)).toHaveText('1:30:00');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Panel');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page).toHaveTitle('Panel · WCRP Academy');
  });

  test('a title is shown as text, never as markup', async ({ page }) => {
    await open(page, '/?title=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('<img src=x onerror=alert(1)>');
    await expect(page.locator('h1 img')).toHaveCount(0);
  });

  test('?steps=1,5,10 relabels the buttons', async ({ page }) => {
    await open(page, '/?steps=1,5,10');
    await expect(page.locator('#add-row button')).toHaveText(['Add +1 min', 'Add +5 min', 'Add +10 min']);
    await expect(page.locator('#remove-row button')).toHaveText(['Remove −10 min', 'Remove −5 min', 'Remove −1 min']);
    await expect(page.locator('#add-row button > span:nth-child(2)').first()).toHaveText('+1'); // what is seen
    await expect(page.getByRole('button', { name: 'Add 10 min' })).toBeAttached();
    await expect(page.getByRole('button', { name: 'Remove 1 min', exact: true })).toBeAttached();
  });

  test('?autostart=1 starts only after "Yes, I heard it"', async ({ page }) => {
    await openFrozen(page, '/?t=10&autostart=1');
    await expect(state(page)).toHaveAttribute('data-state', 'idle');
    await page.getByRole('button', { name: 'Play test sound' }).click();
    await expect(state(page)).toHaveAttribute('data-state', 'idle');
    await page.getByRole('button', { name: 'Yes, I heard it' }).click();
    await expect(state(page)).toHaveAttribute('data-state', 'running');
  });

  test('editing before Start keeps the address bar in step; Copy link reproduces the timer', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, '/?title=Room%201&warn=2&steps=1,5');
    await page.getByRole('button', { name: 'Not now' }).click();
    await page.locator('#clock').click();
    await page.locator('#edit-input').fill('12:30');
    await page.keyboard.press('Enter');
    await expect(clock(page)).toHaveText('12:30');
    await expect(page).toHaveURL(/\?t=12m30s&title=Room%201&warn=2&steps=1%2C5$/);

    await page.getByRole('button', { name: 'Copy link' }).click();
    await expect(page.locator('#copy-status')).toHaveText('Link copied. It sets up this same timer.');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?t=12m30s&title=Room%201&warn=2&steps=1%2C5$/);

    const fresh = await context.newPage();
    await open(fresh, link);
    await expect(clock(fresh)).toHaveText('12:30');
    await expect(fresh.getByRole('heading', { level: 1 })).toHaveText('Room 1');
    await expect(fresh.locator('#add-row button')).toHaveText(['Add +1 min', 'Add +5 min']);
  });

  test('presets set the time when idle and hide once running', async ({ page }) => {
    await openFrozen(page);
    await confirmSound(page);
    await page.getByRole('button', { name: 'Set to 15 min' }).click();
    await expect(clock(page)).toHaveText('15:00');
    await primary(page).click();
    await expect(page.locator('#presets')).toBeHidden();
  });
});

test.describe('timer', () => {
  test('start, run, add, remove; remove is disabled near zero', async ({ page }) => {
    await openFrozen(page, '/?t=10');
    await confirmSound(page);
    await primary(page).click();
    await expect(primary(page)).toHaveText('Pause');
    await page.clock.fastForward(60_000);
    await expect(clock(page)).toHaveText('09:00');
    await page.getByRole('button', { name: 'Add 3 min' }).click();
    await expect(clock(page)).toHaveText('12:00');
    await page.getByRole('button', { name: 'Remove 5 min' }).click();
    await expect(clock(page)).toHaveText('07:00');
    await page.clock.fastForward(150_000);
    await expect(clock(page)).toHaveText('04:30');
    const minus5 = page.getByRole('button', { name: 'Remove 5 min' });
    await expect(minus5).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#remove-hint')).toHaveText('Less than 5 min left');
    await minus5.click({ force: true });
    await expect(clock(page)).toHaveText('04:30');
    await expect(page.getByRole('button', { name: 'Remove 3 min' })).toHaveAttribute('aria-disabled', 'false');
  });

  test('pause, resume and reset', async ({ page }) => {
    await openFrozen(page, '/?t=10');
    await confirmSound(page);
    await primary(page).click();
    await page.clock.fastForward(30_000);
    await primary(page).click();
    await expect(state(page)).toHaveAttribute('data-state', 'paused');
    await expect(primary(page)).toHaveText('Resume');
    await page.clock.fastForward(60_000);
    await expect(clock(page)).toHaveText('09:30');
    await primary(page).click();
    await page.clock.fastForward(30_000);
    await expect(clock(page)).toHaveText('09:00');
    await page.getByRole('button', { name: 'Reset the timer' }).click();
    await expect(clock(page)).toHaveText('10:00');
    await expect(state(page)).toHaveAttribute('data-state', 'idle');
  });

  test('edit while running: 12:30 keeps running; Escape keeps the old value', async ({ page }) => {
    await openFrozen(page, '/?t=10');
    await confirmSound(page);
    await primary(page).click();
    await page.locator('#clock').click();
    await expect(page.getByLabel('Set time')).toBeFocused();
    await page.getByLabel('Set time').fill('12:30');
    await page.keyboard.press('Enter');
    await expect(clock(page)).toHaveText('12:30');
    await expect(state(page)).toHaveAttribute('data-state', 'running');
    await page.clock.fastForward(30_000);
    await expect(clock(page)).toHaveText('12:00');

    await page.locator('#clock').click();
    await page.getByLabel('Set time').fill('3');
    await page.keyboard.press('Escape');
    await expect(clock(page)).toHaveText('12:00');
    await expect(page.locator('#clock')).toBeFocused();
  });

  test('a value that cannot be read shows an error and keeps the old time', async ({ page }) => {
    await open(page, '/?t=10');
    await page.getByRole('button', { name: 'Not now' }).click();
    await page.locator('#clock').click();
    await page.getByLabel('Set time').fill('abc');
    await page.keyboard.press('Enter');
    await expect(page.locator('#edit-error')).toHaveText("Couldn't read that. Try 10, 12:30 or 1h30m.");
    await expect(page.getByLabel('Set time')).toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(clock(page)).toHaveText('10:00');
  });

  test('warning: the card turns pollen-tint in the last minute', async ({ page }) => {
    await openFrozen(page, '/?t=3');
    await confirmSound(page);
    await primary(page).click();
    await page.clock.fastForward(120_000);
    await expect(state(page)).toHaveAttribute('data-state', 'warn');
    await expect(page.locator('#status')).toHaveText('Less than 1 minute left');
    await expect(page.locator('#live')).toHaveText('1 minute left');
    await expect(page.locator('#clock-card')).toHaveCSS('background-color', 'rgb(251, 248, 220)'); // after its fade
  });

  test('at zero: overtime counts up in red', async ({ page }) => {
    await openFrozen(page, '/?t=10s');
    await confirmSound(page);
    await primary(page).click();
    await page.clock.fastForward(15_000);
    await expect(state(page)).toHaveAttribute('data-state', 'over');
    await expect(clock(page)).toHaveText('+00:05');
    await expect(page.locator('#status')).toHaveText("Time's up");
    const color = await page.locator('#clock').evaluate((e) => getComputedStyle(e).color);
    expect(color).toBe('rgb(200, 16, 46)');
    // The alarm loops until someone stops it; overtime keeps counting
    await expect(primary(page)).toHaveText('Stop alarm');
    await expect(state(page)).toHaveAttribute('data-alarm', '1');
    await primary(page).click();
    await expect(primary(page)).toHaveText('Pause');
    await expect(state(page)).toHaveAttribute('data-alarm', '');
    await expect(page.locator('#live')).toHaveText('Alarm stopped');
    await page.clock.fastForward(3000);
    await expect(clock(page)).toHaveText('+00:08');
    await page.getByRole('button', { name: 'Add 2 min' }).click();
    await expect(clock(page)).toHaveText('02:00');
    await expect(state(page)).toHaveAttribute('data-state', 'running');
  });

  test('at zero with over=0: done at 00:00', async ({ page }) => {
    await openFrozen(page, '/?t=10s&over=0');
    await confirmSound(page);
    await primary(page).click();
    await page.clock.fastForward(15_000);
    await expect(state(page)).toHaveAttribute('data-state', 'done');
    await expect(clock(page)).toHaveText('00:00');
    await expect(primary(page)).toHaveText('Stop alarm');
    await primary(page).click();
    await expect(primary(page)).toHaveText('Start again');
    await primary(page).click();
    await expect(clock(page)).toHaveText('00:10');
    await expect(state(page)).toHaveAttribute('data-state', 'running');
  });

  test('the alarm: Escape stops it; the next zero rings again; unattended it keeps ringing until stopped', async ({ page }) => {
    await openFrozen(page, '/?t=10s');
    await confirmSound(page);
    await primary(page).click();
    await page.clock.fastForward(12_000);
    await expect(primary(page)).toHaveText('Stop alarm');
    await page.locator('main').focus();
    await page.keyboard.press('Escape');
    await expect(primary(page)).toHaveText('Pause');
    // Put time back: the next zero rings again, and like a phone alarm it doesn't give up on its own
    await page.getByRole('button', { name: 'Add 2 min' }).click();
    await page.clock.fastForward(121_000);
    await expect(primary(page)).toHaveText('Stop alarm');
    for (let i = 0; i < 10; i++) await page.clock.fastForward(60_000); // 10 minutes, topped up once a minute
    await expect(primary(page)).toHaveText('Stop alarm');
    await expect(clock(page)).toHaveText('+10:01');
    await primary(page).click();
    await expect(primary(page)).toHaveText('Pause');
  });

  test('tab title shows the time while running', async ({ page }) => {
    await openFrozen(page, '/?t=10&title=Breakout%20room%201');
    await confirmSound(page);
    await primary(page).click();
    await page.clock.fastForward(26_000);
    await expect(page).toHaveTitle('09:34 · Breakout room 1');
  });

  test('reload mid-run keeps the time and reopens the panel with "Your timer is still running"', async ({ page }) => {
    await open(page, '/?t=10');
    await confirmSound(page);
    await primary(page).click();
    await expect(state(page)).toHaveAttribute('data-state', 'running');
    await page.reload();
    await expect(page.locator('#sound-dialog')).toBeVisible();
    await expect(page.locator('#sd-note')).toHaveText('Your timer is still running.');
    await expect(clock(page)).toHaveText(/^(10:00|09:5\d)$/);
    await expect(state(page)).toHaveAttribute('data-state', 'running');
    // This tab already confirmed: one tap turns sound back on
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await expect(state(page)).toHaveAttribute('data-sound', 'confirmed');
    await expect(page.locator('#sound-dialog')).toBeHidden();
  });

  test('keyboard shortcuts', async ({ page }) => {
    await openFrozen(page, '/?t=10');
    await confirmSound(page);
    await page.locator('main').focus();
    await page.keyboard.press('Space');
    await expect(state(page)).toHaveAttribute('data-state', 'running');
    await page.keyboard.press('3');
    await expect(clock(page)).toHaveText('13:00');
    await page.keyboard.press('Shift+Digit5');
    await expect(clock(page)).toHaveText('08:00');
    await page.keyboard.press('7'); // not a step: ignored
    await expect(clock(page)).toHaveText('08:00');
    await page.keyboard.press('e');
    await expect(page.getByLabel('Set time')).toBeFocused();
    await page.keyboard.press('r'); // typing in the field is not a shortcut
    await expect(state(page)).toHaveAttribute('data-state', 'running');
    await page.keyboard.press('Escape');
    await page.locator('main').focus();
    await page.keyboard.press('Space');
    await expect(state(page)).toHaveAttribute('data-state', 'paused');
    await page.keyboard.press('r');
    await expect(state(page)).toHaveAttribute('data-state', 'idle');
    await expect(clock(page)).toHaveText('10:00');
  });

  test('shortcuts are ignored while the dialog is open', async ({ page }) => {
    await open(page, '/?t=10');
    await page.keyboard.press('3');
    await page.keyboard.press('r');
    await expect(clock(page)).toHaveText('10:00');
  });
});

test.describe('layout', () => {
  for (const [name, path] of [['idle', '/'], ['long', '/?t=5h59m59s'], ['overtime past an hour', '/?t=1s']]) {
    test(`no horizontal scroll: ${name}`, async ({ page }) => {
      await openFrozen(page, path);
      await confirmSound(page);
      if (name !== 'idle') await primary(page).click();
      if (name === 'overtime past an hour') await page.clock.fastForward(3_700_000);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const card = await page.locator('#clock-card').boundingBox();
      const digits = await page.locator('#clock').boundingBox();
      expect(digits.width).toBeLessThanOrEqual(card.width);
    });
  }
});
