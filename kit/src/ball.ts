import type { GroupNode, Node, VectorInput } from '@zpup/core';
import { vec } from './vector.ts';

/** Options for {@link onBall}. */
export interface OnBallOptions {
  /** The ball's diameter: the `stroke` of its dot. */
  diameter: number;
  /** Degrees around the ball toward the right (+x), from the point that faces +z. Default 0. */
  right?: number;
  /** Degrees around the ball toward the top (-y). Default 0. */
  up?: number;
  /**
   * How far above the surface, in scene units. Negative sinks it in. Default:
   * just outside for a flat shape (0.5, and half its stroke), where it does
   * not cut into the ball, and 0 for anything else.
   */
  lift?: number;
  /** The middle of the ball. Default the origin. */
  center?: VectorInput;
}

const FLAT = new Set(['path', 'ellipse', 'rect', 'polygon']);

/**
 * A detail put on the surface of a ball, lying flat on it and facing out: an
 * eye, a cheek, a button, a spot. Angles say where, as on a globe, so nobody
 * has to work out x, y and z on a sphere. `right: 25, up: 10` is to the right
 * of the point that faces +z and a little above it.
 *
 * It returns a group that holds the detail, to put next to the ball: in the
 * same parent, so that they turn together. The detail's own `translate` and
 * `rotate` still apply, on the surface: `rotate: { z: 30 }` spins it in place.
 *
 * A flat shape that does not set `backface` gets `backface: false`. It then
 * goes out of sight exactly when it turns edge-on at the rim of the ball,
 * where it would stick out otherwise. Color on a ball that turns is best a
 * flat, filled shape with `stroke: 0`: a dot cuts into the ball and jumps
 * from in front of it to behind it.
 * @throws {RangeError} when `diameter` is not a number from 0, or `lift` is not a number.
 */
export function onBall(detail: Node, options: OnBallOptions): GroupNode {
  const { diameter } = options;
  if (typeof diameter !== 'number' || !(diameter >= 0) || !Number.isFinite(diameter)) {
    throw new RangeError(
      `options.diameter: expected a number from 0, received ${String(diameter)}. It is the "stroke" of the ball's dot.`,
    );
  }
  const flat = FLAT.has(detail.type);
  const stroke = (detail as { stroke?: unknown }).stroke;
  const lift = options.lift ?? (flat ? 0.5 + (typeof stroke === 'number' ? stroke : 1) / 2 : 0);
  if (typeof lift !== 'number' || !Number.isFinite(lift)) {
    throw new RangeError(`options.lift: expected a number, received ${String(lift)}.`);
  }
  const own = vec(detail.translate);
  const placed = {
    ...detail,
    translate: { ...detail.translate, z: own.z + diameter / 2 + lift },
  } as Node & { backface?: unknown };
  if (flat && placed.backface === undefined) placed.backface = false;
  const out: GroupNode = { type: 'group' };
  if (options.center) out.translate = options.center;
  out.rotate = { x: options.up ?? 0, y: options.right ?? 0 };
  out.children = [placed as Node];
  return out;
}
