import type { Scene } from '@zpup/core';
import { sceneBounds } from './bounds.ts';
import { times, turnedBack, turnOf, vec } from './vector.ts';

/** Options for {@link fitScene} and {@link fitScenes}. */
export interface FitOptions {
  /**
   * Empty space to leave on every side, in pixels. Default: 3% of the
   * image's shorter side.
   */
  margin?: number;
}

/**
 * The scene with its drawing moved to the middle of the image and sized to
 * fill it, with a margin and nothing cut off. `zoom` is changed, and the
 * children are put in one group that is moved, so that the group's
 * `translate` says how far.
 *
 * Fit a scene last: its children are one level further down afterward, so a
 * path such as `children[0]` names the new group. Paths that start at an id
 * are not affected.
 * @throws {RangeError} when the margin leaves no room.
 * @throws {ZpupValidationError} when the scene is invalid.
 */
export function fitScene(scene: Scene, options: FitOptions = {}): Scene {
  return fitScenes([scene], options)[0] as Scene;
}

/**
 * Fits several scenes of the same size with one frame: the smallest that
 * holds every one of them. Each is moved and sized by the same amount on the
 * image, so a thing that is in the same place in two of them stays in the
 * same place. For the poses of a walk, or one scene seen from several sides.
 * @throws {RangeError} when the scenes differ in size, or the margin leaves no room.
 * @throws {ZpupValidationError} when a scene is invalid.
 */
export function fitScenes(scenes: readonly Scene[], options: FitOptions = {}): Scene[] {
  const first = scenes[0];
  if (!first) return [];
  const { width, height } = first;
  for (const s of scenes) {
    if (s.width !== width || s.height !== height) {
      throw new RangeError(
        `scenes: expected scenes of the same size, received ${width}x${height} and ${s.width}x${s.height}. Give every scene the same width and height.`,
      );
    }
  }
  const margin = options.margin ?? Math.min(width, height) * 0.03;
  if (typeof margin !== 'number' || !(margin >= 0) || margin * 2 >= Math.min(width, height)) {
    throw new RangeError(
      `options.margin: expected a number from 0 to under half the image's shorter side (${Math.min(width, height) / 2}), received ${margin}.`,
    );
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const s of scenes) {
    const box = sceneBounds(s);
    if (!box) continue;
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }
  // Nothing is drawn in any of them: there is nothing to fit.
  if (minX > maxX) return [...scenes];

  const grow = Math.min(
    (width - 2 * margin) / Math.max(maxX - minX, 1e-6),
    (height - 2 * margin) / Math.max(maxY - minY, 1e-6),
  );
  // How far the drawing's middle is from the image's, on the image.
  const shift = { x: width / 2 - (minX + maxX) / 2, y: height / 2 - (minY + maxY) / 2, z: 0 };
  return scenes.map((s) => {
    const zoom = s.zoom ?? 1;
    // The same move in the scene's own directions, before the view turns it.
    const move = turnedBack(turnOf(s.rotate), times(shift, 1 / zoom));
    return {
      ...s,
      zoom: zoom * grow,
      children: [{ type: 'group', translate: vec(move), children: s.children }],
    };
  });
}
