/**
 * The picture as a grid of cells, each holding the item that shows there.
 * A frame's items are already in paint order, back to front, so painting
 * them onto the grid in that order leaves in each cell the one on top. The
 * questions about what shows are then counts over the cells.
 */
import type { Frame } from '@zpup/core';
import { type Cover, coverOf } from './shape.ts';

/** Options for the functions that sample the picture on a grid. */
export interface InspectOptions {
  /**
   * The size of one cell of the grid, in pixels. Each cell is sampled at its
   * middle, so a detail smaller than a cell can be missed and areas are
   * exact to about a cell along each edge. Smaller cells are more exact and
   * slower. Default: 1, or more for a large image, so that its longer side
   * has at most 512 cells.
   */
  cell?: number;
}

export interface Grid {
  /** The size of a cell in pixels. */
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  /** For each cell, row by row, the index of the item that shows there, or -1 for none. */
  readonly top: Int32Array;
  /** What each item covers, by its index in the frame. */
  readonly covers: readonly Cover[];
}

/** The cell size to use for a frame. */
export function cellOf(frame: Frame, options: InspectOptions): number {
  const cell = options.cell;
  if (cell === undefined) return Math.max(1, Math.max(frame.width, frame.height) / 512);
  if (typeof cell !== 'number' || !Number.isFinite(cell) || cell <= 0) {
    const received = typeof cell === 'string' ? `"${cell}"` : String(cell);
    throw new RangeError(
      `options.cell: expected a number above 0, received ${received}. Use 1 for a cell of one pixel.`,
    );
  }
  return cell;
}

/** Paints a frame's items onto a grid, back to front. */
export function paint(frame: Frame, cell: number): Grid {
  const columns = Math.ceil(frame.width / cell);
  const rows = Math.ceil(frame.height / cell);
  const top = new Int32Array(columns * rows).fill(-1);
  const covers = frame.items.map(coverOf);
  for (const [i, cover] of covers.entries()) {
    eachCell(cover, cell, 0, 0, columns, rows, (c, r) => {
      top[r * columns + c] = i;
    });
  }
  return { cell, columns, rows, top, covers };
}

/**
 * Calls `hit` for every cell, from column `c0` and row `r0` up to but not
 * including `c1` and `r1`, whose middle the cover paints.
 */
export function eachCell(
  cover: Cover,
  cell: number,
  c0: number,
  r0: number,
  c1: number,
  r1: number,
  hit: (column: number, row: number) => void,
): void {
  const fromC = Math.max(c0, Math.floor(cover.minX / cell));
  const toC = Math.min(c1, Math.ceil(cover.maxX / cell));
  const fromR = Math.max(r0, Math.floor(cover.minY / cell));
  const toR = Math.min(r1, Math.ceil(cover.maxY / cell));
  for (let r = fromR; r < toR; r++) {
    const y = (r + 0.5) * cell;
    for (let c = fromC; c < toC; c++) {
      if (cover.covers((c + 0.5) * cell, y)) hit(c, r);
    }
  }
}
