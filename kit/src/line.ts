import type { GroupNode, Node, PathPoint, VectorInput } from '@zpup/core';
import { lookAt } from './look.ts';
import { lengthOf, minus, mix, point, tidy, type Vec, vec } from './vector.ts';

/** How many straight pieces a curve is cut into. */
const CURVE_STEPS = 24;

/** The points as a run of straight lines, and how far along it each corner is. */
function trail(points: readonly PathPoint[]): { corners: Vec[]; far: number[] } {
  const corners: Vec[] = [];
  for (const p of points) {
    if (typeof p !== 'object' || p === null) continue;
    if ('bezier' in p) {
      const from = corners[corners.length - 1];
      if (!from) {
        throw new RangeError(
          'points[0]: expected a plain point, received a curve. A line starts at a point.',
        );
      }
      const [c1, c2, end] = p.bezier.map(vec) as [Vec, Vec, Vec];
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS;
        const u = 1 - t;
        const along = (a: number, b: number, c: number, d: number) =>
          u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
        corners.push({
          x: along(from.x, c1.x, c2.x, end.x),
          y: along(from.y, c1.y, c2.y, end.y),
          z: along(from.z, c1.z, c2.z, end.z),
        });
      }
    } else {
      corners.push(vec(p));
    }
  }
  const far = [0];
  for (let i = 1; i < corners.length; i++) {
    far.push((far[i - 1] as number) + lengthOf(minus(corners[i] as Vec, corners[i - 1] as Vec)));
  }
  const length = far[far.length - 1] as number;
  if (corners.length < 2 || !(length > 0) || !Number.isFinite(length)) {
    throw new RangeError(
      'points: expected at least two points that are apart. A line needs somewhere to go.',
    );
  }
  return { corners, far };
}

/** The part of the line between two distances along it. One point when they are the same. */
function cut(corners: readonly Vec[], far: readonly number[], a: number, b: number): VectorInput[] {
  const out: Vec[] = [];
  for (let i = 1; i < corners.length; i++) {
    const start = far[i - 1] as number;
    const end = far[i] as number;
    if (end < a || end === start) continue;
    const p = corners[i - 1] as Vec;
    const q = corners[i] as Vec;
    if (out.length === 0) out.push(mix(p, q, Math.max(0, (a - start) / (end - start))));
    if (b <= end) {
      if (b > a) out.push(mix(p, q, Math.min(1, (b - start) / (end - start))));
      break;
    }
    out.push(q);
  }
  return out.map(point);
}

function size(options: object, key: string, fallback: number, least: number): number {
  const value = (options as Record<string, unknown>)[key] ?? fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < least) {
    throw new RangeError(
      `options.${key}: expected a number ${least === 0 ? 'from 0' : `of at least ${least}`}, received ${String(value)}.`,
    );
  }
  return value;
}

/** Options for {@link dashedLine}. */
export interface DashedLineOptions {
  /** How thick the line is, in scene units. Default 2. */
  stroke?: number;
  /** Default `"#333"`. */
  color?: string;
  /**
   * How long each dash looks, round ends included. Default 3 times the
   * stroke. At the stroke or under it, the dashes are dots.
   */
  dash?: number;
  /** The empty space between two dashes. Default twice the stroke. */
  gap?: number;
  /**
   * `false` keeps the dashes in their one color under `shading: "soft"` and
   * `"cel"`, which otherwise paint every dash as a tube. Default: as for any
   * `path`, shaded.
   */
  shade?: boolean;
}

/** The dashes of a line, between two distances along it. */
function dashes(
  corners: readonly Vec[],
  far: readonly number[],
  until: number,
  options: DashedLineOptions,
): Node[] {
  const stroke = size(options, 'stroke', 2, 0);
  const dash = size(options, 'dash', stroke * 3, 0);
  const gap = size(options, 'gap', stroke * 2, 0);
  // Along the middle of the line a dash is shorter by its two round ends, and a gap longer.
  const drawn = Math.max(0, dash - stroke);
  const space = gap + stroke;
  if (!(drawn + space > 0)) {
    throw new RangeError(
      'options: expected a dash, a gap or a stroke above 0, received 0 for all three.',
    );
  }
  // A dash at each end, and the gaps stretched or squeezed a little so that they fit:
  // one dash fewer when that would squeeze a gap to under half its size.
  let count = Math.max(1, Math.round((until + space) / (drawn + space)));
  while (count > 1 && (until - count * drawn) / (count - 1) < stroke + gap / 2) count--;
  const step = count > 1 ? (until - drawn) / (count - 1) : 0;
  const color = options.color;
  const look: { color?: string; shade?: boolean } = {};
  if (color !== undefined) look.color = color;
  if (options.shade !== undefined) look.shade = options.shade;
  const out: Node[] = [];
  for (let i = 0; i < count; i++) {
    const from = count > 1 ? i * step : 0;
    const to = count > 1 ? Math.min(until, from + drawn) : until;
    const points = cut(corners, far, Math.max(0, from), to);
    if (points.length === 0) continue;
    out.push({ type: 'path', path: points, stroke, ...look });
  }
  return out;
}

/**
 * A dashed or dotted line through the points, as a group of short lines: the
 * way something went, where it is going, or a line that is only thought. The
 * points are those of a `path`, curves included. A dash is at each end, and
 * the gaps give a little so that it comes out even.
 * @throws {RangeError} when the points are not a line, or a size is not a number from 0.
 */
export function dashedLine(
  points: readonly PathPoint[],
  options: DashedLineOptions = {},
): GroupNode {
  const { corners, far } = trail(points);
  return {
    type: 'group',
    children: dashes(corners, far, far[far.length - 1] as number, options),
  };
}

/** Options for {@link arrow}. */
export interface ArrowOptions {
  /** How thick the shaft is, in scene units. Default 2. */
  stroke?: number;
  /** Default `"#333"`. */
  color?: string;
  /** How wide the head is. Default 4 times the stroke. */
  head?: number;
  /** How long the head is. Default 1.25 times its width. */
  headLength?: number;
  /** A dashed shaft: `true`, or the `dash` and `gap` of {@link dashedLine}. */
  dashed?: boolean | { dash?: number; gap?: number };
  /**
   * `false` keeps the shaft in its one color under `shading: "soft"` and
   * `"cel"`, which otherwise paint it as a tube. The head is a cone, and
   * those shade its round side either way. Default: as for any `path`, shaded.
   */
  shade?: boolean;
}

/**
 * An arrow through the points with its tip at the last one, as a group: a
 * line and a `cone` for the head, so it is an arrow from every side. The
 * points are those of a `path`, curves included.
 * @throws {RangeError} when the points are not a line, or a size is not a number from 0.
 */
export function arrow(points: readonly PathPoint[], options: ArrowOptions = {}): GroupNode {
  const { corners, far } = trail(points);
  const length = far[far.length - 1] as number;
  const stroke = size(options, 'stroke', 2, 0);
  const head = size(options, 'head', stroke * 4, 0);
  const headLength = Math.min(size(options, 'headLength', head * 1.25, 0), length);
  const color = options.color ?? '#333';
  const tip = corners[corners.length - 1] as Vec;
  const neck = length - headLength;
  const children: Node[] = [];
  if (neck > 0) {
    if (options.dashed) {
      const { dash, gap } = options.dashed === true ? ({} as DashedLineOptions) : options.dashed;
      const pattern: DashedLineOptions = { stroke, color };
      if (dash !== undefined) pattern.dash = dash;
      if (gap !== undefined) pattern.gap = gap;
      if (options.shade !== undefined) pattern.shade = options.shade;
      children.push(...dashes(corners, far, neck, pattern));
    } else {
      const shaft: Node = { type: 'path', path: cut(corners, far, 0, neck), stroke, color };
      if (options.shade !== undefined) shaft.shade = options.shade;
      children.push(shaft);
    }
  }
  if (headLength > 0 && head > 0) {
    // Where the head starts: back along the line from the tip.
    const base = vec(cut(corners, far, neck, neck)[0]);
    const span = lengthOf(minus(tip, base));
    if (span > 0) {
      children.push({
        type: 'cone',
        translate: point(base),
        rotate: lookAt(base, tip),
        diameter: head,
        length: tidy(span),
        color,
        stroke: 0,
        shade: false,
      });
    }
  }
  return { type: 'group', children };
}
