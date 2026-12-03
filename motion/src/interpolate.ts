/**
 * The scenes between two scenes: what a pose looks like part of the way to
 * the next one. It reads a scene as plain data and knows only what the scene
 * format says a missing value means, so it needs nothing from the renderer.
 */

// In every browser and in Node since 17. Declared here because the build
// takes neither the DOM's typings nor Node's.
declare const structuredClone: <T>(value: T) => T;

type Json = Record<string, unknown>;

/**
 * What a scene means where it leaves one of these out, so that a pose which
 * turns an arm blends with one that never mentions the arm's rotation.
 */
const DEFAULTS: Readonly<Record<string, unknown>> = {
  translate: {},
  rotate: {},
  scale: 1,
  zoom: 1,
  stroke: 1,
  outline: 0,
  ridge: 0,
  tipDiameter: 0,
  color: '#333',
  outlineColor: '#333',
};

const AXES = new Set(['x', 'y', 'z']);

/** Numbers the format takes only whole. */
const WHOLE = new Set(['sides']);

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The scene part of the way from one scene to another: `t` 0 gives the
 * first, 1 the second and 0.5 the scene halfway. A `t` outside 0 to 1 goes
 * on past the scene at that end, which is what an easing that overshoots
 * needs.
 *
 * Numbers move in a straight line, angles included, so a rotation from 0 to
 * 360 is one full turn. Colors written as hex blend. A transform, a stroke
 * or a color that one scene leaves out counts as its default. Everything
 * else (true and false, names, colors in other forms, a list that is longer
 * in one scene, a shape of another type) cannot be blended and is taken from
 * the nearer scene, so it switches at the halfway point.
 *
 * Neither scene is changed and the result shares nothing with them. It is
 * not checked: blending two valid scenes that have the same shapes gives a
 * valid scene, and `renderSvg` says so when it does not.
 * @throws {TypeError} when `t` is not a finite number.
 */
export function interpolateScenes<T>(from: T, to: T, t: number): T {
  checkT(t);
  if (t === 0) return structuredClone(from);
  if (t === 1) return structuredClone(to);
  return blend(from, to, t, '') as T;
}

/** Options for {@link sceneAt}. */
export interface SceneAtOptions {
  /**
   * Go on from the last scene back to the first, so that `t` from 0 to 1 is
   * one full round and any `t` is somewhere on it. For a walk or anything
   * else that repeats. Default false: `t` stops at 0 and at 1.
   */
  loop?: boolean;
  /** Shapes each step from one scene to the next, such as {@link easeInOut}. Default none: a steady pace. */
  ease?: (t: number) => number;
}

/**
 * The scene at `t` along a list of scenes spaced evenly from 0 to 1: the
 * first at 0, the last at 1 and the blend of the two nearest in between.
 * With `loop` the last scene is followed by the first.
 * @throws {RangeError} when the list is empty.
 * @throws {TypeError} when `t` is not a finite number.
 */
export function sceneAt<T>(scenes: readonly T[], t: number, options: SceneAtOptions = {}): T {
  if (scenes.length === 0) {
    throw new RangeError('scenes: expected at least one scene, received an empty list.');
  }
  checkT(t);
  const steps = options.loop ? scenes.length : scenes.length - 1;
  if (steps === 0) return structuredClone(scenes[0] as T);
  const along = (options.loop ? t - Math.floor(t) : Math.min(1, Math.max(0, t))) * steps;
  const i = Math.min(steps - 1, Math.floor(along));
  const part = along - i;
  return interpolateScenes(
    scenes[i] as T,
    scenes[(i + 1) % scenes.length] as T,
    options.ease ? options.ease(part) : part,
  );
}

function checkT(t: unknown): asserts t is number {
  if (typeof t !== 'number' || !Number.isFinite(t)) {
    const received = typeof t === 'string' ? `"${t}"` : String(t);
    throw new TypeError(
      `t: expected a number, received ${received}. Use 0 for the first scene, 1 for the last, or a number between.`,
    );
  }
}

/** The nearer of two values that cannot be blended. */
const nearer = (a: unknown, b: unknown, t: number): unknown => structuredClone(t < 0.5 ? a : b);

/** `key` is the key the values sit under; the items of a list sit under the list's key. */
function blend(a: unknown, b: unknown, t: number, key: string): unknown {
  if (typeof a === 'number' && typeof b === 'number') {
    const n = a === b ? a : a + (b - a) * t;
    return WHOLE.has(key) ? Math.round(n) : n;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    if (a === b) return a;
    const ca = parseHex(a);
    const cb = parseHex(b);
    return ca && cb ? blendHex(ca, cb, t) : nearer(a, b, t);
  }
  if (key === 'scale') {
    // One number for every axis in one scene and a vector in the other.
    if (typeof a === 'number' && isObject(b)) a = { x: a, y: a, z: a };
    else if (isObject(a) && typeof b === 'number') b = { x: b, y: b, z: b };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return nearer(a, b, t);
    return a.map((item, i) => blend(item, b[i], t, key));
  }
  if (isObject(a) && isObject(b)) {
    if (a.type !== b.type) return nearer(a, b, t);
    // fromEntries defines each key as the object's own, "__proto__" included.
    const entries: [string, unknown][] = [];
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      let va = a[k];
      let vb = b[k];
      if (va === undefined || vb === undefined) {
        const missing = AXES.has(k) ? (key === 'scale' ? 1 : 0) : DEFAULTS[k];
        if (missing === undefined) {
          // Nothing to blend with: the key is there or not, as in the nearer scene.
          const kept = t < 0.5 ? va : vb;
          if (kept !== undefined) entries.push([k, structuredClone(kept)]);
          continue;
        }
        if (va === undefined) va = missing;
        else vb = missing;
      }
      entries.push([k, blend(va, vb, t, k)]);
    }
    return Object.fromEntries(entries);
  }
  return nearer(a, b, t);
}

/** Red, green, blue and alpha from 0 to 255, for `#rgb`, `#rgba`, `#rrggbb` and `#rrggbbaa`. */
function parseHex(color: string): number[] | undefined {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color);
  if (!m) return undefined;
  let hex = m[1] as string;
  if (hex.length < 6) hex = [...hex].map((c) => c + c).join('');
  if (hex.length === 6) hex += 'ff';
  return [0, 2, 4, 6].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
}

function blendHex(a: readonly number[], b: readonly number[], t: number): string {
  const hex = a
    .map((v, i) => Math.min(255, Math.max(0, Math.round(v + ((b[i] as number) - v) * t))))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');
  return `#${hex.endsWith('ff') ? hex.slice(0, 6) : hex}`;
}
