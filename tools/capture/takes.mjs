// The trailer, take by take, in cut order. docs/trailer-plan.md says what each take is for.
//
// scene    where the take starts: hub, storm (at a game tick), investigate, dialogue, board, title
// from     camera offset before the first frame: yaw and pitch in degrees, zoom as a factor
// parts    seconds of film. speed scales the game clock. yaw and pitch turn the camera in degrees a
//          second, and zoom is its distance factor a second (below 1 moves closer).
// cues     things to do `at` a time in the part: glow marks an object, press uses a control
export const takes = [
  { name: 'salt-works', scene: 'hub', from: { yaw: -14 },
    parts: [{ seconds: 6, yaw: 3.5, zoom: 0.97 }] },
  { name: 'storm-front', scene: 'storm', caseId: 'pump-house', tick: 250, from: { yaw: -16, zoom: 0.92 },
    parts: [{ seconds: 6, yaw: 2.5 }] },
  { name: 'beam-breaks', scene: 'storm', caseId: 'pump-house', tick: 765, from: { yaw: 6, pitch: -9, zoom: 0.62 },
    parts: [{ seconds: 1, yaw: -2 }, { seconds: 6, speed: 0.25, yaw: -2 }, { seconds: 3, yaw: -2, zoom: 1.06 }] },
  { name: 'read-the-rubble', scene: 'investigate', caseId: 'pump-house', from: { yaw: 18, zoom: 0.74 },
    parts: [{ seconds: 8, yaw: -4, zoom: 0.98, cues: [
      { at: 1, glow: 'mainBeam-01' }, { at: 3, glow: 'boltPlate-02' }, { at: 5, glow: 'keeperBolt-03' }, { at: 7, glow: null },
    ] }] },
  { name: 'testimony', scene: 'dialogue', caseId: 'pump-house', speaker: 'neighbour', hud: true,
    parts: [{ seconds: 5 }] },
  { name: 'contradiction', scene: 'board', caseId: 'pump-house', hud: true,
    parts: [{ seconds: 7, cues: [
      { at: 1, press: '[data-evidence="westward"]' }, { at: 2.2, press: '[data-evidence="beam-drift"]' },
      { at: 3.8, press: '[data-evidence="sawn"]' }, { at: 5, press: '[data-evidence="splinters"]' },
    ] }] },
  { name: 'cart-falls', scene: 'storm', caseId: 'caravan-stop', tick: 370, from: { yaw: -10, zoom: 0.68 },
    parts: [{ seconds: 5, yaw: 3 }] },
  { name: 'tower-goes-over', scene: 'storm', caseId: 'beacon-tower', tick: 730, from: { yaw: -12, pitch: -7, zoom: 1.12 },
    parts: [{ seconds: 1, yaw: 2 }, { seconds: 5, speed: 0.25, yaw: 2 }, { seconds: 6, yaw: 2 }] },
  { name: 'works-rebuilt', scene: 'hub', solved: 3, from: { yaw: 12, zoom: 0.8 },
    parts: [{ seconds: 5, yaw: -3, zoom: 1.03 }] },
  { name: 'title-card', scene: 'title', hud: true,
    parts: [{ seconds: 4 }] },
];

export const duration = take => take.parts.reduce((sum, { seconds }) => sum + seconds, 0);

/** Every film frame of a take: the time it adds, its camera move and the cues due before it. */
export function schedule({ parts }, fps) {
  // The clock runs whole 60 Hz ticks, and drops time when one frame asks for more than five.
  if (!Number.isInteger(60 / fps) || fps < 12) throw new Error(`Film at 12, 15, 20, 30 or 60 frames a second, not ${fps}`);
  return parts.flatMap(({ seconds, speed = 1, yaw = 0, pitch = 0, zoom = 1, cues = [] }) => {
    const frames = Array.from({ length: Math.round(seconds * fps) }, () => ({
      seconds: 1 / fps, speed, yaw: yaw / fps, pitch: pitch / fps, zoom: zoom ** (1 / fps), cues: [],
    }));
    for (const { at, ...cue } of cues) {
      const frame = frames[Math.round(at * fps)];
      if (!frame) throw new Error(`A cue at ${at} s is outside its ${seconds} s part`);
      frame.cues.push(cue);
    }
    return frames;
  });
}
