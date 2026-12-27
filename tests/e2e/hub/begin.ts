import { expect, type Page } from '@playwright/test';

/** Presses Begin on a case's intro. It appears once the diorama and the collapse track are ready. */
export async function beginStorm(page: Page) {
  const begin = page.locator('[data-action=begin]');
  // A cold start fetches the diorama, decodes its meshes and prepares Rapier and the track.
  const outcome = begin.or(page.getByRole('alert')).first();
  await outcome.waitFor({ state: 'visible', timeout: 90_000 });
  expect(await outcome.getAttribute('data-action'), 'Case load: ' + await outcome.innerText()).toBe('begin');
  await begin.click();
}
