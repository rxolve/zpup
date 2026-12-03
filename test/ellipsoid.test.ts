import { describe, expect, it } from 'vitest';
import {
  box,
  checkScene,
  checkSceneWarnings,
  compileScene,
  dot,
  ellipsoid,
  group,
  type Node,
  type PathItem,
  path,
  rect,
  renderSpinSvg,
  renderSvg,
  type Scene,
} from '../src/index.ts';
import { compilePieces } from '../src/pieces.ts';
import { normalizeScene } from '../src/validate.ts';

const scene = (children: Node[], more: Partial<Scene> = {}): Scene => ({
  width: 200,
  height: 200,
  children,
  ...more,
});

interface Point {
  x: number;
  y: number;
}

/** The points of the one path a scene draws, with its curves cut into short lines. */
function drawn(s: Scene): Point[] {
  const items = compileScene(s).items;
  expect(items).toHaveLength(1);
  const item = items[0] as PathItem;
  expect(item.kind).toBe('path');
  const points: Point[] = [];
  let at: Point = { x: 0, y: 0 };
  for (const c of item.commands) {
    if (c.op === 'Z') continue;
    if (c.op === 'C') {
      for (let i = 1; i < 32; i++) {
        const t = i / 32;
        const u = 1 - t;
        points.push({
          x: u ** 3 * at.x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t ** 3 * c.x,
          y: u ** 3 * at.y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t ** 3 * c.y,
        });
      }
    }
    at = { x: c.x, y: c.y };
    points.push(at);
  }
  return points;
}

/** How far the points reach from the middle of the image in a direction, in degrees on screen. */
function reach(points: Point[], degrees: number): number {
  const c = Math.cos((degrees * Math.PI) / 180);
  const s = Math.sin((degrees * Math.PI) / 180);
  return Math.max(...points.map((p) => (p.x - 100) * c + (p.y - 100) * s));
}

/** Points all over the surface of an ellipsoid, as one path that draws nothing but them. */
function surface(width: number, height: number, depth: number): Node {
  const points = [];
  for (let i = 0; i <= 48; i++) {
    for (let j = 0; j < 96; j++) {
      const down = (Math.PI * i) / 48;
      const around = (2 * Math.PI * j) / 96;
      points.push({
        x: (width / 2) * Math.sin(down) * Math.cos(around),
        y: (height / 2) * Math.cos(down),
        z: (depth / 2) * Math.sin(down) * Math.sin(around),
      });
    }
  }
  return path({ path: points, stroke: 0, fill: true });
}

/** The ids of what a scene paints, first to last. */
const order = (children: Node[], rotate = {}) =>
  compileScene(scene(children, { rotate }))
    .items.map((i) => i.nodeId)
    .join(' ');

describe('ellipsoid', () => {
  it('is exactly as large as its sizes say', () => {
    const egg = ellipsoid({ width: 40, height: 60, depth: 20 });
    const front = drawn(scene([egg]));
    expect(reach(front, 0)).toBeCloseTo(20, 6);
    expect(reach(front, 180)).toBeCloseTo(20, 6);
    expect(reach(front, 90)).toBeCloseTo(30, 6);
    expect(reach(front, -90)).toBeCloseTo(30, 6);
    const side = drawn(scene([egg], { rotate: { y: 90 } }));
    expect(reach(side, 0)).toBeCloseTo(10, 6);
    expect(reach(side, 90)).toBeCloseTo(30, 6);
    const above = drawn(scene([egg], { rotate: { x: -90 } }));
    expect(reach(above, 0)).toBeCloseTo(20, 6);
    expect(reach(above, 90)).toBeCloseTo(10, 6);
    // Turned a part of the way, it is as wide as a ball stretched that way.
    const turned = drawn(scene([egg], { rotate: { y: 30 } }));
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    expect(reach(turned, 0)).toBeCloseTo(Math.hypot(20 * c, 10 * s), 6);
  });

  it('has the outline of its surface under any turn and scale', () => {
    const wrap = (node: Node): Scene =>
      scene(
        [
          group({
            translate: { x: 12, y: -8, z: 30 },
            rotate: { z: 25 },
            // A scale above a turned node shears it.
            scale: { x: 1.4, y: 0.6, z: 1.1 },
            children: [{ ...node, translate: { x: 5 }, rotate: { x: 30, y: 50, z: -15 } }],
          }),
        ],
        { rotate: { x: -20, y: 35 }, zoom: 1.5 },
      );
    const outline = drawn(wrap(ellipsoid({ width: 50, height: 80, depth: 30 })));
    const points = drawn(wrap(surface(50, 80, 30)));
    for (let degrees = 0; degrees < 360; degrees += 15) {
      // Within the gaps between the sample points, and the fit of a curve to a circle.
      expect(Math.abs(reach(outline, degrees) - reach(points, degrees))).toBeLessThan(0.1);
    }
  });

  it('is a sphere with one diameter, the same from every side', () => {
    const still = renderSvg(scene([ellipsoid({ diameter: 60 })]));
    for (const rotate of [{ y: 40 }, { x: 33, y: 71, z: 12 }, { x: -90 }, { y: 180 }]) {
      expect(renderSvg(scene([ellipsoid({ diameter: 60, rotate })]))).toBe(still);
      expect(renderSvg(scene([ellipsoid({ diameter: 60 })], { rotate }))).toBe(still);
    }
    const points = drawn(scene([ellipsoid({ diameter: 60 })]));
    // Four curves in place of a circle: off by less than three parts in ten thousand.
    for (let degrees = 0; degrees < 360; degrees += 10) {
      expect(Math.abs(reach(points, degrees) - 30)).toBeLessThan(0.01);
    }
  });

  it('follows scale, which a dot does not', () => {
    const squashed = renderSvg(scene([ellipsoid({ width: 60, height: 30, depth: 60 })]));
    expect(renderSvg(scene([ellipsoid({ diameter: 60, scale: { y: 0.5 } })]))).toBe(squashed);
    expect(
      renderSvg(scene([group({ scale: { y: 0.5 }, children: [ellipsoid({ diameter: 60 })] })])),
    ).toBe(squashed);
    const round = compileScene(scene([dot({ stroke: 60, scale: { y: 0.5 } })])).items[0];
    expect(round?.kind).toBe('dot');
  });

  it('is one filled path in its color, with no line around it', () => {
    const s = scene([ellipsoid({ id: 'egg', width: 40, height: 60, depth: 20, color: '#e62' })], {
      rotate: { x: -20, y: 30 },
    });
    const item = compileScene(s).items[0] as PathItem;
    expect(item).toMatchObject({
      kind: 'path',
      color: '#e62',
      stroke: 0,
      fill: true,
      soft: 'ball',
      nodeId: 'egg',
      nodePath: ['egg'],
    });
    expect(item.commands.map((c) => c.op).join('')).toBe('MCCCCZ');
    const svg = renderSvg(s, { nodeIds: true });
    expect(svg).toContain('fill="#e62" data-node="egg"/>');
    expect(svg).not.toContain('stroke');
  });

  it('is shaded as a ball with soft and cel shading', () => {
    const egg = ellipsoid({ width: 40, height: 60, depth: 20, color: '#e62' });
    expect(renderSvg(scene([egg], { shading: 'soft' }))).toContain('fill="url(#zs-b-ee6622)"');
    expect(renderSvg(scene([egg], { shading: 'cel' }))).toContain('fill="url(#zc-b-ee6622)"');
    // Its one color is not shaded by direction, so a color that cannot be shaded is no problem.
    expect(checkSceneWarnings(scene([{ ...egg, color: 'currentColor' }]))).toEqual([]);
  });

  it('hides what is inside it and shows what is in front of it', () => {
    const lens = ellipsoid({ id: 'lens', width: 80, height: 80, depth: 20, color: '#e62' });
    const tag = (z: number, x = 0) =>
      rect({
        id: 'tag',
        translate: { x, z },
        width: 8,
        height: 8,
        stroke: 0,
        fill: true,
        color: '#fff',
      });
    // In the middle its surface is at z = 10.
    expect(order([lens, tag(12)])).toBe('lens tag');
    expect(order([tag(12), lens])).toBe('lens tag');
    expect(order([lens, tag(8)])).toBe('tag lens');
    expect(order([lens, tag(-12)])).toBe('tag lens');
    expect(order([lens, tag(-12)], { y: 180 })).toBe('lens tag');
    // Near its edge the surface is at about z = 5.
    expect(order([lens, tag(8, 34)])).toBe('lens tag');
    expect(order([lens, tag(3, 34)])).toBe('tag lens');
    // Scale makes it thicker: three times, its surface is at z = 30.
    const thick = group({ scale: { z: 3 }, children: [lens] });
    expect(order([thick, tag(20)])).toBe('tag lens');
    expect(order([thick, tag(32)])).toBe('lens tag');
    const eye = (z: number) => dot({ id: 'eye', translate: { z }, stroke: 10 });
    expect(order([lens, eye(14)])).toBe('lens eye');
    expect(order([lens, eye(14)], { y: 180 })).toBe('eye lens');
  });

  it('is sorted against other ellipsoids and solids', () => {
    const a = ellipsoid({ id: 'a', translate: { x: -30 }, width: 50, height: 70, depth: 50 });
    const b = ellipsoid({ id: 'b', translate: { x: 30 }, width: 50, height: 70, depth: 50 });
    expect(order([a, b], { y: 60 })).toBe('b a');
    expect(order([a, b], { y: -60 })).toBe('a b');
    expect(order([b, a], { y: -60 })).toBe('a b');
    const table = box({ id: 'table', translate: { y: 40 }, width: 120, height: 20, depth: 80 });
    const egg = ellipsoid({ id: 'egg', translate: { y: -5 }, width: 50, height: 70, depth: 50 });
    // From nearly straight above the egg is on the table, and from below the table covers it.
    expect(order([egg, table], { x: -89 })).toBe('table table egg');
    expect(order([table, egg], { x: 89 })).toBe('egg table table');
    const behind = { ...egg, translate: { y: 40, z: -80 } };
    expect(order([table, behind], { x: -10 })).toBe('egg table table');
    expect(order([table, behind], { x: -10, y: 180 })).toBe('table table egg');
  });

  it('keeps the same path commands at every view, so that it can turn', () => {
    const s = normalizeScene(
      scene([ellipsoid({ width: 60, height: 30, depth: 10, rotate: { z: 20 } })]),
    );
    for (let y = 0; y < 360; y += 7.5) {
      for (const x of [-90, -35, 0, 20]) {
        const [piece] = compilePieces(s, { x, y, z: 0 });
        expect(piece?.geometry.segments.map((g) => g.kind).join(' ')).toBe(
          'bezier bezier bezier bezier',
        );
        expect(piece?.viewDependent).toBe(true);
      }
    }
    const spin = renderSpinSvg(scene([ellipsoid({ width: 60, height: 30, depth: 10 })]));
    expect(spin).toContain('<animate attributeName="d"');
    // A sphere looks the same all the way round.
    expect(renderSpinSvg(scene([ellipsoid({ diameter: 40 })]))).not.toContain('<animate');
  });

  it('moves its outline steadily as the view turns', () => {
    const s = normalizeScene(
      scene([ellipsoid({ width: 70, height: 30, depth: 12, rotate: { x: 25, z: 20 } })]),
    );
    const start = (y: number) => compilePieces(s, { x: -20, y, z: 0 })[0]?.geometry.start;
    let last = start(0);
    for (let y = 1; y <= 360; y++) {
      const now = start(y);
      // One degree of turn moves a point 35 from the middle by 0.61 at most.
      expect(
        Math.hypot((now?.x ?? 0) - (last?.x ?? 0), (now?.y ?? 0) - (last?.y ?? 0)),
      ).toBeLessThan(0.7);
      last = now;
    }
  });

  it('draws nothing with no size, and a flat one has no area seen edge-on', () => {
    const nothing = scene([ellipsoid({ diameter: 0 })]);
    expect(compileScene(nothing).items).toEqual([]);
    expect(checkSceneWarnings(nothing).map((w) => w.message)).toEqual([
      'scene.children: expected at least one visible shape, received shapes that are too small to draw. Check "scale" and the sizes of the shapes.',
    ]);
    expect(compileScene(scene([ellipsoid({ diameter: 40, scale: 0 })])).items).toEqual([]);

    const flat = ellipsoid({ width: 40, height: 60, depth: 0 });
    const front = drawn(scene([flat]));
    expect(reach(front, 0)).toBeCloseTo(20, 6);
    expect(reach(front, 90)).toBeCloseTo(30, 6);
    const edge = drawn(scene([flat], { rotate: { y: 90 } }));
    expect(reach(edge, 0)).toBeCloseTo(0, 6);
    expect(reach(edge, 180)).toBeCloseTo(0, 6);
    expect(reach(edge, 90)).toBeCloseTo(30, 6);

    for (const node of [
      ellipsoid({ diameter: 0 }),
      flat,
      ellipsoid({ width: 0, height: 60, depth: 0 }),
      ellipsoid({ diameter: 30, scale: { x: 0 } }),
    ]) {
      const still = renderSvg(scene([node, dot({ stroke: 8 })], { rotate: { x: 20, y: 90 } }));
      const spin = renderSpinSvg(scene([node, dot({ translate: { x: 30 }, stroke: 8 })]));
      expect(still + spin).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it('is written by a builder that only adds the type', () => {
    expect(ellipsoid({ width: 20, height: 30, depth: 20 })).toEqual({
      type: 'ellipsoid',
      width: 20,
      height: 30,
      depth: 20,
    });
  });

  it('asks for a diameter or for all three sizes', () => {
    const issues = (node: unknown) =>
      checkScene({ width: 100, height: 100, children: [node] }).map((i) => i.message);
    expect(issues({ type: 'ellipsoid', diameter: 20 })).toEqual([]);
    expect(issues({ type: 'ellipsoid', width: 20, height: 30, depth: 0 })).toEqual([]);
    expect(issues({ type: 'ellipsoid' })).toEqual([
      'scene.children[0].diameter: expected a "diameter", or a "width", a "height" and a "depth", received nothing. For example { "type": "ellipsoid", "width": 20, "height": 30, "depth": 20 }.',
    ]);
    expect(issues({ type: 'ellipsoid', diameter: 20, width: 10 })).toEqual([
      'scene.children[0].diameter: expected either "diameter" or "width", "height" and "depth", not both, received 20. Remove "diameter", or remove "width", "height" and "depth".',
    ]);
    expect(issues({ type: 'ellipsoid', width: 20, height: 30 })).toEqual([
      'scene.children[0].depth: expected a number of at least 0, received nothing. For example 20.',
    ]);
    expect(issues({ type: 'ellipsoid', diameter: -1 })).toEqual([
      'scene.children[0].diameter: expected a number of at least 0, received -1. For example 20.',
    ]);
  });

  it('explains the options of other nodes that it has not got', () => {
    const allowed =
      'Allowed: "type", "id", "translate", "rotate", "scale", "visible", "children", "color", "diameter", "width", "height", "depth" (options of an "ellipsoid" node).';
    const hint = (key: string, value: unknown) =>
      checkScene({
        width: 100,
        height: 100,
        children: [{ type: 'ellipsoid', diameter: 20, [key]: value }],
      }).map((i) => i.message);
    expect(hint('stroke', 4)).toEqual([
      `scene.children[0].stroke: unknown option "stroke". An ellipsoid has no outline and is exactly as large as its sizes. Set "diameter", or "width", "height" and "depth". ${allowed}`,
    ]);
    expect(hint('fill', true)).toEqual([
      `scene.children[0].fill: unknown option "fill". An ellipsoid is always filled. Remove "fill". ${allowed}`,
    ]);
    for (const key of ['shade', 'inside', 'backface', 'frontFace']) {
      expect(hint(key, false)).toEqual([
        `scene.children[0].${key}: unknown option "${key}". An ellipsoid has no faces and is painted in "color" all over. For shading, set "shading": "soft" on the scene. ${allowed}`,
      ]);
    }
    expect(hint('radius', 10)).toEqual([
      `scene.children[0].radius: unknown option "radius". Use "diameter" (twice the radius). ${allowed}`,
    ]);
    expect(hint('length', 10)).toEqual([
      `scene.children[0].length: unknown option "length". An ellipsoid's size along the local z axis is "depth". ${allowed}`,
    ]);
  });

  it('is suggested for an egg and for a misspelled type', () => {
    const types =
      '"group", "dot", "path", "ellipse", "rect", "polygon", "box", "pyramid", "cylinder", "cone", "hemisphere", "ellipsoid"';
    const issues = (node: unknown) =>
      checkScene({ width: 100, height: 100, children: [node] }).map((i) => i.message);
    expect(issues({ type: 'egg', width: 20, height: 30, depth: 20, stroke: 2 })).toEqual([
      `scene.children[0].type: expected one of ${types}, received "egg". Did you mean "ellipsoid"? Give it a "width", a "height" and a "depth". The other options were checked as an "ellipsoid".`,
      expect.stringContaining('scene.children[0].stroke: unknown option "stroke".'),
    ]);
    // Without sizes, a node of the wrong type is not asked for them.
    expect(issues({ type: 'Spheroid' })).toHaveLength(1);
    expect(issues({ type: 'elipsoid', diameter: 20 })).toEqual([
      `scene.children[0].type: expected one of ${types}, received "elipsoid". Did you mean "ellipsoid"? The other options were checked as an "ellipsoid".`,
    ]);
    expect(issues({ type: 'elipse', diameter: 20 })[0]).toContain('Did you mean "ellipse"?');
  });
});
