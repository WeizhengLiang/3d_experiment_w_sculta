import { expect, test } from '@playwright/test';

test('draws 50,000 wind particles at WebGL 2 storm peak', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto('/?tier=webgl2');
  await page.waitForFunction(() => window.__salt?.ready());
  const peak = await page.evaluate(async () => {
    const hook = window.__salt!;
    const gl = document.querySelector('canvas')?.getContext('webgl2');
    if (!gl) throw new Error('WebGL 2 context missing');
    let points = 0;
    let streaks = 0;
    const drawArrays = gl.drawArrays.bind(gl);
    gl.drawArrays = (...args) => {
      if (args[0] === gl.POINTS) points = args[2];
      drawArrays(...args);
    };
    const draw = gl.drawElementsInstanced.bind(gl);
    gl.drawElementsInstanced = (...args) => {
      streaks = args[4];
      draw(...args);
    };
    try {
      hook.goto('hub');
      hook.goto('caseIntro');
      const startTime = hook.gameTime();
      hook.goto('storm');
      hook.step(810);
      const times: number[] = [];
      for (let i = 0; i < 39; i++) {
        times.push(await new Promise<number>(resolve => requestAnimationFrame(resolve)));
      }
      hook.pauseClock();
      hook.step(Math.max(0, Math.round((startTime + 18 - hook.gameTime()) * 60)));
      const intervals = times.slice(9).map((ms, i) => ms - times[i + 8]).sort((a, b) => a - b);
      const phase = hook.events.filter(e => e.type === 'storm:phase').at(-1)?.payload;
      return {
        tier: hook.tier, phase, particles: points + streaks, samples: intervals.length,
        medianMs: intervals[Math.floor(intervals.length / 2)], p95Ms: intervals[Math.ceil(intervals.length * 0.95) - 1],
        renderer: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      };
    } finally {
      gl.drawElementsInstanced = draw;
      gl.drawArrays = drawArrays;
    }
  });
  expect(peak.tier).toBe('webgl2');
  expect(peak.phase).toMatchObject({ phase: 'peak', intensity: 1 });
  expect(peak.particles).toBe(50_000);
  expect(errors).toEqual([]);
  const path = info.outputPath('storm-peak-webgl2.png');
  await page.screenshot({ path });
  await info.attach('Storm peak', { path, contentType: 'image/png' });
  await info.attach('Peak frame intervals', { body: JSON.stringify(peak, null, 2), contentType: 'application/json' });
  console.info('Storm peak', peak);
});
