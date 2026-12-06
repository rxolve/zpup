import {
  box,
  checkScene,
  compileScene,
  cone,
  cylinder,
  dot,
  ellipse,
  group,
  type Node,
  path,
  rect,
  renderSvg,
  type Scene,
} from '@zpup/core';
import {
  arrange,
  arrow,
  billboard,
  colorsOf,
  dashedLine,
  fitScene,
  fitScenes,
  lookAt,
  measure,
  onBall,
  place,
  recolor,
  sceneBounds,
  shadow,
} from '@zpup/kit';
import { describe, expect, it } from 'vitest';

const ball: Scene = {
  width: 100,
  height: 100,
  children: [dot({ id: 'ball', stroke: 20, color: '#e62' })],
};

const near = (received: object | undefined, expected: Record<string, number>, digits = 6) => {
  expect(received).toBeDefined();
  for (const [key, value] of Object.entries(expected)) {
    expect((received as Record<string, number>)[key]).toBeCloseTo(value, digits);
  }
};

describe('kit: where a scene draws', () => {
  it('measures a dot, with its stroke', () => {
    expect(sceneBounds(ball)).toEqual({ x: 40, y: 40, width: 20, height: 20 });
  });

  it('measures a curve where it runs and not by its control points', () => {
    const arch: Scene = {
      width: 100,
      height: 100,
      children: [
        path({
          path: [{ x: -20 }, { bezier: [{ x: -20, y: -40 }, { x: 20, y: -40 }, { x: 20 }] }],
          stroke: 2,
        }),
      ],
    };
    // The curve tops out at 30 above its ends, 10 short of the control points.
    near(sceneBounds(arch), { x: 29, y: 19, width: 42, height: 32 });
  });

  it('counts the line of an outline', () => {
    near(sceneBounds({ ...ball, outline: 3 }), { x: 37, y: 37, width: 26, height: 26 });
  });

  it('reports what is outside the image as well', () => {
    const away = { ...ball, children: [dot({ stroke: 20, translate: { x: 100 } })] };
    expect(sceneBounds(away)).toEqual({ x: 140, y: 40, width: 20, height: 20 });
  });

  it('has nothing to report for a scene that draws nothing', () => {
    expect(sceneBounds({ width: 100, height: 100, children: [] })).toBeUndefined();
    const unseen = path({ path: [{}, { x: 10 }], stroke: 0 });
    expect(sceneBounds({ width: 100, height: 100, children: [unseen] })).toBeUndefined();
  });
});

describe('kit: fitting a scene to its image', () => {
  it('enlarges a small drawing to fill the image, less a margin', () => {
    const fitted = fitScene(ball);
    // The ball is 20 across and gets 94 of the 100 pixels.
    expect(fitted.zoom).toBeCloseTo(4.7);
    near(sceneBounds(fitted), { x: 3, y: 3, width: 94, height: 94 });
  });

  it('puts the children in one group and leaves the scene it was given alone', () => {
    const fitted = fitScene(ball);
    expect(fitted.children).toHaveLength(1);
    expect(fitted.children[0]?.type).toBe('group');
    expect(fitted.children[0]?.children).toBe(ball.children);
    expect(ball.zoom).toBeUndefined();
    expect(ball.children).toHaveLength(1);
  });

  it('centers a drawing that is off the middle, from any side', () => {
    const aside: Scene = {
      ...ball,
      rotate: { x: -30, y: 40, z: 10 },
      zoom: 2,
      children: [dot({ stroke: 20, translate: { x: 15, y: 30, z: -25 } })],
    };
    near(sceneBounds(fitScene(aside)), { x: 3, y: 3, width: 94, height: 94 });
  });

  it('shrinks a drawing that is cut off, by its longer side', () => {
    const wide: Scene = {
      width: 60,
      height: 60,
      children: [rect({ width: 160, height: 40, stroke: 0, fill: true })],
    };
    near(sceneBounds(fitScene(wide, { margin: 10 })), { x: 10, y: 25, width: 40, height: 10 });
  });

  it('keeps the outline inside the image', () => {
    const lined = fitScene({ ...ball, outline: 2 });
    near(sceneBounds(lined), { x: 3, y: 3, width: 94, height: 94 });
  });

  it('fits several scenes with one frame', () => {
    const up: Scene = { ...ball, children: [dot({ stroke: 20, translate: { y: -30 } })] };
    const [low, high] = fitScenes([ball, up]) as [Scene, Scene];
    // Together they span 50 from top to bottom, so neither gets the 4.7 it would get alone.
    expect(low.zoom).toBeCloseTo(1.88);
    expect(high.zoom).toBeCloseTo(1.88);
    expect(low.children[0]?.translate).toEqual(high.children[0]?.translate);
    near(sceneBounds(high), { y: 3, height: 37.6 });
    near(sceneBounds(low), { y: 59.4, height: 37.6 });
  });

  it('leaves a scene that draws nothing as it is', () => {
    const empty: Scene = { width: 100, height: 100, children: [] };
    expect(fitScene(empty)).toBe(empty);
    expect(fitScenes([])).toEqual([]);
  });

  it('says what is wrong with scenes of different sizes and with a margin that leaves no room', () => {
    expect(() => fitScenes([ball, { ...ball, width: 80 }])).toThrow(
      'scenes: expected scenes of the same size, received 100x100 and 80x100.',
    );
    expect(() => fitScene(ball, { margin: 50 })).toThrow(RangeError);
    expect(() => fitScene(ball, { margin: -1 })).toThrow('options.margin');
  });
});

describe('kit: the space a node takes up', () => {
  it('measures a dot where it is put', () => {
    const extent = measure(dot({ stroke: 20, translate: { x: 10, y: -5, z: 3 } }));
    near(extent?.min, { x: 0, y: -15, z: -7 });
    near(extent?.max, { x: 20, y: 5, z: 13 });
    near(extent?.size, { x: 20, y: 20, z: 20 });
    near(extent?.center, { x: 10, y: -5, z: 3 });
  });

  it('measures a solid on all three axes, with its stroke', () => {
    near(measure(box({ width: 40, height: 20, depth: 60, stroke: 0 }))?.size, {
      x: 40,
      y: 20,
      z: 60,
    });
    near(measure(box({ width: 40, height: 20, depth: 60 }))?.size, { x: 41, y: 21, z: 61 });
  });

  it('follows rotation and scale', () => {
    const standing = cylinder({ diameter: 10, length: 40, stroke: 0, rotate: { x: 90 } });
    near(measure(standing)?.size, { x: 10, y: 40, z: 10 });
    near(measure(dot({ stroke: 10, scale: 2 }))?.size, { x: 20, y: 20, z: 20 });
    const stretched = box({ width: 10, height: 10, depth: 10, stroke: 0, scale: { x: 3 } });
    near(measure(stretched)?.size, { x: 30, y: 10, z: 10 });
  });

  it('measures a flat shape that faces away', () => {
    const away = rect({
      width: 30,
      height: 10,
      stroke: 0,
      fill: true,
      backface: false,
      rotate: { y: 180 },
    });
    near(measure(away)?.size, { x: 30, y: 10, z: 0 });
  });

  it('measures several nodes together, and the nodes inside a group', () => {
    const pair = [
      dot({ stroke: 10, translate: { x: -20 } }),
      dot({ stroke: 10, translate: { x: 20 } }),
    ];
    near(measure(pair)?.size, { x: 50, y: 10, z: 10 });
    near(measure(group({ translate: { y: 7 }, children: pair }))?.center, { x: 0, y: 7, z: 0 });
  });

  it('has nothing to report for what draws nothing', () => {
    expect(measure(group())).toBeUndefined();
    expect(measure(dot({ stroke: 10, visible: false }))).toBeUndefined();
    expect(measure([])).toBeUndefined();
  });
});

describe('kit: putting one node next to another', () => {
  const table = box({ width: 100, height: 10, depth: 60, stroke: 0, translate: { y: 20 } });
  const cup = cylinder({
    diameter: 20,
    length: 30,
    stroke: 0,
    rotate: { x: 90 },
    translate: { x: 70, y: 3, z: 5 },
  });

  it('stands a cup on the middle of a table', () => {
    const placed = place(cup, table, { x: 'center', y: 'before', z: 'center' });
    const extent = measure(placed);
    // The table's top is at 15, and y points down.
    near(extent?.max, { y: 15 });
    near(extent?.center, { x: 0, z: 0 });
    expect(placed.rotate).toEqual({ x: 90 });
    expect(cup.translate).toEqual({ x: 70, y: 3, z: 5 });
  });

  it('moves along the axes it is given and no other', () => {
    const placed = place(cup, table, { x: 'after', gap: 4 });
    near(measure(placed)?.min, { x: 54 });
    near(placed.translate, { x: 64, y: 3, z: 5 });
  });

  it('lines up edges', () => {
    near(measure(place(cup, table, { x: 'start', y: 'end', z: 'end' }))?.min, { x: -50 });
    near(measure(place(cup, table, { x: 'start', y: 'end', z: 'end' }))?.max, { y: 25, z: 30 });
    near(measure(place(cup, table, { x: 'before', gap: 5 }))?.max, { x: -55 });
    near(measure(place(cup, table, { x: 'end', y: 'start', z: 'start' }))?.max, { x: 50 });
    near(measure(place(cup, table, { x: 'end', y: 'start', z: 'start' }))?.min, { y: 15, z: -30 });
  });

  it('takes several nodes or a measured space as the base', () => {
    const legs = [
      dot({ stroke: 10, translate: { x: -40 } }),
      dot({ stroke: 10, translate: { x: 40 } }),
    ];
    near(measure(place(cup, legs, { x: 'center' }))?.center, { x: 0 });
    const space = measure(table);
    expect(space).toBeDefined();
    near(measure(place(cup, space ?? table, { y: 'before' }))?.max, { y: 15 });
  });

  it('treats what draws nothing as a point', () => {
    const marker = group({ translate: { x: 5 } });
    near(place(marker, table, { x: 'after' }).translate, { x: 50 });
    near(measure(place(cup, marker, { x: 'after' }))?.min, { x: 5 });
  });

  it('returns the node itself when there is nowhere to move it', () => {
    expect(place(cup, table, {})).toBe(cup);
  });

  it('says which words it knows', () => {
    expect(() => place(cup, table, { x: 'left' as 'before' })).toThrow(
      'options.x: expected "before", "start", "center", "end", "after", received "left".',
    );
    expect(() => place(cup, table, { x: 'after', gap: Number.NaN })).toThrow('options.gap');
  });
});

describe('kit: a row of nodes', () => {
  const dots = [dot({ stroke: 10 }), dot({ stroke: 20 }), dot({ stroke: 30 })];

  it('puts them one after another, with the middle of the row at 0', () => {
    const row = arrange(dots, { gap: 5 });
    expect(row.map((node) => node.translate?.x)).toEqual([-30, -10, 20]);
    near(measure(row)?.min, { x: -35 });
    near(measure(row)?.max, { x: 35 });
    expect(dots[0]?.translate).toBeUndefined();
  });

  it('runs along another axis, around another place', () => {
    const row = arrange(dots, { axis: 'z', at: 100 });
    near(measure(row)?.min, { z: 70 });
    near(measure(row)?.max, { z: 130 });
    expect(row.map((node) => node.translate?.x)).toEqual([0, 0, 0]);
  });

  it('stands them on one ground', () => {
    const row = arrange(dots, { y: 'end' });
    expect(row.map((node) => node.translate?.y)).toEqual([0, -5, -10]);
    for (const node of row) near(measure(node)?.max, { y: 5 });
  });

  it('has nothing to do for no nodes, and says which axes it knows', () => {
    expect(arrange([])).toEqual([]);
    expect(() => arrange(dots, { axis: 'w' as 'x' })).toThrow('options.axis');
    expect(() => arrange(dots, { y: 'before' as 'start' })).toThrow('options.y');
  });
});

describe('kit: a detail on a ball', () => {
  it('writes a group turned to the place, with the detail on the surface', () => {
    expect(onBall(dot({ stroke: 6 }), { diameter: 90, right: 20, up: 10 })).toEqual({
      type: 'group',
      rotate: { x: 10, y: 20 },
      children: [{ type: 'dot', stroke: 6, translate: { z: 45 } }],
    });
  });

  it('puts it to the right for `right` and toward the top for `up`', () => {
    const rad = Math.PI / 180;
    const eye = onBall(dot({ stroke: 6 }), { diameter: 90, right: 20, up: 10 });
    near(measure(eye)?.center, {
      x: 45 * Math.sin(20 * rad),
      y: -45 * Math.cos(20 * rad) * Math.sin(10 * rad),
      z: 45 * Math.cos(20 * rad) * Math.cos(10 * rad),
    });
    near(measure(onBall(dot({ stroke: 6 }), { diameter: 90, right: 90 }))?.center, {
      x: 45,
      y: 0,
      z: 0,
    });
    near(measure(onBall(dot({ stroke: 6 }), { diameter: 90, up: 90 }))?.center, {
      x: 0,
      y: -45,
      z: 0,
    });
  });

  it('moves with the middle of the ball, lifts off it, and keeps what the detail says of itself', () => {
    const spot = onBall(dot({ stroke: 6, translate: { x: 2 } }), {
      diameter: 90,
      lift: -5,
      center: { y: -30 },
    });
    expect(spot.translate).toEqual({ y: -30 });
    expect(spot.children?.[0]?.translate).toEqual({ x: 2, z: 40 });
  });

  it('hides a flat detail on the far side, unless the detail says otherwise', () => {
    const cheek = ellipse({ diameter: 12, stroke: 0, fill: true, color: '#f88' });
    const head = (turn: number, detail: Node): Scene => ({
      width: 100,
      height: 100,
      rotate: { y: turn },
      children: [dot({ stroke: 60 }), onBall(detail, { diameter: 60, lift: 1 })],
    });
    expect(compileScene(head(0, cheek)).items).toHaveLength(2);
    expect(compileScene(head(180, cheek)).items).toHaveLength(1);
    expect(compileScene(head(180, { ...cheek, backface: true })).items).toHaveLength(2);
    expect(onBall(dot({ stroke: 6 }), { diameter: 60 }).children?.[0]).not.toHaveProperty(
      'backface',
    );
  });

  it('puts a flat detail just outside the ball, where it does not cut into it', () => {
    const patch = ellipse({ diameter: 12, stroke: 0, fill: true });
    expect(onBall(patch, { diameter: 60 }).children?.[0]?.translate).toEqual({ z: 30.5 });
    // Half of the stroke as well: left out, the stroke is 1.
    expect(onBall(ellipse({ diameter: 12 }), { diameter: 60 }).children?.[0]?.translate).toEqual({
      z: 31,
    });
    expect(onBall({ ...patch, stroke: 4 }, { diameter: 60 }).children?.[0]?.translate).toEqual({
      z: 32.5,
    });
    expect(onBall(patch, { diameter: 60, lift: 0 }).children?.[0]?.translate).toEqual({ z: 30 });
    expect(() => onBall(patch, { diameter: 60, lift: Number.NaN })).toThrow('options.lift');
  });

  it('asks for a diameter', () => {
    expect(() => onBall(dot({}), { diameter: Number.NaN })).toThrow('options.diameter');
    expect(() => onBall(dot({}), {} as { diameter: number })).toThrow(RangeError);
  });
});

describe('kit: pointing a node at a place', () => {
  it('needs no turn to look toward the viewer, and a quarter turn to look aside or up', () => {
    expect(lookAt({}, { z: 10 })).toEqual({ x: 0, y: 0, z: 0 });
    expect(lookAt({}, { x: 10 })).toEqual({ x: 0, y: 90, z: 0 });
    expect(lookAt({}, { x: -10 })).toEqual({ x: 0, y: -90, z: 0 });
    expect(lookAt({}, { y: -10 })).toEqual({ x: 90, y: 0, z: 0 });
    expect(lookAt({ x: 10, y: 10 }, { x: 10, y: 10, z: 5 })).toEqual({ x: 0, y: 0, z: 0 });
  });

  // A stick along one of the node's own directions, as long as the way to the target.
  const target = { x: 30, y: -40, z: 50 };
  const far = Math.hypot(30, 40, 50);
  const sticks = {
    x: { x: far },
    y: { y: far },
    z: { z: far },
    '-x': { x: -far },
    '-y': { y: -far },
    '-z': { z: -far },
  } as const;

  it.each(Object.keys(sticks) as (keyof typeof sticks)[])(
    'points the %s direction of a node at the target, as the library turns it',
    (axis) => {
      const stick = path({
        path: [{}, sticks[axis]],
        stroke: 2,
        rotate: lookAt({}, target, { axis }),
      });
      const extent = measure(stick);
      near(extent?.max, { x: 31, z: 51 });
      near(extent?.min, { x: -1, y: -41, z: -1 });
      near(extent?.max, { y: 1 });
    },
  );

  it('starts from where the node is', () => {
    const from = { x: -20, y: 10, z: 5 };
    const stick = path({
      path: [{}, { z: Math.hypot(50, 50, 45) }],
      stroke: 0,
      fill: true,
      closed: true,
      translate: from,
      rotate: lookAt(from, target),
    });
    near(measure([stick, dot({ stroke: 0.001, translate: from })])?.max, { x: 30, z: 50 }, 2);
  });

  it('rolls about the direction it points in', () => {
    expect(lookAt({}, target, { roll: 30 })).toEqual({ ...lookAt({}, target), z: 30 });
    // A crossbar on a stick that points up: rolled a quarter turn, it runs the other way.
    const bar = (roll: number) =>
      path({
        path: [{ x: -10 }, { x: 10 }],
        stroke: 0.001,
        rotate: lookAt({}, { y: -1 }, { axis: '-y', roll }),
      });
    near(measure(bar(0))?.size, { x: 20, z: 0 }, 2);
    near(measure(bar(90))?.size, { x: 0, z: 20 }, 2);
  });

  it('cannot point from a place to itself, and says which directions it knows', () => {
    expect(() => lookAt({ x: 1 }, { x: 1 })).toThrow('expected two different points');
    expect(() => lookAt({}, { x: 1 }, { axis: 'up' as 'x' })).toThrow('options.axis');
  });
});

describe('kit: facing the viewer', () => {
  const card = rect({ width: 40, height: 20, stroke: 0, fill: true });
  const view = { x: -30, y: 40, z: 15 };
  const seen = (node: Node, inside?: Node): Scene => ({
    width: 100,
    height: 100,
    rotate: view,
    children: [inside ? { ...inside, children: [node] } : node],
  });

  it('shows a flat shape at its full size in a turned scene', () => {
    expect(sceneBounds(seen(card))?.width).not.toBeCloseTo(40, 1);
    near(sceneBounds(seen(billboard(card, view))), { x: 30, y: 40, width: 40, height: 20 });
  });

  it('undoes the turns of the nodes it sits in as well', () => {
    const arm = group({ rotate: { x: 20, y: -70, z: 5 } });
    near(sceneBounds(seen(billboard(card, view, arm.rotate), arm)), {
      x: 30,
      y: 40,
      width: 40,
      height: 20,
    });
  });

  it('keeps the node own turn, as a turn on the image', () => {
    const upright = billboard({ ...card, rotate: { z: 90 } }, view);
    near(sceneBounds(seen(upright)), { x: 40, y: 30, width: 20, height: 40 });
  });

  it('leaves a node alone in a scene that is not turned', () => {
    expect(billboard(card).rotate).toEqual({ x: 0, y: 0, z: 0 });
    expect(billboard({ ...card, rotate: { x: 10, y: 20, z: 30 } }, undefined).rotate).toEqual({
      x: 10,
      y: 20,
      z: 30,
    });
    expect(card.rotate).toBeUndefined();
  });
});

describe('kit: a shadow on the ground', () => {
  it('is a flat ellipse under the node, as wide and as deep as it', () => {
    const crate = box({
      width: 60,
      height: 30,
      depth: 20,
      stroke: 0,
      translate: { x: 10, y: -15, z: 4 },
    });
    const under = shadow(crate);
    expect(under).toEqual({
      type: 'ellipse',
      translate: { x: 10, y: 0, z: 4 },
      rotate: { x: 90 },
      width: 60,
      height: 20,
      stroke: 0,
      fill: true,
      color: '#00000026',
    });
    near(measure(under)?.size, { x: 60, y: 0, z: 20 });
  });

  it('stays on the ground under a thing in the air', () => {
    const jumping = dot({ stroke: 40, translate: { y: -50 } });
    expect(shadow(jumping).translate).toEqual({ x: 0, y: -30, z: 0 });
    const under = shadow(jumping, { ground: 0, spread: 0.5, color: '#0003' });
    expect(under).toMatchObject({
      translate: { x: 0, y: 0, z: 0 },
      width: 20,
      height: 20,
      color: '#0003',
    });
  });

  it('is painted under the node when the scene is seen from above', () => {
    const thing = dot({ id: 'thing', stroke: 40, translate: { y: -20 } });
    const frame = compileScene({
      width: 100,
      height: 100,
      rotate: { x: -30 },
      children: [{ ...shadow(thing), id: 'shadow' }, thing],
    });
    expect(frame.items.map((item) => item.nodeId)).toEqual(['shadow', 'thing']);
  });

  it('is an empty group for what draws nothing', () => {
    expect(shadow(group())).toEqual({ type: 'group' });
  });
});

describe('kit: dashed lines', () => {
  it('cuts a line into dashes, with a dash at each end', () => {
    const line = dashedLine([{}, { x: 100 }], { stroke: 2, dash: 6, gap: 4, color: '#36c' });
    expect(line.type).toBe('group');
    // A dash of 6 is a line of 4 with two round ends, and they come 9.6 apart where 10 was asked.
    expect(line.children).toHaveLength(11);
    expect(line.children?.[0]).toEqual({
      type: 'path',
      path: [{}, { x: 4 }],
      stroke: 2,
      color: '#36c',
    });
    expect(line.children?.[1]).toMatchObject({ path: [{ x: 9.6 }, { x: 13.6 }] });
    expect(line.children?.[10]).toMatchObject({ path: [{ x: 96 }, { x: 100 }] });
    near(measure(line)?.min, { x: -1 });
    near(measure(line)?.max, { x: 101 });
  });

  it('makes dots of dashes no longer than the stroke', () => {
    const line = dashedLine([{}, { y: 100 }], { stroke: 2, dash: 2, gap: 4 });
    expect(line.children).toHaveLength(18);
    expect(line.children?.[0]).toEqual({ type: 'path', path: [{}], stroke: 2 });
    expect(line.children?.[17]).toEqual({ type: 'path', path: [{ y: 100 }], stroke: 2 });
  });

  it('carries a dash around a corner', () => {
    const line = dashedLine([{}, { x: 9 }, { x: 9, y: 9 }], { stroke: 0, dash: 4, gap: 3 });
    // 18 long: dashes at 0, 7 and 14, and the middle one turns the corner at 9.
    expect(line.children?.map((dash) => (dash as { path: object[] }).path)).toEqual([
      [{}, { x: 4 }],
      [{ x: 7 }, { x: 9 }, { x: 9, y: 2 }],
      [
        { x: 9, y: 5 },
        { x: 9, y: 9 },
      ],
    ]);
  });

  it('follows a curve', () => {
    const line = dashedLine([
      { x: -40 },
      { bezier: [{ x: -40, y: -60 }, { x: 40, y: -60 }, { x: 40 }] },
    ]);
    const dashes = line.children as { path: { x?: number; y?: number }[] }[];
    expect(dashes[0]?.path[0]).toEqual({ x: -40 });
    expect(dashes[dashes.length - 1]?.path.at(-1)).toEqual({ x: 40 });
    // The curve tops out 45 above its ends, and a gap may be what is there.
    const top = measure(line)?.min.y ?? 0;
    expect(top).toBeLessThan(-44);
    expect(top).toBeGreaterThan(-46.01);
    // A dash that bends may be drawn in more than one piece.
    const drawn = compileScene({ width: 100, height: 100, children: [line] }).items.length;
    expect(drawn).toBeGreaterThanOrEqual(dashes.length);
  });

  it('draws one line when there is room for one dash only', () => {
    const line = dashedLine([{}, { x: 5 }], { stroke: 2, dash: 12, gap: 6 });
    expect(line.children).toEqual([{ type: 'path', path: [{}, { x: 5 }], stroke: 2 }]);
  });

  it('passes shade on to every dash, and leaves it out when it is not given', () => {
    const plain = dashedLine([{}, { x: 40 }], { shade: false });
    expect(plain.children?.length).toBe(5);
    expect(plain.children?.every((dash) => (dash as { shade?: boolean }).shade === false)).toBe(
      true,
    );
    expect(dashedLine([{}, { x: 40 }]).children?.every((dash) => !('shade' in dash))).toBe(true);
    // Under soft shading a dash is a tube of seven strokes, and with `shade: false` one line.
    const strokes = (children: Node[], shading: 'flat' | 'soft') =>
      renderSvg({ width: 100, height: 100, shading, children }).match(/<path /g)?.length ?? 0;
    const shaded = dashedLine([{}, { x: 40 }]);
    expect(strokes([shaded], 'soft')).toBe(7 * strokes([shaded], 'flat'));
    expect(strokes([plain], 'soft')).toBe(strokes([plain], 'flat'));
  });

  it('never squeezes the gaps away', () => {
    // 27 long: three dashes of 10 would overlap, so there are two.
    const line = dashedLine([{}, { x: 27 }], { stroke: 0, dash: 10, gap: 1 });
    expect(line.children?.map((dash) => (dash as { path: object[] }).path)).toEqual([
      [{}, { x: 10 }],
      [{ x: 17 }, { x: 27 }],
    ]);
  });

  it('asks for a line and for sizes', () => {
    expect(() => dashedLine([{ x: 1 }])).toThrow(
      'points: expected at least two points that are apart',
    );
    expect(() => dashedLine([{ x: 1 }, { x: 1 }])).toThrow(RangeError);
    expect(() => dashedLine([{ bezier: [{}, {}, { x: 9 }] }, { x: 20 }])).toThrow('points[0]');
    expect(() => dashedLine([{}, { x: 9 }], { stroke: -1 })).toThrow(
      'options.stroke: expected a number from 0',
    );
    expect(() => dashedLine([{}, { x: 9 }], { stroke: 0, dash: 0, gap: 0 })).toThrow('above 0');
  });
});

describe('kit: arrows', () => {
  it('is a line and a cone that ends at the last point', () => {
    const pointer = arrow([{}, { x: 100 }]);
    expect(pointer).toEqual({
      type: 'group',
      children: [
        { type: 'path', path: [{}, { x: 90 }], stroke: 2, color: '#333' },
        {
          type: 'cone',
          translate: { x: 90 },
          rotate: { x: 0, y: 90, z: 0 },
          diameter: 8,
          length: 10,
          color: '#333',
          stroke: 0,
          shade: false,
        },
      ],
    });
    near(measure(pointer)?.max, { x: 100, y: 4, z: 4 });
    near(measure(pointer)?.min, { x: -1 });
  });

  it('points anywhere in space', () => {
    const pointer = arrow(
      [
        { x: -10, y: 20 },
        { x: 30, y: -40, z: 50 },
      ],
      { stroke: 3, color: 'tomato', head: 9, headLength: 14 },
    );
    const head = pointer.children?.[1] as Node;
    expect(head).toMatchObject({ type: 'cone', diameter: 9, length: 14, color: 'tomato' });
    // The tip of the cone is the last point: a thin stick along the cone ends there.
    const stick = path({
      path: [{}, { z: 14 }],
      stroke: 0.001,
      translate: head.translate ?? {},
      rotate: head.rotate ?? {},
    });
    near(measure(stick)?.max, { x: 30, z: 50 }, 2);
    near(measure(stick)?.min, { y: -40 }, 2);
  });

  it('can have a dashed shaft', () => {
    const pointer = arrow([{}, { x: 100 }], { dashed: true });
    const kinds = pointer.children?.map((child) => child.type) ?? [];
    expect(kinds.at(-1)).toBe('cone');
    expect(kinds.filter((kind) => kind === 'path').length).toBeGreaterThan(5);
    expect(pointer.children?.[0]).toEqual({
      type: 'path',
      path: [{}, { x: 4 }],
      stroke: 2,
      color: '#333',
    });
    const wide = arrow([{}, { x: 100 }], { dashed: { dash: 20, gap: 10 } });
    expect(wide.children?.[0]).toMatchObject({ path: [{}, { x: 18 }] });
  });

  it('passes shade on to its shaft, whole or dashed', () => {
    const whole = arrow([{}, { x: 100 }], { shade: false });
    expect(whole.children?.[0]).toEqual({
      type: 'path',
      path: [{}, { x: 90 }],
      stroke: 2,
      color: '#333',
      shade: false,
    });
    const dashed = arrow([{}, { x: 100 }], { dashed: true, shade: false });
    const shaft = dashed.children?.filter((child) => child.type === 'path') ?? [];
    expect(shaft.length).toBeGreaterThan(5);
    expect(shaft.every((dash) => (dash as { shade?: boolean }).shade === false)).toBe(true);
    // The head is as it was: a cone whose faces have no tones of their own.
    expect(whole.children?.at(-1)).toEqual(arrow([{}, { x: 100 }]).children?.at(-1));
    expect(
      checkScene({ width: 100, height: 100, shading: 'soft', children: [whole, dashed] }),
    ).toEqual([]);
  });

  it('turns its head the way a curve ends', () => {
    const pointer = arrow([{}, { bezier: [{ x: 50 }, { x: 100, y: -50 }, { x: 100, y: -100 }] }]);
    const head = pointer.children?.at(-1) as Node;
    // The curve ends going straight up.
    expect(head.rotate?.x).toBeGreaterThan(80);
    expect(Math.abs(head.rotate?.y ?? 0)).toBeLessThan(10);
    near(measure(pointer)?.min, { y: -100 }, 0);
  });

  it('is all head when the line is shorter than its head', () => {
    const pointer = arrow([{}, { y: 5 }]);
    expect(pointer.children).toHaveLength(1);
    expect(pointer.children?.[0]).toMatchObject({ type: 'cone', length: 5 });
    expect(pointer.children?.[0]).not.toHaveProperty('translate.y');
  });

  it('draws as a scene', () => {
    const scene: Scene = {
      width: 120,
      height: 120,
      rotate: { x: -20, y: 30 },
      children: [arrow([{ x: -40 }, { x: 40, y: -20, z: 10 }], { dashed: true })],
    };
    expect(compileScene(scene).items.length).toBeGreaterThan(3);
    expect(() => arrow([{}])).toThrow(RangeError);
    expect(() => arrow([{}, { x: 9 }], { head: -1 })).toThrow('options.head');
  });
});

describe('kit: changing colors', () => {
  const cat: Scene = {
    width: 100,
    height: 100,
    background: '#EEF',
    outline: 2,
    outlineColor: '#222',
    children: [
      group({
        id: 'cat',
        children: [
          dot({ stroke: 40, color: '#F4C95D' }),
          rect({ width: 10, height: 10, color: '#222', backface: '#f4c95d' }),
          rect({ width: 10, height: 10, backface: false }),
          box({
            width: 10,
            height: 10,
            depth: 10,
            color: 'tomato',
            topFace: '#222',
            leftFace: false,
            inside: '#eef',
          }),
          cone({ diameter: 10, length: 10, backface: '#222' }),
        ],
      }),
    ],
  };

  it('lists the colors that are written, each one once', () => {
    expect(colorsOf(cat)).toEqual(['#EEF', '#222', '#F4C95D', 'tomato']);
    expect(colorsOf(cat.children)).toEqual(['#F4C95D', '#222', 'tomato', '#eef']);
  });

  it('swaps colors from a table, all the way down and whatever their case', () => {
    const night = recolor(cat, { '#f4c95d': '#889', '#222': '#000', '#eef': '#113' });
    expect(colorsOf(night)).toEqual(['#113', '#000', '#889', 'tomato']);
    const [coat, patch, plain, crate, hat] = night.children[0]?.children ?? [];
    expect(coat).toMatchObject({ color: '#889' });
    expect(patch).toMatchObject({ color: '#000', backface: '#889' });
    expect(plain).toEqual({ type: 'rect', width: 10, height: 10, backface: false });
    expect(crate).toMatchObject({
      color: 'tomato',
      topFace: '#000',
      leftFace: false,
      inside: '#113',
    });
    expect(hat).toMatchObject({ backface: '#000' });
    expect(compileScene(night).background).toBe('#113');
  });

  it('leaves what it was given alone', () => {
    recolor(cat, { '#222': '#000' });
    expect(cat.outlineColor).toBe('#222');
    expect(cat.children[0]?.children?.[1]).toMatchObject({ color: '#222' });
  });

  it('takes a function, and a node or a list of nodes', () => {
    const loud = recolor(dot({ stroke: 4, color: 'teal' }), (color) => color.toUpperCase());
    expect(loud).toEqual({ type: 'dot', stroke: 4, color: 'TEAL' });
    const pair = recolor([dot({ color: '#111' }), dot({})], { '#111': '#999' });
    expect(pair).toEqual([{ type: 'dot', color: '#999' }, { type: 'dot' }]);
  });
});
