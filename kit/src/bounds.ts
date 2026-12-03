import { compileScene, type Frame, type Scene } from '@zpup/core';

/** A box in image pixels. `x` and `y` are its upper left corner. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The part of the image a scene draws on, strokes and the line of `outline`
 * included, whether or not it is inside the image. Curves are measured where
 * they run, not by their control points. Undefined when the scene draws
 * nothing.
 * @throws {ZpupValidationError} when the scene is invalid.
 */
export function sceneBounds(scene: Scene): Box | undefined {
  return frameBounds(compileScene(scene));
}

/** {@link sceneBounds} for a scene that is already compiled. */
export function frameBounds(frame: Frame): Box | undefined {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const line = frame.outline?.width ?? 0;
  const reach = (x: number, y: number, r: number) => {
    minX = Math.min(minX, x - r);
    maxX = Math.max(maxX, x + r);
    minY = Math.min(minY, y - r);
    maxY = Math.max(maxY, y + r);
  };
  for (const item of frame.items) {
    if (item.kind === 'dot') {
      reach(item.x, item.y, item.radius + line);
      continue;
    }
    // A path with neither stroke nor fill draws nothing.
    if (item.stroke === 0 && !item.fill) continue;
    const r = item.stroke / 2 + line;
    let x = 0;
    let y = 0;
    for (const c of item.commands) {
      if (c.op === 'Z') continue;
      if (c.op === 'C') {
        // Where the curve turns back along x or along y is where it reaches furthest.
        for (const t of [...turns(x, c.x1, c.x2, c.x), ...turns(y, c.y1, c.y2, c.y)]) {
          reach(along(x, c.x1, c.x2, c.x, t), along(y, c.y1, c.y2, c.y, t), r);
        }
      }
      reach(c.x, c.y, r);
      x = c.x;
      y = c.y;
    }
  }
  return minX > maxX ? undefined : { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** A cubic curve's value at `t`, for one coordinate. */
function along(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

/** Where between its ends a cubic curve stops moving along one coordinate. */
function turns(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const found: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) found.push(-c / b);
  } else {
    const root = b * b - 4 * a * c;
    if (root >= 0) {
      found.push((-b + Math.sqrt(root)) / (2 * a), (-b - Math.sqrt(root)) / (2 * a));
    }
  }
  return found.filter((t) => t > 0 && t < 1);
}
