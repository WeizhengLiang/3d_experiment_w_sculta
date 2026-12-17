import { expect, type Page } from '@playwright/test';

// Tab through the scene until every clue piece has been examined, so the test
// does not depend on where the recorded collapse leaves each piece on screen.
export async function examineClues(page: Page, clues: { id: string; objectId: string }[]) {
  const pieces = new Set(clues.map(clue => clue.objectId));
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
  expect(found.sort()).toEqual(clues.map(clue => clue.id).sort());
}
