import { renderSvg, type Scene, ZpupValidationError } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { pup } from '../../examples/pup.ts';
import { robot } from '../../examples/robot.ts';
import { renderLayersSvg, splitLayers } from '../src/index.ts';
import { readPicture, readSvg, writeSvg } from '../src/svg.ts';

/** A body, an arm that hangs from a shoulder with a hand on it, and a hat. */
const figure: Scene = {
  width: 100,
  height: 100,
  title: 'A figure',
  background: '#fff',
  zoom: 2,
  children: [
    { type: 'dot', id: 'body', stroke: 30, color: '#e62' },
    {
      type: 'group',
      id: 'shoulder',
      translate: { x: 18, y: -6 },
      rotate: { z: 20 },
      scale: 1.5,
      children: [
        {
          type: 'group',
          id: 'arm',
          translate: { y: 4 },
          children: [
            { type: 'path', path: [{}, { y: 20 }], stroke: 6, color: '#c41' },
            { type: 'dot', id: 'hand', translate: { y: 20 }, stroke: 8, color: '#fc9' },
          ],
        },
        { type: 'dot', id: 'pad', stroke: 9, color: '#933' },
      ],
    },
    // In front of all the rest, so it is painted last.
    { type: 'dot', id: 'hat', translate: { y: -20, z: 40 }, stroke: 12, color: '#26e' },
  ],
};

/** Freezes a value all the way down, so that a write to it throws. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const inner of Object.values(value)) frozen(inner);
    Object.freeze(value);
  }
  return value;
}

/** The shapes of a picture as text. */
const shapes = (scene: Scene): string[] => readPicture(renderSvg(scene)).shapes.map(writeSvg);

describe('splitLayers', () => {
  it('gives the rest first, then a scene for each id', () => {
    const [rest, hat, body] = splitLayers(figure, ['hat', 'body']);
    expect(rest?.children.map((node) => node.id)).toEqual(['shoulder']);
    expect(hat?.children).toEqual([figure.children[2]]);
    expect(body?.children).toEqual([figure.children[0]]);
  });

  it('keeps the view of the scene, and its background and title in the first only', () => {
    const [rest, hat] = splitLayers(figure, ['hat']);
    expect(rest).toMatchObject({ width: 100, height: 100, zoom: 2, background: '#fff' });
    expect(rest?.title).toBe('A figure');
    expect(hat).toMatchObject({ width: 100, height: 100, zoom: 2 });
    expect(hat).not.toHaveProperty('background');
    expect(hat).not.toHaveProperty('title');
  });

  it('keeps a node where it is: what it sits in stays, as groups that draw nothing else', () => {
    const [rest, hand] = splitLayers(figure, ['hand']);
    expect(hand?.children).toEqual([
      {
        type: 'group',
        id: 'shoulder',
        translate: { x: 18, y: -6 },
        rotate: { z: 20 },
        scale: 1.5,
        children: [
          {
            type: 'group',
            id: 'arm',
            translate: { y: 4 },
            children: [{ type: 'dot', id: 'hand', translate: { y: 20 }, stroke: 8, color: '#fc9' }],
          },
        ],
      },
    ]);
    // The same shape at the same place as in the whole scene.
    expect(shapes(figure)).toContain(shapes(hand as Scene)[0]);
    expect(shapes(hand as Scene)).toHaveLength(1);
    expect(shapes(rest as Scene)).toHaveLength(shapes(figure).length - 1);
  });

  it('draws a listed node that is in another listed node in its own scene only', () => {
    const [rest, shoulder, hand] = splitLayers(figure, ['shoulder', 'hand']);
    expect(rest?.children.map((node) => node.id)).toEqual(['body', 'hat']);
    expect(shapes(shoulder as Scene)).toHaveLength(2);
    expect(shapes(hand as Scene)).toHaveLength(1);
    // Whichever is listed first.
    const [, handFirst, shoulderLast] = splitLayers(figure, ['hand', 'shoulder']);
    expect(handFirst).toEqual(hand);
    expect(shoulderLast).toEqual(shoulder);
  });

  it('draws every shape of the scene in exactly one of the scenes', () => {
    for (const [scene, ids] of [
      [figure, ['hat', 'arm', 'pad']],
      [pup, ['head', 'tail']],
      [{ ...pup, shading: 'soft' }, ['head', 'tail', 'nose']],
      [robot, ['left-arm', 'head', 'antenna']],
    ] as [Scene, string[]][]) {
      const parts = splitLayers(scene, ids);
      expect(parts).toHaveLength(ids.length + 1);
      expect(parts.flatMap(shapes).sort()).toEqual(shapes(scene).sort());
    }
  });

  it('keeps a hidden group hidden', () => {
    const hidden = structuredClone(figure);
    (hidden.children[1] as { visible?: boolean }).visible = false;
    const [, hand] = splitLayers(hidden, ['hand']);
    expect(shapes(hand as Scene)).toEqual([]);
  });

  it('gives copies and leaves the scene as it is', () => {
    const scene = frozen(structuredClone(figure));
    const [rest, hat] = splitLayers(scene, ['hat']);
    expect(scene).toEqual(figure);
    expect(hat?.children[0]).toEqual(scene.children[2]);
    expect(hat?.children[0]).not.toBe(scene.children[2]);
    expect(rest?.children[0]).not.toBe(scene.children[0]);
  });

  it('gives the whole scene when no id is listed', () => {
    expect(splitLayers(figure, [])).toEqual([figure]);
  });

  it('refuses ids it cannot split by', () => {
    expect(() => splitLayers(figure, ['hat', 'cape'])).toThrow(RangeError);
    expect(() => splitLayers(figure, ['hat', 'cape'])).toThrow(
      'ids[1]: no node has the id "cape".',
    );
    expect(() => splitLayers(figure, ['hat', 'hat'])).toThrow('ids[1]: "hat" is listed twice.');
    expect(() => splitLayers(figure, [''])).toThrow(TypeError);
    expect(() => splitLayers(figure, [3 as unknown as string])).toThrow(
      /^ids\[0\]: expected the id/,
    );
    expect(() => splitLayers(figure, 'hat' as unknown as string[])).toThrow(
      /^ids: expected a list/,
    );
    expect(() => splitLayers(null as unknown as Scene, ['hat'])).toThrow(
      /^scene: expected a scene/,
    );
  });
});

describe('renderLayersSvg', () => {
  it('draws each scene in a group of its own, the first at the bottom', () => {
    const [rest, hat] = splitLayers(figure, ['hat']) as [Scene, Scene];
    const svg = renderLayersSvg({ rest, hat });
    const whole = readPicture(renderSvg(figure));
    const root = readSvg(svg);
    expect(root.attributes).toEqual(whole.attributes);
    expect(root.children.map((child) => child.tag)).toEqual(['title', 'rect', 'g', 'g']);
    expect(root.children[0]).toEqual(whole.title);
    expect(root.children[1]).toEqual(whole.background);
    const [bottom, top] = root.children.slice(2);
    expect(bottom?.attributes).toEqual({ 'data-layer': 'rest' });
    expect(top?.attributes).toEqual({ 'data-layer': 'hat' });
    expect(bottom?.children.map(writeSvg)).toEqual(shapes(rest));
    expect(top?.children.map(writeSvg)).toEqual(shapes(hat));
    // One line for each layer.
    expect(svg.trimEnd().split('\n')).toHaveLength(6);
    expect(svg.endsWith('</svg>\n')).toBe(true);
  });

  it('is the picture of the whole scene when nothing of a layer is behind an earlier one', () => {
    const [rest, hat] = splitLayers(figure, ['hat']) as [Scene, Scene];
    const layered = readSvg(renderLayersSvg({ rest, hat }));
    const drawn = layered.children.flatMap((child) => (child.tag === 'g' ? child.children : []));
    // The hat is the last shape of the scene, so the order is the same.
    expect(drawn.map(writeSvg)).toEqual(shapes(figure));
  });

  it('takes the size, the title and the background from the first scene', () => {
    const svg = renderLayersSvg({
      back: { ...figure, background: '#def', title: 'Back' },
      front: { ...figure, background: '#000', title: 'Front' },
    });
    expect(svg).toContain('aria-label="Back"');
    expect(svg).toContain('<title>Back</title>');
    expect(svg).toContain('fill="#def"');
    expect(svg).not.toContain('Front');
    expect(svg).not.toContain('#000');
    expect(svg.match(/<rect /g)).toHaveLength(1);
  });

  it('gives each layer the outline of its own scene', () => {
    const [rest, hat] = splitLayers(figure, ['hat']) as [Scene, Scene];
    const svg = renderLayersSvg({ rest, hat: { ...hat, outline: 3, outlineColor: '#123' } });
    const [bottom, top] = readSvg(svg).children.slice(2);
    expect(bottom?.children.some((child) => child.tag === 'g')).toBe(false);
    expect(top?.children[0]).toMatchObject({ tag: 'g', attributes: { stroke: '#123' } });
    expect(top?.children[0]?.children).toHaveLength(1);
  });

  it('keeps a gradient that several layers use once', () => {
    const soft = { ...pup, shading: 'soft' as const };
    const [rest, head] = splitLayers(soft, ['head']) as [Scene, Scene];
    const root = readSvg(renderLayersSvg({ rest, head }));
    const defs = root.children.filter((child) => child.tag === 'defs');
    expect(defs).toHaveLength(1);
    const ids = defs[0]?.children.map((def) => def.attributes.id) ?? [];
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(
      readPicture(renderSvg(soft))
        .defs.map((def) => def.attributes.id)
        .sort(),
    );
  });

  it('passes the SVG options on', () => {
    const [rest, hat] = splitLayers(figure, ['hat']) as [Scene, Scene];
    expect(renderLayersSvg({ rest, hat }, { nodeIds: true })).toContain('data-node="hat"');
  });

  it('refuses names that cannot be used', () => {
    expect(() => renderLayersSvg({ 'the hat': figure })).toThrow(/^layers: the name "the hat"/);
    expect(() => renderLayersSvg({})).toThrow('layers: expected at least one scene.');
    expect(() => renderLayersSvg([figure] as unknown as Record<string, Scene>)).toThrow(TypeError);
  });

  it('wants one size for all the scenes', () => {
    expect(() => renderLayersSvg({ rest: figure, hat: { ...figure, height: 120 } })).toThrow(
      'The scene "hat" is 100 by 120 and "rest" is 100 by 100. They are drawn in one picture, so give them one width and height.',
    );
  });

  it('says which scene is invalid', () => {
    const bad = { ...figure, zoom: -1 };
    expect(() => renderLayersSvg({ rest: figure, hat: bad })).toThrow(ZpupValidationError);
    expect(() => renderLayersSvg({ rest: figure, hat: bad })).toThrow(/^Invalid scene "hat" /);
  });
});
