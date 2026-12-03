import type { Node } from '@zpup/core';
import { type Extent, measure } from './measure.ts';
import { type Vec, vec } from './vector.ts';

/**
 * Where a node goes along one axis, next to another one.
 *
 * - `before`: wholly on the lower side, touching. On x that is to the left, on y above, on z behind.
 * - `start`: their lower sides level: left edges on x, tops on y, far sides on z.
 * - `center`: their middles level.
 * - `end`: their upper sides level: right edges on x, bottoms on y, near sides on z.
 * - `after`: wholly on the upper side, touching. On x that is to the right, on y below, on z in front.
 */
export type Spot = 'before' | 'start' | 'center' | 'end' | 'after';

/** Options for {@link place}. An axis that is left out is not moved along. */
export interface PlaceOptions {
  x?: Spot;
  y?: Spot;
  z?: Spot;
  /** Space to leave between the two for `before` and `after`, in scene units. Default 0. */
  gap?: number;
}

const AXES = ['x', 'y', 'z'] as const;
type Axis = (typeof AXES)[number];
const SPOTS: readonly string[] = ['before', 'start', 'center', 'end', 'after'];

const isExtent = (value: unknown): value is Extent =>
  typeof value === 'object' && value !== null && 'min' in value && 'max' in value;

/** The space something takes up. What draws nothing is a point: where its `translate` puts it. */
function extentOf(target: Node | readonly Node[] | Extent): Extent {
  if (isExtent(target)) return target;
  const found = measure(target);
  if (found) return found;
  const at: Vec = Array.isArray(target) ? vec(undefined) : vec((target as Node).translate);
  return { min: at, max: at, size: vec(undefined), center: at };
}

function spotOf(options: object, axis: Axis, allowed: readonly string[]): Spot | undefined {
  const spot = (options as Record<string, unknown>)[axis];
  if (spot === undefined) return undefined;
  if (typeof spot !== 'string' || !allowed.includes(spot)) {
    throw new RangeError(
      `options.${axis}: expected ${allowed.map((s) => `"${s}"`).join(', ')}, received ${JSON.stringify(spot)}.`,
    );
  }
  return spot as Spot;
}

function gapOf(options: { gap?: number }): number {
  const gap = options.gap ?? 0;
  if (typeof gap !== 'number' || !Number.isFinite(gap)) {
    throw new RangeError(`options.gap: expected a number, received ${String(gap)}.`);
  }
  return gap;
}

/** How far to move along one axis for the node to be at that spot. */
function shift(spot: Spot, node: Extent, base: Extent, axis: Axis, gap: number): number {
  switch (spot) {
    case 'before':
      return base.min[axis] - gap - node.max[axis];
    case 'start':
      return base.min[axis] - node.min[axis];
    case 'center':
      return base.center[axis] - node.center[axis];
    case 'end':
      return base.max[axis] - node.max[axis];
    case 'after':
      return base.max[axis] + gap - node.min[axis];
  }
}

function moved<T extends Node>(node: T, by: Vec): T {
  if (by.x === 0 && by.y === 0 && by.z === 0) return node;
  const from = vec(node.translate);
  return { ...node, translate: { x: from.x + by.x, y: from.y + by.y, z: from.z + by.z } };
}

/**
 * The node moved next to another one: on top of it, to its left, with their
 * bottoms level and so on, by what both of them draw. Only `translate`
 * changes. `base` is a node, several nodes taken together, or a space that
 * {@link measure} returned. Both are measured in the same coordinates, so they
 * are children of the same parent.
 *
 * `place(cup, table, { x: 'center', y: 'before', z: 'center' })` stands the
 * cup on the middle of the table: y points down, so `before` on y is above.
 * @throws {RangeError} when an option is not one it knows.
 * @throws {ZpupValidationError} when a node is invalid.
 */
export function place<T extends Node>(
  node: T,
  base: Node | readonly Node[] | Extent,
  options: PlaceOptions,
): T {
  const gap = gapOf(options);
  const spots = AXES.map((axis) => spotOf(options, axis, SPOTS));
  if (spots.every((spot) => spot === undefined)) return node;
  const from = extentOf(node);
  const to = extentOf(base);
  const by = { x: 0, y: 0, z: 0 };
  AXES.forEach((axis, i) => {
    const spot = spots[i];
    if (spot) by[axis] = shift(spot, from, to, axis, gap);
  });
  return moved(node, by);
}

/** Options for {@link arrange}. */
export interface ArrangeOptions {
  /** The axis the row runs along. Default `"x"`: from left to right. */
  axis?: Axis;
  /** Space between one node and the next, in scene units. Default 0. */
  gap?: number;
  /** Where the middle of the row is on its axis. Default 0. */
  at?: number;
  /** On another axis than the row's: line every node up with the first one. */
  x?: 'start' | 'center' | 'end';
  y?: 'start' | 'center' | 'end';
  z?: 'start' | 'center' | 'end';
}

/**
 * The nodes in a row, one after another by what they draw, with the row's
 * middle at 0 on its axis. Only each `translate` changes, and only along the
 * row unless another axis is named: `{ y: 'end' }` stands them on one ground.
 * @throws {RangeError} when an option is not one it knows.
 * @throws {ZpupValidationError} when a node is invalid.
 */
export function arrange<T extends Node>(nodes: readonly T[], options: ArrangeOptions = {}): T[] {
  const axis = options.axis ?? 'x';
  if (!AXES.includes(axis)) {
    throw new RangeError(
      `options.axis: expected "x", "y" or "z", received ${JSON.stringify(axis)}.`,
    );
  }
  const gap = gapOf(options);
  const at = options.at ?? 0;
  if (typeof at !== 'number' || !Number.isFinite(at)) {
    throw new RangeError(`options.at: expected a number, received ${String(at)}.`);
  }
  const across = AXES.filter((a) => a !== axis).map(
    (a) => [a, spotOf(options, a, ['start', 'center', 'end'])] as const,
  );
  const extents = nodes.map(extentOf);
  const first = extents[0];
  if (!first) return [];
  const length = extents.reduce((sum, e) => sum + e.size[axis], 0) + gap * (nodes.length - 1);
  let cursor = at - length / 2;
  return nodes.map((node, i) => {
    const extent = extents[i] as Extent;
    const by = { x: 0, y: 0, z: 0 };
    by[axis] = cursor - extent.min[axis];
    cursor += extent.size[axis] + gap;
    for (const [a, spot] of across) {
      if (spot) by[a] = shift(spot, extent, first, a, 0);
    }
    return moved(node, by);
  });
}
