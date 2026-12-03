import { renderSvg, type Scene, ZpupValidationError } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { lighthouse } from '../../examples/lighthouse.ts';
import { pup } from '../../examples/pup.ts';
import { robot } from '../../examples/robot.ts';
import { applyChanges, easeInOut, renderMotionSvg, sceneAt } from '../src/index.ts';
import { readPicture, readSvg, type SvgElement, writeSvg } from '../src/svg.ts';

/** A dot at `x`, in a picture of 100 by 100. */
const dot = (x: number, color = '#e62'): Scene => ({
  width: 100,
  height: 100,
  children: [{ type: 'dot', id: 'a', translate: { x }, stroke: 20, color }],
});

/** A dot with a smaller one next to it that is there or not. */
const pair = (there: boolean): Scene => ({
  width: 100,
  height: 100,
  children: [
    { type: 'dot', stroke: 20, color: '#e62' },
    { type: 'dot', translate: { x: 30 }, stroke: 10, color: '#26e', visible: there },
  ],
});

/** Two dots that overlap, the first `z` in front of the second. */
const two = (z: number, color = '#26e'): Scene => ({
  width: 100,
  height: 100,
  children: [
    { type: 'dot', id: 'a', translate: { x: -5, z }, stroke: 30, color: '#e62' },
    { type: 'dot', id: 'b', translate: { x: 5, z: -z }, stroke: 30, color },
  ],
});

/** The pup wagging its tail and turning its head, there and back. */
const wag = (scene: Scene): Scene[] => [
  scene,
  applyChanges(scene, [
    { op: 'set', path: '#tail.rotate', value: { y: 30 } },
    { op: 'set', path: '#head.rotate', value: { y: 18, z: 6 } },
  ]),
  scene,
  applyChanges(scene, [
    { op: 'set', path: '#tail.rotate', value: { y: -30 } },
    { op: 'set', path: '#head.rotate', value: { y: -14 } },
  ]),
];

/** The robot raising an arm and turning its head. */
const wave = (scene: Scene): Scene[] => [
  scene,
  applyChanges(scene, [
    { op: 'set', path: '#left-arm.rotate', value: { x: -150 } },
    { op: 'set', path: '#head.rotate', value: { y: 25 } },
  ]),
];

const HEAD =
  '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">';

/** Every element of a picture, with all that is in each. */
const everything = (element: SvgElement): SvgElement[] => [
  element,
  ...element.children.flatMap(everything),
];

const isMove = (element: SvgElement) =>
  element.tag === 'animate' || element.tag === 'animateTransform';

/** Checks that a file that plays holds together: what it points to is there, and every move can be played. */
function check(svg: string): void {
  const all = everything(readSvg(svg));
  const ids = all.flatMap((e) => (e.attributes.id === undefined ? [] : [e.attributes.id]));
  expect(new Set(ids).size).toBe(ids.length);
  for (const e of all) {
    const { href, fill, stroke } = e.attributes;
    if (href !== undefined) expect(ids).toContain(href.slice(1));
    for (const paint of [fill, stroke]) {
      const gradient = /^url\(#(.+)\)$/.exec(paint ?? '')?.[1];
      if (gradient !== undefined) expect(ids).toContain(gradient);
    }
    if (!isMove(e)) continue;
    const { attributeName, calcMode, keyTimes } = e.attributes;
    const values = (e.attributes.values as string).split(';');
    expect(values.length).toBeGreaterThanOrEqual(2);
    if (keyTimes !== undefined) {
      const times = keyTimes.split(';').map(Number);
      expect(times).toHaveLength(values.length);
      expect(times[0]).toBe(0);
      times.forEach((time, i) => {
        if (i > 0) expect(time).toBeGreaterThan(times[i - 1] as number);
      });
      // Only a move in steps may end before the round does.
      if (calcMode === 'discrete') expect(times[times.length - 1]).toBeLessThanOrEqual(1);
      else expect(times[times.length - 1]).toBe(1);
    }
    if (attributeName === 'd') {
      // Paths blend only when they have the same commands.
      const commands = values.map((value) => value.replace(/[^A-Za-z]/g, ''));
      expect(new Set(commands).size).toBe(1);
    }
    if (attributeName === 'fill' || attributeName === 'stroke') {
      // A gradient cannot be moved into another.
      expect(values.some((value) => value.startsWith('url('))).toBe(false);
    }
  }
}

/**
 * The picture a file shows where nothing plays it: no moves, nothing that
 * starts hidden, and every `<use>` as the shape it points to.
 */
function still(svg: string): string[] {
  const picture = readPicture(svg);
  const defs = new Map(picture.defs.map((def) => [def.attributes.id, def]));
  const plain = (e: SvgElement): SvgElement[] => {
    if (isMove(e) || e.attributes.display === 'none') return [];
    const { href, ...own } = e.attributes;
    const shape = href === undefined ? e : (defs.get(href.slice(1)) as SvgElement);
    const { id: _id, ...shared } = href === undefined ? {} : shape.attributes;
    const attributes = Object.entries({ ...shared, ...own }).sort(([a], [b]) => (a < b ? -1 : 1));
    const inside = href === undefined ? e.children : [...shape.children, ...e.children];
    const children = inside.flatMap(plain);
    // The outline is one color, so the order of the copies in it does not show.
    if (shape.tag === 'g' && own.fill !== 'none') {
      children.sort((a, b) => (writeSvg(a) < writeSvg(b) ? -1 : 1));
    }
    return [{ tag: shape.tag, attributes: Object.fromEntries(attributes), children, text: e.text }];
  };
  const shown = picture.background ? [picture.background, ...picture.shapes] : picture.shapes;
  return shown.flatMap(plain).map(writeSvg);
}

describe('renderMotionSvg', () => {
  it('gives the picture of renderSvg for a scene that does not move', () => {
    const looks: Partial<Scene>[] = [
      {},
      { shading: 'soft' },
      { shading: 'cel', outline: 2 },
      { shading: 'soft', outline: 3, outlineColor: '#5a3d2b' },
    ];
    for (const scene of [pup, robot, lighthouse]) {
      for (const look of looks) {
        const one = { ...scene, ...look };
        expect(renderMotionSvg([one])).toBe(renderSvg(one));
        expect(renderMotionSvg(() => one, { nodeIds: true })).toBe(
          renderSvg(one, { nodeIds: true }),
        );
        expect(renderMotionSvg([one, one], { loop: false, steps: 3 })).toBe(renderSvg(one));
      }
    }
  });

  it('moves a shape from one scene to the next and stays there', () => {
    expect(renderMotionSvg([dot(-30), dot(30)], { loop: false })).toBe(
      `${HEAD}\n<circle cx="20" cy="50" r="10" fill="#e62"><animate attributeName="cx" dur="1s" fill="freeze" values="20;80"/></circle>\n</svg>\n`,
    );
    expect(renderMotionSvg([dot(-30), dot(30), dot(0)], { loop: false, steps: 4 })).toContain(
      '<animate attributeName="cx" dur="1s" fill="freeze" values="20;80;50"/>',
    );
  });

  it('goes back to the first scene when it plays without end', () => {
    expect(renderMotionSvg([dot(-30), dot(30)], { duration: 1.5 })).toBe(
      `${HEAD}\n<circle cx="20" cy="50" r="10" fill="#e62"><animate attributeName="cx" dur="1.5s" repeatCount="indefinite" values="20;80;20"/></circle>\n</svg>\n`,
    );
  });

  it('takes a function of t', () => {
    // Six drawings in half a second. The one in the middle of the way down is on the line.
    const svg = renderMotionSvg((t) => dot(30 * Math.sin(2 * Math.PI * t)), { duration: 0.5 });
    expect(svg).toContain(
      '<animate attributeName="cx" dur="0.5s" repeatCount="indefinite" keyTimes="0;0.1667;0.3333;0.6667;0.8333;1" values="50;75.98;75.98;24.02;24.02;50"/>',
    );
  });

  it('draws the scene 12 times a second unless told how often', () => {
    const count = (svg: string) => (/values="([^"]*)"/.exec(svg)?.[1] ?? '').split(';').length;
    // A curve, so that no drawing is on the line between its neighbors.
    const curve = (t: number) => dot(400 * t * t);
    expect(count(renderMotionSvg(curve, { duration: 2, loop: false }))).toBe(25);
    expect(count(renderMotionSvg(curve, { duration: 0.1, loop: false }))).toBe(3);
    expect(count(renderMotionSvg(curve, { duration: 2, loop: false, steps: 7 }))).toBe(8);
  });

  it('leaves out the drawings a straight move passes through', () => {
    const few = renderMotionSvg([dot(-30), dot(30)], { loop: false, steps: 2 });
    expect(renderMotionSvg([dot(-30), dot(30)], { loop: false, steps: 60 })).toBe(few);
    // One line stands for 64 drawings at most, which bounds the work of finding it.
    expect(renderMotionSvg([dot(-30), dot(30)], { loop: false, steps: 200 })).toContain(
      'keyTimes="0;0.32;0.64;0.96;1" values="20;39.2;58.4;77.6;80"',
    );
  });

  it('keeps a rest before a move', () => {
    const svg = renderMotionSvg((t) => dot(t < 0.25 ? 0 : (t - 0.25) * 80), {
      steps: 8,
      loop: false,
    });
    expect(svg).toContain('keyTimes="0;0.25;1" values="50;50;110"');
  });

  it('shapes the steps of a list with ease', () => {
    const svg = renderMotionSvg([dot(-30), dot(30)], { loop: false, steps: 4, ease: easeInOut });
    expect(svg).toContain('keyTimes="0;0.25;0.75;1" values="20;23.75;76.25;80"');
  });

  it('shows a shape from the drawing it comes in', () => {
    const svg = renderMotionSvg((t) => pair(t >= 0.5), { steps: 4 });
    expect(svg).toBe(
      `${HEAD}\n<circle cx="50" cy="50" r="10" fill="#e62"/>\n<circle cx="80" cy="50" r="5" fill="#26e" display="none"><animate attributeName="display" dur="1s" repeatCount="indefinite" calcMode="discrete" keyTimes="0;0.5" values="none;inline"/></circle>\n</svg>\n`,
    );
  });

  it('hides a shape from the drawing it is gone in, and keeps it hidden at the end', () => {
    const svg = renderMotionSvg((t) => pair(t < 0.5), { steps: 4, loop: false });
    expect(svg).toContain(
      '<circle cx="80" cy="50" r="5" fill="#26e"><animate attributeName="display" dur="1s" fill="freeze" calcMode="discrete" keyTimes="0;0.5" values="inline;none"/></circle>',
    );
  });

  it('takes a shape that comes back for a new one', () => {
    const svg = renderMotionSvg((t) => pair(!(t >= 0.25 && t < 0.75)), { steps: 4 });
    expect(svg.match(/<circle cx="80"/g)).toHaveLength(2);
    expect(svg).toContain('keyTimes="0;0.25" values="inline;none"');
    expect(svg).toContain('display="none"><animate attributeName="display"');
    expect(svg).toContain('keyTimes="0;0.75" values="none;inline"');
  });

  it('moves the background color, and puts a background that comes later under the shapes', () => {
    const svg = renderMotionSvg(
      [
        { ...dot(0), background: '#fff', title: 'A & B' },
        { ...dot(0, '#26e'), background: '#000', title: 'A & B' },
      ],
      { steps: 2, loop: false },
    );
    expect(svg).toBe(
      [
        `${HEAD.slice(0, -1)} role="img" aria-label="A &amp; B">`,
        '<title>A &amp; B</title>',
        '<rect width="100%" height="100%" fill="#fff"><animate attributeName="fill" dur="1s" fill="freeze" values="#fff;#808080;#000"/></rect>',
        '<circle cx="50" cy="50" r="10" fill="#e62"><animate attributeName="fill" dur="1s" fill="freeze" values="#e62;#886688;#26e"/></circle>',
        '</svg>\n',
      ].join('\n'),
    );
    const later = renderMotionSvg((t) => ({ ...dot(0), ...(t >= 0.5 && { background: '#def' }) }), {
      steps: 4,
      loop: false,
    });
    expect(later.split('\n')[1]).toBe(
      '<rect width="100%" height="100%" fill="#def" display="none"><animate attributeName="display" dur="1s" fill="freeze" calcMode="discrete" keyTimes="0;0.5" values="none;inline"/></rect>',
    );
  });

  it('paints a shape that passes in front of another as two elements of one outline', () => {
    const svg = renderMotionSvg([two(10), two(-10)], { steps: 4 });
    check(svg);
    const { defs, shapes } = readPicture(svg);
    expect(defs).toHaveLength(1);
    expect(defs[0]).toMatchObject({ tag: 'circle', attributes: { cx: '55', cy: '50', r: '15' } });
    const id = defs[0]?.attributes.id as string;
    expect(id).toMatch(/^zm-[0-9a-z]+-0$/);
    // Under the other dot in the first drawing, then over it.
    expect(shapes.map((shape) => shape.tag)).toEqual(['use', 'circle', 'use']);
    for (const use of [shapes[0], shapes[2]]) {
      expect(use?.attributes).toMatchObject({ href: `#${id}`, fill: '#26e' });
    }
    expect(shapes[0]?.attributes.display).toBeUndefined();
    expect(shapes[2]?.attributes.display).toBe('none');
  });

  it('names what it shares after what the file holds', () => {
    const id = (svg: string) => /id="(zm-[^"]*)"/.exec(svg)?.[1];
    const one = renderMotionSvg([two(10), two(-10)], { steps: 4 });
    expect(renderMotionSvg([two(10), two(-10)], { steps: 4 })).toBe(one);
    const other = renderMotionSvg([two(10, '#2a6'), two(-10, '#2a6')], { steps: 4 });
    expect(id(one)).toBeDefined();
    expect(id(other)).toBeDefined();
    expect(id(other)).not.toBe(id(one));
  });

  it('writes the move of a tube once for all its layers', () => {
    const tube = (y: number): Scene => ({
      width: 100,
      height: 100,
      shading: 'soft',
      rotate: { y },
      children: [
        {
          type: 'path',
          id: 'tail',
          path: [
            { x: -20, y: 20 },
            { x: 20, y: -20, z: 10 },
          ],
          stroke: 12,
          color: '#e8a865',
        },
      ],
    });
    const svg = renderMotionSvg((t) => tube(40 * t), { steps: 4, loop: false, nodeIds: true });
    check(svg);
    const { defs, shapes } = readPicture(svg);
    expect(defs).toHaveLength(1);
    expect(defs[0]?.tag).toBe('path');
    expect(Object.keys(defs[0]?.attributes ?? {})).toEqual(['id', 'd']);
    expect(defs[0]?.children.map((child) => child.attributes.attributeName)).toEqual(['d']);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.attributes['data-node']).toBe('tail');
    const layers = shapes[0]?.children ?? [];
    expect(layers.length).toBeGreaterThan(1);
    for (const layer of layers) {
      expect(layer.tag).toBe('use');
      expect(layer.attributes.href).toBe(`#${defs[0]?.attributes.id}`);
      expect(layer.attributes.stroke).toMatch(/^#/);
    }
    expect(still(svg)).toEqual(still(renderSvg(tube(0), { nodeIds: true })));
  });

  const moves: Record<string, [readonly Scene[] | ((t: number) => Scene), number]> = {
    'a wag': [wag(pup), 24],
    'a wag with an outline': [wag({ ...pup, outline: 3 }), 24],
    'a soft wag with an outline': [wag({ ...pup, shading: 'soft', outline: 3 }), 24],
    'a cel wag': [wag({ ...pup, shading: 'cel', outline: 2, outlineColor: '#5a3d2b' }), 24],
    'a wave': [wave(robot), 24],
    'a soft wave with an outline': [wave({ ...robot, shading: 'soft', outline: 2 }), 24],
    'a soft turn': [(t) => ({ ...pup, shading: 'soft', outline: 3, rotate: { y: 360 * t } }), 36],
    'a turn of faces': [(t) => ({ ...robot, rotate: { x: -14, y: 30 + 360 * t } }), 36],
  };
  for (const [name, [move, steps]] of Object.entries(moves)) {
    it(`holds together for ${name}, and starts with the shapes of its first scene`, () => {
      const first = typeof move === 'function' ? move(0) : (move[0] as Scene);
      for (const loop of [true, false]) {
        const svg = renderMotionSvg(move, { duration: 2, steps, loop });
        check(svg);
        // Shapes that do not overlap may be painted in another order.
        expect(still(svg).sort()).toEqual(still(renderSvg(first)).sort());
        expect(readPicture(svg).title).toEqual(readPicture(renderSvg(first)).title);
      }
    });
  }

  it('is a fraction of the drawings it plays', () => {
    for (const scene of [pup, { ...pup, shading: 'soft' as const, outline: 3 }]) {
      const scenes = wag(scene);
      const steps = 48;
      let drawings = 0;
      for (let k = 0; k < steps; k++) {
        drawings += renderSvg(sceneAt(scenes, k / steps, { loop: true, ease: easeInOut })).length;
      }
      const svg = renderMotionSvg(scenes, { duration: 4, steps, ease: easeInOut });
      expect(svg.length).toBeLessThan(drawings / 5);
    }
  });

  it('passes the SVG options on', () => {
    const svg = renderMotionSvg([dot(-30), dot(30)], { nodeIds: true, precision: 0 });
    expect(svg).toContain('data-node="a"');
    const fine = renderMotionSvg((t) => dot(10 * t * t), { steps: 3, loop: false, precision: 4 });
    expect(fine).toContain('values="50;51.1111;54.4444;60"');
  });

  it('refuses options it cannot play', () => {
    const scenes = [dot(0), dot(10)];
    for (const duration of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '1']) {
      expect(() => renderMotionSvg(scenes, { duration: duration as number })).toThrow(RangeError);
    }
    expect(() => renderMotionSvg(scenes, { duration: 0 })).toThrow(
      'options.duration: expected seconds above 0, received 0.',
    );
    for (const steps of [0, 1.5, 1001, Number.NaN]) {
      expect(() => renderMotionSvg(scenes, { steps })).toThrow(
        /^options\.steps: expected a whole number from 1 to 1000, received /,
      );
    }
    expect(() => renderMotionSvg(scenes, { loop: 'yes' as unknown as boolean })).toThrow(TypeError);
    expect(() => renderMotionSvg(() => dot(0), { ease: easeInOut })).toThrow(/^options\.ease: /);
    expect(() => renderMotionSvg(scenes, { precision: 99 })).toThrow(ZpupValidationError);
    expect(() => renderMotionSvg(scenes, { precision: 99 })).toThrow(/^Invalid SVG options/);
  });

  it('refuses what is not a move', () => {
    expect(() => renderMotionSvg(dot(0) as unknown as Scene[])).toThrow(TypeError);
    expect(() => renderMotionSvg(dot(0) as unknown as Scene[])).toThrow(/^scenes: expected a list/);
    expect(() => renderMotionSvg([])).toThrow(RangeError);
  });

  it('says which scene is invalid', () => {
    const bad = { ...dot(0), width: -1 };
    // The first one as renderSvg says it.
    expect(() => renderMotionSvg(() => bad)).toThrow(ZpupValidationError);
    expect(() => renderMotionSvg(() => bad)).toThrow(/^Invalid Zpup scene \(1 problem\)/);
    expect(() => renderMotionSvg((t) => (t < 0.5 ? dot(0) : bad), { steps: 4 })).toThrow(
      /^Invalid scene at t = 0\.5 \(1 problem\):\n {2}- scene\.width/,
    );
  });

  it('wants one size for all the scenes', () => {
    expect(() => renderMotionSvg([dot(0), { ...dot(0), width: 120 }], { steps: 2 })).toThrow(
      'The scene at t = 0.5 is 120 by 100 and the first is 100 by 100. They are drawn in one picture, so give them one width and height.',
    );
  });
});
