import { compileScene, type Node, type RotationInput } from '@zpup/core';
import { frameBounds } from './bounds.ts';
import type { Vec } from './vector.ts';

/** The space a node takes up, from {@link measure}. */
export interface Extent {
  /** The least x, y and z it reaches: its left, its top and its far side. */
  min: Vec;
  /** The greatest x, y and z it reaches: its right, its bottom and its near side. */
  max: Vec;
  /** How wide (x), tall (y) and deep (z) it is. */
  size: Vec;
  /** The middle of the box around it. */
  center: Vec;
}

const FLAT = new Set(['path', 'ellipse', 'rect', 'polygon']);

/** The nodes with every flat shape shown from both sides, so that each view sees all of them. */
function bothSides(nodes: readonly Node[]): Node[] {
  return nodes.map((node) => {
    const copy = { ...node } as Node & { backface?: unknown };
    if (FLAT.has(copy.type) && copy.backface === false) delete copy.backface;
    if (copy.children) copy.children = bothSides(copy.children);
    return copy as Node;
  });
}

/**
 * The box around what a node draws, or several nodes together, strokes
 * included, in the coordinates the node is placed in: where its own
 * `translate`, `rotate` and `scale` put it inside its parent. Undefined when
 * it draws nothing.
 *
 * It is measured by drawing: the node is compiled from the front, from the
 * side and from above, so it agrees with the picture for every kind of node.
 * @throws {ZpupValidationError} when a node is invalid.
 */
export function measure(nodes: Node | readonly Node[]): Extent | undefined {
  const children = bothSides(Array.isArray(nodes) ? nodes : [nodes as Node]);
  // The image's middle is the origin, so with an image of 2 by 2 a point at x is drawn at x + 1.
  const seen = (rotate: RotationInput) => {
    const box = frameBounds(compileScene({ width: 2, height: 2, rotate, children }));
    return (
      box && { u0: box.x - 1, u1: box.x + box.width - 1, v0: box.y - 1, v1: box.y + box.height - 1 }
    );
  };
  // From the front: x across, y down. From the side: z across. From above: x across, z down.
  const front = seen({});
  const side = seen({ y: 90 });
  const above = seen({ x: -90 });
  if (!front || !side || !above) return undefined;
  const min = {
    x: Math.min(front.u0, above.u0),
    y: Math.min(front.v0, side.v0),
    z: Math.min(side.u0, above.v0),
  };
  const max = {
    x: Math.max(front.u1, above.u1),
    y: Math.max(front.v1, side.v1),
    z: Math.max(side.u1, above.v1),
  };
  return {
    min,
    max,
    size: { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z },
    center: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 },
  };
}
