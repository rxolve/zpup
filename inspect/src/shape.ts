/**
 * What one draw item covers on the image, in a form that answers "is this
 * point painted?": a circle for a dot, and for a path its curves cut into
 * short straight lines, with what is filled and how wide the stroke is.
 */
import type { DrawItem, PathItem } from '@zpup/core';

/** A box in image pixels. `x` and `y` are its upper left corner. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A point in image pixels. */
export interface Point {
  x: number;
  y: number;
}

/** The area an item paints: the box it fits in and a test for one point. */
export interface Cover {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  covers(x: number, y: number): boolean;
}

// An item is worked out once, however many questions are asked of its frame.
const covers = new WeakMap<DrawItem, Cover>();

/** The area an item paints. */
export function coverOf(item: DrawItem): Cover {
  let cover = covers.get(item);
  if (!cover) {
    cover = item.kind === 'dot' ? dotCover(item.x, item.y, item.radius) : pathCover(item);
    covers.set(item, cover);
  }
  return cover;
}

function dotCover(cx: number, cy: number, r: number): Cover {
  return {
    minX: cx - r,
    minY: cy - r,
    maxX: cx + r,
    maxY: cy + r,
    covers: (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r,
  };
}

/** One run of straight lines: x and y by turns. A closed run ends where it began. */
interface Run {
  points: number[];
  closed: boolean;
}

function pathCover(item: PathItem): Cover {
  const runs = flatten(item);
  const half = item.stroke / 2;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const { points } of runs) {
    for (let i = 0; i < points.length; i += 2) {
      minX = Math.min(minX, points[i] as number);
      maxX = Math.max(maxX, points[i] as number);
      minY = Math.min(minY, points[i + 1] as number);
      maxY = Math.max(maxY, points[i + 1] as number);
    }
  }
  const fill = item.fill;
  return {
    minX: minX - half,
    minY: minY - half,
    maxX: maxX + half,
    maxY: maxY + half,
    covers(x, y) {
      // Inside the filled area, by the nonzero rule SVG fills with. A run
      // that is left open is filled as if it were closed.
      let winding = 0;
      for (const { points, closed } of runs) {
        const n = points.length;
        const last = closed || fill ? n : n - 2;
        for (let i = 0; i < last; i += 2) {
          const x0 = points[i] as number;
          const y0 = points[i + 1] as number;
          const x1 = points[(i + 2) % n] as number;
          const y1 = points[(i + 3) % n] as number;
          const open = !closed && i === n - 2;
          // On the stroke: within half its width of the line, round at the ends.
          if (half > 0 && !open && nearSegment(x, y, x0, y0, x1, y1, half)) return true;
          if (!fill) continue;
          const side = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
          if (y0 <= y) {
            if (y1 > y && side > 0) winding++;
          } else if (y1 <= y && side < 0) {
            winding--;
          }
        }
      }
      return winding !== 0;
    },
  };
}

function nearSegment(
  x: number,
  y: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  reach: number,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((x - x0) * dx + (y - y0) * dy) / length));
  return (x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2 <= reach * reach;
}

/** The path's commands as runs of straight lines. */
function flatten(item: PathItem): Run[] {
  const runs: Run[] = [];
  let run: Run | undefined;
  let x = 0;
  let y = 0;
  for (const c of item.commands) {
    if (c.op === 'Z') {
      if (run) run.closed = true;
      continue;
    }
    if (c.op === 'M' || !run) {
      run = { points: [], closed: false };
      runs.push(run);
      if (c.op !== 'M') run.points.push(x, y);
    }
    if (c.op === 'C') {
      // Enough lines that a cell of a pixel or so cannot tell them from the curve.
      const span =
        Math.hypot(c.x1 - x, c.y1 - y) +
        Math.hypot(c.x2 - c.x1, c.y2 - c.y1) +
        Math.hypot(c.x - c.x2, c.y - c.y2);
      const steps = Math.min(48, Math.max(4, Math.ceil(span / 3)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const u = 1 - t;
        run.points.push(
          u * u * u * x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
          u * u * u * y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
        );
      }
    } else {
      run.points.push(c.x, c.y);
    }
    x = c.x;
    y = c.y;
  }
  // A run of one point still has a round end to its stroke.
  for (const r of runs)
    if (r.points.length === 2) r.points.push(r.points[0] as number, r.points[1] as number);
  return runs;
}
