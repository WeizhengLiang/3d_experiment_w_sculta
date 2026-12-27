// The way to each screen, for shots.mjs and film.mjs. Like a player, the tools start from
// a save, press the game's own controls and wait for its own loading.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = path => JSON.parse(readFileSync(new URL('../../content/' + path, import.meta.url), 'utf8'));
const files = ['case1', 'case2', 'case3'].map(name => read(`cases/${name}.json`));
/** The cases in the order of the hub's route. */
export const cases = read('dioramas/hub.json').caseMarkers.map(({ caseId }) => files.find(data => data.id === caseId));
/** Git ignores this folder. Captures never enter the repository. */
export const output = fileURLToPath(new URL('../../captures/', import.meta.url));

// Game ticks that show each collapse under way: in the storm (and the result, which plays
// the same recording), and in the ending, which cuts the still parts of that recording.
const collapseTick = { 'pump-house': 935, 'caravan-stop': 520, 'beacon-tower': 1065 };
const endingTick = { 'pump-house': 180, 'caravan-stop': 180, 'beacon-tower': 350 };
// A clue that stands clear of the rubble, for the glow in the investigation.
const glowing = { 'pump-house': 'mainBeam-01', 'caravan-stop': 'stamped-sack', 'beacon-tower': 'tower-lantern' };

const solvedBefore = data => cases.slice(0, cases.indexOf(data)).map(({ id }) => id);

export async function openHub(job, casesSolved = []) {
  const game = await job.open({ casesSolved });
  await game.press('[data-action=start]');
  await game.reach('hub');
  return game;
}

/** Opens a case at the first tick of its storm, with every clue and statement in the notebook. */
export async function openCase(job, data, atIntro) {
  const game = await job.open({
    casesSolved: solvedBefore(data),
    cluesFound: { [data.id]: data.clues.map(({ id }) => id) },
    statementsHeard: { [data.id]: data.statements.map(({ id }) => id) },
  });
  await game.press('[data-action=start]');
  await game.reach('hub');
  // The intro leaves by itself once the collapse has loaded. Hold that file to stay on it. The
  // progress bar's own request (an XHR) passes, so the intro stops on its last, steady step.
  let release;
  const held = new Promise(resolve => { release = resolve; });
  if (atIntro) {
    await game.page.route('**/assets/tracks/*', async route => {
      if (route.request().resourceType() === 'fetch') await held;
      return route.fallback();
    });
  }
  await game.press(`.works-markers button:nth-child(${cases.indexOf(data) + 1})`);
  if (atIntro) {
    // The bar follows the preload. The scene loads beside it, and shows the hub until its own models are ready.
    await game.until('the held intro', diorama => window.__salt.state() === 'caseIntro' && window.__salt.ready() &&
      window.__capture.diorama() === diorama && document.querySelector('.salt-loading progress').value === 99, data.dioramaId);
    await atIntro(game);
    release();
  }
  await game.reach('storm');
  return game;
}

/** Runs the storm to its end, whatever tick it has reached. */
export async function settle(game) {
  for (let ticks = 0; await game.state() !== 'investigate'; ticks += 60) {
    if (ticks > 3600) throw new Error('The storm did not end');
    await game.step(60);
  }
  await game.reach('investigate');
  await game.step(120); // The last dust falls.
}

export async function openBoard(game, data, links = data.answer.links) {
  await game.press('[data-action=board]');
  await game.reach('deduce');
  for (const { statementId, clueId } of links) {
    await game.press(`[data-evidence="${statementId}"]`);
    await game.press(`[data-evidence="${clueId}"]`);
  }
}

export async function openEnding(job) {
  const game = await job.open({ casesSolved: cases.map(({ id }) => id), currentState: 'ending' });
  // Continue is the one title control without an action name.
  await game.press('.salt-menu button:not([data-action])');
  return game;
}

async function titleScreens(job, shoot) {
  const game = await job.open();
  await shoot(game, 'title');
  await game.press('[data-action=settings]');
  await shoot(game, 'settings');
}

async function hubScreens(job, shoot, solved) {
  const game = await openHub(job, cases.slice(0, solved).map(({ id }) => id));
  await shoot(game, solved ? 'hub-rebuilt' : 'hub');
}

async function caseScreens(job, shoot, data) {
  const { id } = data;
  const game = await openCase(job, data, game => shoot(game, id + '-intro'));
  await game.step(collapseTick[id]);
  await shoot(game, id + '-storm');
  await game.press('[data-action=pause]');
  await shoot(game, id + '-pause');
  await game.press('[data-action=resume]');
  await settle(game);
  await game.stage('glow', glowing[id]);
  await shoot(game, id + '-investigate');
  await game.stage('glow', null);
  await game.press('[data-action^=talk-] >> nth=0');
  await shoot(game, id + '-dialogue');
  await game.press('.salt-back button');
  await game.press('[data-action=notebook]');
  await shoot(game, id + '-notebook');
  await game.press('.salt-back button');
  await openBoard(game, data);
  await game.press(`input[value="${data.answer.causeId}"]`);
  await shoot(game, id + '-board');
  await game.press('.salt-paper > .salt-primary');
  await game.reach('caseResult');
  await game.step(collapseTick[id]);
  await shoot(game, id + '-result');
}

async function endingScreens(job, shoot) {
  const game = await openEnding(job);
  for (const { id } of cases) {
    await game.until('the replay of ' + id, id =>
      document.querySelector('.salt-ending .salt-paper')?.matches(`[data-card="${id}"][data-replay=playing]`), id);
    await game.step(endingTick[id]);
    await shoot(game, 'ending-' + id);
    await game.press('[data-action=ending-next]');
  }
  await game.reach('credits');
  // The salt works load behind the credits, and the page itself does not say when they are there.
  await game.until('the salt works', () => window.__capture.diorama() === 'hub');
  await shoot(game, 'credits');
}

/** Each walk opens its own browser through its job (see game.mjs), so walks can run side by side. */
export const walks = [
  { shots: ['title', 'settings'], run: titleScreens },
  { shots: ['hub'], run: (job, shoot) => hubScreens(job, shoot, 0) },
  { shots: ['hub-rebuilt'], run: (job, shoot) => hubScreens(job, shoot, 3) },
  ...cases.map(data => ({
    shots: ['intro', 'storm', 'pause', 'investigate', 'dialogue', 'notebook', 'board', 'result'].map(name => `${data.id}-${name}`),
    run: (job, shoot) => caseScreens(job, shoot, data),
  })),
  { shots: [...cases.map(({ id }) => 'ending-' + id), 'credits'], run: endingScreens },
];

/** The shots that the names ask for. `pump-house` stands for every `pump-house-…`. */
export function select(names) {
  const all = walks.flatMap(walk => walk.shots);
  const matches = name => all.filter(shot => shot === name || shot.startsWith(name + '-'));
  const unknown = names.filter(name => !matches(name).length);
  if (unknown.length) throw new Error(`Unknown: ${unknown.join(', ')}. Choose from: ${all.join(', ')}`);
  const wanted = new Set(names.flatMap(matches));
  return names.length ? all.filter(shot => wanted.has(shot)) : all;
}

/** Runs jobs a few at a time. Each one drives a browser that draws 1080p frames. */
export async function pool(jobs, run, width = 3) {
  const queue = [...jobs];
  const failures = [];
  await Promise.all(Array.from({ length: width }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try { await run(job); } catch (error) { failures.push(error); }
    }
  }));
  if (failures.length) throw failures.length === 1 ? failures[0] : new AggregateError(failures, failures.map(String).join('\n'));
}
