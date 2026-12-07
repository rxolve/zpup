import { describe, expect, it } from 'vitest';
import { pup } from '../examples/pup.ts';
import {
  covers,
  levelScene,
  likeness,
  makeLevel,
  partDepths,
  seeded,
  viewAxis,
} from '../playground/src/puzzle-level.ts';
import { PUP } from '../playground/src/puzzle-levels.ts';
import { compileScene, type Scene } from '../src/index.ts';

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
});
