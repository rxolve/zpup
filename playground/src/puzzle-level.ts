/**
 * A level of the view puzzle: a scene whose parts are pushed apart along the
 * line of sight of one view, the answer. From the answer the parts make the
 * picture again, and so they do, mirrored, from straight behind it, along
 * the same line. From any other view they are scattered.
 *
 * The projection is orthographic, so a part moved along the line of sight of
 * a view stays where it was on screen at that view. What can change is which
 * part is painted over which where two of them overlap. So the parts are
 * moved in an order: a part that covered another in the picture is kept
 * wholly in front of it. The picture at the answer is then compared with the
 * finished one, and the best of several tries is kept.
 */
import { compileScene, type Frame, type Node, type Scene } from '@zpup/core';
import { compareFrames } from '@zpup/inspect';
import { wrapDegrees } from './view.ts';

/** A view: the scene's `rotate.x` (tilt) and `rotate.y` (turn), in degrees. */
export interface Turn {
  readonly x: number;
  readonly y: number;
}

interface Vec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** What a level is made from. */
export interface LevelSpec {
  /** The finished picture. Its `rotate` is ignored. */
  readonly scene: Scene;
  /** The view from which the parts make the picture. */
  readonly answer: Turn;
  /**
   * The parts, each the ids of nodes that move together, siblings in one
   * group. A node without an id goes with the sibling before it, so the
   * shine on an eye stays on the eye.
   */
  readonly parts: readonly (readonly string[])[];
  /** Ids of nodes left out until the picture is found, such as a shadow on the ground. */
  readonly hidden?: readonly string[];
}

/** A level ready to play. */
export interface Level {
  readonly spec: LevelSpec;
  /** How far each part is moved toward the viewer at the answer, in scene units. */
  readonly offsets: readonly number[];
  /** The area that differs from the finished picture at the answer, in square pixels. */
  readonly difference: number;
}

/**
 * The direction toward the viewer at a view, in the scene's coordinates.
 * Moving a point along it leaves the point where it is on screen.
 */
export function viewAxis(turn: Turn): Vec {
  const [sx, cx] = sinCos(turn.x);
  const [sy, cy] = sinCos(turn.y);
  // The third row of the view's rotation, Rx * Ry: screen depth, growing toward the viewer.
  return { x: -cx * sy, y: sx, z: cx * cy };
}

function sinCos(degrees: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;
  return [Math.sin(radians), Math.cos(radians)];
}

/** An id that names the group a part moves in. */
export function partId(index: number): string {
  return `part-${index}`;
}

/**
 * The scene with each part in a group moved by its offset along the answer's
 * line of sight, seen from `turn`. Without `withHidden` the hidden nodes are
 * left out. `progress` scales every offset: 1 is the level as it is played,
 * 0 the finished picture.
 */
export function levelScene(
  spec: LevelSpec,
  offsets: readonly number[],
  turn: Turn,
  options: { progress?: number; withHidden?: boolean } = {},
): Scene {
  const axis = viewAxis(spec.answer);
  const progress = options.progress ?? 1;
  const hidden = new Set(options.withHidden ? [] : (spec.hidden ?? []));
  const partOf = new Map<string, number>();
  spec.parts.forEach((ids, k) => {
    for (const id of ids) partOf.set(id, k);
  });
  const regroup = (children: readonly Node[]): Node[] => {
    const out: Node[] = [];
    const groups = new Map<number, Node[]>();
    // The id a node goes with: its own, or the one before it.
    let owner: string | undefined;
    for (const child of children) {
      owner = child.id ?? owner;
      if (owner !== undefined && hidden.has(owner)) continue;
      const k = owner === undefined ? undefined : partOf.get(owner);
      if (k === undefined) {
        out.push(
          child.type === 'group' ? { ...child, children: regroup(child.children ?? []) } : child,
        );
        continue;
      }
      const members = groups.get(k);
      if (members) {
        members.push(child);
        continue;
      }
      const list = [child];
      groups.set(k, list);
      const move = (offsets[k] ?? 0) * progress;
      out.push({
        type: 'group',
        id: partId(k),
        translate: { x: axis.x * move, y: axis.y * move, z: axis.z * move },
        children: list,
      });
    }
    return out;
  };
  return {
    ...spec.scene,
    rotate: { x: turn.x, y: turn.y, z: 0 },
    children: regroup(spec.scene.children),
  };
}

/**
 * How far each part reaches along a direction: the nearest and the farthest
 * of its points, by their distance along it, with the width of each shape.
 * Only dots and paths are measured, under groups that are moved and not
 * turned or scaled.
 */
export function partDepths(spec: LevelSpec, axis: Vec): { near: number; far: number }[] {
  const depths = spec.parts.map(() => ({ near: Infinity, far: -Infinity }));
  const scene = levelScene(spec, [], spec.answer, { withHidden: false });
  const along = (p: Vec) => p.x * axis.x + p.y * axis.y + p.z * axis.z;
  const visit = (node: Node, origin: Vec, part: number | undefined): void => {
    if ('rotate' in node && node.rotate !== undefined)
      throw new Error(`${node.id ?? node.type}: a turned node cannot be measured`);
    if ('scale' in node && node.scale !== undefined)
      throw new Error(`${node.id ?? node.type}: a scaled node cannot be measured`);
    const t = node.translate ?? {};
    const at = { x: origin.x + (t.x ?? 0), y: origin.y + (t.y ?? 0), z: origin.z + (t.z ?? 0) };
    const k =
      node.type === 'group' && node.id?.startsWith('part-') ? Number(node.id.slice(5)) : part;
    const reach = (p: Vec, radius: number) => {
      if (k === undefined) return;
      const d = along({ x: at.x + p.x, y: at.y + p.y, z: at.z + p.z });
      const depth = depths[k] as { near: number; far: number };
      depth.near = Math.min(depth.near, d - radius);
      depth.far = Math.max(depth.far, d + radius);
    };
    if (node.type === 'group') {
      for (const child of node.children ?? []) visit(child, at, k);
    } else if (node.type === 'dot') {
      reach({ x: 0, y: 0, z: 0 }, (node.stroke ?? 1) / 2);
    } else if (node.type === 'path') {
      for (const point of node.path) {
        // A curve stays within its control points.
        const list = 'bezier' in point ? point.bezier : [point];
        for (const p of list)
          reach({ x: p.x ?? 0, y: p.y ?? 0, z: p.z ?? 0 }, (node.stroke ?? 1) / 2);
      }
    } else if (k !== undefined) {
      throw new Error(`${node.id ?? node.type}: only dots and paths can be measured`);
    }
  };
  for (const node of scene.children) visit(node, { x: 0, y: 0, z: 0 }, undefined);
  return depths;
}

/**
 * Which part covers which in the finished picture, as [behind, in front,
 * area]: taking the part in front away shows the other one there in a
 * different color. Parts of one color that overlap give nothing, since the
 * picture is the same whichever is on top.
 */
export function covers(spec: LevelSpec): [number, number, number][] {
  const all = compileScene(levelScene(spec, [], spec.answer));
  const out: [number, number, number][] = [];
  spec.parts.forEach((_, front) => {
    const without = { ...spec, hidden: [...(spec.hidden ?? []), ...(spec.parts[front] ?? [])] };
    const rest = compileScene(levelScene(without, [], spec.answer));
    for (const { id, area } of compareFrames(all, rest).nodes) {
      if (!id.startsWith('part-')) continue;
      const behind = Number(id.slice(5));
      if (behind !== front) out.push([behind, front, area]);
    }
  });
  return out;
}

/** A source of numbers in [0, 1), such as `Math.random`. */
export type Random = () => number;

/** A random source that gives the same numbers for the same seed. */
export function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far a part may be moved either way before it is pushed further to keep its order. */
export const SPREAD = 120;

/** The gap kept between a part and one it is kept in front of, in scene units. */
const GAP = 2;

/**
 * Moves the parts of a level apart along the answer's line of sight. Each try
 * gives every part a random offset within {@link SPREAD}, then pushes it
 * forward as far as it must go to stay wholly in front of every part it
 * covered. The try whose picture at the answer is nearest the finished one
 * is kept, and a try with no difference ends the search.
 */
export function makeLevel(spec: LevelSpec, random: Random, tries = 12): Level {
  const axis = viewAxis(spec.answer);
  const depths = partDepths(spec, axis);
  const order = frontToBack(spec.parts.length, covers(spec));
  const finished = compileScene(levelScene(spec, [], spec.answer));
  let best: Level | undefined;
  for (let t = 0; t < tries; t++) {
    const offsets = spec.parts.map(() => (random() * 2 - 1) * SPREAD);
    for (const k of order.sequence) {
      for (const behind of order.behind.get(k) ?? []) {
        const a = depths[behind] as { near: number; far: number };
        const b = depths[k] as { near: number; far: number };
        const least = (offsets[behind] as number) + a.far - b.near + GAP;
        if ((offsets[k] as number) < least) offsets[k] = least;
      }
    }
    const mean = offsets.reduce((s, v) => s + v, 0) / offsets.length;
    const centered = offsets.map((v) => v - mean);
    const difference = compareFrames(
      finished,
      compileScene(levelScene(spec, centered, spec.answer)),
    ).area;
    if (!best || difference < best.difference) best = { spec, offsets: centered, difference };
    if (difference === 0) break;
  }
  return best as Level;
}

/**
 * The parts from back to front, with the parts each must stay in front of.
 * Where two parts cover each other, the larger cover wins, and a loop of
 * three or more loses its smallest cover.
 */
function frontToBack(
  count: number,
  pairs: readonly [number, number, number][],
): { sequence: number[]; behind: Map<number, number[]> } {
  const weight = new Map<string, number>();
  for (const [b, f, area] of pairs) {
    const key = `${b}>${f}`;
    weight.set(key, (weight.get(key) ?? 0) + area);
  }
  let edges = [...weight].flatMap(([key, area]) => {
    const [b, f] = key.split('>').map(Number) as [number, number];
    const reverse = weight.get(`${f}>${b}`) ?? 0;
    return area > reverse || (area === reverse && b < f) ? [{ b, f, area }] : [];
  });
  const sequence: number[] = [];
  const left = new Set(Array.from({ length: count }, (_, k) => k));
  while (left.size > 0) {
    const free = [...left].filter((k) => !edges.some((e) => e.f === k && left.has(e.b)));
    if (free.length === 0) {
      const live = edges.filter((e) => left.has(e.b) && left.has(e.f));
      const weakest = live.reduce((w, e) => (e.area < w.area ? e : w));
      edges = edges.filter((e) => e !== weakest);
      continue;
    }
    for (const k of free) {
      sequence.push(k);
      left.delete(k);
    }
  }
  const behind = new Map<number, number[]>();
  for (const { b, f } of edges) behind.set(f, [...(behind.get(f) ?? []), b]);
  return { sequence, behind };
}

/**
 * Measures how much of the target picture a frame shows as it is, from 0 to
 * 1: one less the area where they differ, as a part of the area the target
 * covers. Larger cells are quicker and rougher.
 */
export function likeness(target: Frame, cell = 1): (frame: Frame) => number {
  const covered = compareFrames(target, { ...target, items: [] }, { cell }).area;
  return (frame) => {
    if (covered === 0) return 1;
    return Math.max(0, 1 - compareFrames(target, frame, { cell }).area / covered);
  };
}

/**
 * How far the shapes of a frame reach past a line `margin` pixels inside its
 * edges, in pixels: 0 when every shape is inside it. A curve is measured by
 * its control points, which it stays within, so it may count a little more
 * than is drawn.
 */
export function overflow(frame: Frame, margin = 0): number {
  const around = frame.outline?.width ?? 0;
  let most = 0;
  const reach = (x: number, y: number, radius: number) => {
    const r = radius + around;
    most = Math.max(
      most,
      margin - (x - r),
      margin - (y - r),
      x + r - (frame.width - margin),
      y + r - (frame.height - margin),
    );
  };
  for (const item of frame.items) {
    if (item.kind === 'dot') {
      reach(item.x, item.y, item.radius);
      continue;
    }
    for (const c of item.commands) {
      if (c.op === 'Z') continue;
      reach(c.x, c.y, item.stroke / 2);
      if (c.op === 'C') {
        reach(c.x1, c.y1, item.stroke / 2);
        reach(c.x2, c.y2, item.stroke / 2);
      }
    }
  }
  return most;
}

/** The space kept between the parts and the edges of the stage at the start, in pixels. */
export const START_MARGIN = 8;

/** The most of the picture a start view should show, as a likeness. */
const START_LIKENESS = 0.05;

/**
 * A view to start a level from, well away from the answer. The first view
 * tried that shows every part inside {@link START_MARGIN} and little of the
 * picture is taken. Failing that, of the views with every part inside, the
 * one that shows least of the picture, and failing that, the one whose parts
 * reach least past the edges.
 */
export function startView(
  level: Level,
  measure: (frame: Frame) => number,
  random: Random,
  tries = 40,
): Turn {
  const { spec } = level;
  const a = spec.answer;
  let best: { view: Turn; over: number; like: number } | undefined;
  for (let t = 0; t < tries; t++) {
    const side = random() < 0.5 ? -1 : 1;
    const view = {
      x: Math.max(-60, Math.min(60, a.x + side * (15 + random() * 25))),
      y: wrapDegrees(a.y + (random() < 0.5 ? -1 : 1) * (60 + random() * 70)),
    };
    const frame = compileScene(levelScene(spec, level.offsets, view));
    const over = overflow(frame, START_MARGIN);
    const like = measure(frame);
    if (over === 0 && like <= START_LIKENESS) return view;
    if (!best || over < best.over || (over === best.over && like < best.like)) {
      best = { view, over, like };
    }
  }
  return best?.view ?? a;
}
