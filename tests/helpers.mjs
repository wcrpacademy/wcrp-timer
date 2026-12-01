// Shared Playwright helpers.
import { expect } from '@playwright/test';

export const T0 = new Date('2026-12-01T09:00:00Z');

/** Fake clock, frozen: time only moves with page.clock.runFor(). */
export async function openFrozen(page, path = '/') {
  await page.clock.install({ time: T0 });
  await page.goto(path);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await page.clock.pauseAt(new Date(T0.getTime() + 60_000));
}

export async function open(page, path = '/') {
  await page.goto(path);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
}

export async function confirmSound(page) {
  await expect(page.locator('#sound-dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Play test sound' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-sound', 'unlocked');
  await page.getByRole('button', { name: 'Yes, I heard it' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-sound', 'confirmed');
  await expect(page.locator('#sound-dialog')).toBeHidden();
}

export const clock = (page) => page.locator('#clock-text');
export const state = (page) => page.locator('body');
export const primary = (page) => page.locator('#primary-btn');

/** Fake clock that keeps flowing (axe needs real setTimeout); jump ahead with page.clock.fastForward(). */
export async function openFlowing(page, path = '/') {
  await page.clock.install({ time: T0 });
  await page.goto(path);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
}
