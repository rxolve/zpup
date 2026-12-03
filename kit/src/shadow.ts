import type { Node } from '@zpup/core';
import { measure } from './measure.ts';
import { tidy } from './vector.ts';

/** Options for {@link shadow}. */
export interface ShadowOptions {
  /** The y of the ground. Default: the lowest point the node draws. */
  ground?: number;
  /** Default `"#00000026"`: black that lets most of the ground through. */
  color?: string;
  /** How large it is next to the node's width and depth. Default 1. */
  spread?: number;
}

/**
 * A flat ellipse on the ground under a node, or under several nodes together,
 * as wide and as deep as what they draw. It ties a thing to the ground, and a
 * thing in the air to the place it is above. Put it in the same parent,
 * before the node. Seen level it is edge-on and does not show: look down on
 * the scene, for example with `rotate: { x: -20 }`.
 *
 * What draws nothing gets an empty group, so the result can always be added.
 * @throws {ZpupValidationError} when a node is invalid.
 */
export function shadow(nodes: Node | readonly Node[], options: ShadowOptions = {}): Node {
  const extent = measure(nodes);
  if (!extent) return { type: 'group' };
  const spread = options.spread ?? 1;
  return {
    type: 'ellipse',
    translate: {
      x: tidy(extent.center.x),
      y: tidy(options.ground ?? extent.max.y),
      z: tidy(extent.center.z),
    },
    // Lying down, with its front up: the ellipse's y runs along z.
    rotate: { x: 90 },
    width: tidy(extent.size.x * spread),
    height: tidy(extent.size.z * spread),
    stroke: 0,
    fill: true,
    color: options.color ?? '#00000026',
  };
}
