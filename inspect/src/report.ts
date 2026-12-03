import type { Frame } from '@zpup/core';
import { cellOf, eachCell, type InspectOptions, paint } from './paint.ts';
import type { Box, Cover, Point } from './shape.ts';

/** What {@link inspectFrame} says about one node. */
export interface NodeReport {
  /**
   * The box around everything the node draws, hidden parts and parts outside
   * the image included. Worked out from the shapes themselves, not the grid.
   */
  bounds: Box;
  /** The area the node's shapes cover by themselves, in square pixels, whether or not it shows. */
  drawn: number;
  /** The area of the node that shows in the picture, in square pixels. */
  visible: number;
  /**
   * `visible` as a part of `drawn`, from 0 to 1: 1 when nothing is in front
   * of the node and all of it is inside the image, 0 when none of it shows.
   */
  fraction: number;
  /** The box around the part that shows. Undefined when none does. */
  visibleBounds: Box | undefined;
  /** The middle of the part that shows: the average of its points. Undefined when none does. */
  center: Point | undefined;
}

/** The most cells one node's own area is counted on. A larger node is sampled more coarsely. */
const NODE_CELLS = 1 << 20;

/**
 * For every node of a frame that has an id: how much of it shows and where
 * it is. A node counts everything drawn for it, the nodes inside it
 * included. A part of the node in front of another part of it hides
 * nothing: only other nodes and the edge of the image do.
 *
 * The frame has to come from a scene compiled as it is drawn. Nodes that
 * share an id are reported as one, and a node that draws nothing is not in
 * the map. The silhouette line of `outline` is not a node and is left out.
 * @throws {RangeError} when `options.cell` is not a number above 0.
 */
export function inspectFrame(frame: Frame, options: InspectOptions = {}): Map<string, NodeReport> {
  const grid = paint(frame, cellOf(frame, options));
  const { cell, columns, top, covers } = grid;

  interface Tally {
    covers: Cover[];
    cells: number;
    sumC: number;
    sumR: number;
    minC: number;
    maxC: number;
    minR: number;
    maxR: number;
  }
  const tallies = new Map<string, Tally>();
  // An id that is on a node and on one inside it counts once.
  const ids = frame.items.map((item) => [...new Set(item.nodePath)]);
  for (const [i, own] of ids.entries()) {
    for (const id of own) {
      let tally = tallies.get(id);
      if (!tally) {
        tally = {
          covers: [],
          cells: 0,
          sumC: 0,
          sumR: 0,
          minC: columns,
          maxC: -1,
          minR: grid.rows,
          maxR: -1,
        };
        tallies.set(id, tally);
      }
      tally.covers.push(covers[i] as Cover);
    }
  }

  for (let k = 0; k < top.length; k++) {
    const i = top[k] as number;
    if (i < 0) continue;
    const c = k % columns;
    const r = (k - c) / columns;
    for (const id of ids[i] as string[]) {
      const tally = tallies.get(id) as Tally;
      tally.cells++;
      tally.sumC += c;
      tally.sumR += r;
      tally.minC = Math.min(tally.minC, c);
      tally.maxC = Math.max(tally.maxC, c);
      tally.minR = Math.min(tally.minR, r);
      tally.maxR = Math.max(tally.maxR, r);
    }
  }

  const reports = new Map<string, NodeReport>();
  for (const [id, tally] of tallies) {
    const bounds = boundsOf(tally.covers);
    const drawn = ownArea(tally.covers, bounds, cell);
    const visible = tally.cells * cell * cell;
    const shows = tally.cells > 0;
    reports.set(id, {
      bounds,
      drawn,
      visible,
      // The two are counted on grids that can differ for a very large node.
      fraction: drawn > 0 ? Math.min(1, visible / drawn) : 0,
      visibleBounds: shows
        ? {
            x: tally.minC * cell,
            y: tally.minR * cell,
            width: Math.min(frame.width, (tally.maxC + 1) * cell) - tally.minC * cell,
            height: Math.min(frame.height, (tally.maxR + 1) * cell) - tally.minR * cell,
          }
        : undefined,
      center: shows
        ? { x: (tally.sumC / tally.cells + 0.5) * cell, y: (tally.sumR / tally.cells + 0.5) * cell }
        : undefined,
    });
  }
  return reports;
}

function boundsOf(covers: readonly Cover[]): Box {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const cover of covers) {
    minX = Math.min(minX, cover.minX);
    minY = Math.min(minY, cover.minY);
    maxX = Math.max(maxX, cover.maxX);
    maxY = Math.max(maxY, cover.maxY);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * The area the covers paint together, wherever they are: each cell counts
 * once however many of them paint it. The cells line up with the image's
 * grid, so inside the image this counts the same cells that painting does.
 */
function ownArea(covers: readonly Cover[], bounds: Box, cell: number): number {
  let size = cell;
  const span = () => ({
    c0: Math.floor(bounds.x / size),
    c1: Math.ceil((bounds.x + bounds.width) / size),
    r0: Math.floor(bounds.y / size),
    r1: Math.ceil((bounds.y + bounds.height) / size),
  });
  let at = span();
  const count = (at.c1 - at.c0) * (at.r1 - at.r0);
  if (count > NODE_CELLS) {
    size *= Math.sqrt(count / NODE_CELLS);
    at = span();
  }
  const { c0, c1, r0, r1 } = at;
  const columns = c1 - c0;
  const seen = new Uint8Array(columns * (r1 - r0));
  let cells = 0;
  for (const cover of covers) {
    eachCell(cover, size, c0, r0, c1, r1, (c, r) => {
      const k = (r - r0) * columns + (c - c0);
      if (seen[k] === 0) {
        seen[k] = 1;
        cells++;
      }
    });
  }
  return cells * size * size;
}
