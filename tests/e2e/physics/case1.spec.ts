import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { collapseTrackSchema } from '../../../src/physics/track';
import manifest from '../../unit/physics/fixtures/pump-house.json' with { type: 'json' };

test('draws the authored case 1 shards at their recorded storm poses on webgl2', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route(url => url.pathname.endsWith('/content/dioramas/pump-house.json') && !url.searchParams.has('import'), route => route.fulfill({ json: manifest }));
  await page.goto('/tests/e2e/physics/fixture.html');
  await page.waitForFunction(() => window.__salt?.ready());
  const track = collapseTrackSchema.parse(JSON.parse(readFileSync('public/assets/tracks/case1.json', 'utf8')));
  const ids = track.breaks.flatMap(group => [group.objectId, ...group.pieces.map(piece => piece.id)]);
  const tier = await page.evaluate(ids => {
    window.observeCollapseObjects(ids);
    return document.querySelector('canvas')?.getContext('webgl2') && window.__salt?.tier;
  }, ids);
  expect(tier).toBe('webgl2');

  for (const seconds of [13, 15, 30]) {
    const frame = seconds * track.fps;
    await page.evaluate(frame => {
      const hook = window.__salt!;
      hook.step(frame - Math.round(hook.gameTime() * 60));
    }, frame);
    // Case flow settles its playback promise and enters investigation after the final fixed tick.
    if (seconds === 30) await page.waitForFunction(() => window.__salt?.state() === 'investigate');
    const drawn = await page.evaluate(() => {
      window.__salt!.step(0);
      return window.drawnCollapseObjects();
    });
    const expected = track.breaks.filter(group => group.breakFrame <= frame).flatMap(group =>
      group.pieces.map(piece => ({
        id: piece.id, pose: piece.frames[Math.min(frame, track.frameCount - 1) - group.breakFrame],
      })));
    const intactIds = track.breaks.filter(group => group.breakFrame > frame).map(group => group.objectId);
    expect(drawn.map(piece => piece.id)).toEqual([...intactIds, ...expected.map(piece => piece.id)].sort());
    const poses = new Map(drawn.map(piece => [piece.id, piece.pose]));
    for (const { id, pose: target } of expected) {
      const pose = poses.get(id)!;
      for (let axis = 0; axis < 3; axis++) expect(pose[axis], id).toBeCloseTo(target[axis], 5);
      // q and -q are the same world orientation.
      const dot = pose.slice(3).reduce((sum, value, i) => sum + value * target[i + 3], 0);
      expect(Math.abs(dot), id).toBeCloseTo(1, 4);
    }
    const path = info.outputPath(`case1-${seconds}s.png`);
    await page.locator('canvas').screenshot({ path });
    await info.attach(`Case 1 at ${seconds} s`, { path, contentType: 'image/png' });
  }
  expect(errors).toEqual([]);
});
