import type { Node, RotationInput, VectorInput } from '@zpup/core';
import { anglesOf, lengthOf, minus, product, type Turn, turnOf, undone, vec } from './vector.ts';

/** A direction of a node's own: one of its axes, or the other way along it. */
export type AxisName = 'x' | 'y' | 'z' | '-x' | '-y' | '-z';

/** Options for {@link lookAt}. */
export interface LookAtOptions {
  /**
   * Which of the node's own directions to point at the target. Default
   * `"z"`: the way a face looks, and the way the tip of a `cone` and the
   * front of a `cylinder` point. The top of a `pyramid` is `"-y"`.
   */
  axis?: AxisName;
  /** Degrees to turn the node about that direction afterward. Default 0. */
  roll?: number;
}

// The turn that takes each direction to +z.
const TO_Z: Record<AxisName, RotationInput> = {
  z: {},
  '-z': { y: 180 },
  x: { y: -90 },
  '-x': { y: 90 },
  y: { x: 90 },
  '-y': { x: -90 },
};

/**
 * The `rotate` that points a node at a place: its head at the ball, an arrow
 * at its target, a spotlight at the stage. `from` is where the node is (its
 * `translate`) and `to` is the place, both in the coordinates of the node's
 * parent.
 * @throws {RangeError} when the two points are the same, or `axis` is not one it knows.
 */
export function lookAt(
  from: VectorInput | undefined,
  to: VectorInput | undefined,
  options: LookAtOptions = {},
): Required<RotationInput> {
  const axis = options.axis ?? 'z';
  if (!Object.hasOwn(TO_Z, axis)) {
    throw new RangeError(
      `options.axis: expected "x", "y", "z", "-x", "-y" or "-z", received ${JSON.stringify(axis)}.`,
    );
  }
  const way = minus(vec(to), vec(from));
  const far = lengthOf(way);
  if (!(far > 0) || !Number.isFinite(far)) {
    throw new RangeError(
      'lookAt: expected two different points, received the same one twice. There is no direction from a point to itself.',
    );
  }
  // +z turned by { x, y } points along (sin y, -sin x cos y, cos x cos y).
  const pointing = turnOf({
    x: (Math.atan2(-way.y, way.z) * 180) / Math.PI,
    y: (Math.asin(Math.max(-1, Math.min(1, way.x / far))) * 180) / Math.PI,
  });
  const whole = product(product(pointing, turnOf({ z: options.roll ?? 0 })), turnOf(TO_Z[axis]));
  return anglesOf(whole);
}

/**
 * The node turned to face the viewer of a scene, whatever the scene's
 * `rotate`: a label, a speech bubble, a highlight, a flat sticker. Pass the
 * scene's `rotate`, and after it the `rotate` of each node the node sits in,
 * outermost first. The node's own `rotate` then turns it on the image: its
 * `z` is the angle it is drawn at.
 *
 * The result holds for that view. For a scene that turns, do it again for
 * every picture.
 */
export function billboard<T extends Node>(node: T, ...views: (RotationInput | undefined)[]): T {
  const seen = views.reduce<Turn>((all, view) => product(all, turnOf(view)), turnOf(undefined));
  return { ...node, rotate: anglesOf(product(undone(seen), turnOf(node.rotate))) };
}
