import { checkScene, type GroupNode, type Node, renderSvg, type Scene } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { pup } from '../../examples/pup.ts';
import { colorsOf, instance } from '../src/index.ts';

/** A figure with a body, an arm at a joint and a hat with a band that has no id. */
const figure: GroupNode = {
  type: 'group',
  id: 'figure',
  translate: { y: 10 },
  children: [
    { type: 'dot', id: 'body', stroke: 30, color: '#e62' },
    {
      type: 'group',
      id: 'arm',
      translate: { x: 15 },
      children: [{ type: 'path', id: 'hand', path: [{}, { x: 12 }], stroke: 5, color: '#fc9' }],
    },
    {
      type: 'cone',
      id: 'hat',
      translate: { y: -15 },
      rotate: { x: 90 },
      diameter: 16,
      length: 14,
      color: '#26e',
      children: [{ type: 'ellipse', diameter: 16, stroke: 2, color: '#fff' }],
    },
  ],
};

const scene = (...children: Node[]): Scene => ({ width: 200, height: 120, children });

/** The node at a place in the list of a node's children. */
const child = (node: Node, i: number) => (node.children ?? [])[i] as Node & Record<string, unknown>;

/** The ids of a node and of every node inside it, in order. */
const idsOf = (node: Node): (string | undefined)[] => [
  node.id,
  ...(node.children ?? []).flatMap(idsOf),
];

describe('instance', () => {
  it('copies a node under a name, with the name before every id inside it', () => {
    const tom = instance(figure, 'tom');
    expect(idsOf(tom)).toEqual(['tom', 'tom-body', 'tom-arm', 'tom-hand', 'tom-hat', undefined]);
    expect({ ...tom, id: 'figure', children: [] }).toEqual({ ...figure, children: [] });
    // The node is as it was.
    expect(idsOf(figure)).toEqual(['figure', 'body', 'arm', 'hand', 'hat', undefined]);
  });

  it('shares nothing with the node, so both can be in one scene', () => {
    const tom = instance(figure, 'tom');
    const ann = instance(figure, 'ann', { translate: { x: 50 } });
    expect(checkScene(scene(figure, tom, ann))).toEqual([]);
    expect(tom.children?.[1]).not.toBe(figure.children?.[1]);
    expect(tom.translate).not.toBe(figure.translate);
    (tom.translate as { y: number }).y = 99;
    expect(figure.translate).toEqual({ y: 10 });
    // The same node twice is what a scene refuses.
    expect(checkScene(scene(figure, figure))).toHaveLength(1);
  });

  it('gives a node without an id one', () => {
    expect(instance({ type: 'dot', stroke: 10 }, 'spot')).toEqual({
      type: 'dot',
      id: 'spot',
      stroke: 10,
    });
  });

  it('puts where the copy is, how it is turned and how large it is over the node', () => {
    const ann = instance(figure, 'ann', {
      translate: { x: 50 },
      rotate: { y: 30 },
      scale: 0.8,
      visible: false,
    });
    expect(ann).toMatchObject({
      translate: { x: 50 },
      rotate: { y: 30 },
      scale: 0.8,
      visible: false,
    });
    expect(instance(figure, 'tom').translate).toEqual({ y: 10 });
  });

  it('gives the copy other colors, by a table or a function', () => {
    const ann = instance(figure, 'ann', { colors: { '#E62': '#2a6', '#fff': 'gold' } });
    expect(colorsOf(ann)).toEqual(['#2a6', '#fc9', '#26e', 'gold']);
    const gray = instance(figure, 'ghost', { colors: () => '#999' });
    expect(colorsOf(gray)).toEqual(['#999']);
    expect(colorsOf(figure)).toEqual(['#e62', '#fc9', '#26e', '#fff']);
  });

  it('leaves a part out', () => {
    const bare = instance(figure, 'bare', { parts: { hat: false } });
    expect(idsOf(bare)).toEqual(['bare', 'bare-body', 'bare-arm', 'bare-hand']);
    expect(figure.children).toHaveLength(3);
  });

  it('puts an object over a part, key by key', () => {
    const waving = instance(figure, 'waving', {
      parts: {
        arm: { rotate: { z: -60 } },
        hat: { color: 'gold', length: 20, rotate: undefined },
      },
    });
    const [, arm, hat] = waving.children as [Node, Node, Node];
    expect(arm).toMatchObject({ id: 'waving-arm', translate: { x: 15 }, rotate: { z: -60 } });
    expect(hat).toMatchObject({ id: 'waving-hat', color: 'gold', length: 20, diameter: 16 });
    expect('rotate' in hat).toBe(false);
    expect(checkScene(scene(waving))).toEqual([]);
  });

  it('puts another node in the place of a part, under the id of the part', () => {
    const cap: Node = {
      type: 'hemisphere',
      id: 'cap',
      diameter: 18,
      color: '#e62',
      children: [{ type: 'dot', id: 'button', stroke: 3 }],
    };
    const ann = instance(figure, 'ann', { colors: { '#e62': '#2a6' }, parts: { hat: cap } });
    expect(idsOf(ann)).toEqual(['ann', 'ann-body', 'ann-arm', 'ann-hand', 'ann-hat', 'ann-button']);
    // The parts are changed after the colors: the cap keeps the color it was given.
    expect(child(ann, 2)).toMatchObject({ type: 'hemisphere', diameter: 18, color: '#e62' });
    expect(child(ann, 0).color).toBe('#2a6');
    // Nothing of the cone it took the place of is left, and the cap is as it was.
    expect('length' in child(ann, 2)).toBe(false);
    expect(cap.id).toBe('cap');
    expect(child(ann, 2)).not.toBe(cap);
    expect(checkScene(scene(ann, instance(figure, 'tom', { parts: { hat: cap } })))).toEqual([]);
  });

  it('names what a change adds to a part', () => {
    const feather: Node = { type: 'path', id: 'feather', path: [{}, { y: -10 }], stroke: 2 };
    const ann = instance(figure, 'ann', { parts: { hat: { children: [feather] } } });
    expect(child(ann, 2).children).toEqual([{ ...feather, id: 'ann-feather' }]);
    expect(feather.id).toBe('feather');
  });

  it('changes every part that has the id, and the node itself by its own', () => {
    const pair: GroupNode = {
      type: 'group',
      id: 'pair',
      children: [
        { type: 'dot', id: 'eye', translate: { x: -5 }, stroke: 4 },
        { type: 'dot', id: 'eye', translate: { x: 5 }, stroke: 4 },
      ],
    };
    const wide = instance(pair, 'wide', { parts: { eye: { stroke: 8 }, pair: { scale: 2 } } });
    expect(wide.scale).toBe(2);
    expect(wide.children?.map((eye) => (eye as { stroke: number }).stroke)).toEqual([8, 8]);
    // A part inside one that is left out can still be named.
    expect(idsOf(instance(figure, 'x', { parts: { arm: false, hand: { stroke: 9 } } }))).toEqual([
      'x',
      'x-body',
      'x-hat',
      undefined,
    ]);
  });

  it('says which parts there are when a change names none of them', () => {
    expect(() => instance(figure, 'tom', { parts: { hatt: false } })).toThrow(
      'options.parts: the node has no part with the id "hatt". Its ids are "figure", "body", "arm", "hand", "hat".',
    );
    expect(() => instance({ type: 'dot' }, 'tom', { parts: { hat: false } })).toThrow(
      'options.parts: the node has no part with the id "hat". None of its parts has an id.',
    );
    expect(() => instance(figure, 'tom', { parts: { figure: false } })).toThrow(
      /^options\.parts\.figure: this is the node itself/,
    );
    expect(() => instance(figure, 'tom', { parts: { hat: true as unknown as false } })).toThrow(
      /^options\.parts\.hat: expected false to leave the part out, a node to take its place, or an object to put over it, received true\./,
    );
  });

  it('refuses a copy without a name and what is not a node', () => {
    expect(() => instance(figure, '')).toThrow(RangeError);
    expect(() => instance(figure, undefined as unknown as string)).toThrow(TypeError);
    expect(() => instance(undefined as unknown as Node, 'tom')).toThrow(/^node: expected a node/);
    expect(() => instance([figure] as unknown as Node, 'tom')).toThrow(TypeError);
  });

  it('makes a cast of one figure that draws as different pictures', () => {
    const [body] = pup.children as [Node];
    const rex = instance(body, 'rex', { translate: { x: -60 }, scale: 0.6 });
    const fido = instance(body, 'fido', {
      translate: { x: 60 },
      scale: 0.6,
      colors: (color) => (color === colorsOf(body)[0] ? '#555' : color),
    });
    const cast: Scene = { ...pup, children: [rex, fido] };
    expect(checkScene(cast)).toEqual([]);
    const svg = renderSvg(cast, { nodeIds: true });
    expect(svg).toContain('data-node="rex');
    expect(svg).toContain('data-node="fido');
    expect(svg).toContain('#555');
  });
});
