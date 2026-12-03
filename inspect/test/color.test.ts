import { compileScene, type Node, type Scene } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { colorNames, parseColor } from '../../src/color.ts';
import { readColor } from '../src/color.ts';
import { colorDifference, colorPairs, seenAs, shownColors, VISIONS } from '../src/index.ts';

const frameOf = (children: Node[], more: Partial<Scene> = {}) =>
  compileScene({ width: 100, height: 100, ...more, children });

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
  color,
  fill: true,
  stroke: 0,
  ...more,
});

describe('readColor', () => {
  it('reads a color as @zpup/core does', () => {
    const colors = [
      ...colorNames(),
      'Tomato',
      'TRANSPARENT',
      '#abc',
      '#ABCD',
      '#a1b2c3',
      '#A1B2C3D4',
      ' #fff ',
      '#12',
      '#abcde',
      'rgb(1,2,3)',
      'rgba(1 2 3 / .5)',
      'rgb(10% 20% 30%)',
      'rgb(300 -5 0)',
      'rgb(1,2)',
      'rgb(a,b,c)',
      'hsl(120 50% 50%)',
      'hsla(420deg, 50%, 50%, 0.5)',
      'hsl(-30 100% 50% / 20%)',
      'hsl(359.9 10% 90%)',
      'hsl(360 100% 50%)',
      'hwb(1 2% 3%)',
      'oklch(60% 0.1 50)',
      '',
    ];
    for (const color of colors) expect(readColor(color), color).toEqual(parseColor(color));
    expect(readColor('currentColor')).toBeUndefined();
    expect(readColor(5 as unknown as string)).toBeUndefined();
  });
});

describe('seenAs', () => {
  it('gives the color itself for normal vision, as hex', () => {
    expect(seenAs('tomato', 'normal')).toBe('#ff6347');
    expect(seenAs(' #E62 ', 'normal')).toBe('#ee6622');
    expect(seenAs('rgb(0 128 255 / 50%)', 'normal')).toBe('#0080ff80');
    expect(seenAs('hsl(120 100% 25%)', 'normal')).toBe('#008000');
  });

  it('leaves grays as they are for every kind of vision', () => {
    for (const vision of VISIONS) {
      for (const gray of ['#000000', '#404040', '#808080', '#c0c0c0', '#ffffff']) {
        expect(seenAs(gray, vision), `${gray} ${vision}`).toBe(gray);
      }
    }
  });

  it('shows what an eye that sees fewer colors makes of red and green', () => {
    expect(VISIONS.map((vision) => seenAs('red', vision))).toEqual([
      '#ff0000',
      '#6d5f00',
      '#a39000',
      '#ff000f',
    ]);
    expect(VISIONS.map((vision) => seenAs('green', vision))).toEqual([
      '#008000',
      '#837200',
      '#776a18',
      '#007c6c',
    ]);
    // A blue and a yellow stay a blue and a yellow where red and green are lost.
    expect(seenAs('#0000ff', 'deutan')).toBe('#003dfb');
  });

  it('gives nothing for a color it cannot read', () => {
    expect(seenAs('oklch(60% 0.1 50)', 'protan')).toBeUndefined();
    expect(seenAs('currentColor', 'normal')).toBeUndefined();
    expect(seenAs('blu', 'normal')).toBeUndefined();
  });

  it('refuses a kind of vision it does not know', () => {
    expect(() => seenAs('red', 'colorblind' as 'normal')).toThrow(
      'vision: expected "normal", "protan", "deutan" or "tritan", received "colorblind".',
    );
    expect(() => seenAs('red', undefined as unknown as 'normal')).toThrow(RangeError);
  });
});

describe('colorDifference', () => {
  it('is 0 for one color, however it is written, and 100 for black against white', () => {
    expect(colorDifference('#e62', 'rgb(238, 102, 34)')).toBe(0);
    expect(colorDifference('white', '#FFF')).toBe(0);
    expect(colorDifference('black', 'white')).toBeCloseTo(100, 5);
    for (const vision of VISIONS)
      expect(colorDifference('black', 'white', vision)).toBeCloseTo(100, 3);
  });

  it('is the distance in Oklab', () => {
    // Red is at (0.627955, 0.224863, 0.125846) and blue at (0.452014, -0.032457, -0.311528).
    expect(colorDifference('red', 'black')).toBeCloseTo(
      100 * Math.hypot(0.627955, 0.224863, 0.125846),
      3,
    );
    expect(colorDifference('blue', 'black')).toBeCloseTo(
      100 * Math.hypot(0.452014, 0.032457, 0.311528),
      3,
    );
    expect(colorDifference('red', 'blue')).toBeCloseTo(
      100 * Math.hypot(0.627955 - 0.452014, 0.224863 + 0.032457, 0.125846 + 0.311528),
      3,
    );
  });

  it('does not depend on the order of the colors or on alpha', () => {
    expect(colorDifference('teal', 'gold', 'tritan')).toBe(
      colorDifference('gold', 'teal', 'tritan'),
    );
    expect(colorDifference('#ff000080', '#00ff00')).toBe(colorDifference('#ff0000', '#00ff00'));
  });

  it('is small between red and green for an eye that lacks the cones to tell them apart', () => {
    const apart = (vision: (typeof VISIONS)[number]) =>
      colorDifference('red', 'green', vision) as number;
    expect(apart('normal')).toBeCloseTo(38.1, 1);
    expect(apart('protan')).toBeCloseTo(7.0, 1);
    expect(apart('deutan')).toBeCloseTo(13.4, 1);
    expect(apart('tritan')).toBeCloseTo(35.9, 1);
    // Blue and yellow stay far apart for the two, and yellow nears white for the third.
    expect(colorDifference('blue', 'yellow', 'protan')).toBeGreaterThan(60);
    expect(colorDifference('blue', 'yellow', 'deutan')).toBeGreaterThan(60);
    expect(colorDifference('yellow', 'white', 'tritan')).toBeLessThan(6);
    expect(colorDifference('yellow', 'white', 'normal')).toBeGreaterThan(20);
  });

  it('gives nothing when it cannot read a color', () => {
    expect(colorDifference('red', 'oklch(60% 0.1 50)')).toBeUndefined();
    expect(colorDifference('currentColor', 'red', 'deutan')).toBeUndefined();
    expect(() => colorDifference('red', 'green', 'x' as 'normal')).toThrow(RangeError);
  });
});

describe('shownColors', () => {
  it('lists the colors a node shows with their areas, the largest first', () => {
    const shown = shownColors(
      frameOf([
        {
          type: 'group',
          id: 'flag',
          children: [
            slab('field', '#26e', 40, 30),
            slab('stripe', 'white', 40, 10, { translate: { z: 1 } }),
          ],
        },
      ]),
    );
    expect([...shown.keys()].sort()).toEqual(['field', 'flag', 'stripe']);
    expect(shown.get('flag')).toEqual([
      { color: '#26e', area: 800 },
      { color: 'white', area: 400 },
    ]);
    // What the stripe hides of the field is not counted.
    expect(shown.get('field')).toEqual([{ color: '#26e', area: 800 }]);
    expect(shown.get('stripe')).toEqual([{ color: 'white', area: 400 }]);
  });

  it('leaves out a node that does not show', () => {
    const shown = shownColors(
      frameOf([
        slab('back', 'red', 10, 10),
        slab('front', 'blue', 20, 20, { translate: { z: 5 } }),
      ]),
    );
    expect([...shown.keys()]).toEqual(['front']);
  });

  it('gives the faces of a solid in the colors they are shaded', () => {
    const frame = frameOf(
      [{ type: 'box', id: 'crate', width: 40, height: 40, depth: 40, color: '#c96', stroke: 0 }],
      { rotate: { x: -30, y: 30 } },
    );
    const colors = shownColors(frame).get('crate') as { color: string; area: number }[];
    expect(colors).toHaveLength(3);
    expect(new Set(colors.map((c) => c.color)).size).toBe(3);
    expect(colors.every((c) => c.area > 100)).toBe(true);
    for (const c of colors) expect(colorDifference(c.color, '#c96')).toBeLessThan(15);
  });

  it('samples on the grid it is given', () => {
    const frame = frameOf([slab('a', 'red', 20, 10)]);
    expect(shownColors(frame, { cell: 2 }).get('a')).toEqual([{ color: 'red', area: 200 }]);
    expect(() => shownColors(frame, { cell: 0 })).toThrow(RangeError);
  });
});

describe('colorPairs', () => {
  const row = (colors: Record<string, string>) =>
    frameOf(
      Object.entries(colors).map(([id, color], i) =>
        slab(id, color, 10, 10, { translate: { x: -40 + 15 * i } }),
      ),
    );

  it('says how far apart the colors of every two nodes look, the hardest pair first', () => {
    const pairs = colorPairs(row({ apple: 'red', leaf: 'green', sky: 'blue' }));
    expect(pairs.map((pair) => pair.ids)).toEqual([
      ['apple', 'leaf'],
      ['leaf', 'sky'],
      ['apple', 'sky'],
    ]);
    const [first] = pairs;
    expect(first?.colors).toEqual(['red', 'green']);
    expect(first?.leastFor).toBe('protan');
    expect(first?.least).toBe(first?.difference.protan);
    for (const vision of VISIONS) {
      expect(first?.difference[vision]).toBe(colorDifference('red', 'green', vision));
    }
    expect(pairs[1]?.leastFor).toBe('tritan');
    expect(pairs.map((pair) => Math.round(pair.least))).toEqual([7, 10, 36]);
  });

  it('finds the pair a question about color cannot be asked of', () => {
    const hard = colorPairs(row({ ball: 'green', box: 'brown', cup: 'gold' })).filter(
      (pair) => pair.least < 10,
    );
    expect(hard.map((pair) => [pair.ids, pair.leastFor])).toEqual([[['ball', 'box'], 'deutan']]);
  });

  it('compares a node by the color it shows the most of', () => {
    const frame = frameOf([
      {
        type: 'group',
        id: 'tom',
        translate: { x: -20 },
        children: [
          slab('shirt', 'red', 20, 30),
          slab('hat', 'navy', 20, 8, { translate: { y: -19 } }),
        ],
      },
      slab('ann', 'navy', 20, 30, { translate: { x: 20 } }),
    ]);
    const pairs = colorPairs(frame, { ids: ['tom', 'ann'] });
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.colors).toEqual(['red', 'navy']);
  });

  it('leaves out a pair of which one is inside the other', () => {
    const frame = frameOf([
      { type: 'group', id: 'tom', children: [slab('shirt', 'red', 20, 30)] },
      slab('ann', 'navy', 20, 30, { translate: { x: 30 } }),
    ]);
    expect(colorPairs(frame).map((pair) => pair.ids)).toEqual([
      ['tom', 'ann'],
      ['shirt', 'ann'],
    ]);
  });

  it('leaves out a node that does not show and one whose color it cannot read', () => {
    const frame = frameOf([
      slab('hidden', 'red', 10, 10),
      slab('cover', 'blue', 20, 20, { translate: { z: 5 } }),
      slab('odd', 'oklch(60% 0.1 50)', 10, 10, { translate: { x: 30 } }),
      slab('plain', 'gold', 10, 10, { translate: { x: -30 } }),
    ]);
    expect(colorPairs(frame).map((pair) => pair.ids)).toEqual([['cover', 'plain']]);
    expect(colorPairs(frame, { ids: ['hidden', 'cover'] })).toEqual([]);
    expect(shownColors(frame).get('odd')).toEqual([{ color: 'oklch(60% 0.1 50)', area: 100 }]);
  });

  it('refuses an id that no node has', () => {
    const frame = row({ ball: 'red', box: 'blue' });
    expect(() => colorPairs(frame, { ids: ['ball', 'bax'] })).toThrow(
      'options.ids: no node with the id "bax" is drawn. The ids are "ball", "box".',
    );
    expect(() => colorPairs(frame, { ids: 'ball' as unknown as string[] })).toThrow(RangeError);
    expect(colorPairs(frameOf([]))).toEqual([]);
  });
});
