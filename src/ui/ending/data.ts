import { z } from 'zod';
import hub from '../../../content/dioramas/hub.json';
import type { Case } from '../../case/schema';
import type { CollapseTrack } from '../../physics/track';

const cases = Object.values(import.meta.glob<Case>('/content/cases/**/*.json', { eager: true, import: 'default' }));
// Legal content can add this file later. Until then the credits screen shows the built-in lines.
const creditFiles = import.meta.glob<unknown>('/content/credits.json', { eager: true, import: 'default' });
export const authoredCredits: unknown = Object.values(creditFiles)[0];

/** The last route on the hub leads to the ending once it is solved. */
export const finaleCaseId = hub.caseMarkers[hub.caseMarkers.length - 1].caseId;

/** The closing line, shown with the credits over the salt works. */
export const epilogueId = 'ending.epilogue';

export type EndingCard = {
  caseId: string; titleId: string; dioramaId: string; trackUrl: string; causeTextId: string; noteId: string;
};

/** One replay of the true cause for each case on the hub's route, in route order. */
export function endingCards(): EndingCard[] {
  return hub.caseMarkers.flatMap(({ caseId }) => {
    const data = cases.find(entry => entry.id === caseId);
    const cause = data?.causes.find(entry => entry.id === data.answer.causeId);
    if (!data || !cause) return [];
    return [{
      caseId, titleId: data.title, dioramaId: data.dioramaId,
      // The caravan's opening hold only paces its storm. The ending shows the recording itself.
      trackUrl: data.storm.trackUrl.replace(/#.*$/, ''), causeTextId: cause.textId, noteId: `ending.${caseId}`,
    }];
  });
}

/** Frames of calm to keep before the first break, between movements and after the last. */
export const replayPace = { lead: 45, gap: 45, tail: 30 };

/**
 * Cut long spans in which nothing moves, breaks or strikes, so a replay shows the collapse
 * without the storm's waiting time. Kept frames are the recorded samples, in order.
 */
export function condenseTrack(track: CollapseTrack, pace: typeof replayPace, epsilon = 1e-4) {
  const breakFrames = new Set(track.breaks.map(group => group.breakFrame));
  const impactFrames = new Set(track.impacts.map(hit => hit.frame));
  const still = (frame: number) => !breakFrames.has(frame) && !impactFrames.has(frame) &&
    track.breaks.every(group => group.breakFrame >= frame || group.pieces.every(({ frames }) => {
      const now = frames[frame - group.breakFrame], before = frames[frame - group.breakFrame - 1];
      return now.every((value, i) => Math.abs(value - before[i]) <= epsilon);
    }));
  const runs: [start: number, end: number][] = [];
  for (let frame = 1; frame < track.frameCount;) {
    const start = frame;
    while (frame < track.frameCount && still(frame)) frame++;
    if (frame > start) runs.push([start, frame]);
    else frame++;
  }
  // Remove later spans first so the earlier frame numbers stay valid.
  for (const [start, end] of runs.reverse()) {
    const keep = start === 1 ? pace.lead : end === track.frameCount ? pace.tail : pace.gap;
    if (end - start > keep) removeFrames(track, start + keep, end);
  }
  return track;
}

function removeFrames(track: CollapseTrack, from: number, to: number) {
  const length = to - from;
  for (const group of track.breaks) {
    // A break frame is never still, so each group broke before the span or after it.
    if (group.breakFrame >= to) group.breakFrame -= length;
    else for (const piece of group.pieces) piece.frames.splice(from - group.breakFrame, length);
  }
  for (const hit of track.impacts) if (hit.frame >= to) hit.frame -= length;
  track.frameCount -= length;
}

// A credit is the same in every language (a name) or a map from language code to text.
const creditText = z.union([
  z.string().min(1),
  z.record(z.string(), z.string().min(1)).refine(text => Object.keys(text).length > 0, 'Empty credit'),
]);
const creditsSchema = z.object({
  sections: z.array(z.object({ title: creditText.optional(), lines: z.array(creditText).min(1) })).min(1),
});

/** `content/credits.json` sections in the chosen language, or null to use the built-in credits. */
export function creditSections(raw: unknown, language: string) {
  if (raw === undefined) return null;
  const parsed = creditsSchema.safeParse(raw);
  if (!parsed.success) {
    console.warn('content/credits.json does not match the credits format.', parsed.error.issues);
    return null;
  }
  const local = (text: z.infer<typeof creditText>) =>
    typeof text === 'string' ? text : text[language] ?? text.en ?? Object.values(text)[0];
  return parsed.data.sections.map(section => ({
    title: section.title === undefined ? undefined : local(section.title),
    lines: section.lines.map(local),
  }));
}
