/**
 * What a call's changes did to the picture, in words. A model that edits a
 * scene looks at the PNG to see whether the edit worked, and two things do
 * not show there: an edit that changed nothing, and an edit to a shape that
 * the other shapes cover. Both are said only when they happen.
 */
import { checkScene, compileScene, renderSvg, type Scene } from '@zpup/core';
import { inspectFrame } from '@zpup/inspect';
import { applyChanges, type Change } from '@zpup/motion';

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const childrenOf = (node: Json): unknown[] => (Array.isArray(node.children) ? node.children : []);

/** A key no scene has, for the number a node is followed by. */
const TAG = '~node';

/** A value with the keys of every object in it sorted, so that order makes no difference. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, sorted(value[key])]),
  );
}

/** A node's own values as text, without the nodes inside it. */
function own(node: Json): string {
  const { children: _children, [TAG]: _tag, ...rest } = node;
  return JSON.stringify(sorted(rest));
}

/**
 * The nodes that the changes added or altered, each as the indexes that lead
 * to it in the changed scene: `[2, 0]` is `children[2].children[0]`.
 *
 * A change names a place by an index or an id, and a later change can move
 * that place, so the paths are not read here. Every node gets a number, the
 * changes are applied to that copy, and the numbers say what happened: a node
 * with no number is new, a number met a second time is a copy, and a node
 * whose own values differ from the ones its number had was altered. A node is
 * not altered by what happens to the nodes inside it, and a change that sets
 * what was there already alters nothing.
 * @throws {ChangeError} when a change cannot be applied.
 */
export function changedNodes(before: unknown, changes: readonly Change[]): number[][] {
  if (!isObject(before)) return [];
  const numbered = structuredClone(before);
  const was: string[] = [];
  const number = (node: unknown): void => {
    if (!isObject(node)) return;
    node[TAG] = was.length;
    was.push(own(node));
    childrenOf(node).forEach(number);
  };
  childrenOf(numbered).forEach(number);

  const after = applyChanges(numbered, changes);
  const found: number[][] = [];
  const met = new Set<number>();
  const visit = (node: unknown, at: number[]): void => {
    if (!isObject(node)) return;
    const n = node[TAG];
    if (typeof n !== 'number' || met.has(n)) {
      // New, or a copy. What is inside it came with it.
      found.push(at);
      return;
    }
    met.add(n);
    if (own(node) !== was[n]) found.push(at);
    childrenOf(node).forEach((child, i) => {
      visit(child, [...at, i]);
    });
  };
  if (isObject(after)) {
    childrenOf(after).forEach((child, i) => {
      visit(child, [i]);
    });
  }
  return found;
}

/** The node at a place, and how to name it to a model: by its id, or by its path. */
function named(scene: Scene, at: readonly number[]): string {
  let node: unknown = scene;
  let path = '';
  for (const i of at) {
    node = isObject(node) ? childrenOf(node)[i] : undefined;
    path += `${path ? '.' : ''}children[${i}]`;
  }
  return isObject(node) && typeof node.id === 'string' && node.id !== '' ? `#${node.id}` : path;
}

const key = (at: readonly number[]): string => at.join('.');

/**
 * A copy of the scene in which every node's id is its place, so that what
 * `inspectFrame` says of an id is said of one node, with or without an id of
 * its own.
 */
function byPlace(scene: Scene): Scene {
  const copy = structuredClone(scene) as unknown as Json;
  const place = (node: unknown, at: number[]): void => {
    if (!isObject(node)) return;
    node.id = key(at);
    childrenOf(node).forEach((child, i) => {
      place(child, [...at, i]);
    });
  };
  childrenOf(copy).forEach((child, i) => {
    place(child, [i]);
  });
  return copy as unknown as Scene;
}

/**
 * Of the nodes at `places`, the ones that are drawn in a picture but covered
 * in every picture, named for a model. A node that shows in one picture is
 * left out, and so is one that draws nothing or lies outside the image, which
 * the scene's warnings speak of.
 */
function covered(drawn: readonly Scene[], places: readonly number[][]): string[] {
  const state = new Map<string, 'shows' | 'covered'>();
  for (const scene of drawn) {
    const frame = compileScene(byPlace(scene));
    const reports = inspectFrame(frame);
    for (const at of places) {
      const id = key(at);
      if (state.get(id) === 'shows') continue;
      const report = reports.get(id);
      if (!report || report.drawn === 0) continue;
      if (report.visible > 0) {
        state.set(id, 'shows');
        continue;
      }
      const { x, y, width, height } = report.bounds;
      const inside = x < frame.width && x + width > 0 && y < frame.height && y + height > 0;
      if (inside) state.set(id, 'covered');
    }
  }
  const scene = drawn[0];
  if (!scene) return [];
  return places.filter((at) => state.get(key(at)) === 'covered').map((at) => named(scene, at));
}

/** The most names to list. */
const MAX_NAMES = 5;

/** A change of an id alone is not meant to show. */
const ID_ONLY = /(?:^|[./])id$/;

/**
 * What to tell a model about a picture drawn right after changes, or nothing.
 * `before` is the scene the changes were applied to, `drawn` the changed
 * scene as each picture shows it, and `svgs` those pictures. `viewed` says
 * that each picture has a view angle in place of the scene's own.
 */
export function observeChanges(
  before: unknown,
  changes: readonly Change[],
  drawn: readonly Scene[],
  svgs: readonly string[],
  viewed: boolean,
): string {
  const one = drawn.length === 1;

  if (!changes.every((c) => ID_ONLY.test(c.path)) && checkScene(before).length === 0) {
    const was = before as Scene;
    const same = drawn.every((scene, i) => {
      const then = viewed && scene.rotate !== undefined ? { ...was, rotate: scene.rotate } : was;
      return renderSvg(then) === svgs[i];
    });
    if (same) {
      const what = one
        ? 'the picture: it is exactly as it was before them'
        : `any of the ${drawn.length} pictures: they are exactly as they were before them`;
      return `These changes did not change ${what}. Check that each path names the shape you meant and that each value is a new one.`;
    }
  }

  const places = changedNodes(before, changes);
  if (places.length === 0) return '';
  const names = covered(drawn, places);
  if (names.length === 0) return '';
  const more = names.length - MAX_NAMES;
  const list = names.slice(0, MAX_NAMES).join(', ') + (more > 0 ? ` and ${more} more` : '');
  return one
    ? `Changed but not seen in this picture, because other shapes are in front: ${list}. Pass views to look from other sides.`
    : `Changed but not seen in any of these ${drawn.length} pictures, because other shapes are in front: ${list}. A shape inside another one shows from no side.`;
}
