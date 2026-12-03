import { compileScene, type Node, type Scene } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { lighthouse } from '../../examples/lighthouse.ts';
import { compareFrames, inspectFrame, nodeAt } from '../src/index.ts';

/** A 100 by 100 image, so the scene's origin is at (50, 50). */
const frameOf = (children: Node[], more: Partial<Scene> = {}) =>
  compileScene({ width: 100, height: 100, ...more, children });

/** A filled rectangle with no stroke, so its area is exactly width times height. */
const slab = (id: string | undefined, width: number, height: number, more: object = {}): Node => ({
  type: 'rect',
  ...(id === undefined ? {} : { id }),
  width,
  height,
  fill: true,
  stroke: 0,
  ...more,
});

/** Within a part of the expected value. */
const near = (value: number, expected: number, part: number) =>
  expect(Math.abs(value - expected)).toBeLessThanOrEqual(expected * part);

describe('inspectFrame', () => {
  it('measures a node that nothing hides', () => {
    const report = inspectFrame(frameOf([slab('a', 20, 10)]));
    expect([...report.keys()]).toEqual(['a']);
    expect(report.get('a')).toEqual({
      bounds: { x: 40, y: 45, width: 20, height: 10 },
      drawn: 200,
      visible: 200,
      fraction: 1,
      visibleBounds: { x: 40, y: 45, width: 20, height: 10 },
      center: { x: 50, y: 50 },
    });
  });

  it('says how much of a node shows behind another', () => {
    const report = inspectFrame(
      frameOf([
        slab('back', 20, 10, { translate: { z: -10 }, color: '#e62' }),
        slab('front', 10, 10, { translate: { x: 5, z: 10 }, color: '#36c' }),
        slab('lost', 4, 4, { translate: { x: 5, z: -5 } }),
      ]),
    );
    expect(report.get('back')).toMatchObject({
      drawn: 200,
      visible: 100,
      fraction: 0.5,
      bounds: { x: 40, y: 45, width: 20, height: 10 },
      visibleBounds: { x: 40, y: 45, width: 10, height: 10 },
      center: { x: 45, y: 50 },
    });
    expect(report.get('front')).toMatchObject({ drawn: 100, visible: 100, fraction: 1 });
    // In front of "back" but wholly behind "front".
    expect(report.get('lost')).toEqual({
      bounds: { x: 53, y: 48, width: 4, height: 4 },
      drawn: 16,
      visible: 0,
      fraction: 0,
      visibleBounds: undefined,
      center: undefined,
    });
  });

  it('counts a node with what is inside it, and its own parts hide nothing of it', () => {
    const report = inspectFrame(
      frameOf([
        {
          type: 'group',
          id: 'cat',
          children: [slab('a', 20, 10), slab('b', 20, 10, { translate: { x: 10, z: 1 } })],
        },
        slab(undefined, 6, 6, { translate: { x: -30 } }),
      ]),
    );
    expect([...report.keys()]).toEqual(['cat', 'a', 'b']);
    expect(report.get('cat')).toMatchObject({
      bounds: { x: 40, y: 45, width: 30, height: 10 },
      drawn: 300,
      visible: 300,
      fraction: 1,
    });
    // Half of "a" is behind "b", which is another node.
    expect(report.get('a')).toMatchObject({ drawn: 200, visible: 100, fraction: 0.5 });
    expect(report.get('b')).toMatchObject({ drawn: 200, visible: 200, fraction: 1 });
  });

  it('counts what is outside the image as not showing', () => {
    const report = inspectFrame(frameOf([slab('edge', 20, 10, { translate: { x: 50 } })]));
    expect(report.get('edge')).toMatchObject({
      bounds: { x: 90, y: 45, width: 20, height: 10 },
      drawn: 200,
      visible: 100,
      fraction: 0.5,
      visibleBounds: { x: 90, y: 45, width: 10, height: 10 },
    });
  });

  it('measures dots, strokes and curves', () => {
    const report = inspectFrame(
      frameOf([
        { type: 'dot', id: 'ball', stroke: 20, translate: { x: -30, y: -30 } },
        {
          type: 'path',
          id: 'line',
          path: [{ x: -10 }, { x: 10 }],
          stroke: 4,
          translate: { y: 30 },
        },
        { type: 'ellipse', id: 'disc', diameter: 30, fill: true, stroke: 0, translate: { x: 25 } },
        { type: 'ellipse', id: 'ring', diameter: 20, stroke: 2, translate: { x: -25, y: 10 } },
      ]),
    );
    near(report.get('ball')?.drawn ?? 0, Math.PI * 100, 0.03);
    // A line 20 long and 4 wide, with a round end of radius 2 at each end.
    near(report.get('line')?.drawn ?? 0, 80 + Math.PI * 4, 0.06);
    near(report.get('disc')?.drawn ?? 0, Math.PI * 225, 0.02);
    // The band 1 either side of a circle of radius 10.
    near(report.get('ring')?.drawn ?? 0, Math.PI * (121 - 81), 0.06);
    expect(report.get('ring')?.bounds).toEqual({ x: 14, y: 49, width: 22, height: 22 });
    for (const node of report.values()) expect(node.fraction).toBe(1);
  });

  it('leaves out nodes that have no id or draw nothing', () => {
    const report = inspectFrame(
      frameOf([
        slab(undefined, 10, 10),
        slab('hidden', 10, 10, { visible: false }),
        { type: 'group', id: 'empty' },
      ]),
    );
    expect(report.size).toBe(0);
  });

  it('samples on the cell asked for, and a large image more coarsely', () => {
    const scene = [slab('a', 20, 10), slab('b', 9, 9, { translate: { y: 20 } })];
    expect(inspectFrame(frameOf(scene), { cell: 2 }).get('a')).toMatchObject({
      drawn: 200,
      visible: 200,
    });
    // A cell of 5 samples a 9 by 9 square at 4 points or fewer.
    const coarse = inspectFrame(frameOf(scene), { cell: 5 }).get('b');
    expect(coarse?.drawn).toBeLessThanOrEqual(100);
    expect(coarse?.drawn).toBeGreaterThan(0);

    const big = compileScene({ width: 2048, height: 1024, children: [slab('a', 400, 200)] });
    // 2048 / 512: cells of 4 pixels.
    expect(inspectFrame(big).get('a')).toMatchObject({ drawn: 80000, visible: 80000 });

    expect(() => inspectFrame(frameOf(scene), { cell: 0 })).toThrow(
      'options.cell: expected a number above 0, received 0. Use 1 for a cell of one pixel.',
    );
    expect(() => inspectFrame(frameOf(scene), { cell: '2' as unknown as number })).toThrow(
      RangeError,
    );
  });

  it('measures a node far larger than the image without painting all of it finely', () => {
    const started = performance.now();
    const report = inspectFrame(
      frameOf([slab('floor', 200000, 100000, { translate: { z: -5 } }), slab('a', 20, 10)]),
    );
    const floor = report.get('floor');
    near(floor?.drawn ?? 0, 2e10, 0.02);
    expect(floor?.visible).toBe(100 * 100 - 200);
    expect(floor?.fraction).toBeLessThan(1e-6);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('reads a scene seen from an angle', () => {
    const report = inspectFrame(compileScene(lighthouse));
    expect(report.size).toBeGreaterThan(0);
    for (const node of report.values()) {
      expect(node.fraction).toBeGreaterThanOrEqual(0);
      expect(node.fraction).toBeLessThanOrEqual(1);
      expect(node.visible).toBeLessThanOrEqual(node.drawn + 1e-9);
    }
  });
});

describe('nodeAt', () => {
  const frame = frameOf([
    {
      type: 'group',
      id: 'cat',
      children: [
        slab('body', 20, 10, { translate: { z: -1 } }),
        { type: 'dot', id: 'eye', stroke: 4, translate: { x: 5, z: 1 } },
      ],
    },
    slab(undefined, 6, 6, { translate: { x: -30 } }),
  ]);

  it('names the node on top, outermost first', () => {
    expect(nodeAt(frame, 55, 50)).toEqual(['cat', 'eye']);
    expect(nodeAt(frame, 45, 50)).toEqual(['cat', 'body']);
  });

  it('tells a shape without an id from nothing at all', () => {
    expect(nodeAt(frame, 20, 50)).toEqual([]);
    expect(nodeAt(frame, 80, 80)).toBeUndefined();
    expect(nodeAt(frame, -1, 50)).toBeUndefined();
    expect(nodeAt(frame, 50, 100.5)).toBeUndefined();
  });

  it('tests the shape itself, not a grid', () => {
    expect(nodeAt(frame, 40.01, 50)).toEqual(['cat', 'body']);
    expect(nodeAt(frame, 39.99, 50)).toBeUndefined();
    // The eye is a circle of radius 2 around (55, 50).
    expect(nodeAt(frame, 56.4, 51.4)).toEqual(['cat', 'eye']);
    expect(nodeAt(frame, 56.5, 51.5)).toEqual(['cat', 'body']);
  });
});

describe('compareFrames', () => {
  const scene = (front: object = {}, lost: object = {}, more: Partial<Scene> = {}) =>
    frameOf(
      [
        slab('back', 20, 10, { translate: { z: -10 }, color: '#e62' }),
        slab('front', 10, 10, { translate: { x: 5, z: 10 }, color: '#36c', ...front }),
        slab('lost', 4, 4, { translate: { x: 5, z: -5 }, color: '#000', ...lost }),
      ],
      more,
    );

  it('finds nothing between two pictures of one scene', () => {
    expect(compareFrames(scene(), scene())).toEqual({
      area: 0,
      fraction: 0,
      bounds: undefined,
      nodes: [],
    });
  });

  it('says where a change of color shows and on which node', () => {
    expect(compareFrames(scene(), scene({ color: '#3a3' }))).toEqual({
      area: 100,
      fraction: 0.01,
      bounds: { x: 50, y: 45, width: 10, height: 10 },
      nodes: [{ id: 'front', area: 100 }],
    });
  });

  it('finds nothing where the change is hidden in both', () => {
    expect(compareFrames(scene(), scene({}, { color: '#fff' })).area).toBe(0);
  });

  it('counts a node that moved where it was and where it is', () => {
    const moved = compareFrames(scene(), scene({ translate: { x: -5, z: 10 } }));
    expect(moved).toMatchObject({
      area: 200,
      bounds: { x: 40, y: 45, width: 20, height: 10 },
      // Where "front" was, "back" shows now, and "lost", which it was hiding.
      nodes: [
        { id: 'front', area: 200 },
        { id: 'back', area: 184 },
        { id: 'lost', area: 16 },
      ],
    });
  });

  it('compares the background where nothing is drawn', () => {
    const difference = compareFrames(scene(), scene({}, {}, { background: '#fff' }));
    expect(difference.area).toBe(100 * 100 - 200);
    expect(difference.bounds).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    expect(difference.nodes).toEqual([]);
  });

  it('refuses frames of different sizes', () => {
    const wide = compileScene({ width: 120, height: 100, children: [] });
    expect(() => compareFrames(scene(), wide)).toThrow(
      'frames: expected two frames of the same size, received 100x100 and 120x100. Give both scenes the same width and height.',
    );
  });
});
