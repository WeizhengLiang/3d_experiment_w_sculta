import { expect, type Locator, type Page } from '@playwright/test';

// A cold start fetches the diorama, decodes its meshes and prepares Rapier and the track.
const limit = { timeout: 90_000 };

/** The state label in the storm, once the loading screen has left it to the player. */
export const stormState = (page: Page, label = 'storm') =>
  page.locator('body:has(.salt-loading[hidden]) #state').filter({ hasText: new RegExp(`^${label}$`) });

/** Waits for the storm of a case that is opening. A failed load ends the wait at once. */
export async function expectStorm(page: Page, storm = stormState(page)) {
  const failure = page.getByRole('alert');
  await storm.or(failure).first().waitFor({ state: 'visible', ...limit });
  expect(await storm.count(), 'Case load: ' + (await failure.allInnerTexts()).join(' ')).toBe(1);
}

/**
 * Presses Begin when the case is ready, and waits for the storm. Both waits start together, so
 * one time limit covers the load, the press and the storm. The state label is absent from release
 * builds and translated in Chinese, so tests of those pass their own sign of the storm.
 */
export async function beginStorm(page: Page, { storm = stormState(page), press = begin => begin.click(limit) }: {
  storm?: Locator; press?: (begin: Locator, options: typeof limit) => Promise<void>;
} = {}) {
  await Promise.all([
    expectStorm(page, storm),
    press(page.locator('[data-action=begin]'), limit),
  ]);
}
