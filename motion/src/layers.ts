import type { GroupNode, Node, Scene, SvgOptions } from '@zpup/core';
import { draw, sameSize } from './draw.ts';
import { Defs, head, named, type Picture, writeSvg } from './svg.ts';

// The build takes neither DOM nor Node typings, and both have this.
declare const structuredClone: <T>(value: T) => T;

/**
 * Splits a scene into scenes that each draw a part of it from the same view:
 * first everything but the named nodes, then one scene for each id, with
 * that node and all that is in it. Drawn over each other in this order they
 * give the picture of the whole scene, except where a node in a later scene
 * is behind something in an earlier one: layers hide each other by their
 * order, not by depth.
 *
 * A node keeps its place: the nodes it sits in stay as groups with their
 * `translate`, `rotate` and `scale`. A named node inside another named node
 * is drawn in its own scene only. The first scene keeps the background and
 * the title.
 *
 * @throws {RangeError} when no node has one of the ids, or an id is listed twice.
 */
export function splitLayers(scene: Scene, ids: readonly string[]): Scene[] {
  if (typeof scene !== 'object' || scene === null || !Array.isArray(scene.children)) {
    throw new TypeError('scene: expected a scene with "children".');
  }
  if (!Array.isArray(ids)) {
    throw new TypeError('ids: expected a list of node ids, such as ["hero"].');
  }
  const layerOf = new Map<string, number>();
  ids.forEach((id, i) => {
    if (typeof id !== 'string' || id === '') {
      throw new TypeError(`ids[${i}]: expected the id of a node, received ${String(id)}.`);
    }
    if (layerOf.has(id)) throw new RangeError(`ids[${i}]: "${id}" is listed twice.`);
    layerOf.set(id, i + 1);
  });

  const found = new Set<number>();
  /** The part of a node that the layer draws, or nothing. `around` is the layer the node sits in. */
  const part = (node: Node, around: number, layer: number): Node | undefined => {
    const listed = node.id === undefined ? undefined : layerOf.get(node.id);
    if (listed !== undefined) found.add(listed);
    const own = listed ?? around;
    const children = (node.children ?? [])
      .map((child) => part(child, own, layer))
      .filter((child) => child !== undefined);
    if (own === layer) return node.children === undefined ? node : { ...node, children };
    if (children.length === 0) return undefined;
    // Only something in it is drawn here: what places it stays, what draws it does not.
    const { id, translate, rotate, scale, visible } = node;
    const bare: GroupNode = {
      type: 'group',
      ...(id !== undefined && { id }),
      ...(translate !== undefined && { translate }),
      ...(rotate !== undefined && { rotate }),
      ...(scale !== undefined && { scale }),
      ...(visible !== undefined && { visible }),
      children,
    };
    return bare;
  };

  const { background: _background, title: _title, ...over } = scene;
  const layers = [scene, ...ids.map(() => over as Scene)].map((base, layer) =>
    structuredClone({
      ...base,
      children: scene.children
        .map((child) => part(child, 0, layer))
        .filter((child) => child !== undefined),
    }),
  );
  ids.forEach((id, i) => {
    if (!found.has(i + 1)) throw new RangeError(`ids[${i}]: no node has the id "${id}".`);
  });
  return layers;
}

/**
 * Renders several scenes of one size into one SVG document, each in a group
 * of its own with its name in `data-layer`, the first at the bottom. A rule
 * such as `[data-layer="hero"] { opacity: 0.5 }` then styles or moves one
 * layer as a whole, and each scene can have its own `outline`.
 *
 * The size, the title and the background are the first scene's.
 *
 * @param layers the scenes by name, from the bottom up.
 * @throws {ZpupValidationError} when a scene or the SVG options are invalid.
 * @throws {RangeError} when a name cannot be used or the scenes differ in size.
 */
export function renderLayersSvg(layers: Record<string, Scene>, options: SvgOptions = {}): string {
  const entries = named(layers, 'layers');
  const defs = new Defs();
  const groups: string[] = [];
  let first: Picture | undefined;
  for (const [name, scene] of entries) {
    const picture = draw(scene, options, `scene "${name}"`);
    first ??= picture;
    sameSize(picture, first, `The scene "${name}"`, `"${(entries[0] as [string, Scene])[0]}"`);
    defs.add(picture.defs);
    groups.push(`<g data-layer="${name}">${picture.shapes.map(writeSvg).join('')}</g>`);
  }
  const bottom = first as Picture;
  const lines = head(bottom);
  if (bottom.background) lines.push(writeSvg(bottom.background));
  lines.push(...defs.lines(), ...groups, '</svg>');
  return `${lines.join('\n')}\n`;
}
