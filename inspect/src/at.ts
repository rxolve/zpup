import type { Frame } from '@zpup/core';
import { coverOf } from './shape.ts';

/**
 * The node that shows at a point of the picture, as the ids of the nodes it
 * sits in and its own, outermost first: what `nodePath` holds for the item
 * on top there. An empty list means a shape shows there and neither it nor
 * a node around it has an id. Undefined means nothing is drawn there, or
 * the point is outside the image.
 *
 * The point is tested against the shapes themselves, not a grid. The
 * silhouette line of `outline` is not a shape and is not found.
 */
export function nodeAt(frame: Frame, x: number, y: number): readonly string[] | undefined {
  if (!(x >= 0 && x <= frame.width && y >= 0 && y <= frame.height)) return undefined;
  for (let i = frame.items.length - 1; i >= 0; i--) {
    const item = frame.items[i] as Frame['items'][number];
    const cover = coverOf(item);
    if (x < cover.minX || x > cover.maxX || y < cover.minY || y > cover.maxY) continue;
    if (cover.covers(x, y)) return item.nodePath;
  }
  return undefined;
}
