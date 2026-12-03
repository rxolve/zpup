import type { Frame } from '@zpup/core';
import { cellOf, type InspectOptions, paint } from './paint.ts';
import type { Box } from './shape.ts';

/** Where two pictures differ, from {@link compareFrames}. */
export interface FrameDifference {
  /** The area where the two pictures show a different color, in square pixels. */
  area: number;
  /** `area` as a part of the whole image, from 0 to 1. */
  fraction: number;
  /** The box around every place that differs. Undefined when the pictures agree. */
  bounds: Box | undefined;
  /**
   * The nodes that show where the pictures differ, in either of them, each
   * with how much of the differing area it shows on, largest first. A node
   * that moved shows where it was and where it is now.
   */
  nodes: { id: string; area: number }[];
}

/**
 * Compares what two frames of the same size show, cell by cell: the color
 * on top in one against the color on top in the other, or the background
 * where nothing is drawn. A change that is hidden behind something in both
 * pictures is no difference.
 *
 * Colors are compared as the scenes write them, and it is the flat color
 * that is compared: the tones soft and cel shading add inside a shape are
 * not looked at, and neither is the silhouette line of `outline`.
 * @throws {RangeError} when the frames differ in size, or `options.cell` is not a number above 0.
 */
export function compareFrames(a: Frame, b: Frame, options: InspectOptions = {}): FrameDifference {
  if (a.width !== b.width || a.height !== b.height) {
    throw new RangeError(
      `frames: expected two frames of the same size, received ${a.width}x${a.height} and ${b.width}x${b.height}. Give both scenes the same width and height.`,
    );
  }
  const cell = cellOf(a, options);
  const one = paint(a, cell);
  const other = paint(b, cell);
  const { columns } = one;
  let cells = 0;
  let minC = columns;
  let maxC = -1;
  let minR = one.rows;
  let maxR = -1;
  const counts = new Map<string, number>();
  for (let k = 0; k < one.top.length; k++) {
    const ia = one.top[k] as number;
    const ib = other.top[k] as number;
    const itemA = ia < 0 ? undefined : a.items[ia];
    const itemB = ib < 0 ? undefined : b.items[ib];
    if ((itemA ? itemA.color : a.background) === (itemB ? itemB.color : b.background)) continue;
    cells++;
    const c = k % columns;
    const r = (k - c) / columns;
    minC = Math.min(minC, c);
    maxC = Math.max(maxC, c);
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
    for (const id of new Set([...(itemA?.nodePath ?? []), ...(itemB?.nodePath ?? [])])) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const area = cells * cell * cell;
  return {
    area,
    fraction: Math.min(1, area / (a.width * a.height)),
    bounds:
      cells > 0
        ? {
            x: minC * cell,
            y: minR * cell,
            width: Math.min(a.width, (maxC + 1) * cell) - minC * cell,
            height: Math.min(a.height, (maxR + 1) * cell) - minR * cell,
          }
        : undefined,
    nodes: [...counts]
      .map(([id, n]) => ({ id, area: n * cell * cell }))
      .sort((p, q) => q.area - p.area || (p.id < q.id ? -1 : 1)),
  };
}
