import { readFileSync } from 'node:fs';
import { Box3, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import hub from '../../../content/dioramas/hub.json';
import en from '../../../content/strings/en.json';
import zh from '../../../content/strings/zh-Hans.json';
import { collapseTrackSchema, type CollapseTrack, type Pose } from '../../../src/physics/track';
import { CameraRig } from '../../../src/scene/camera-rig';
import { dioramaSchema } from '../../../src/scene/manifest';
import { condenseTrack, creditSections, endingCards, epilogueId, finaleCaseId, replayPace } from '../../../src/ui/ending/data';
import { collapseReach, frameReplay, type Box } from '../../../src/ui/ending/framing';

const english: Record<string, string> = en;
const chinese: Record<string, string> = zh;
const pose = (x: number): Pose => [x, 1, 0, 0, 0, 0, 1];
const piece = (id: string, poses: Pose[]) => ({ id, halfExtents: [0.1, 0.1, 0.1] as [number, number, number], innerFaces: [], frames: poses });

// One piece moves on frames 41-50 and holds, another arrives on frame 80 and moves on 81-85.
function synthetic(): CollapseTrack {
  const moving = (start: number, count: number, length: number) =>
    Array.from({ length: 100 - start }, (_, i) => pose(Math.min(i, count) * length / count));
  return collapseTrackSchema.parse({
    version: 1, fps: 60, frameCount: 100,
    breaks: [
      { objectId: 'a', breakFrame: 40, kind: 'cut', material: 'wood', pieces: [piece('a1', moving(40, 10, 1))] },
      { objectId: 'b', breakFrame: 80, kind: 'snap', material: 'cloth', pieces: [piece('b1', moving(80, 5, 2))] },
    ],
    impacts: [
      { frame: 45, objectId: 'a1', material: 'wood', speed: 1, at: [0, 0, 0] },
      { frame: 82, objectId: 'b1', material: 'cloth', speed: 1, at: [0, 0, 0] },
    ],
  });
}

it('shortens the calm before, between and after the breaks and keeps every moving frame', () => {
  const original = synthetic();
  const track = condenseTrack(synthetic(), { lead: 5, gap: 6, tail: 3 });
  expect(collapseTrackSchema.safeParse(track).success).toBe(true);
  // Frame 0, 5 calm frames, break a, 10 moving, 6 calm, break b, 5 moving, 3 held.
  expect(track.frameCount).toBe(1 + 5 + 1 + 10 + 6 + 1 + 5 + 3);
  expect(track.breaks.map(group => group.breakFrame)).toEqual([6, 23]);
  expect(track.impacts.map(hit => hit.frame)).toEqual([11, 25]);
  for (const [index, group] of track.breaks.entries()) {
    const frames = group.pieces[0].frames, source = original.breaks[index].pieces[0].frames;
    expect(frames.at(-1)).toEqual(source.at(-1));
    // Every motion sample survives in order; only repeated poses were dropped.
    const moves = (list: Pose[]) => list.filter((p, i) => i === 0 || p[0] !== list[i - 1][0]).map(p => p[0]);
    expect(moves(frames)).toEqual(moves(source));
  }
});

it('leaves a track without long calm spans unchanged', () => {
  const track = synthetic();
  expect(condenseTrack(track, { lead: 99, gap: 99, tail: 99 })).toEqual(synthetic());
});

for (const number of [1, 2, 3]) {
  it(`condenses the case ${number} recording into a short replay that ends in the same settled poses`, () => {
    const read = () => collapseTrackSchema.parse(JSON.parse(readFileSync(`public/assets/tracks/case${number}.json`, 'utf8')));
    const source = read();
    const track = condenseTrack(read(), replayPace);
    expect(collapseTrackSchema.safeParse(track).success).toBe(true);
    expect(track.frameCount).toBeLessThan(source.frameCount);
    // The first break comes after the lead, and the replay lasts at most 16 seconds. (The
    // caravan's loose wheel creeps for five seconds after the cart lands; that motion stays.)
    expect(Math.min(...track.breaks.map(group => group.breakFrame))).toBe(replayPace.lead + 1);
    expect(track.frameCount / track.fps).toBeLessThanOrEqual(16);
    console.info(`case ${number} replay: ${source.frameCount} → ${track.frameCount} frames`);
    let jump = 0, turn = 0;
    for (const [g, group] of track.breaks.entries()) {
      const before = source.breaks[g];
      expect(group.objectId).toBe(before.objectId);
      for (const [p, { frames }] of group.pieces.entries()) {
        const recorded = before.pieces[p].frames;
        expect(frames.at(-1)).toEqual(recorded.at(-1));
        // The replay keeps recorded samples in order. Where it drops a calm span,
        // the poses on either side match, so no piece visibly jumps.
        let previous = -1;
        for (const sample of frames) {
          let index = previous + 1;
          while (index < recorded.length && !recorded[index].every((v, k) => v === sample[k])) index++;
          expect(index, `${group.objectId}/${p} keeps recorded samples in order`).toBeLessThan(recorded.length);
          if (previous >= 0 && index > previous + 1) {
            jump = Math.max(jump, new Vector3().fromArray(recorded[previous]).distanceTo(new Vector3().fromArray(sample)));
            turn = Math.max(turn, new Quaternion().fromArray(recorded[previous], 3).angleTo(new Quaternion().fromArray(sample, 3)));
          }
          previous = index;
        }
      }
    }
    expect(jump).toBeLessThan(0.002);
    expect(turn).toBeLessThan(0.005);
    // Each recorded impact still sounds on the recorded sample it struck on.
    const sample = (t: CollapseTrack, { frame, objectId }: CollapseTrack['impacts'][number]) => {
      const owner = t.breaks.find(g => g.pieces.some(p => p.id === objectId))!;
      return owner.pieces.find(p => p.id === objectId)!.frames[frame - owner.breakFrame];
    };
    expect(track.impacts.map(hit => hit.objectId)).toEqual(source.impacts.map(hit => hit.objectId));
    expect(track.impacts.map(hit => sample(track, hit))).toEqual(source.impacts.map(hit => sample(source, hit)));
  });
}

it('replays each case in hub order with its true cause, and closes at the salt works', () => {
  const cards = endingCards();
  expect(cards.map(card => card.caseId)).toEqual(hub.caseMarkers.map(marker => marker.caseId));
  expect(finaleCaseId).toBe(hub.caseMarkers.at(-1)!.caseId);
  expect(finaleCaseId).toBe('beacon-tower');
  // The credits roll over the salt works with this closing line.
  expect(epilogueId).toBe('ending.epilogue');
  const cases = import.meta.glob<{ id: string; storm: { trackUrl: string }; answer: { causeId: string };
    causes: { id: string; textId: string }[]; dioramaId: string; title: string }>('/content/cases/*.json', { eager: true, import: 'default' });
  for (const id of [epilogueId, ...cards.flatMap(card => [card.titleId, card.causeTextId, card.noteId])]) {
    expect(english[id], id).toBeTruthy();
    expect(chinese[id], id).toBeTruthy();
  }
  for (const card of cards) {
    const data = Object.values(cases).find(c => c.id === card.caseId)!;
    expect(card.dioramaId).toBe(data.dioramaId);
    expect(card.causeTextId).toBe(data.causes.find(c => c.id === data.answer.causeId)!.textId);
    // The ending replays the recording itself, without the caravan's opening hold.
    expect(card.trackUrl).toBe(data.storm.trackUrl.replace(/#.*$/, ''));
  }
});

it('reads credits sections in the chosen language, with English as the fallback', () => {
  expect(creditSections(undefined, 'en')).toBeNull();
  const file = {
    sections: [
      { title: { en: 'Fonts', 'zh-Hans': '字体' }, lines: ['马善政', { en: 'Kalam by Indian Type Foundry', 'zh-Hans': '卡拉姆' }] },
      { lines: [{ en: 'Only in English' }] },
    ],
  };
  expect(creditSections(file, 'zh-Hans')).toEqual([
    { title: '字体', lines: ['马善政', '卡拉姆'] },
    { title: undefined, lines: ['Only in English'] },
  ]);
  expect(creditSections(file, 'en')?.[0]).toEqual({ title: 'Fonts', lines: ['马善政', 'Kalam by Indian Type Foundry'] });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(creditSections({ sections: [{ lines: [] }] }, 'en')).toBeNull();
  expect(creditSections(['not', 'credits'], 'en')).toBeNull();
  expect(warn).toHaveBeenCalledTimes(2);
  warn.mockRestore();
});

describe('the replay beside its caption', () => {
  const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
  const replays = endingCards().map(card => ({
    caseId: card.caseId,
    spec: dioramaSchema.parse(read(`content/dioramas/${card.dioramaId}.json`)).camera,
    track: condenseTrack(collapseTrackSchema.parse(read('public/' + card.trackUrl.replace('./', ''))), replayPace),
  }));

  /** The camera as main.ts sizes it for a window and the scene loader places it. */
  function cameraFor(spec: (typeof replays)[number]['spec'], width: number, height: number) {
    const camera = new PerspectiveCamera();
    camera.aspect = width / height;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.max(3, 3 / camera.aspect) / Math.hypot(7, 7 - 0.8, 10)));
    camera.updateProjectionMatrix();
    new CameraRig(camera).configure(spec);
    return camera;
  }

  /** The tallest caption that ending.css allows: a column, or a band under a square or tall window. */
  function captionFor(width: number, height: number): Box {
    const left = 0.02 * width, bottom = height - Math.max(60.8, 0.08 * height);
    if (width > height) return { left, top: 12, right: left + Math.max(208, 0.48 * (width - height) - 6), bottom };
    return { left, top: bottom - Math.max(0.46 * height, 0.88 * height - 0.8 * width), right: width - left, bottom };
  }

  /** A piece's box in pixels at one recorded sample. */
  function onScreen(camera: PerspectiveCamera, width: number, height: number, halfExtents: number[], sample: Pose): Box {
    const box = new Box3();
    const placed = new Matrix4().compose(new Vector3().fromArray(sample), new Quaternion().fromArray(sample, 3), new Vector3().fromArray(halfExtents));
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      box.expandByPoint(new Vector3(x, y, z).applyMatrix4(placed).project(camera));
    }
    return {
      left: (box.min.x + 1) / 2 * width, right: (box.max.x + 1) / 2 * width,
      top: (1 - box.max.y) / 2 * height, bottom: (1 - box.min.y) / 2 * height,
    };
  }

  const windows = [
    [1920, 1080], [1280, 720], [1280, 800], [1024, 768], [1000, 900], [900, 900], [768, 1024], [390, 844], [844, 390],
  ] as const;
  it.each(windows)('keeps every recorded piece clear of the caption at %i × %i', (width, height) => {
    for (const { caseId, spec, track } of replays) {
      const camera = cameraFor(spec, width, height);
      const caption = captionFor(width, height);
      frameReplay(camera, collapseReach(track, camera), { width, height }, caption);
      for (const group of track.breaks) for (const { id, halfExtents, frames } of group.pieces) {
        for (const [i, sample] of frames.entries()) {
          const box = onScreen(camera, width, height, halfExtents, sample);
          const where = `${caseId}: ${id}, ${i} frames after its break: ${JSON.stringify(box)} against ${JSON.stringify(caption)}`;
          expect(box.left > caption.right || box.bottom < caption.top, where).toBe(true);
          expect(box.left >= 0 && box.right <= width && box.bottom <= height, where).toBe(true);
          // The standing tower is taller than the diorama's own view. It is whole once it falls.
          if (i === frames.length - 1) expect(box.top, where).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('leaves the picture of a 16:9 window as the diorama frames it', () => {
    for (const { spec, track } of replays) for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
      const camera = cameraFor(spec, width, height);
      const before = camera.projectionMatrix.clone();
      frameReplay(camera, collapseReach(track, camera), { width, height }, captionFor(width, height));
      camera.projectionMatrix.elements.forEach((value, i) => expect(value).toBeCloseTo(before.elements[i], 10));
    }
  });

  it('uncovers the cut rope that a 208 px column hides at 900 × 900', () => {
    const { spec, track } = replays.find(replay => replay.caseId === finaleCaseId)!;
    const rope = track.breaks.flatMap(group => group.pieces).find(piece => piece.id === 'guySW-tail')!;
    const camera = cameraFor(spec, 900, 900);
    const column = { left: 18, top: 12, right: 226, bottom: 828 };
    const hidden = onScreen(camera, 900, 900, rope.halfExtents, rope.frames.at(-1)!);
    expect(hidden.right).toBeLessThan(column.right);
    frameReplay(camera, collapseReach(track, camera), { width: 900, height: 900 }, column);
    const shown = onScreen(camera, 900, 900, rope.halfExtents, rope.frames.at(-1)!);
    expect(shown.left).toBeGreaterThan(column.right);
    // Still large enough to read: more than half the size the diorama gives it.
    expect(shown.right - shown.left).toBeGreaterThan((hidden.right - hidden.left) / 2);
  });

  it('changes nothing when the window has no room beside or above the caption', () => {
    const { spec, track } = replays[0];
    const camera = cameraFor(spec, 200, 200);
    const before = camera.projectionMatrix.clone();
    frameReplay(camera, collapseReach(track, camera), { width: 200, height: 200 }, { left: 0, top: 0, right: 200, bottom: 200 });
    camera.projectionMatrix.elements.forEach((value, i) => expect(value).toBeCloseTo(before.elements[i], 10));
  });
});
