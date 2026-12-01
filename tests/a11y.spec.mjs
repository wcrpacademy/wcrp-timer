// Accessibility: axe (WCAG 2.2 AA rules) in every state. Fails on serious or critical issues.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openFlowing, confirmSound, primary } from './helpers.mjs';

test.describe.configure({ timeout: 90_000 }); // several axe scans per test; slow under parallel load

async function check(page, name) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const summary = bad.map((v) => `${name}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  expect(summary).toEqual([]);
}

test('sound check dialog: every view', async ({ page }) => {
  await openFlowing(page, '/?t=abc');
  await check(page, 'check');
  await page.getByRole('button', { name: 'Play test sound' }).click();
  await check(page, 'ask');
  await page.getByRole('button', { name: "No, I didn't" }).click();
  await check(page, 'trouble');
});

test('timer: idle, notice, edit, running, warn, over, paused', async ({ page }) => {
  await openFlowing(page, '/?t=2m10s&steps=x');
  await confirmSound(page);
  await check(page, 'idle with notice');
  await page.locator('#clock').click();
  await check(page, 'edit');
  await page.keyboard.press('Escape');
  await primary(page).click();
  await check(page, 'running');
  await page.clock.fastForward(75_000);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'warn');
  await check(page, 'warn (remove disabled)');
  await page.clock.fastForward(60_000);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over');
  await check(page, 'over');
  await primary(page).click();
  await check(page, 'paused');
});
