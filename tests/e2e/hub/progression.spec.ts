import { expect, test, type Page, type TestInfo } from '@playwright/test';
import puzzle from '../../../content/cases/case1.json' with { type: 'json' };
import strings from '../../../content/strings/en.json' with { type: 'json' };

async function captureHub(page: Page, info: TestInfo, name: string) {
  await expect(page.getByText(strings['hub.loading'], { exact: true })).toBeHidden({ timeout: 90_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.evaluate(() => window.__salt!.step(0));
  const path = info.outputPath(name + '.png');
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function openTitle(page: Page) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?tier=webgl2');
  await page.waitForFunction(() => window.__salt?.ready() && window.__salt.state() === 'title');
  await page.evaluate(() => window.__salt!.pauseClock());
}

test('Start opens the salt works, where solving case 1 unlocks case 2', async ({ page }, info) => {
  await openTitle(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await solveCaseFromHub(page, info);
});

test('a case that fails after leaving the hub offers a retry and a way back', async ({ page }) => {
  const manifest = (url: URL) => url.pathname.endsWith('/content/dioramas/pump-house.json') && !url.searchParams.has('import');
  await page.route(manifest, route => route.fulfill({ status: 503 }));
  await openTitle(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: /^The pump house/ }).click();
  await expect(page.getByRole('alert')).toHaveText('The case could not be opened.', { timeout: 90_000 });
  await expect(page.locator('#state')).toHaveText('caseIntro');
  await page.getByRole('button', { name: 'Return to salt works' }).click();
  await expect(page.getByRole('heading', { name: 'The salt works' })).toBeVisible();
  await expect(page.locator('#state')).toHaveText('hub');

  // Fail once more, then let the manifest load: Try again opens the case.
  await page.getByRole('button', { name: /^The pump house/ }).click();
  await expect(page.getByRole('alert')).toHaveText('The case could not be opened.', { timeout: 90_000 });
  await page.unroute(manifest);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#state')).toHaveText('storm', { timeout: 90_000 });
});

async function solveCaseFromHub(page: Page, info: TestInfo) {
  const button = (name: string | RegExp) => page.getByRole('button', { name });
  const pump = button(/The pump house.*Open/i);
  const caravan = button(/The caravan stop.*Locked/i);
  const beacon = button(/The beacon tower.*Locked/i);
  await expect(pump).toBeVisible();
  await expect(page.locator('#state')).toHaveText('hub');
  await expect(pump).toBeEnabled();
  await page.keyboard.press('Tab');
  await expect(pump).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(caravan).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#state')).toHaveText('hub');
  await page.keyboard.press('Tab');
  await expect(beacon).toBeFocused();
  await expect(beacon).toBeDisabled();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(pump).toBeFocused();
  await captureHub(page, info, 'hub-before');
  expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'case:start'))).toHaveLength(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('#state')).toHaveText('storm', { timeout: 90_000 });

  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
  await page.evaluate(() => window.__salt!.step(1800));
  await expect(page.locator('#state')).toHaveText('investigate');
  await examineClues(page);
  const text: Record<string, string> = strings;
  for (const actor of puzzle.characters) {
    await button('Talk to ' + text[actor.nameId]).click();
    while (await button('Next statement').isVisible()) await button('Next statement').click();
    await button('Back').click();
  }
  await button('Deduction board').click();
  for (const { statementId, clueId } of puzzle.answer.links) {
    await page.locator(`button[data-evidence="${statementId}"]`).click();
    await page.locator(`button[data-evidence="${clueId}"]`).click();
  }
  await page.getByRole('radio', { name: strings['pump.cause.bolt'] }).check();
  await button('Submit deduction').click();
  await expect(page.locator('#state')).toHaveText('caseResult');
  await page.clock.resume();
  // Keep the 3D scene loading while we check the route labels from the saved result.
  const asset = '**/assets/models/family-house.glb';
  const requested = page.waitForRequest(asset);
  let release!: () => void;
  const canLoad = new Promise<void>(resolve => { release = resolve; });
  await page.route(asset, async route => {
    await canLoad;
    await route.continue();
  });
  await button('Return to salt works').click();
  try {
    await requested;
    await expect(button(/The pump house.*Solved/i)).toBeEnabled();
    await expect(button(/The caravan stop.*Open/i)).toBeEnabled();
    await expect(beacon).toBeDisabled();
    await expect(page.getByText(strings['hub.pump.change'])).toBeVisible();
  } finally {
    release();
  }
  await captureHub(page, info, 'hub-after');

  // Case 2 has no content yet: opening it reports the failure and keeps the player on the hub.
  await button(/The caravan stop.*Open/i).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('#state')).toHaveText('hub');
  await expect(button(/The pump house.*Solved/i)).toBeVisible();
}

// Tab through the scene until every clue piece has been examined, so the test
// does not depend on where the recorded collapse leaves each piece on screen.
async function examineClues(page: Page) {
  const pieces = new Set(puzzle.clues.map(clue => clue.objectId));
  const canvas = page.locator('#scene');
  for (const key of ['Tab', 'Shift+Tab']) {
    await page.getByRole('button', { name: 'Explore scene', exact: true }).click();
    await expect(canvas).toBeFocused();
    const sweep = new Set<string>();
    while (pieces.size && await canvas.evaluate(el => el === document.activeElement)) {
      const id = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'pick:hover').at(-1)?.payload.objectId);
      if (!id || sweep.has(id)) break;
      sweep.add(id);
      if (pieces.delete(id)) await page.keyboard.press('Enter');
      if (pieces.size) await page.keyboard.press(key);
    }
    if (!pieces.size) break;
  }
  const found = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'clue:found').map(e => e.payload.clueId));
  expect(found.sort()).toEqual(puzzle.clues.map(clue => clue.id).sort());
}
