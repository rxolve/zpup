import type { Node, Scene } from '@zpup/core';

/** Every option that holds a color, on a node or on a scene. */
const COLOR_KEYS = [
  'color',
  'backface',
  'inside',
  'frontFace',
  'rearFace',
  'leftFace',
  'rightFace',
  'topFace',
  'bottomFace',
  'background',
  'outlineColor',
] as const;

/**
 * Which color becomes which: a table from old to new, or a function that is
 * given each color and returns the one to use.
 */
export type Colors = Readonly<Record<string, string>> | ((color: string) => string);

const key = (color: string): string => color.trim().toLowerCase();

function walk<T>(target: T, each: (color: string) => string): T {
  if (Array.isArray(target)) return target.map((item) => walk(item, each)) as T;
  if (typeof target !== 'object' || target === null) return target;
  const out = { ...target } as Record<string, unknown>;
  for (const name of COLOR_KEYS) {
    const value = out[name];
    if (typeof value === 'string') out[name] = each(value);
  }
  if (Array.isArray(out.children)) out.children = walk(out.children, each);
  return out as T;
}

/**
 * A scene, a node or a list of nodes with its colors changed, all the way
 * down: the same cat in another coat, a day scene at night, the one detail a
 * question is about. A table matches a color as it is written, whatever its
 * case, so `#F4C95D` matches `#f4c95d` and does not match `rgb(244, 201, 93)`.
 * A color that a node leaves out stays the default and is not changed.
 */
export function recolor<T extends Scene | Node | readonly Node[]>(target: T, colors: Colors): T {
  if (typeof colors === 'function') return walk(target, colors);
  const table = new Map(Object.entries(colors).map(([from, to]) => [key(from), to]));
  return walk(target, (color) => table.get(key(color)) ?? color);
}

/**
 * The colors a scene, a node or a list of nodes writes, each one once, in the
 * order they come: the list to make a {@link recolor} table from.
 */
export function colorsOf(target: Scene | Node | readonly Node[]): string[] {
  const seen = new Map<string, string>();
  walk(target, (color) => {
    if (!seen.has(key(color))) seen.set(key(color), color);
    return color;
  });
  return [...seen.values()];
}
