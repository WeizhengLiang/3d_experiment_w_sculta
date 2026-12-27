import { expect, test, type Page, type TestInfo } from '@playwright/test';
import en from '../../../src/ui/strings.en.json' with { type: 'json' };
import zh from '../../../src/ui/strings.zh-Hans.json' with { type: 'json' };
import puzzle from '../../../content/cases/case1.json' with { type: 'json' };
import enContent from '../../../content/strings/en.json' with { type: 'json' };
import zhContent from '../../../content/strings/zh-Hans.json' with { type: 'json' };
import { freshSave } from '../../../src/core/save';
import { examineClues } from '../hub/examine-clues';

type Listening = Window & { spoken?: string[] };

// Each focus change replaces the live region's text. Record every announcement so an
// audit also covers the objects that were passed over between two audits.
function listen() {
  const spoken: string[] = (window as Listening).spoken = [];
  new MutationObserver(records => {
    for (const { target, addedNodes } of records) {
      const region = target instanceof Element ? target : target.parentElement;
      if (!region?.matches('#scene + [aria-live]')) continue;
      if (target.nodeType === Node.TEXT_NODE && target.textContent) spoken.push(target.textContent);
      for (const node of addedNodes) if (node.textContent) spoken.push(node.textContent);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

// Returns, and forgets, the announcements made since the last call.
async function announcements(page: Page) {
  // Observer records arrive in a microtask after the change.
  return page.evaluate(() => Promise.resolve().then(() => (window as Listening).spoken?.splice(0) ?? []));
}

const latinWords = (s: string) => s.match(/[A-Za-z]{3,}/g)?.filter(word =>
  !['Esc', 'Tab', 'Shift', 'Space', 'Enter'].includes(word)) ?? [];

async function inspect(page: Page, chinese: boolean) {
  await page.evaluate(() => document.fonts.ready);
  const spoken = await announcements(page);
  if (chinese) expect(spoken.flatMap(latinWords), 'Announcements: ' + spoken.join(' | ')).toEqual([]);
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
      await page.addInitScript(listen);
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
      // The running browser clock fires an animation frame every 16 ms, whether or not Chromium
      // has drawn the last one, and each redraws the title diorama. On a CI runner, software
      // WebGL then holds back Chromium's own frames past an action's timeout, as in the storm
      // below. Hold the clock while the title is checked. A capture still draws a game step.
      await page.clock.pauseAt(new Date('2026-01-01T00:20:00Z'));
      await expect(page.locator('html')).toHaveAttribute('lang', chinese ? 'zh-Hans' : 'en');
      await expect(page.getByRole('heading', { name: chinese ? '盐暴之后' : 'After the Salt Storm' })).toBeVisible();
      await audit('title');
      expect(fonts.some(url => url.includes('ma-shan-zheng'))).toBe(chinese);
      await action('credits').click();
      await expect(page.getByText(chinese ? zh.chineseFontCredit : en.chineseFontCredit)).toBeVisible();
      await audit();
      await button(chinese ? zh.back : en.back).click();
      // The hub loads and draws on the running clock.
      await page.clock.resume();
      await action('start').click();
      await expect(page.locator('[data-state=open]')).toBeVisible();
      await page.waitForFunction(() => !document.querySelector('.works-routes [role=status]'));
      await audit('hub');
      await page.locator('[data-state=open]').click();
      await expect(action('begin')).toBeFocused();
      // The game clock is paused, but the browser still draws the diorama on every animation
      // frame. On a CI runner, software WebGL then starves every later action. Once the case
      // has loaded, let only explicit game steps redraw it.
      await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
      const content = chinese ? zhContent : enContent;
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(content['pump.title']);
      await expect(page.getByText(content['pump.intro'], { exact: true })).toBeVisible();
      await expect(action('begin')).toHaveText((chinese ? zh : en).begin);
      await audit('intro');
      await action('begin').click();
      expect(await page.evaluate(() => window.__salt!.state())).toBe('storm');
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
        // Everything announced from here on is audited as Chinese.
        await announcements(page);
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
      const spoken = await announcements(page);
      // The sweep names at least every clue piece, and every name is in the game language.
      expect(spoken.length).toBeGreaterThanOrEqual(new Set(puzzle.clues.map(clue => clue.objectId)).size);
      for (const name of spoken) expect(name).toMatch(chinese ? /^[^A-Za-z]*\p{Script=Han}[^A-Za-z]*$/u : /[a-z]/i);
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
        await expect(page.getByRole('heading', { name: zhContent['pump.title'] })).toBeVisible();
        await expect(page.getByText(/留心水轮上方的接头/)).toBeVisible();
        await expect(page.getByText(zh.sceneLoading, { exact: true })).toBeVisible();
        await expect(page.locator('[data-action=begin]')).toHaveCount(0);
        await expect(page.getByRole('progressbar', { name: zh.progress })).toBeVisible();
        await check(true);
        await page.locator('[data-action=settings]').click();
        await page.getByRole('combobox', { name: zh.language, exact: true }).selectOption('en');
        await page.getByRole('button', { name: en.back }).click();
        await expect(page.getByRole('heading', { name: enContent['pump.title'] })).toBeVisible();
        await expect(page.getByText(/Watch the joint above the wheel/)).toBeVisible();
        await expect(page.getByText(en.sceneLoading, { exact: true })).toBeVisible();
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

test('a language chosen while its text downloads still applies after Settings closes', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { value: ['en-US'] }));
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/zh-Hans-[^/]+\.js$/, async route => { await waiting; await route.continue(); });
  try {
    await page.goto('/?tier=webgl2');
    await page.locator('[data-action=settings]').click();
    await page.getByRole('combobox', { name: en.language, exact: true }).selectOption('zh-Hans');
    await page.getByRole('button', { name: en.back, exact: true }).click();
    await expect(page.getByRole('heading', { name: en.title })).toBeVisible();
    release();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
    await expect(page.getByRole('heading', { name: zh.title })).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('salt.settings')!).language)).toBe('zh-Hans');
  } finally {
    release();
  }
});

// A new case waits for Begin behind Settings. A continued one is past its intro, so the storm waits in pause.
for (const continued of [false, true]) {
  test(`Settings opened while ${continued ? 'a continued' : 'a new'} case loads holds the storm until it closes`, async ({ page }) => {
    await page.addInitScript(save => {
      Object.defineProperty(navigator, 'languages', { value: ['en-US'] });
      if (save) localStorage.setItem('salt.save', JSON.stringify(save));
    }, continued ? { ...freshSave(), currentState: 'investigate' } : null);
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/assets/pump-house-*.json', async route => { await waiting; await route.continue(); });
    const state = () => page.evaluate(() => window.__salt!.state());
    const held = continued ? 'pause' : 'caseIntro';
    try {
      await page.goto('/?tier=webgl2');
      if (continued) await page.getByRole('button', { name: en.continue, exact: true }).click();
      else {
        await page.locator('[data-action=start]').click();
        await page.locator('[data-state=open]').click();
      }
      await page.locator('[data-action=settings]').click();
      await page.getByRole('combobox', { name: en.language, exact: true }).selectOption('zh-Hans');
      await expect(page.getByRole('heading', { name: zh.settings })).toBeVisible();
      if (continued) await page.evaluate(() => {
        const loading = document.querySelector<HTMLElement>('.salt-loading')!;
        new MutationObserver((_, observer) => {
          if (!loading.hidden) return;
          observer.disconnect();
          // True once the held storm has drawn a frame.
          loading.dataset.drawn = String(window.__salt!.ready());
        }).observe(loading, { attributes: true, attributeFilter: ['hidden'] });
      });
      release();
      if (continued) await page.waitForFunction(() => window.__salt!.state() === 'pause');
      await expect(page.locator('.salt-loading')).toBeHidden();
      if (continued) await expect(page.locator('.salt-loading')).toHaveAttribute('data-drawn', 'true');
      // Longer than the whole storm. Nothing moves while Settings covers it.
      await page.evaluate(() => window.__salt!.step(1800));
      expect(await state()).toBe(held);
      await expect(page.getByRole('heading', { name: zh.settings })).toBeVisible();
      const whileHeld = await page.evaluate(held => {
        const events = window.__salt!.events.map(e => e.type === 'state:change' ? e.type + ':' + e.payload.to : e.type);
        return events.slice(events.lastIndexOf('state:change:' + held) + 1);
      }, held);
      expect(whileHeld).not.toContain('storm:phase');
      expect(whileHeld).not.toContain('break');
      await page.getByRole('button', { name: zh.back, exact: true }).click();
      if (!continued) {
        // Begin arrived behind Settings, so it takes focus now.
        await expect(page.getByRole('button', { name: zh.begin, exact: true })).toBeFocused();
        expect(await state()).toBe('caseIntro');
        await page.keyboard.press('Enter');
      }
      expect(await state()).toBe('storm');
      await expect(page.locator('[data-action=pause]')).toBeVisible();
      await page.evaluate(() => window.__salt!.step(1800));
      await page.waitForFunction(() => window.__salt!.state() === 'investigate');
      expect(await page.evaluate(() => window.__salt!.events.some(e => e.type === 'storm:phase'))).toBe(true);
    } finally {
      release();
    }
  });
}

test('menus that fail to download leave the language and a retry within reach', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { value: ['en-US'] }));
  // The preload helper and the import itself both request the chunk.
  let online = false;
  await page.route(/\/overlay-[^/]+\.js$/, route => online ? route.continue() : route.abort());
  const check = async (chinese: boolean) => {
    for (const [width, height] of [[1920, 1080], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      await inspect(page, chinese);
    }
  };
  await page.goto('/?tier=webgl2');
  const language = page.getByRole('combobox', { name: en.language, exact: true });
  await expect(language).toBeVisible();
  await expect(page.locator('[data-action=start]')).toHaveCount(0);
  await check(false);
  await language.selectOption('zh-Hans');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
  await expect(page.getByRole('alert').filter({ hasText: zh.systemName })).toBeVisible();
  await check(true);
  online = true;
  await page.getByRole('button', { name: zh.retry, exact: true }).click();
  await expect(page.getByRole('heading', { name: zh.title })).toBeVisible();
  await expect(page.locator('[data-action=start]')).toBeVisible();
});
