import type { Node, RotationInput, VectorInput } from '@zpup/core';
import { type Colors, recolor } from './recolor.ts';

/**
 * What a copy does with one of its parts. `false` leaves the part out. An
 * object with a `type` is another node, which takes the part's place and
 * its id. Any other object is put over the part, key by key, and a key
 * whose value is `undefined` is taken off the part.
 */
export type PartChange = false | Node | Readonly<Record<string, unknown>>;

/** Options for {@link instance}. */
export interface InstanceOptions {
  /** Where the copy is, in place of the node's own `translate`. */
  translate?: VectorInput;
  /** How the copy is turned, in place of the node's own `rotate`. */
  rotate?: RotationInput;
  /** How large the copy is, in place of the node's own `scale`. */
  scale?: number | VectorInput;
  /** `false` hides the copy. */
  visible?: boolean;
  /** Which color becomes which in the copy, as for `recolor`: a table from old to new, or a function. */
  colors?: Colors;
  /**
   * Changes to parts of the copy, each under the id the part has in the
   * node: `{ hat: false, arm: { rotate: { z: 40 } }, shoe: boot }`. They
   * are made after `colors`, so a color given here is kept as it is.
   */
  parts?: Readonly<Record<string, PartChange>>;
}

type Tree = Record<string, unknown> & { children?: Tree[] };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function copy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copy) as T;
  if (!isObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = copy(item);
  return out as T;
}

/** Calls `each` for a node and every node inside it, with the list the node is in. */
function walk(node: Tree, each: (node: Tree, list: Tree[] | undefined) => void, list?: Tree[]) {
  each(node, list);
  if (Array.isArray(node.children)) {
    for (const child of [...node.children]) if (isObject(child)) walk(child, each, node.children);
  }
}

/**
 * A copy of a node under a name of its own: the same figure once more, as
 * another character. The copy shares nothing with the node, so both can be
 * in one scene, and every id in it starts with the copy's: the copy `"tom"`
 * of a figure with a part `"arm"` has the part `"tom-arm"`, which a pose or
 * a question about the picture can name. Parts without an id stay without.
 *
 * `colors` gives the copy other colors and `parts` changes, swaps or leaves
 * out single parts, so one figure serves for a cast that differs in coat,
 * hat and pose.
 * @throws {RangeError} when `id` is empty or `options.parts` names a part the node has not got.
 * @throws {TypeError} when the node, the id or a change is of the wrong kind.
 */
export function instance<T extends Node>(node: T, id: string, options: InstanceOptions = {}): T {
  if (!isObject(node)) {
    throw new TypeError(
      'node: expected a node, such as { "type": "group", "children": [...] }, to make a copy of.',
    );
  }
  if (typeof id !== 'string') {
    throw new TypeError(`id: expected a name for the copy, such as "tom", received ${String(id)}.`);
  }
  if (id === '') {
    throw new RangeError('id: expected a name for the copy, such as "tom", received "".');
  }
  let root = copy(node) as unknown as Tree;
  if (options.colors !== undefined)
    root = recolor(root as unknown as Node, options.colors) as unknown as Tree;

  const changes = Object.entries(options.parts ?? {});
  // Every part is found before any is changed, so one change cannot hide a part from another.
  const found = changes.map(([name, change]) => {
    if (change !== false && !isObject(change)) {
      throw new TypeError(
        `options.parts.${name}: expected false to leave the part out, a node to take its place, or an object to put over it, received ${String(change)}.`,
      );
    }
    const parts: { part: Tree; list: Tree[] | undefined }[] = [];
    walk(root, (part, list) => {
      if (part.id === name) parts.push({ part, list });
    });
    if (parts.length === 0) {
      const ids = new Set<string>();
      walk(root, (part) => {
        if (typeof part.id === 'string') ids.add(`"${part.id}"`);
      });
      throw new RangeError(
        `options.parts: the node has no part with the id "${name}". ${ids.size > 0 ? `Its ids are ${[...ids].join(', ')}.` : 'None of its parts has an id.'}`,
      );
    }
    return { name, change, parts };
  });
  for (const { name, change, parts } of found) {
    for (const { part, list } of parts) {
      if (change === false) {
        if (!list) {
          throw new RangeError(
            `options.parts.${name}: this is the node itself, which cannot be left out of its own copy. Use "visible": false to hide it.`,
          );
        }
        const at = list.indexOf(part);
        if (at >= 0) list.splice(at, 1);
        continue;
      }
      if ('type' in change) {
        const next = copy(change) as Tree;
        if (part.id === undefined) delete next.id;
        else next.id = part.id;
        if (!list) root = next;
        else if (list.includes(part)) list[list.indexOf(part)] = next;
        continue;
      }
      for (const [key, value] of Object.entries(change)) {
        if (value === undefined) delete part[key];
        else part[key] = copy(value);
      }
    }
  }

  for (const key of ['translate', 'rotate', 'scale', 'visible'] as const) {
    if (options[key] !== undefined) root[key] = copy(options[key]);
  }
  const top = root;
  walk(top, (part) => {
    if (part === top) part.id = id;
    else if (typeof part.id === 'string') part.id = `${id}-${part.id}`;
  });
  return root as unknown as T;
}
