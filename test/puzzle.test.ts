import { describe, expect, it } from 'vitest';
import { pup } from '../examples/pup.ts';
import {
  covers,
  levelScene,
  likeness,
  makeLevel,
  overflow,
  partDepths,
  START_MARGIN,
  seeded,
  startView,
  viewAxis,
} from '../playground/src/puzzle-level.ts';
import { PUP } from '../playground/src/puzzle-levels.ts';
import { compileScene, type DotItem, type Frame, type Scene } from '../src/index.ts';

const spec = { ...PUP, scene: pup };

describe('playground: view puzzle', () => {
  it('points the view axis toward the viewer', () => {
    const turn = { x: -12, y: -28 };
    const axis = viewAxis(turn);
    const at = (k: number, color: string) => ({
      type: 'dot' as const,
      stroke: 10,
      color,
      translate: { x: axis.x * k, y: axis.y * k, z: axis.z * k },
    });
    const scene: Scene = {
      width: 60,
      height: 60,
      rotate: { ...turn, z: 0 },
      children: [at(20, '#f00'), at(-20, '#00f')],
    };
    const items = compileScene(scene).items;
    // Both land on the same spot, and the one moved toward the viewer is painted last.
    expect(items.map((i) => i.color)).toEqual(['#00f', '#f00']);
    const [a, b] = items.map((i) => (i.kind === 'dot' ? [i.x, i.y, i.depth] : []));
    expect(a?.[0]).toBeCloseTo(b?.[0] as number, 6);
    expect(a?.[1]).toBeCloseTo(b?.[1] as number, 6);
    expect((b?.[2] as number) - (a?.[2] as number)).toBeCloseTo(40, 6);
  });

  it('keeps the shine of an eye with the eye and leaves the shadow out', () => {
    const scene = levelScene(spec, [], spec.answer);
    const text = JSON.stringify(scene);
    expect(text).not.toContain('shadow');
    const face = JSON.stringify(scene).match(/"id":"part-8".*?"id":"part-9"/)?.[0] ?? '';
    expect(face.match(/"#fff"/g)?.length).toBe(2);
    expect(JSON.stringify(levelScene(spec, [], spec.answer, { withHidden: true }))).toContain(
      'shadow',
    );
  });

  it('draws the finished picture at the answer, and scatters it elsewhere', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const level = makeLevel(spec, seeded(seed));
      const finished = compileScene(levelScene(spec, [], spec.answer));
      const played = compileScene(levelScene(spec, level.offsets, spec.answer));
      expect(level.difference).toBe(0);
      expect(likeness(finished)(played)).toBe(1);
      const a = spec.answer;
      const away = compileScene(levelScene(spec, level.offsets, { x: a.x + 30, y: a.y + 70 }));
      expect(likeness(played)(away)).toBeLessThan(0.5);
    }
  });

  it('keeps a part wholly in front of each part it covered', () => {
    const level = makeLevel(spec, seeded(7));
    const depths = partDepths(spec, viewAxis(spec.answer));
    const pairs = covers(spec);
    // The ears behind and in front of the head, and the front legs in front of the body.
    expect(pairs.map(([b, f]) => `${b}<${f}`)).toEqual(
      expect.arrayContaining(['9<8', '8<10', '0<1', '0<2']),
    );
    for (const [b, f] of [
      [9, 8],
      [8, 10],
      [0, 1],
      [0, 2],
    ] as const) {
      const behind = (depths[b]?.far ?? 0) + (level.offsets[b] ?? 0);
      const front = (depths[f]?.near ?? 0) + (level.offsets[f] ?? 0);
      expect(front).toBeGreaterThan(behind);
    }
  });

  it('measures likeness from 0 to 1', () => {
    const finished = compileScene(levelScene(spec, [], spec.answer));
    const like = likeness(finished);
    expect(like(finished)).toBe(1);
    expect(like({ ...finished, items: [] })).toBe(0);
  });

  it('measures how far shapes reach past the edges', () => {
    const dot = (x: number, radius: number): DotItem => ({
      kind: 'dot',
      x,
      y: 50,
      radius,
      color: '#000',
      soft: undefined,
      depth: 0,
      nodeId: undefined,
      nodePath: [],
    });
    const frame: Frame = {
      width: 100,
      height: 100,
      background: undefined,
      title: undefined,
      shading: 'flat',
      outline: undefined,
      items: [dot(50, 10)],
    };
    expect(overflow(frame)).toBe(0);
    expect(overflow(frame, 45)).toBe(5);
    expect(overflow({ ...frame, items: [dot(95, 10)] })).toBe(5);
    expect(overflow({ ...frame, items: [dot(95, 10)], outline: { width: 2, color: '#000' } })).toBe(
      7,
    );
    // A curve is measured by its control points.
    const curve: Frame = {
      ...frame,
      items: [
        {
          kind: 'path',
          commands: [
            { op: 'M', x: 40, y: 50 },
            { op: 'C', x1: 40, y1: -10, x2: 60, y2: 50, x: 60, y: 50 },
          ],
          color: '#000',
          stroke: 4,
          fill: false,
          soft: undefined,
          depth: 0,
          nodeId: undefined,
          nodePath: [],
        },
      ],
    };
    expect(overflow(curve)).toBe(12);
  });

  it('starts with every piece on the stage and little of the picture', () => {
    // The stage as the page draws it.
    const page = {
      ...PUP,
      scene: { ...pup, width: 420, height: 420, zoom: (pup.zoom ?? 1) * 0.88 },
    };
    // The last is a level with an ear far out, which few views show whole.
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 25 * 7919]) {
      const random = seeded(seed);
      const level = makeLevel(page, random);
      const like = likeness(compileScene(levelScene(page, level.offsets, page.answer)), 3);
      const view = startView(level, like, random);
      const frame = compileScene(levelScene(page, level.offsets, view));
      expect(overflow(frame, START_MARGIN)).toBe(0);
      expect(like(frame)).toBeLessThan(0.4);
    }
  });
});
