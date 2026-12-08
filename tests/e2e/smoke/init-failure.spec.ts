import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

test('a system init error stays visible when the game reaches title', async ({ page }) => {
  // A cold dev server compiles every stream on first load; on CI that takes longer than 5 s.
  test.setTimeout(90_000);
  // Vite serves individual stream modules in dev, so only this page gets a failing system.
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
  try {
    await server.listen();
    await server.warmupRequest('/src/main.ts');
    await page.route('**/src/vfx/system.ts', route => route.fulfill({
      contentType: 'text/javascript',
      body: `export default {
        id: 'vfx', order: 50,
        init() { throw new Error('failed to prepare particles'); }
      };`,
    }));
    await page.goto(new URL('/?tier=webgl2', server.resolvedUrls!.local[0]).href);
    await expect(page.getByRole('heading', { name: 'After the Salt Storm' })).toBeVisible({ timeout: 45_000 });
    const alert = page.getByRole('alert').filter({ hasText: 'vfx' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('failed to prepare particles');
  } finally {
    await server.close();
  }
});
