import { MathUtils, Quaternion, Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { CollapseTrack } from '../../physics/track';

/** Edges measured rightwards and downwards, as in the page. */
export type Box = { left: number; top: number; right: number; bottom: number };

/** Pixels to keep between the caption and the nearest piece. */
const gap = 8;

/**
 * How far a collapse reaches from the camera's axis over the whole recording. The unit is metres
 * sideways or down per metre of depth, so the result holds for every window size.
 */
export function collapseReach(track: CollapseTrack, camera: PerspectiveCamera): Box {
  const reach: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const turn = new Quaternion(), corner = new Vector3();
  for (const { pieces } of track.breaks) for (const { halfExtents: [w, h, d], frames } of pieces) {
    for (const [px, py, pz, ...rotation] of frames) {
      turn.fromArray(rotation);
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? w : -w, i & 2 ? h : -h, i & 4 ? d : -d).applyQuaternion(turn);
        corner.set(corner.x + px, corner.y + py, corner.z + pz).applyMatrix4(camera.matrixWorldInverse);
        const x = corner.x / -corner.z, y = corner.y / corner.z;
        reach.left = Math.min(reach.left, x); reach.right = Math.max(reach.right, x);
        reach.top = Math.min(reach.top, y); reach.bottom = Math.max(reach.bottom, y);
      }
    }
  }
  return reach;
}

/**
 * Draws the collapse in the space that the caption leaves, beside it or above it, whichever
 * shows it larger. The picture moves only as far as it must, and it never grows, so a window
 * with room to spare keeps the diorama's own view.
 */
export function frameReplay(
  camera: PerspectiveCamera, reach: Box, { width, height }: { width: number; height: number }, caption: Box,
) {
  const pixels = height / 2 / Math.tan(MathUtils.degToRad(camera.fov) / 2);
  // The diorama's view crops the top of the standing tower. Make room for no more than it shows.
  const edge = Math.min(width, height) / 2;
  const left = reach.left * pixels, right = reach.right * pixels;
  const top = Math.max(-edge, reach.top * pixels), bottom = Math.min(edge, reach.bottom * pixels);

  const beside: Box = { left: caption.right + gap, top: 0, right: width, bottom: height };
  const above: Box = { left: 0, top: 0, right: width, bottom: caption.top - gap };
  const [best, other] = [beside, above].map(space => {
    const scale = Math.min(1, (space.right - space.left) / (right - left), (space.bottom - space.top) / (bottom - top));
    return {
      scale,
      // Where the camera's axis meets the page.
      x: Math.min(Math.max(width / 2, space.left - left * scale), space.right - right * scale),
      y: Math.min(Math.max(height / 2, space.top - top * scale), space.bottom - bottom * scale),
    };
  });
  const { scale, x, y } = best.scale >= other.scale ? best : other;
  if (scale <= 0) camera.clearViewOffset();
  else camera.setViewOffset(width * scale, height * scale, width * scale / 2 - x, height * scale / 2 - y, width, height);
}
