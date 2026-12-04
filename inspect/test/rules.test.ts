import { compileScene, type Node } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { checkFrame, colorDifference, type Rule } from '../src/index.ts';

/** A 100 by 100 image, so the scene's origin is at (50, 50). */
const frameOf = (children: Node[]) => compileScene({ width: 100, height: 100, children });

/** A filled rectangle with no stroke, so its area is exactly width times height. */
const slab = (
  id: string,
  color: string,
  width: number,
  height: number,
  more: object = {},
): Node => ({
  type: 'rect',
  id,
  width,
  height,
  fill: true,
  stroke: 0,
  color,
  ...more,
});

/** "back" shows half of itself, "front" all, and "edge" is half outside the image. */
const half = frameOf([
  slab('back', '#e62', 20, 10, { translate: { z: -10 } }),
  slab('front', '#36c', 10, 10, { translate: { x: 5, z: 10 } }),
  slab('edge', '#3a3', 20, 10, { translate: { x: 50, y: 30 } }),
]);

/** Squares side by side, each in one color. */
const row = (colors: Record<string, string>) =>
  frameOf(
    Object.entries(colors).map(([id, color], i) =>
      slab(id, color, 10, 10, { translate: { x: -40 + 15 * i } }),
    ),
  );

describe('checkFrame: shows', () => {
  it('returns nothing for a picture that keeps every rule', () => {
    expect(
      checkFrame(half, [
        { rule: 'shows', node: 'front', min: 1 },
        { rule: 'shows', node: 'back', min: 0.5 },
        { rule: 'shows', node: 'back', min: 0.2, max: 0.6 },
        { rule: 'shows', node: 'edge', max: 0.5 },
      ]),
    ).toEqual([]);
    expect(checkFrame(half, [])).toEqual([]);
  });

  it('says how much shows of a node that shows too little', () => {
    const rule: Rule = { rule: 'shows', node: 'back', min: 0.6 };
    expect(checkFrame(half, [rule])).toEqual([
      {
        index: 0,
        rule,
        nodes: ['back'],
        value: 0.5,
        message: 'rules[0]: expected at least 0.6 of "back" to show, but 0.5 of it shows.',
      },
    ]);
  });

  it('says how much shows of a node that is meant to be partly hidden', () => {
    const [broken] = checkFrame(half, [{ rule: 'shows', node: 'front', min: 0.2, max: 0.5 }]);
    expect(broken?.value).toBe(1);
    expect(broken?.message).toBe(
      'rules[0]: expected at most 0.5 of "front" to show, but 1 of it shows.',
    );
  });

  it('counts the edge of the image as hiding a node', () => {
    const [broken] = checkFrame(half, [{ rule: 'shows', node: 'edge', min: 0.9 }]);
    expect(broken?.value).toBe(0.5);
  });

  it('gives the rules it found broken in their order, each with its place', () => {
    const rules: Rule[] = [
      { rule: 'shows', node: 'back', min: 0.9 },
      { rule: 'shows', node: 'front', min: 0.9 },
      { rule: 'shows', node: 'edge', min: 0.9 },
    ];
    const broken = checkFrame(half, rules);
    expect(broken.map((b) => b.index)).toEqual([0, 2]);
    expect(broken[1]?.rule).toBe(rules[2]);
    expect(broken[1]?.message).toMatch(/^rules\[2\]: /);
  });

  it('does not take a node that is not in the picture for a pass', () => {
    for (const rule of [
      { rule: 'shows', node: 'ghost', min: 0.1 },
      { rule: 'shows', node: 'ghost', max: 0.5 },
    ] as Rule[]) {
      expect(checkFrame(half, [rule])).toEqual([
        {
          index: 0,
          rule,
          nodes: ['ghost'],
          value: undefined,
          message:
            'rules[0]: expected "ghost" to be in the picture, but nothing is drawn for a node with that id.',
        },
      ]);
    }
  });

  it('writes enough digits to tell what shows from the limit', () => {
    // 575 of 960 cells show, which is 0.599 and would round to the limit.
    const frame = frameOf([
      slab('back', '#e62', 40, 24, { translate: { z: -10 } }),
      slab('front', '#36c', 35, 11, { translate: { x: -2.5, y: -6.5, z: 10 } }),
    ]);
    const [broken] = checkFrame(frame, [{ rule: 'shows', node: 'back', min: 0.6 }]);
    expect(broken?.value).toBeCloseTo(575 / 960, 10);
    expect(broken?.message).toBe(
      'rules[0]: expected at least 0.6 of "back" to show, but 0.599 of it shows.',
    );
  });

  it('samples on the cell it is given', () => {
    const rule: Rule = { rule: 'shows', node: 'back', min: 0.5 };
    expect(checkFrame(half, [rule], { cell: 0.5 })).toEqual([]);
    expect(() => checkFrame(half, [rule], { cell: 0 })).toThrow('options.cell');
  });
});

describe('checkFrame: colorsApart', () => {
  const fruit = row({ apple: 'red', leaf: 'green', sky: 'blue' });

  it('passes colors that every kind of vision tells apart', () => {
    expect(
      checkFrame(row({ ball: 'red', box: 'blue', cup: 'gold' }), [
        { rule: 'colorsApart', nodes: ['ball', 'box', 'cup'], min: 15 },
      ]),
    ).toEqual([]);
  });

  it('names the two nodes nearest in color and the eye they are nearest for', () => {
    const rule: Rule = { rule: 'colorsApart', nodes: ['apple', 'leaf', 'sky'], min: 10 };
    const [broken, ...rest] = checkFrame(fruit, [rule]);
    expect(rest).toEqual([]);
    expect(broken).toMatchObject({ index: 0, rule, nodes: ['apple', 'leaf'] });
    expect(broken?.value).toBe(colorDifference('red', 'green', 'protan'));
    expect(broken?.message).toBe(
      'rules[0]: expected the colors of "apple" and "leaf" to be at least 10 apart, but red and green are 6.97 apart to protan vision. In all, 2 pairs of these nodes are nearer than 10.',
    );
  });

  it('asks only the kinds of vision it is given', () => {
    expect(
      checkFrame(fruit, [
        { rule: 'colorsApart', nodes: ['apple', 'leaf'], min: 10, visions: ['normal', 'tritan'] },
      ]),
    ).toEqual([]);
    const [broken] = checkFrame(fruit, [
      { rule: 'colorsApart', nodes: ['apple', 'leaf'], min: 15, visions: ['normal', 'deutan'] },
    ]);
    expect(broken?.value).toBe(colorDifference('red', 'green', 'deutan'));
    expect(broken?.message).toBe(
      'rules[0]: expected the colors of "apple" and "leaf" to be at least 15 apart, but red and green are 13.35 apart to deutan vision.',
    );
  });

  it('is broken by a node that is not there, does not show or has a color it cannot read', () => {
    const frame = frameOf([
      slab('hidden', 'red', 10, 10),
      slab('cover', 'blue', 20, 20, { translate: { z: 5 } }),
      slab('odd', 'oklch(60% 0.1 50)', 10, 10, { translate: { x: 30 } }),
      slab('plain', 'gold', 10, 10, { translate: { x: -30 } }),
    ]);
    const found = (other: string) =>
      checkFrame(frame, [{ rule: 'colorsApart', nodes: ['plain', other], min: 5 }])[0];
    expect(found('cover')).toBeUndefined();
    expect(found('ghost')).toMatchObject({
      nodes: ['ghost'],
      value: undefined,
      message:
        'rules[0]: expected "ghost" to be in the picture, but nothing is drawn for a node with that id.',
    });
    expect(found('hidden')).toMatchObject({
      nodes: ['hidden'],
      value: undefined,
      message: 'rules[0]: expected to compare the color of "hidden", but none of it shows.',
    });
    expect(found('odd')).toMatchObject({
      nodes: ['odd'],
      value: undefined,
      message:
        'rules[0]: expected to compare the color of "odd", but oklch(60% 0.1 50) is not a color this can read. It reads hex, rgb(), hsl() and the CSS names.',
    });
  });

  it('is broken by two nodes of which one is inside the other', () => {
    const frame = frameOf([
      { type: 'group', id: 'tom', children: [slab('shirt', 'red', 20, 30)] },
      slab('ann', 'navy', 20, 30, { translate: { x: 30 } }),
    ]);
    expect(checkFrame(frame, [{ rule: 'colorsApart', nodes: ['tom', 'ann'], min: 5 }])).toEqual([]);
    const [broken] = checkFrame(frame, [
      { rule: 'colorsApart', nodes: ['ann', 'shirt', 'tom'], min: 5 },
    ]);
    expect(broken).toMatchObject({
      nodes: ['shirt', 'tom'],
      value: undefined,
      message:
        'rules[0]: expected "shirt" and "tom" to be two things, but "shirt" is inside "tom".',
    });
  });

  it('checks rules of both kinds in one list', () => {
    const broken = checkFrame(fruit, [
      { rule: 'shows', node: 'apple', min: 1 },
      { rule: 'colorsApart', nodes: ['apple', 'sky'], min: 10 },
      { rule: 'colorsApart', nodes: ['leaf', 'sky'], min: 10 },
      { rule: 'shows', node: 'pear', min: 1 },
    ]);
    expect(broken.map((b) => [b.index, b.nodes])).toEqual([
      [2, ['leaf', 'sky']],
      [3, ['pear']],
    ]);
  });
});

describe('checkFrame: rules that are not written as rules', () => {
  const bad = (rules: unknown) => () => checkFrame(half, rules as Rule[]);

  it('refuses them, so that a mistake is not taken for a pass', () => {
    expect(bad({ rule: 'shows' })).toThrow(
      'rules: expected a list of rules, such as [{ rule: "shows", node: "key", min: 0.6 }].',
    );
    expect(bad(['shows'])).toThrow('rules[0]: expected a rule, such as');
    expect(bad([{ rule: 'visible', node: 'back', min: 0.5 }])).toThrow(
      'rules[0].rule: expected "shows" or "colorsApart", received "visible".',
    );
    expect(bad([{ node: 'back', min: 0.5 }])).toThrow('received nothing.');
    expect(bad([{ rule: 'shows', node: 'back', min: 0.5 }, { rule: 'shows' }])).toThrow(
      'rules[1].node: expected the id of a node, received nothing.',
    );
    expect(bad([{ rule: 'shows', node: 'back', min: 60 }])).toThrow(
      'rules[0].min: expected a number from 0 to 1, received 60. It is a part of the node: 0.6 is 60% of it.',
    );
    expect(bad([{ rule: 'shows', node: 'back', max: '0.5' }])).toThrow(
      'rules[0].max: expected a number from 0 to 1, received "0.5".',
    );
    expect(bad([{ rule: 'shows', node: 'back' }])).toThrow('rules[0]: expected min, max or both.');
    expect(bad([{ rule: 'shows', node: 'back', min: 0.8, max: 0.2 }])).toThrow(
      'rules[0]: expected min to be at most max, received min 0.8 and max 0.2.',
    );
    expect(bad([{ rule: 'colorsApart', nodes: ['back'], min: 10 }])).toThrow(
      'rules[0].nodes: expected the ids of two or more nodes, such as ["ball", "box"], received ["back"].',
    );
    expect(bad([{ rule: 'colorsApart', nodes: ['back', 'back'], min: 10 }])).toThrow(
      'rules[0].nodes: expected every id once, received ["back","back"].',
    );
    expect(bad([{ rule: 'colorsApart', nodes: ['back', 'front'] }])).toThrow(
      'rules[0].min: expected a number of at least 0, received nothing.',
    );
    expect(
      bad([{ rule: 'colorsApart', nodes: ['back', 'front'], min: 10, visions: ['red'] }]),
    ).toThrow(
      'rules[0].visions: expected a list of "normal", "protan", "deutan" or "tritan", received ["red"].',
    );
    for (const run of [bad(null), bad([null]), bad([{ rule: 'shows', node: '', min: 1 }])]) {
      expect(run).toThrow(RangeError);
    }
  });
});
