import { checkScene, renderSvg, type Scene } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import {
  applyChanges,
  easeIn,
  easeInOut,
  easeOut,
  interpolateScenes,
  overshoot,
  sceneAt,
} from '../src/index.ts';

/** A body with an arm that hangs from its shoulder. */
const figure: Scene = {
  width: 100,
  height: 100,
  children: [
    { type: 'dot', id: 'body', stroke: 30, color: '#e62' },
    {
      type: 'group',
      id: 'arm',
      translate: { x: 18, y: -6 },
      children: [{ type: 'path', path: [{}, { y: 20 }], stroke: 6, color: '#e62' }],
    },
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

describe('interpolateScenes', () => {
  it('gives each scene at its end, as a copy', () => {
    const a = frozen(structuredClone(figure));
    const b = frozen(applyChanges(figure, [{ op: 'set', path: '#arm.rotate', value: { z: -90 } }]));
    const start = interpolateScenes(a, b, 0);
    const end = interpolateScenes(a, b, 1);
    expect(start).toEqual(a);
    expect(end).toEqual(b);
    expect(start).not.toBe(a);
    expect(start.children[1]).not.toBe(a.children[1]);
    expect(end.children[1]).not.toBe(b.children[1]);
    // Frozen all the way down, so blending wrote to neither.
    expect(interpolateScenes(a, b, 0.5).children[1]).toMatchObject({ rotate: { z: -45 } });
  });

  it('blends a pose with a scene that leaves the transform out', () => {
    const raised = applyChanges(figure, [
      { op: 'set', path: '#arm.rotate', value: { z: -120 } },
      { op: 'set', path: '#arm.scale', value: 2 },
      { op: 'set', path: '#body.translate', value: { y: -10 } },
    ]);
    const quarter = interpolateScenes(figure, raised, 0.25);
    expect(quarter.children[0]).toMatchObject({ translate: { y: -2.5 } });
    expect(quarter.children[1]).toMatchObject({
      // An axis a vector leaves out is 0, and a scale left out is 1.
      translate: { x: 18, y: -6 },
      rotate: { z: -30 },
      scale: 1.25,
    });
    expect(checkScene(quarter)).toEqual([]);
    expect(renderSvg(quarter)).not.toBe(renderSvg(figure));
  });

  it('blends a scale given as one number with one given per axis', () => {
    const blend = (a: unknown, b: unknown) =>
      (interpolateScenes({ scale: a }, { scale: b }, 0.5) as { scale: unknown }).scale;
    expect(blend(1, 3)).toBe(2);
    expect(blend(2, { x: 4 })).toEqual({ x: 3, y: 1.5, z: 1.5 });
    expect(blend({ y: 3 }, 2)).toEqual({ y: 2.5, x: 1.5, z: 1.5 });
    expect(blend({ x: 2 }, { y: 4 })).toEqual({ x: 1.5, y: 2.5 });
  });

  it('blends the points of a path, curves included', () => {
    const a = { path: [{ x: -10 }, { bezier: [{ y: 10 }, { x: 10, y: 10 }, { x: 10 }] }] };
    const b = { path: [{ x: -20, z: 4 }, { bezier: [{ y: 30 }, { x: 10, y: 30 }, { x: 30 }] }] };
    expect(interpolateScenes(a, b, 0.5)).toEqual({
      path: [{ x: -15, z: 2 }, { bezier: [{ y: 20 }, { x: 10, y: 20 }, { x: 20 }] }],
    });
  });

  it('blends hex colors and the default color, and switches the others halfway', () => {
    const color = (a: unknown, b: unknown, t = 0.5) =>
      (interpolateScenes({ color: a }, { color: b }, t) as { color?: unknown }).color;
    expect(color('#000', '#ffffff')).toBe('#808080');
    expect(color('#F00', '#00f', 0.25)).toBe('#bf0040');
    expect(color('#ff000080', '#ff0000')).toBe('#ff0000c0');
    // Left out, a color is "#333".
    expect(color(undefined, '#999')).toBe('#666666');
    expect(color('teal', '#fff', 0.49)).toBe('teal');
    expect(color('teal', '#fff', 0.5)).toBe('#fff');
    expect(color('rgb(0 0 0)', 'rgb(255 255 255)', 0.2)).toBe('rgb(0 0 0)');
  });

  it('takes from the nearer scene what cannot be blended', () => {
    const a = { type: 'box', visible: true, frontFace: '#f00', stroke: 2, sides: 3 };
    const b = { type: 'box', visible: false, topFace: false, sides: 8 };
    expect(interpolateScenes<unknown>(a, b, 0.4)).toEqual({
      type: 'box',
      visible: true,
      frontFace: '#f00',
      stroke: 1.6,
      sides: 5,
    });
    expect(interpolateScenes<unknown>(a, b, 0.6)).toEqual({
      type: 'box',
      visible: false,
      topFace: false,
      stroke: 1.4,
      sides: 6,
    });
  });

  it('switches a list that changes length and a shape that changes type as a whole', () => {
    const a = { children: [{ type: 'dot', stroke: 10 }] };
    const b = {
      children: [
        { type: 'dot', stroke: 20 },
        { type: 'dot', stroke: 4 },
      ],
    };
    expect(interpolateScenes<unknown>(a, b, 0.3)).toEqual(a);
    expect(interpolateScenes<unknown>(a, b, 0.7)).toEqual(b);
    const dot = { children: [{ type: 'dot', stroke: 10 }] };
    const rect = { children: [{ type: 'rect', width: 4, height: 4, stroke: 20 }] };
    expect(interpolateScenes<unknown>(dot, rect, 0.3)).toEqual(dot);
    expect(interpolateScenes<unknown>(dot, rect, 0.7)).toEqual(rect);
  });

  it('goes on past the ends', () => {
    const a = { translate: { x: 0 }, color: '#000', visible: true };
    const b = { translate: { x: 10 }, color: '#fff', visible: false };
    expect(interpolateScenes(a, b, 1.2)).toEqual({
      translate: { x: 12 },
      color: '#ffffff',
      visible: false,
    });
    expect(interpolateScenes(a, b, -0.5)).toEqual({
      translate: { x: -5 },
      color: '#000000',
      visible: true,
    });
  });

  it('keeps a key named __proto__ as a plain key', () => {
    const a = JSON.parse('{ "__proto__": { "x": 1 }, "stroke": 1 }');
    const b = JSON.parse('{ "__proto__": { "x": 3 }, "stroke": 3 }');
    const mid = interpolateScenes(a, b, 0.5);
    expect(Object.getPrototypeOf(mid)).toBe(Object.prototype);
    expect(Object.keys(mid)).toEqual(['__proto__', 'stroke']);
  });

  it('says what t should be', () => {
    expect(() => interpolateScenes(figure, figure, Number.NaN)).toThrow(
      't: expected a number, received NaN. Use 0 for the first scene, 1 for the last, or a number between.',
    );
    expect(() => interpolateScenes(figure, figure, '0.5' as unknown as number)).toThrow(TypeError);
    expect(() => interpolateScenes(figure, figure, Number.POSITIVE_INFINITY)).toThrow(TypeError);
  });
});

describe('sceneAt', () => {
  const at = (x: number) => ({ translate: { x } });
  const steps = [at(0), at(10), at(40)];

  it('spaces the scenes evenly and stops at the ends', () => {
    expect(sceneAt(steps, 0)).toEqual(at(0));
    expect(sceneAt(steps, 0.25)).toEqual(at(5));
    expect(sceneAt(steps, 0.5)).toEqual(at(10));
    expect(sceneAt(steps, 0.75)).toEqual(at(25));
    expect(sceneAt(steps, 1)).toEqual(at(40));
    expect(sceneAt(steps, -3)).toEqual(at(0));
    expect(sceneAt(steps, 7)).toEqual(at(40));
    expect(sceneAt(steps, 1)).not.toBe(steps[2]);
  });

  it('goes around with loop', () => {
    const loop = { loop: true };
    expect(sceneAt(steps, 0, loop)).toEqual(at(0));
    expect(sceneAt(steps, 1 / 3, loop)).toEqual(at(10));
    // The last scene goes on to the first.
    expect(sceneAt(steps, 5 / 6, loop)).toEqual(at(20));
    expect(sceneAt(steps, 1, loop)).toEqual(at(0));
    expect(sceneAt(steps, 2.5, loop)).toEqual(sceneAt(steps, 0.5, loop));
    expect(sceneAt(steps, -0.5, loop)).toEqual(sceneAt(steps, 0.5, loop));
  });

  it('eases each step', () => {
    expect(sceneAt(steps, 0.25, { ease: (t) => t * t })).toEqual(at(2.5));
    expect(sceneAt(steps, 0.75, { ease: () => 1 })).toEqual(at(40));
  });

  it('takes one scene and refuses none', () => {
    expect(sceneAt([at(3)], 0.4)).toEqual(at(3));
    expect(sceneAt([at(3)], 0.4, { loop: true })).toEqual(at(3));
    expect(() => sceneAt([], 0)).toThrow(
      'scenes: expected at least one scene, received an empty list.',
    );
    expect(() => sceneAt(steps, Number.NaN)).toThrow(TypeError);
  });

  it('draws a walk from poses written as changes', () => {
    const poses = [-40, 0, 40, 0].map((z) =>
      applyChanges(figure, [{ op: 'set', path: '#arm.rotate', value: { z } }]),
    );
    const frames = Array.from({ length: 8 }, (_, i) =>
      renderSvg(sceneAt(poses, i / 8, { loop: true })),
    );
    // The arm swings out and back, so the way back repeats the way out.
    expect(new Set(frames).size).toBe(5);
    expect(frames[1]).toBe(frames[7]);
    expect(frames[3]).toBe(frames[5]);
    expect(frames[0]).toBe(renderSvg(poses[0] as Scene));
  });
});

describe('easing', () => {
  it('starts at 0 and ends at 1', () => {
    for (const ease of [easeIn, easeOut, easeInOut, overshoot]) {
      expect(ease(0)).toBeCloseTo(0, 10);
      expect(ease(1)).toBeCloseTo(1, 10);
    }
  });

  it('paces the move as its name says', () => {
    expect(easeIn(0.5)).toBeLessThan(0.5);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
    expect(easeInOut(0.25)).toBeLessThan(0.25);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(0.75)).toBeGreaterThan(0.75);
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => overshoot(i / 100)));
    expect(peak).toBeGreaterThan(1.09);
    expect(peak).toBeLessThan(1.11);
  });
});
