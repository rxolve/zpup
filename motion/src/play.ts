import { compileScene, type Node, type Scene, type SvgOptions } from '@zpup/core';
import { draw, sameSize } from './draw.ts';
import { sceneAt } from './interpolate.ts';
import { Defs, head, number, type Picture, type SvgElement, writeSvg } from './svg.ts';

/** Options for {@link renderMotionSvg}. The options of `renderSvg` are passed on to it. */
export interface MotionSvgOptions extends SvgOptions {
  /** Seconds one round takes. Default 1. */
  duration?: number;
  /**
   * How many times the scene is drawn after the start. The picture moves in
   * a straight line from each drawing to the next, so a turn needs more of
   * them than a slide. Default 12 for each second, and at least 2.
   */
  steps?: number;
  /**
   * True plays without end, and a list of scenes goes on from its last scene
   * to its first. False plays once and stays on the last scene. Default true.
   */
  loop?: boolean;
  /** Shapes each step from one scene of a list to the next, as in `sceneAt`. */
  ease?: (t: number) => number;
}

const KEY_TIME_DIGITS = 4;
const MAX_STEPS = 1000;

/**
 * Renders a move to one SVG document that plays by itself, with no script:
 * in a page, in an `<img>` and in a README.
 *
 * The scene is drawn at `steps` + 1 times and the file moves each shape from
 * one drawing to the next. Where shapes appear, go away or change their
 * order, it switches to the next drawing instead.
 *
 * @param scenes the poses, evenly spaced as in `sceneAt`, or a function that
 * gives the scene at `t` from 0 to 1.
 * @throws {ZpupValidationError} when a scene or the SVG options are invalid.
 * @throws {RangeError} when an option is out of range or the scenes differ in size.
 */
export function renderMotionSvg(
  scenes: readonly Scene[] | ((t: number) => Scene),
  options: MotionSvgOptions = {},
): string {
  const { duration = 1, steps: asked, loop = true, ease, ...svgOptions } = options;
  if (!(typeof duration === 'number' && Number.isFinite(duration) && duration > 0)) {
    throw new RangeError(
      `options.duration: expected seconds above 0, received ${String(duration)}.`,
    );
  }
  const steps = asked ?? Math.max(2, Math.round(duration * 12));
  if (!(Number.isInteger(steps) && steps >= 1 && steps <= MAX_STEPS)) {
    throw new RangeError(
      `options.steps: expected a whole number from 1 to ${MAX_STEPS}, received ${String(steps)}.`,
    );
  }
  if (typeof loop !== 'boolean') {
    throw new TypeError(`options.loop: expected true or false, received ${String(loop)}.`);
  }
  if (typeof scenes !== 'function' && !Array.isArray(scenes)) {
    throw new TypeError(
      'scenes: expected a list of scenes, such as [stand, crouch], or a function that gives the scene at t.',
    );
  }
  if (ease !== undefined && typeof scenes === 'function') {
    throw new TypeError(
      'options.ease: it shapes the steps of a list of scenes. A function gets t as it is, so ease there.',
    );
  }
  const at =
    typeof scenes === 'function'
      ? scenes
      : (t: number) => sceneAt(scenes, t, ease ? { loop, ease } : { loop });

  const pictures: Picture[] = [];
  for (let k = 0; k <= steps; k++) {
    const scene = at(k / steps);
    const t = number(k / steps, KEY_TIME_DIGITS);
    // The first one is reported as renderSvg reports it, the SVG options with it.
    const picture = draw(scene, svgOptions, k === 0 ? undefined : `scene at t = ${t}`);
    sameSize(picture, pictures[0] ?? picture, `The scene at t = ${t}`, 'the first');
    name(picture, scene);
    pictures.push(picture);
  }
  const first = pictures[0] as Picture;
  const defs = new Defs();
  for (const picture of pictures) defs.add(picture.defs);
  const line: Timeline = {
    shared: [],
    steps,
    // A file that loops never rests on its last drawing: it is where the one
    // before it moves to.
    shown: loop ? steps : steps + 1,
    timing: loop
      ? { dur: `${number(duration, 3)}s`, repeatCount: 'indefinite' }
      : { dur: `${number(duration, 3)}s`, fill: 'freeze' },
  };
  // The background is under everything whenever it is there, so it is not
  // one of the shapes that find their order.
  const back = tracks(
    pictures.map((p) => (p.background ? [p.background] : [])),
    0,
    line.shown,
    line,
  );
  const moving = tracks(
    pictures.map((p) => p.shapes),
    0,
    line.shown,
    line,
  );
  share([back, moving], line);
  const lines = [...head(first), ...back.map(writeSvg)];
  const kept = [...defs.all(), ...line.shared.map(writeSvg)];
  if (kept.length > 0) lines.push('<defs>', ...kept, '</defs>');
  lines.push(...moving.map(writeSvg), '</svg>');
  // Ids that say what the file holds, so that two files in one page do not
  // take each other's shapes.
  const text = `${lines.join('\n')}\n`;
  return text.replaceAll(MARK, hash(text));
}

/** Stands in the ids of a file for the hash of the file, until all of it is written. */
const MARK = '\u0001';

/** A short name for a text: the same text gives the same name. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Which node of its scene drew an element: where the node is in the scene. */
const nodes = new WeakMap<SvgElement, string>();

/**
 * Notes for every drawn element of a picture which node drew it. The picture
 * does not say, so the scene is compiled once more with every node's place
 * as its id.
 */
function name(picture: Picture, scene: Scene): void {
  const placed = (list: readonly Node[], path: string): Node[] =>
    list.map((node, i) => ({
      ...node,
      id: `${path}${i}`,
      ...(node.children && { children: placed(node.children, `${path}${i}.`) }),
    }));
  const frame = compileScene({ ...scene, children: placed(scene.children, '') });
  // With an outline, the first element holds a copy of every shape.
  const under = frame.outline ? picture.shapes[0] : undefined;
  const shapes = under ? picture.shapes.slice(1) : picture.shapes;
  if (shapes.length !== frame.items.length) return;
  frame.items.forEach((item, i) => {
    const id = item.nodeId ?? '';
    nodes.set(shapes[i] as SvgElement, id);
    const copy = under?.children[i];
    if (copy) nodes.set(copy, id);
  });
}

/** When the drawings are and how the file plays them. */
interface Timeline {
  /** The shapes that are painted by more than one element, for the `<defs>`. */
  readonly shared: SvgElement[];
  /** The drawings are at 0, 1/steps, 2/steps and so on to 1. */
  readonly steps: number;
  /** How many of the drawings are shown: each from its time until the next one's. */
  readonly shown: number;
  /** The attributes every animation has. */
  readonly timing: Record<string, string>;
}

/** How far a point may be from where its drawing has it, in pixels, to leave a drawing out. */
const TOLERANCE = 0.1;
/** The most drawings one straight move stands for. It bounds the work of looking for them. */
const WINDOW = 64;

/** One shape through the drawings it is in, which follow each other. */
interface Track {
  /** The first drawing it is in. */
  readonly start: number;
  /** The element in that drawing and in the ones after it. */
  readonly versions: SvgElement[];
  /**
   * Where it moves to after its last drawing: the shape as the next drawing
   * has it, when it goes on there as another element or is not shown there.
   */
  target: SvgElement | undefined;
  /**
   * The tracks of one shape, one after the other, when it goes on as another
   * element with nothing changed but its paint or its place in the order.
   * Its outline is then written once and each track points to it.
   */
  shape: Track[];
  /** The tracks that have to be painted after this one. */
  readonly under: Set<Track>;
}

/**
 * A list of elements over time, as one list of the elements that are ever in
 * it. Each is shown while its shape is in the drawings and moves from one
 * drawing to the next.
 *
 * One order has to do for all the drawings. Two shapes that never overlap
 * can be in any order, so only pairs that overlap are held to the order
 * their drawing has them in. A shape goes on as the same element until that
 * cannot be kept: it passed in front of or behind a shape it overlaps, or
 * its paint changed to one it cannot be moved into. Then another element
 * takes over at the next drawing, and until then the first one moves to
 * where that one starts.
 *
 * @param lists the list in each of the drawings from `first` on.
 * @param shown how many of them are shown. One more is only somewhere to move to.
 */
function tracks(
  lists: readonly (readonly SvgElement[])[],
  first: number,
  shown: number,
  line: Timeline,
): SvgElement[] {
  const all: Track[] = [];
  let before: Track[] = [];
  const latest = (track: Track) => track.versions[track.versions.length - 1] as SvgElement;
  lists.forEach((list, n) => {
    const from = n === 0 ? [] : match(lists[n - 1] as SvgElement[], list);
    const was = (j: number) => before[from[j] ?? -1];
    if (n >= shown) {
      list.forEach((element, j) => {
        const track = was(j);
        if (track) track.target = merge(latest(track), element);
      });
      before = [];
      return;
    }
    const going = list.map((element, j) => {
      const track = was(j);
      return track && build(latest(track)) === build(element) ? track : undefined;
    });
    const fresh = new Set<Track>();
    const born = (j: number): Track => {
      const track: Track = {
        start: first + n,
        versions: [list[j] as SvgElement],
        target: undefined,
        shape: [],
        under: new Set(),
      };
      track.shape.push(track);
      fresh.add(track);
      return track;
    };
    const now = going.map((track, j) => track ?? born(j));
    const areas = list.map(area);
    const size = (j: number) => {
      const [left, top, right, bottom] = (areas[j] as Area).box;
      return (right - left) * (bottom - top);
    };
    const pairs: [number, number][] = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (overlap(areas[i] as Area, areas[j] as Area)) pairs.push([i, j]);
      }
    }
    // Every pair that overlaps is held to this drawing's order. When that
    // goes against the order kept so far, one of the shapes that go on from
    // before starts anew, free of what held it, and the rest is tried again.
    for (;;) {
      const added: [Track, Track][] = [];
      let again = false;
      for (const [i, j] of pairs) {
        const lower = now[i] as Track;
        const upper = now[j] as Track;
        if (lower.under.has(upper)) continue;
        const way = all.length === 0 ? undefined : route(upper, lower);
        if (!way) {
          lower.under.add(upper);
          added.push([lower, upper]);
          continue;
        }
        const old = [i, j].filter((x) => !fresh.has(now[x] as Track));
        const one =
          old.length === 2
            ? size(i) < size(j)
              ? i
              : j
            : (old[0] ?? now.indexOf(way.find((track) => !fresh.has(track)) as Track));
        now[one] = born(one);
        again = true;
        break;
      }
      if (!again) break;
      for (const [lower, upper] of added) lower.under.delete(upper);
    }
    now.forEach((track, j) => {
      const element = list[j] as SvgElement;
      if (!fresh.has(track)) {
        track.versions.push(element);
        return;
      }
      all.push(track);
      const old = was(j);
      if (!old) return;
      if (build(latest(old), false) === build(element, false)) {
        old.shape.push(track);
        track.shape = old.shape;
      } else {
        old.target = merge(latest(old), element);
      }
    });
    before = now;
  });

  const lastShown = first + Math.min(lists.length, shown) - 1;
  const time = (k: number) => number(k / line.steps, KEY_TIME_DIGITS);
  const ids = new Map<Track[], string>();
  return sorted(all).map((track) => {
    let element: SvgElement;
    if (track.shape.length === 1) {
      element = tween(track, line);
    } else {
      // The outline once, with all that moves it, and here only its paint.
      let id = ids.get(track.shape);
      if (id === undefined) {
        // Its place is taken first: a shape in it may ask for one of its own.
        const place = line.shared.length;
        line.shared.push({ tag: 'g', attributes: {}, children: [], text: '' });
        id = `zm-${MARK}-${place}`;
        ids.set(track.shape, id);
        const whole = tween(
          {
            start: (track.shape[0] as Track).start,
            versions: track.shape.flatMap((t) => t.versions).map((v) => part(v, false)),
            target: ((end) => end && part(end, false))(
              (track.shape[track.shape.length - 1] as Track).target,
            ),
          },
          line,
        );
        line.shared[place] = { ...whole, attributes: { id, ...whole.attributes } };
      }
      const href = `#${id}`;
      element = tween(
        {
          start: track.start,
          versions: track.versions.map((v) => ({
            tag: 'use',
            attributes: { href, ...part(v, true).attributes },
            children: [],
            text: '',
          })),
          target: undefined,
        },
        line,
      );
    }
    const end = track.start + track.versions.length - 1;
    const fromStart = track.start === first;
    if (fromStart && end >= lastShown) return element;
    // Shown from its first drawing until the one after its last. While the
    // list itself is hidden it does not matter, so it starts as it is first.
    const times = ['0'];
    const values = [fromStart ? 'inline' : 'none'];
    if (!fromStart) {
      times.push(time(track.start));
      values.push('inline');
    }
    if (end < lastShown) {
      times.push(time(end + 1));
      values.push('none');
    }
    // Hidden with `display`, as renderSpinSvg does: Firefox keeps animating
    // what is only invisible.
    element.children.unshift({
      tag: 'animate',
      attributes: {
        attributeName: 'display',
        ...line.timing,
        calcMode: 'discrete',
        keyTimes: times.join(';'),
        values: values.join(';'),
      },
      children: [],
      text: '',
    });
    if (!fromStart) element.attributes = { ...element.attributes, display: 'none' };
    return element;
  });
}

/** Where a shape is: what a `<use>` cannot give to the shape it points to. */
const PLACE = new Set(['d', 'cx', 'cy', 'r']);

/** About what it takes to point to a shape, in characters. */
const POINTER = 32;

/**
 * Writes a move once where several shapes make it: the layers of a tube are
 * one line, and the outline has a copy of every shape. Each of them becomes
 * a `<use>` with its own paint that points to the one shape that moves, which
 * is less to read and less for the browser to move.
 *
 * @param lists the elements of the picture, which are changed in place.
 */
function share(lists: SvgElement[][], line: Timeline): void {
  const moves = (e: SvgElement) => PLACE.has(e.attributes.attributeName ?? '');
  const pick = (e: SvgElement, place: boolean): Record<string, string> => {
    const attributes: Record<string, string> = {};
    for (const name in e.attributes) {
      if (PLACE.has(name) === place) attributes[name] = e.attributes[name] as string;
    }
    return attributes;
  };
  /** Where a shape is over time, as text, when it moves and is not pointed to already. */
  const placed = (e: SvgElement): string | undefined => {
    if ((e.tag !== 'path' && e.tag !== 'circle') || !e.children.some(moves)) return undefined;
    return writeSvg({ ...e, attributes: pick(e, true), children: e.children.filter(moves) });
  };
  const each = (list: SvgElement[], found: (e: SvgElement, key: string) => SvgElement): void => {
    list.forEach((e, i) => {
      each(e.children, found);
      const key = placed(e);
      if (key !== undefined) list[i] = found(e, key);
    });
  };

  const count = new Map<string, number>();
  const ids = new Map<string, string>();
  const seen = (key: string) => count.set(key, (count.get(key) ?? 0) + 1);
  // A shape that is in the <defs> already can be pointed to as it is, when
  // it has nothing of its own but where it is.
  const inDefs = [...line.shared];
  for (const def of inDefs) {
    const { id, ...rest } = def.attributes;
    const key = placed({ ...def, attributes: rest });
    if (key !== undefined && id !== undefined && Object.keys(rest).every((n) => PLACE.has(n))) {
      ids.set(key, id);
      seen(key);
    }
  }
  const all = [...lists, ...inDefs.map((def) => def.children)];
  for (const list of all) {
    each(list, (e, key) => {
      seen(key);
      return e;
    });
  }
  for (const list of all) {
    each(list, (e, key) => {
      const n = count.get(key) as number;
      if ((n - 1) * key.length <= n * POINTER) return e;
      let id = ids.get(key);
      if (id === undefined) {
        id = `zm-${MARK}-${line.shared.length}`;
        ids.set(key, id);
        line.shared.push({
          tag: e.tag,
          attributes: { id, ...pick(e, true) },
          children: e.children.filter(moves),
          text: '',
        });
      }
      return {
        tag: 'use',
        attributes: { href: `#${id}`, ...pick(e, false) },
        children: e.children.filter((child) => !moves(child)),
        text: '',
      };
    });
  }
}

/** The tracks from one to another along what has to be painted after what, or nothing when there is no way. */
function route(from: Track, to: Track): Track[] | undefined {
  const came = new Map<Track, Track | undefined>([[from, undefined]]);
  const open = [from];
  for (let track = open.pop(); track; track = open.pop()) {
    if (track === to) {
      const way: Track[] = [];
      for (let t: Track | undefined = to; t; t = came.get(t)) way.unshift(t);
      return way;
    }
    for (const next of track.under) {
      if (came.has(next)) continue;
      came.set(next, track);
      open.push(next);
    }
  }
  return undefined;
}

/**
 * The tracks in an order that paints each before all it has to be under.
 * Where that leaves a choice, the one that came first goes first, so the
 * first drawing is painted in its own order.
 */
function sorted(all: readonly Track[]): Track[] {
  const waiting = new Map<Track, number>(all.map((track) => [track, 0]));
  for (const track of all) {
    for (const upper of track.under) waiting.set(upper, (waiting.get(upper) as number) + 1);
  }
  const left = [...all];
  const out: Track[] = [];
  while (left.length > 0) {
    const i = left.findIndex((track) => waiting.get(track) === 0);
    const [track] = left.splice(i, 1) as [Track];
    for (const upper of track.under) waiting.set(upper, (waiting.get(upper) as number) - 1);
    out.push(track);
  }
  return out;
}

/**
 * A shape as its track has it, but with everything that can move as another
 * element has it: where the track moves to when that element takes over.
 */
function merge(old: SvgElement, next: SvgElement): SvgElement {
  const attributes: Record<string, string> = {};
  for (const name in old.attributes) {
    const mine = old.attributes[name] as string;
    const theirs = next.attributes[name];
    attributes[name] =
      theirs !== undefined && fixed(name, theirs) === fixed(name, mine) ? theirs : mine;
  }
  return { tag: old.tag, attributes, children: next.children, text: old.text };
}

/** The attributes that a `<use>` gives to the shape it points to. */
const PAINT = new Set(['fill', 'stroke', 'data-node']);

/** An element with only its paint, or with all but its paint. */
function part(element: SvgElement, paint: boolean): SvgElement {
  const attributes: Record<string, string> = {};
  for (const name in element.attributes) {
    if (PAINT.has(name) === paint) attributes[name] = element.attributes[name] as string;
  }
  return { ...element, attributes };
}

/** One element that moves through the drawings of a track, with what is in it. */
function tween(track: Pick<Track, 'start' | 'versions' | 'target'>, line: Timeline): SvgElement {
  const { start, versions, target } = track;
  const all = target ? [...versions, target] : versions;
  const base = all[0] as SvgElement;
  // Before its first drawing it is as in that one, and after its last one as
  // in that: it is not shown then.
  const at = (k: number) => all[Math.min(Math.max(k - start, 0), all.length - 1)] as SvgElement;
  const moves: SvgElement[] = [];
  for (const name in base.attributes) {
    if (all.every((v) => v.attributes[name] === base.attributes[name])) continue;
    const values: string[] = [];
    for (let k = 0; k <= line.steps; k++) values.push(at(k).attributes[name] as string);
    const kept = keyframes(values, NUMBERS.has(name));
    const even = kept.every((k, i) => k * (kept.length - 1) === i * line.steps);
    const turn = name === 'transform';
    moves.push({
      tag: turn ? 'animateTransform' : 'animate',
      attributes: {
        attributeName: name,
        ...(turn && { type: 'translate' }),
        ...line.timing,
        // Evenly spaced values need no times.
        ...(!even && {
          keyTimes: kept.map((k) => number(k / line.steps, KEY_TIME_DIGITS)).join(';'),
        }),
        values: kept
          .map((k) => (turn ? (values[k] as string).slice(10, -1) : (values[k] as string)))
          .join(';'),
      },
      children: [],
      text: '',
    });
  }
  const inside = all.some((v) => v.children.length > 0)
    ? tracks(
        all.map((v) => v.children),
        start,
        versions.length,
        line,
      )
    : [];
  return {
    tag: base.tag,
    attributes: base.attributes,
    children: [...moves, ...inside],
    text: base.text,
  };
}

/** The attributes whose values are numbers that move in a straight line. */
const NUMBERS = new Set(['d', 'cx', 'cy', 'r', 'stroke-width', 'transform']);

const numbersOf = (value: string): number[] => (value.match(/-?\d*\.?\d+/g) ?? []).map(Number);

/**
 * The times that say all there is about a value over time: the others lie on
 * the straight line between two of these, exactly or within the tolerance.
 * @param values the value at each time.
 */
function keyframes(values: readonly string[], numbers: boolean): number[] {
  const last = values.length - 1;
  const changing = values
    .map((_, k) => k)
    .filter(
      (k) => k === 0 || k === last || values[k] !== values[k - 1] || values[k] !== values[k + 1],
    );
  if (!numbers) return changing;
  const points = changing.map((k) => numbersOf(values[k] as string));
  const straight = (a: number, c: number): boolean => {
    const from = points[a] as number[];
    const to = points[c] as number[];
    for (let m = a + 1; m < c; m++) {
      const t =
        ((changing[m] as number) - (changing[a] as number)) /
        ((changing[c] as number) - (changing[a] as number));
      const point = points[m] as number[];
      for (let j = 0; j < point.length; j++) {
        const on = (from[j] as number) + ((to[j] as number) - (from[j] as number)) * t;
        if (Math.abs((point[j] as number) - on) > TOLERANCE) return false;
      }
    }
    return true;
  };
  const kept = [0];
  for (let a = 0; a < changing.length - 1; ) {
    let b = a + 1;
    while (b < changing.length - 1 && b - a < WINDOW && straight(a, b + 1)) b++;
    kept.push(b);
    a = b;
  }
  return kept.map((i) => changing[i] as number);
}

/**
 * For each element of a drawing, the place of the same shape in the drawing
 * before it, or -1 when it is new.
 *
 * A node can draw several shapes, such as the faces of a box, and nothing
 * says which is which. So two elements are taken for one shape when the
 * same node drew them, their outlines can be moved into each other, and no
 * other such element is less than half as far away in place and color. The
 * nearest pairs are made first.
 */
function match(from: readonly SvgElement[], to: readonly SvgElement[]): number[] {
  const kinds = new Map<string, [number[], number[]]>();
  from.forEach((element, i) => {
    const key = kind(element);
    const list = kinds.get(key);
    if (list) list[0].push(i);
    else kinds.set(key, [[i], []]);
  });
  to.forEach((element, j) => {
    kinds.get(kind(element))?.[1].push(j);
  });

  const pairs = to.map(() => -1);
  for (const [before, after] of kinds.values()) {
    if (after.length === 0) continue;
    if (before.length === 1 && after.length === 1) {
      pairs[after[0] as number] = before[0] as number;
      continue;
    }
    const a = before.map((i) => box(from[i] as SvgElement));
    const b = after.map((j) => box(to[j] as SvgElement));
    const far = a.map((x) => b.map((y) => apart(x, y)));
    const nearA = far.map((row) => Math.min(...row));
    const nearB = b.map((_, j) => Math.min(...far.map((row) => row[j] as number)));
    const can: [number, number, number][] = [];
    far.forEach((row, i) => {
      row.forEach((d, j) => {
        if (d <= 2 * (nearA[i] as number) && d <= 2 * (nearB[j] as number)) can.push([d, i, j]);
      });
    });
    can.sort((x, y) => x[0] - y[0]);
    const taken = new Set<number>();
    for (const [, i, j] of can) {
      const place = after[j] as number;
      if (pairs[place] !== -1 || taken.has(i)) continue;
      pairs[place] = before[i] as number;
      taken.add(i);
    }
  }
  return pairs;
}

/**
 * What of an element has to be the same in two drawings for it to be one
 * shape that moved: the node that drew it, its tag and the commands of its
 * outline.
 */
function kind(element: SvgElement): string {
  const d = element.attributes.d;
  return `${nodes.get(element) ?? ''} ${element.tag} ${d === undefined ? '' : fixed('d', d)}`;
}

/**
 * What of an element has to be the same in two drawings for it to go on as
 * one element: the node that drew it, its tag, its attributes and every
 * value that cannot move.
 */
function build(element: SvgElement, paint = true): string {
  let out = `${nodes.get(element) ?? ''} ${element.tag}`;
  for (const name in element.attributes) {
    if (!paint && PAINT.has(name)) continue;
    out += ` ${name}=${fixed(name, element.attributes[name] as string)}`;
  }
  return out;
}

/** The part of an attribute's value that cannot move: nothing for a number or a color. */
function fixed(name: string, value: string): string {
  switch (name) {
    case 'd':
      // The commands. Two paths blend when they have the same ones.
      return value.replace(/[^A-Za-z]/g, '');
    case 'cx':
    case 'cy':
    case 'r':
    case 'stroke-width':
      return '';
    case 'transform':
      return /^translate\([^()]*\)$/.test(value) ? 'translate' : value;
    case 'fill':
    case 'stroke':
      // A paint that points to a gradient cannot be animated.
      return value === 'none' || value.startsWith('url(') ? value : '';
    default:
      return value;
  }
}

/**
 * Where an element is and what it looks like, as numbers to tell it from
 * others of its kind: left, top, right and bottom of its points, then the
 * red, green and blue of its color. Colors count as much as pixels.
 */
function box(element: SvgElement): number[] {
  const { cx, cy, r, d, fill, stroke } = element.attributes;
  const color = rgb(fill === undefined || fill === 'none' ? stroke : fill);
  if (cx !== undefined && cy !== undefined) {
    const radius = Number(r ?? 0);
    const x = Number(cx);
    const y = Number(cy);
    return [x - radius, y - radius, x + radius, y + radius, ...color];
  }
  if (d !== undefined) {
    const out = [Infinity, Infinity, -Infinity, -Infinity];
    numbersOf(d).forEach((v, i) => {
      const side = i % 2;
      if (v < (out[side] as number)) out[side] = v;
      if (v > (out[side + 2] as number)) out[side + 2] = v;
    });
    return [...out, ...color];
  }
  const child = element.children[0];
  return child ? box(child) : [0, 0, 0, 0, 0, 0, 0];
}

/** Red, green and blue of a color written as `#rgb` or `#rrggbb`, and zeros for any other. */
function rgb(color: string | undefined): number[] {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})/i.exec(color ?? '')?.[1];
  if (hex === undefined) return [0, 0, 0];
  return hex.length === 3
    ? [...hex].map((c) => Number.parseInt(c + c, 16))
    : [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
}

const apart = (a: readonly number[], b: readonly number[]): number =>
  a.reduce((sum, v, i) => sum + Math.abs(v - (b[i] as number)), 0);

/** Where an element paints, never smaller than what shows. */
interface Area {
  /** The corners of a convex shape around its points, in order, as x and y in turn. */
  readonly corners: readonly number[];
  /** How far it paints beyond them: half its line. */
  readonly pad: number;
  /** Left, top, right and bottom of all of it. */
  readonly box: readonly [number, number, number, number];
  /** The directions to look along for a gap to another area, as x and y in turn. */
  readonly axes: readonly number[];
}

/**
 * How far two areas may reach into each other and still count as apart. The
 * faces of a solid meet along an edge and cover it with a line a pixel wide,
 * and which of them is painted last does not show.
 */
const SEAM = 1.5;

const areas = new WeakMap<SvgElement, Area>();

/** The area of an element, with all that is in it. */
function area(element: SvgElement): Area {
  const known = areas.get(element);
  if (known) return known;
  const points: [number, number][] = [];
  let pad = 0;
  const gather = (e: SvgElement, dx: number, dy: number): void => {
    const { cx, cy, r, d, transform } = e.attributes;
    if (transform?.startsWith('translate(')) {
      const [x = 0, y = 0] = numbersOf(transform);
      dx += x;
      dy += y;
    }
    pad = Math.max(pad, Number(e.attributes['stroke-width'] ?? 0) / 2);
    if (cx !== undefined && cy !== undefined) {
      // Eight corners around the circle.
      const radius = Number(r ?? 0) / Math.cos(Math.PI / 8);
      for (let i = 0; i < 8; i++) {
        const angle = ((i + 0.5) * Math.PI) / 4;
        points.push([
          Number(cx) + dx + radius * Math.cos(angle),
          Number(cy) + dy + radius * Math.sin(angle),
        ]);
      }
    }
    if (d !== undefined) {
      // The control points of a curve are around it.
      const n = numbersOf(d);
      for (let i = 0; i + 1 < n.length; i += 2) {
        points.push([(n[i] as number) + dx, (n[i + 1] as number) + dy]);
      }
    }
    for (const child of e.children) gather(child, dx, dy);
  };
  gather(element, 0, 0);

  const corners = hull(points);
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const axes = [1, 0, 0, 1];
  const count = corners.length / 2;
  for (let i = 0; i < count; i++) {
    const x = corners[2 * i] as number;
    const y = corners[2 * i + 1] as number;
    box[0] = Math.min(box[0], x - pad);
    box[1] = Math.min(box[1], y - pad);
    box[2] = Math.max(box[2], x + pad);
    box[3] = Math.max(box[3], y + pad);
    // Across each edge, and for a single line along it too.
    if (count < 2 || (count === 2 && i === 1)) continue;
    const ex = (corners[(2 * i + 2) % corners.length] as number) - x;
    const ey = (corners[(2 * i + 3) % corners.length] as number) - y;
    const length = Math.hypot(ex, ey);
    if (length === 0) continue;
    axes.push(-ey / length, ex / length);
    if (count === 2) axes.push(ex / length, ey / length);
  }
  const made: Area = { corners, pad, box, axes };
  areas.set(element, made);
  return made;
}

/** The corners of the convex shape around some points, in order, as x and y in turn. */
function hull(points: [number, number][]): number[] {
  const sorted = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (sorted.length < 3) return sorted.flat();
  const half = (list: readonly [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (out.length >= 2) {
        const a = out[out.length - 2] as [number, number];
        const b = out[out.length - 1] as [number, number];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())].flat();
}

/**
 * Whether two areas overlap by more than a seam: there is no direction along
 * which they are apart, or reach into each other only that little. A thin
 * line counts as overlapping when half its width is in.
 */
function overlap(a: Area, b: Area): boolean {
  if (
    a.box[0] >= b.box[2] ||
    b.box[0] >= a.box[2] ||
    a.box[1] >= b.box[3] ||
    b.box[1] >= a.box[3]
  ) {
    return false;
  }
  for (const axes of [a.axes, b.axes]) {
    for (let i = 0; i < axes.length; i += 2) {
      const [minA, maxA] = along(a, axes[i] as number, axes[i + 1] as number);
      const [minB, maxB] = along(b, axes[i] as number, axes[i + 1] as number);
      const shared = Math.min(maxA, maxB) - Math.max(minA, minB);
      if (shared <= Math.min(SEAM, Math.min(maxA - minA, maxB - minB) / 2)) return false;
    }
  }
  return true;
}

/** From where to where an area reaches along a direction. */
function along(a: Area, x: number, y: number): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < a.corners.length; i += 2) {
    const at = (a.corners[i] as number) * x + (a.corners[i + 1] as number) * y;
    if (at < min) min = at;
    if (at > max) max = at;
  }
  return [min - a.pad, max + a.pad];
}
