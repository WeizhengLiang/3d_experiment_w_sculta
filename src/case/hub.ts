import manifest from '../../content/dioramas/hub.json';
import type { SaveData } from '../core/save';
import type { DioramaService } from '../core/system';

type Progress = Pick<SaveData, 'casesSolved'>;
type MarkerState = 'locked' | 'open' | 'solved';

export function hubCases({ casesSolved }: Progress) {
  const solved = new Set(casesSolved);
  return manifest.caseMarkers.map((marker, index, markers) => {
    const available = index === 0 || solved.has(markers[index - 1].caseId);
    const state: MarkerState = solved.has(marker.caseId) ? 'solved' : available ? 'open' : 'locked';
    return { ...marker, state };
  });
}

export async function loadHub(diorama: DioramaService, progress: Progress) {
  await diorama.load(manifest.id);
  const markers = hubCases(progress);
  for (const marker of markers) {
    for (const id of marker.reveals) {
      const model = diorama.object(id);
      if (!model) throw new Error(`Hub change for ${marker.caseId} references missing model "${id}".`);
      model.visible = marker.state === 'solved';
    }
  }
  return markers;
}
