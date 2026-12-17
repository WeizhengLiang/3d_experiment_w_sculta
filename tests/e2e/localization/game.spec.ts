import { expect, test, type Page, type TestInfo } from '@playwright/test';
import en from '../../../src/ui/strings.en.json' with { type: 'json' };
import zh from '../../../src/ui/strings.zh-Hans.json' with { type: 'json' };
import puzzle from '../../../content/cases/case1.json' with { type: 'json' };
import { examineClues } from '../hub/examine-clues';

async function inspect(page: Page, chinese: boolean) {
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(chinese => {
    const failures = [];
    const words = (s: string) => s.match(/[A-Za-z]{3,}/g)?.filter(word =>
      !['Esc', 'Tab', 'Shift', 'Space', 'Enter'].includes(word)) ?? [];
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      if (chinese) failures.push(...words(el.getAttribute('aria-label') ?? ''));
      if (!el.checkVisibility() || el.matches('script, style, option')) continue;
      if (chinese && el instanceof HTMLSelectElement) {
        for (const option of el.selectedOptions) failures.push(...words(option.text));
      }
      const text = [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join('').trim();
      if (chinese) failures.push(...words(text));
      if (el.matches('.salt-token') && chinese && el.getClientRects().length !== 1) failures.push('Split token: ' + text);
      if (!text || !el.clientWidth || el.matches('.sr-only, #scene + [aria-live]')) continue;
      if (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) failures.push('Overflow: ' + text);
    }
    if (chinese) failures.push(...words(document.querySelector('#scene + [aria-live]')?.textContent ?? ''));
    return failures;
  }, chinese);
  expect(issues).toEqual([]);
}

async function capture(page: Page, info: TestInfo, name: string) {
  await page.locator('.salt-paper').evaluateAll(panels => panels.forEach(panel => panel.scrollTop = 0));
  // A viewport change clears the canvas, and a paused browser clock draws no new frame.
  await page.evaluate(() => window.__salt!.step(0));
  await page.screenshot({ path: info.outputPath(name + '.png') });
}

for (const mode of ['Chinese from title', 'switch in investigation', 'English throughout']) {
  const startChinese = mode === 'Chinese from title';
  for (const size of [1, 2]) {
    test(`case 1, ${mode}, text size ${size}`, async ({ page }, info) => {
      await page.addInitScript(({ startChinese, size }) => {
        Object.defineProperty(navigator, 'languages', { value: [startChinese ? 'zh-SG' : 'en-US'] });
        // A legacy settings file also exercises the first-language migration.
        localStorage.setItem('salt.settings', JSON.stringify({ textSize: size, reducedMotion: true,
          flashLimit: true, cameraShake: true, volumes: { master: 1, music: 1, voice: 1, effects: 1 },
          qualityTierOverride: null, keyBindings: {} }));
      }, { startChinese, size });
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      const action = (id: string) => page.locator('[data-action="' + id + '"]');
      let chinese = startChinese;
      const audit = async (name?: string) => {
        for (const [width, height] of [[1920, 1080], [1280, 720]]) {
          await page.setViewportSize({ width, height });
          await inspect(page, chinese);
        }
        if (name && startChinese && size === 1) await capture(page, info, name);
      };
      const fonts: string[] = [];
      page.on('request', req => { if (req.resourceType() === 'font') fonts.push(req.url()); });
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.goto('/?tier=webgl2');
      await page.waitForFunction(() => window.__salt?.ready());
      await page.evaluate(() => window.__salt!.pauseClock());
      await expect(page.locator('html')).toHaveAttribute('lang', chinese ? 'zh-Hans' : 'en');
      await expect(page.getByRole('heading', { name: chinese ? '盐暴之后' : 'After the Salt Storm' })).toBeVisible();
      await audit('title');
      expect(fonts.some(url => url.includes('ma-shan-zheng'))).toBe(chinese);
      await action('credits').click();
      await expect(page.getByText(chinese ? zh.chineseFontCredit : en.chineseFontCredit)).toBeVisible();
      await audit();
      await button(chinese ? zh.back : en.back).click();
      await action('start').click();
      await expect(page.locator('[data-state=open]')).toBeVisible();
      await page.waitForFunction(() => !document.querySelector('.works-routes [role=status]'));
      await audit('hub');
      await page.locator('[data-state=open]').click();
      await page.waitForFunction(() => window.__salt?.state() === 'storm');
      // The game clock is paused, but the browser still draws the diorama on every animation
      // frame. On a CI runner, software WebGL then starves every later action. Once the case
      // has loaded, let only explicit game steps redraw it.
      await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
      await page.evaluate(() => window.__salt!.step(1800));
      await expect(action('notebook')).toBeVisible();
      await audit();
      await action('pause').click();
      await audit();
      await action('settings').click();
      const language = page.getByRole('combobox', { name: chinese ? '语言' : 'Language' });
      await expect(language.locator('option')).toHaveText(['English', '简体中文']);
      await audit();
      if (mode === 'switch in investigation') {
        await language.selectOption('zh-Hans');
        chinese = true;
        await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
        await expect(page.getByRole('heading', { name: '设置' })).toBeVisible();
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('salt.settings')!).language)).toBe('zh-Hans');
      }
      const ui = chinese ? zh : en;
      await button(ui.back).click();
      await action('resume').click();
      await action('explore').click();
      await expect(page.locator('#scene + [aria-live]')).toHaveText(chinese ? /\p{Script=Han}/u : /[a-z]/i);
      await inspect(page, chinese);
      await examineClues(page, puzzle.clues);
      for (const actor of puzzle.characters) {
        await action('talk-' + actor.id).click();
        await expect(page.locator('.salt-line')).toHaveText(chinese ? /\p{Script=Han}/u : /[a-z]/i);
        await audit();
        while (await button(ui.nextLine).isVisible()) await button(ui.nextLine).click();
        await button(ui.back).click();
      }
      await action('notebook').click();
      await expect(page.getByRole('heading', { name: ui.notebook })).toBeVisible();
      await audit('notebook');
      await button(ui.back).click();
      await action('board').click();
      await expect(page.getByRole('heading', { name: ui.board })).toBeVisible();
      for (const { statementId, clueId } of puzzle.answer.links) {
        await page.locator('[data-evidence="' + statementId + '"]').click();
        await page.locator('[data-evidence="' + clueId + '"]').click();
      }
      await page.locator('input[value="' + puzzle.answer.causeId + '"]').check();
      await audit('board');
      await button(ui.submit).click();
      await expect(page.getByRole('heading', { name: ui.result })).toBeVisible();
      await audit('result');
      if (mode === 'switch in investigation' && size === 1) {
        await action('settings').click();
        await page.getByRole('combobox', { name: zh.language }).selectOption('en');
        await button(en.back).click();
        await expect(page.locator('.salt-line')).toContainText('The keeper bolt had rusted');
      }
    });
  }
}

// Hold real transfers so short-lived loading, intro and failure screens can be
// inspected just like a stable panel, including while the language changes.
test.describe('loading and recovery', () => {
  for (const size of [1, 2]) {
    test('notices and progress follow Settings, text size ' + size, async ({ page }) => {
      await page.addInitScript(size => {
        localStorage.setItem('salt.lastCrash', '1');
        localStorage.setItem('salt.save', '{broken');
        localStorage.setItem('salt.settings', JSON.stringify({ volumes: { master: 1, music: 1, effects: 1, voice: 1 },
          textSize: size, cameraShake: false, reducedMotion: true, flashLimit: true, qualityTierOverride: null, keyBindings: {} }));
      }, size);
      let drawTitle!: () => void;
      const pendingTitle = new Promise<void>(done => { drawTitle = done; });
      await page.route('**/models/pump-house.glb', async route => { await pendingTitle; await route.continue(); });
      let failCase!: () => void;
      const pendingCase = new Promise<void>(done => { failCase = done; });
      await page.route('**/assets/pump-house-*.json', async route => { await pendingCase; await route.fulfill({ status: 503 }); });
      // End at the configured viewport. The diorama keeps drawing here, and software WebGL
      // at 1920 × 1080 can delay the next action past its timeout.
      const check = async (chinese: boolean) => {
        for (const [width, height] of [[1920, 1080], [1280, 720]]) {
          await page.setViewportSize({ width, height });
          await inspect(page, chinese);
        }
      };
      try {
        await page.goto('/?tier=webgl2');
        await page.locator('[data-action=settings]').click();
        for (const [chinese, ui] of [[false, en], [true, zh]] as const) {
          if (chinese) await page.getByRole('combobox', { name: en.language, exact: true }).selectOption('zh-Hans');
          await expect(page.getByRole('alert').filter({ hasText: ui.crashStart })).toBeVisible();
          await expect(page.getByRole('alert').filter({ hasText: ui.saveReset })).toBeVisible();
          await expect(page.getByRole('progressbar', { name: ui.progress })).toBeVisible();
          await expect(page.locator('.salt-loading span')).toHaveText(chinese ? /^[\d,]+,[\d,]+ 字节$/ : /^[\d,]+,[\d,]+ bytes$/);
          await check(chinese);
        }
        drawTitle();
        await page.getByRole('button', { name: zh.back }).click();
        await expect(page.getByRole('img', { name: zh.titleCanvas })).toBeVisible();
        await page.locator('[data-action=start]').click();
        await page.locator('[data-state=open]').click();
        await expect(page.getByText(/留心水轮上方的接头/)).toBeVisible();
        await expect(page.getByRole('progressbar', { name: zh.progress })).toBeVisible();
        await check(true);
        await page.locator('[data-action=settings]').click();
        await page.getByRole('combobox', { name: zh.language, exact: true }).selectOption('en');
        await page.getByRole('button', { name: en.back }).click();
        await expect(page.getByText(/Watch the joint above the wheel/)).toBeVisible();
        await check(false);
        failCase();
        await expect(page.getByRole('alert').filter({ hasText: en.loadError })).toBeVisible();
        await check(false);
        await page.locator('[data-action=settings]').click();
        await page.getByRole('combobox', { name: en.language, exact: true }).selectOption('zh-Hans');
        await page.getByRole('button', { name: zh.back }).click();
        await expect(page.getByRole('alert').filter({ hasText: zh.loadError })).toBeVisible();
        await check(true);
      } finally {
        drawTitle();
        failCase();
      }
    });
  }
});

test('a fresh Chinese browser sees localized progress before the UI bundle, then keeps an English override', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { value: ['zh-CN', 'en'] }));
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/overlay-[^/]+\.js$/, async route => { await waiting; await route.continue(); });
  try {
    await page.goto('/?tier=webgl2');
    await expect(page.getByRole('progressbar', { name: zh.progress })).toBeVisible();
    await expect(page.getByText(zh.prepareTitle)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
    await expect(page.locator('[data-action=start]')).toHaveCount(0);
    release();
    await expect(page.getByRole('heading', { name: zh.title })).toHaveCSS('font-family', /Ma Shan Zheng/);
    await page.locator('[data-action=settings]').click();
    await page.getByRole('combobox', { name: zh.language }).selectOption('en');
    await expect(page.getByRole('heading', { name: en.settings })).toBeVisible();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page).toHaveTitle(en.title);
    await expect(page.getByRole('heading', { name: en.title })).toHaveCSS('font-family', /Kalam/);
  } finally {
    release();
  }
});
