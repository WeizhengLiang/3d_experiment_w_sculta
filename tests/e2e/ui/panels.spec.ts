import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { defaultSettings, type Settings } from '../../../src/core/settings';
import { freshSave, type SaveData } from '../../../src/core/save';
import strings from '../../../content/strings/en.json' with { type: 'json' };
import diorama from '../../unit/scene/fixtures/three-boxes.json' with { type: 'json' };

type FixtureOptions = {
  size?: number; save?: SaveData; reducedMotion?: boolean; holdStorm?: boolean; keyBindings?: Settings['keyBindings'];
  /** A loaded case draws no frame until the test calls `drawPicture`. */
  holdPicture?: boolean;
  /** Case 1 stays on its loading intro until this resolves. */
  sceneArrives?: Promise<void>;
};
async function open(page: Page, {
  size = 1, save, reducedMotion = true, holdStorm = false, holdPicture = false, keyBindings = {}, sceneArrives,
}: FixtureOptions = {}) {
  await page.addInitScript(({ settings, save }) => {
    if (sessionStorage.getItem('ui-fixture')) return;
    sessionStorage.setItem('ui-fixture', '1');
    localStorage.setItem('salt.settings', JSON.stringify(settings));
    if (save) localStorage.setItem('salt.save', JSON.stringify(save));
  }, {
    // These panels assert English copy. Node's default follows the host locale.
    settings: { ...defaultSettings(), language: 'en', keyBindings, textSize: size, reducedMotion }, save,
  });
  await page.route(url => url.pathname.endsWith('/content/dioramas/pump-house.json') && !url.searchParams.has('import'), async route => {
    await sceneArrives;
    await route.fulfill({
      json: { ...diorama, id: 'pump-house', models: [{ ...diorama.models[1], id: 'keeper' }, diorama.models[0]] },
    });
  });
  for (const [path, replacement] of [
    ['case/system', 'caseSystem as default'], ['audio/system', 'audioSystem as default'],
    ['ui/catalog', 'caseText'],
  ]) {
    const file = path === 'ui/catalog' ? 'data' : 'services';
    await page.route('**/src/' + path + '.ts*', route => route.fulfill({
      contentType: 'text/javascript', body: 'export { ' + replacement + ' } from "/tests/e2e/ui/' + file + '.ts";',
    }));
  }
  await page.goto('/?tier=webgl2' + (holdStorm ? '&holdStorm' : '') + (holdPicture ? '&holdPicture' : ''));
  await page.waitForFunction(() => window.__salt?.ready());
  await expect(page.getByRole('heading', { name: 'After the Salt Storm' })).toBeVisible();
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let n = 0; n < 70; n++) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Tab never reached ' + await target.textContent());
}

async function activate(page: Page, name: string) {
  await tabTo(page, button(page, name));
  await page.keyboard.press('Enter');
}

const line = 'I locked the pump house before the wind came.';
const pumpHouse = (page: Page) => page.getByRole('button', { name: /^The pump house/ });

// Start opens the salt works; the pump-house marker opens case 1 at its intro.
async function openPumpHouse(page: Page, keyboard: boolean) {
  if (keyboard) {
    if (await button(page, 'Start').isVisible()) await activate(page, 'Start');
    await tabTo(page, pumpHouse(page));
    await page.keyboard.press('Enter');
  } else {
    await button(page, 'Start').click();
    await pumpHouse(page).click();
  }
}

async function startPumpHouse(page: Page, keyboard: boolean) {
  await openPumpHouse(page, keyboard);
  await expect(button(page, 'Begin')).toBeFocused();
  if (keyboard) await page.keyboard.press('Enter');
  else await button(page, 'Begin').click();
}

function signal() {
  let arrive!: () => void;
  const arrives = new Promise<void>(resolve => { arrive = resolve; });
  return { arrive, arrives };
}

/** A gamepad whose confirm button the test holds and releases. */
type Pad = Window & { confirmButton: { pressed: boolean } };
async function connectGamepad(page: Page) {
  await page.evaluate(() => {
    const confirmButton = (window as unknown as Pad).confirmButton = { pressed: false };
    // Browsers leave empty slots in the list.
    Object.defineProperty(navigator, 'getGamepads', { value: () => [null, { buttons: [confirmButton] }] });
  });
}
const holdConfirm = (page: Page, pressed: boolean) => page.evaluate(async pressed => {
  (window as unknown as Pad).confirmButton.pressed = pressed;
  // The game reads gamepads once a frame.
  for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame);
}, pressed);

test('the rendered canvas shows through the title, Settings and Credits', async ({ page }) => {
  await open(page);
  const canvas = page.locator('#scene');
  const clip = { x: 1190, y: 170, width: 50, height: 50 };
  for (const layer of ['title', 'Settings', 'Credits']) {
    if (layer !== 'title') await button(page, layer).click();
    const visible = await page.screenshot({ clip });
    await canvas.evaluate(el => { el.style.visibility = 'hidden'; });
    expect(await page.screenshot({ clip }), layer).not.toEqual(visible);
    await canvas.evaluate(el => { el.style.visibility = ''; });
    if (layer !== 'title') await button(page, 'Back').click();
  }
});

test('keyboard only moves from the toolbar to scene picking and back', async ({ page }) => {
  await open(page);
  await startPumpHouse(page, true);
  const canvas = page.locator('#scene');
  await activate(page, 'Explore scene');
  await expect(canvas).toBeFocused();
  await expect(canvas).toHaveJSProperty('tabIndex', 0);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Mara' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Talk to Mara')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button(page, 'Notebook')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Notebook' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Notebook')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button(page, 'Explore scene')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(canvas).toBeFocused();
  await page.keyboard.press('Enter');
  const picks = await page.evaluate(() => window.__salt!.events
    .filter(event => event.type === 'pick:select').map(event => event.payload.objectId));
  expect(picks).toEqual(['keeper', 'right']);
  await page.keyboard.press('Escape');
  await expect(button(page, 'Explore scene')).toBeFocused();
});

test('keyboard only opens Settings, saves a change and returns focus to Settings', async ({ page }) => {
  await open(page);
  await expect(button(page, 'Continue')).toHaveCount(0);
  await activate(page, 'Settings');
  const volume = page.getByRole('slider', { name: 'Master volume' });
  await tabTo(page, volume);
  await page.keyboard.press('ArrowLeft');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('salt.settings')!).volumes.master)).toBeLessThan(1);
  await activate(page, 'Back');
  await expect(button(page, 'Settings')).toBeFocused();
  const panels = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'ui:panel').map(e => e.payload.panel));
  expect(panels.slice(-2)).toEqual(['settings', null]);
});

test('keyboard only talks, links evidence, retries the cause and solves the case', async ({ page }) => {
  const voices: string[] = [];
  page.on('console', msg => { if (msg.text().startsWith('voice ')) voices.push(msg.text()); });
  await open(page);
  await startPumpHouse(page, true);
  await activate(page, 'Talk to Mara');
  await expect(page.getByText(line, { exact: true }).first()).toBeVisible();
  await activate(page, 'Back');
  await activate(page, 'Deduction board');
  await activate(page, line);
  await activate(page, 'Broken latch');
  const wind = page.getByRole('radio', { name: 'Wind pressure' });
  const flood = page.getByRole('radio', { name: 'Rising water' });
  await tabTo(page, wind);
  await page.keyboard.press('ArrowDown');
  await expect(flood).toBeChecked();
  await activate(page, 'Submit deduction');
  await expect(page.getByText('Look again at the bent brass.')).toBeVisible();
  await tabTo(page, flood);
  await page.keyboard.press('ArrowUp');
  await activate(page, 'Submit deduction');
  await expect(page.getByRole('heading', { name: 'Case result' })).toBeVisible();
  await expect(page.getByText('The latch gave way under the wind.')).toBeVisible();
  expect(voices).toEqual(['voice keeper ' + line]);
  const submissions = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'deduction:submit').map(e => e.payload));
  expect(submissions).toEqual(['flood', 'wind'].map(causeId => ({
    caseId: 'pump-house', causeId, links: [{ statementId: 'locked', clueId: 'latch' }],
  })));
});

for (const input of ['pointer', 'Enter', 'Space', 'gamepad'] as const) {
  test('the storm starts when the player presses Begin, by ' + input, async ({ page }) => {
    await open(page, { holdStorm: true });
    await openPumpHouse(page, input !== 'pointer');
    await expect(button(page, 'Begin')).toBeFocused();
    await expect(page.locator('#state')).toHaveText('caseIntro');
    if (input === 'pointer') await button(page, 'Begin').click();
    else if (input === 'gamepad') {
      await connectGamepad(page);
      await holdConfirm(page, false);
      await expect(page.locator('#state')).toHaveText('caseIntro');
      await holdConfirm(page, true);
    } else await page.keyboard.press(input);
    await expect(page.locator('#state')).toHaveText('storm');
  });
}

test('a key or gamepad button still held from before the intro does not begin the storm', async ({ page }) => {
  const scene = signal();
  await open(page, { holdStorm: true, sceneArrives: scene.arrives });
  await connectGamepad(page);
  await activate(page, 'Start');
  await tabTo(page, pumpHouse(page));
  await page.keyboard.down('Enter');
  await expect(page.getByRole('heading', { name: strings['pump.title'] })).toBeVisible();
  await holdConfirm(page, true);
  scene.arrive();
  await expect(button(page, 'Begin')).toBeFocused();
  // A second keydown without a keyup is the key repeating.
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await holdConfirm(page, true);
  await expect(page.locator('#state')).toHaveText('caseIntro');
  await page.keyboard.up('Enter');
  await holdConfirm(page, false);
  await expect(page.locator('#state')).toHaveText('caseIntro');
  await holdConfirm(page, true);
  await expect(page.locator('#state')).toHaveText('storm');
});

test('a gamepad press in the moment Begin takes focus starts the storm, even while held', async ({ page }) => {
  const scene = signal();
  await open(page, { holdStorm: true, sceneArrives: scene.arrives });
  await connectGamepad(page);
  await openPumpHouse(page, true);
  await expect(page.getByText('The scene is loading…')).toBeVisible();
  // Press inside the focus event, before the next animation frame can read the gamepad.
  await page.evaluate(() => document.addEventListener('focusin', ({ target }) => {
    if (target instanceof HTMLElement && target.dataset.action === 'begin') {
      (window as unknown as Pad).confirmButton.pressed = true;
    }
  }));
  scene.arrive();
  await expect(page.locator('#state')).toHaveText('storm');
  expect(await page.evaluate(() => (window as unknown as Pad).confirmButton.pressed)).toBe(true);
});

test('Settings over a ready intro returns to its Settings button, and Begin waits', async ({ page }) => {
  await open(page, { holdStorm: true });
  await openPumpHouse(page, false);
  await expect(button(page, 'Begin')).toBeFocused();
  await activate(page, 'Settings');
  await connectGamepad(page);
  await holdConfirm(page, false);
  await holdConfirm(page, true);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.locator('#state')).toHaveText('caseIntro');
  await holdConfirm(page, false);
  await activate(page, 'Back');
  await expect(button(page, 'Settings')).toBeFocused();
  await activate(page, 'Begin');
  await expect(page.locator('#state')).toHaveText('storm');
});

/** Opens case 1 and waits until its files have loaded, with no frame of it drawn. */
async function openUndrawnCase(page: Page) {
  const loaded = page.locator('#ui[data-loaded-case="pump-house"]');
  await page.evaluate(() => { delete document.querySelector<HTMLElement>('#ui')!.dataset.loadedCase; });
  await openPumpHouse(page, true);
  await expect(loaded).toHaveCount(1);
  await expect(page.locator('.salt-loading')).toBeVisible();
  await expect(page.getByText('The scene is loading…')).toBeVisible();
  await expect(button(page, 'Begin')).toHaveCount(0);
}

const drawPicture = (page: Page) => page.evaluate(async () => {
  for (let n = 0; n < 3; n++) {
    window.__salt!.step(0);
    await new Promise(requestAnimationFrame);
  }
});

for (const close of ['before', 'after'] as const) {
  test(`Settings opened over an undrawn case and closed ${close} its picture gives Begin the focus`, async ({ page }) => {
    await open(page, { holdStorm: true, holdPicture: true });
    await openUndrawnCase(page);
    await activate(page, 'Settings');
    if (close === 'before') {
      await activate(page, 'Back');
      await expect(button(page, 'Settings')).toBeFocused();
      await expect(button(page, 'Begin')).toHaveCount(0);
    }
    await drawPicture(page);
    await expect(page.locator('.salt-loading')).toBeHidden();
    if (close === 'after') {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
      await expect(button(page, 'Begin')).toHaveCount(0);
      await activate(page, 'Back');
    }
    await expect(button(page, 'Begin')).toBeFocused();
    await expect(page.locator('#state')).toHaveText('caseIntro');
    await page.keyboard.press('Enter');
    await expect(page.locator('#state')).toHaveText('storm');
  });
}

test('a player who leaves an undrawn case finds the salt works as usual and can open the case again', async ({ page }) => {
  await open(page, { holdStorm: true, holdPicture: true });
  await openUndrawnCase(page);
  await page.evaluate(() => window.__salt!.goto('hub'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The salt works');
  await expect(page.locator('.salt-loading')).toBeHidden();
  // The frames that the case waited for now show the salt works.
  await drawPicture(page);
  await expect(page.locator('#state')).toHaveText('hub');
  await expect(button(page, 'Begin')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await openUndrawnCase(page);
  await drawPicture(page);
  await expect(button(page, 'Begin')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#state')).toHaveText('storm');
});

for (const currentState of ['storm', 'investigate', 'deduce', 'caseResult', 'pause'] as const) {
  test('Continue does not show the intro again after ' + currentState, async ({ page }) => {
    const scene = signal();
    const save = { ...freshSave(), currentState, casesSolved: currentState === 'caseResult' ? ['pump-house'] : [] };
    await open(page, { save, holdStorm: currentState === 'storm', sceneArrives: scene.arrives });
    await button(page, 'Continue').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Opening the case…');
    await expect(page.getByText('The scene is loading…')).toBeVisible();
    await expect(page.getByText(strings['pump.intro'])).toHaveCount(0);
    scene.arrive();
    await expect(page.locator('#state')).toHaveText(currentState);
    const states = await page.evaluate(() => window.__salt!.events.flatMap(e => e.type === 'state:change' ? [e.payload.to] : []));
    expect(states.slice(0, 4)).toEqual(['title', 'hub', 'caseIntro', 'storm']);
  });
}

test('Continue from a save at the intro shows the intro and waits for Begin', async ({ page }) => {
  await open(page, { save: { ...freshSave(), currentState: 'caseIntro' }, holdStorm: true });
  await button(page, 'Continue').click();
  await expect(button(page, 'Begin')).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(strings['pump.title']);
  await expect(page.getByText(strings['pump.intro'], { exact: true })).toBeVisible();
  await expect(page.locator('#state')).toHaveText('caseIntro');
  await page.keyboard.press('Enter');
  await expect(page.locator('#state')).toHaveText('storm');
});

test('Continue restores the saved board through the case runtime', async ({ page }) => {
  await open(page, { save: { ...freshSave(), currentState: 'deduce' }, holdStorm: true });
  await button(page, 'Continue').click();
  await expect(page.locator('#state')).toHaveText('storm');
  await page.evaluate(() => window.__salt!.goto('investigate'));
  await expect(page.getByRole('heading', { name: 'Deduction board' })).toBeVisible();
});

for (const solved of [false, true]) {
  test('Continue checks the case runtime before restoring a result, solved=' + solved, async ({ page }) => {
    await open(page, { save: { ...freshSave(), currentState: 'caseResult', casesSolved: solved ? ['pump-house'] : [] } });
    await button(page, 'Continue').click();
    await expect(page.getByRole('heading', { name: solved ? 'Case result' : 'Deduction board' })).toBeVisible();
  });
}

test('dialogue reveals text over time and reduced motion shows it immediately', async ({ page }) => {
  await open(page, { reducedMotion: false });
  await startPumpHouse(page, false);
  await expect(button(page, 'Talk to Mara')).toBeVisible();
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  // Pause one second after the page's own clock. A slow runner can pass that second before
  // pauseAt runs ("Cannot fast-forward to the past"); then read the clock again and retry.
  for (let attempt = 1; ; attempt++) {
    try {
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
      break;
    } catch (error) {
      if (attempt === 5 || !String(error).includes('fast-forward to the past')) throw error;
    }
  }
  await button(page, 'Talk to Mara').click();
  await page.clock.runFor(240);
  const animated = page.locator('.salt-line [aria-hidden="true"]');
  await expect(animated).toContainText('I');
  expect((await animated.textContent())!.length).toBeLessThan(line.length);
  await activate(page, 'Show full statement');
  await expect(page.locator('.salt-line')).toHaveText(line);
  await expect(button(page, 'Next statement')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Mara' })).toBeFocused();
  await activate(page, 'Show full statement');
  await expect(button(page, 'Back')).toBeFocused();
  await button(page, 'Back').click();
  await button(page, 'Pause').click();
  await button(page, 'Settings').click();
  await page.getByLabel('Reduced motion').check();
  await button(page, 'Back').click();
  await button(page, 'Resume').click();
  await button(page, 'Talk to Mara').click();
  await expect(page.locator('.salt-line')).toHaveText(line);
  await expect(button(page, 'Show full statement')).toHaveCount(0);
});

test('schema controls persist across reload and the key list is read-only', async ({ page }) => {
  await open(page, { keyBindings: { next: 'ArrowRight', futureAction: 'F8' } });
  await button(page, 'Settings').click();
  await expect(page.getByRole('slider')).toHaveCount(5);
  const size = page.getByRole('slider', { name: 'Text size' });
  await tabTo(page, size);
  await page.keyboard.press('End');
  await expect(size).toHaveValue('2');
  await page.getByLabel('Quality tier').selectOption('webgl2');
  await page.getByLabel('Limit flashes').uncheck();
  await page.getByLabel('Camera shake').uncheck();
  await page.reload();
  await button(page, 'Settings').click();
  await expect(size).toHaveValue('2');
  await expect(page.getByLabel('Quality tier')).toHaveValue('webgl2');
  await expect(page.getByRole('combobox', { name: 'Quality tier' })).toHaveAccessibleDescription(/after reload/i);
  await expect(page.getByLabel('Limit flashes')).not.toBeChecked();
  await expect(page.getByLabel('Camera shake')).not.toBeChecked();
  const keys = page.locator('.salt-keys');
  for (const [action, binding] of [
    ['Move focus', 'Tab / Shift + Tab'], ['Orbit the camera', 'Arrow keys or A / D'],
    ['Zoom', '+ / −'], ['Cycle scene items', 'Tab / Shift + Tab'], ['Select scene item', 'Enter'],
    ['Cycle scene items', 'ArrowRight'], ['Custom action', 'F8'],
  ]) {
    await expect(keys.locator('div').filter({ has: page.getByText(action, { exact: true }) })
      .getByText(binding, { exact: true })).toBeVisible();
  }
});

test('pausing the board preserves its links and a player can remove one', async ({ page }) => {
  await open(page);
  await startPumpHouse(page, false);
  await button(page, 'Talk to Mara').click();
  await button(page, 'Next statement').click();
  await button(page, 'Back').click();
  await button(page, 'Deduction board').click();
  await button(page, 'Broken latch').click();
  await button(page, line).click();
  await button(page, 'Unheard testimony').click();
  await button(page, 'Broken latch').click();
  await button(page, 'Pause').click();
  await button(page, 'Resume').click();
  await tabTo(page, page.getByRole('button', { name: /^Remove link/ }).first());
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /Remove link between Unheard testimony/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Evidence links' })).toBeFocused();
  await expect(page.getByText('No evidence linked yet.')).toBeVisible();
  await expect(button(page, 'Submit deduction')).toBeDisabled();
});

async function inspect(page: Page, info: TestInfo, panel: string, size: number) {
  if (panel === 'investigate') {
    await expect(page.getByRole('navigation', { name: 'Investigation' })).toBeVisible();
  } else {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText({
      title: 'After the Salt Storm', hub: 'The salt works', settings: 'Settings', credits: 'Credits', pause: 'Paused',
      dialogue: 'Mara', notebook: 'Notebook', board: 'Deduction board', result: 'Case result',
      'intro-loading': strings['pump.title'], intro: strings['pump.title'],
    }[panel] ?? panel);
  }
  expect(await page.evaluate(async () => (await document.fonts.load('700 1em Kalam')).length)).toBeGreaterThan(0);
  const violations = (await new AxeBuilder({ page }).analyze()).violations
    .filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => [v.id, v.nodes.map(n => n.target)]);
  expect(violations, panel).toEqual([]);
  const overflow = await page.locator('.salt-ui').evaluate(root => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const bad: string[] = [];
    let measured = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const el = node.parentElement;
      if (!node.textContent?.trim() || !el || el.closest('select, [hidden], .sr-only')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = el.getBoundingClientRect();
      for (const r of range.getClientRects()) {
        if (!r.width) continue;
        measured++;
        if (r.left < box.left - 2 || r.right > box.right + 2 || r.top < box.top - 2 || r.bottom > box.bottom + 2 ||
            r.left < -1 || r.right > innerWidth + 1) bad.push(node.textContent +
              ' [left, top, right, bottom overflow in px: ' + [box.left-r.left, box.top-r.top, r.right-box.right, r.bottom-box.bottom].map(Math.round).join(', ') + ']');
      }
    }
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && !el.matches('.sr-only, option')) {
        bad.push(el.tagName + ' exceeds its available width');
      }
    }
    return { bad, measured };
  });
  expect(overflow.measured).toBeGreaterThan(0);
  expect(overflow.bad, panel).toEqual([]);
  const path = info.outputPath(panel + '.png');
  await page.screenshot({ path });
  await info.attach(panel, { path, contentType: 'image/png' });
  console.info(panel + ' at ' + size * 100 + '% — 0 serious/critical axe violations, 0 overflowing text boxes');
}

for (const size of [1, 2]) {
  test('pointer tour, axe and screenshots at ' + size * 100 + '%', async ({ page }, info) => {
    const scene = signal();
    await open(page, { size, sceneArrives: scene.arrives });
    const check = (name: string) => inspect(page, info, name, size);
    const click = (name: string) => button(page, name).click();
    await check('title');
    await click('Settings');
    await expect(page.getByRole('slider', { name: 'Text size' })).toHaveValue(String(size));
    await check('settings');
    await click('Back');
    await click('Credits');
    await check('credits');
    await click('Back');
    await click('Start');
    await expect(pumpHouse(page)).toBeVisible();
    await check('hub');
    await pumpHouse(page).click();
    await expect(page.getByText('The scene is loading…')).toBeVisible();
    await check('intro-loading');
    scene.arrive();
    await expect(button(page, 'Begin')).toBeFocused();
    await check('intro');
    await click('Begin');
    await check('investigate');
    await click('Pause');
    await check('pause');
    await click('Resume');
    await click('Talk to Mara');
    await expect(page.getByText(line, { exact: true }).first()).toBeVisible();
    await check('dialogue');
    await click('Back');
    await click('Notebook');
    await expect(page.getByText('The brass tongue is bent towards the door.')).toBeVisible();
    await expect(page.getByText('Unheard testimony')).toHaveCount(0);
    await expect(page.getByText('Hidden object')).toHaveCount(0);
    await check('notebook');
    await click('Back');
    await click('Deduction board');
    await button(page, line).dragTo(button(page, 'Broken latch'));
    await expect(page.getByRole('button', { name: /^Remove link/ })).toHaveCount(1);
    await page.getByRole('radio', { name: 'Wind pressure' }).click();
    await check('board');
    await click('Submit deduction');
    await expect(page.getByRole('heading', { name: 'Case result' })).toBeVisible();
    await check('result');
    await click('Return to salt works');
    await expect(page.locator('#state')).toHaveText('hub');
    const panels = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'ui:panel').map(e => e.payload.panel));
    expect(panels).toEqual(['settings', null, 'pause', null, 'dialogue', null, 'notebook', null, 'board', null]);
  });
}
