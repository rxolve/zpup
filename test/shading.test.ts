import { describe, expect, it } from 'vitest';
import {
  box,
  checkScene,
  compileScene,
  cylinder,
  type DotNode,
  dot,
  ellipse,
  ellipsoid,
  type GroupNode,
  group,
  hemisphere,
  type PyramidNode,
  path,
  pyramid,
  rect,
  renderSpinSvg,
  renderSvg,
  type Scene,
} from '../src/index.ts';
import { ballPaints, compilePieces } from '../src/pieces.ts';
import { sideKind } from '../src/shading.ts';
import { normalizeScene } from '../src/validate.ts';

const scene = (children: Scene['children'], more: Partial<Scene> = {}): Scene => ({
  width: 200,
  height: 200,
  rotate: { x: -20, y: 30 },
  children,
  ...more,
});

describe('soft shading', () => {
  const ball = dot({ stroke: 60, color: '#e8a865' });

  it('is off by default, and "flat" is the same as leaving it out', () => {
    const plain = renderSvg(scene([ball]));
    expect(plain).not.toContain('Gradient');
    expect(renderSvg(scene([ball], { shading: 'flat' }))).toBe(plain);
  });

  it('paints a dot with a gradient made from its color', () => {
    const svg = renderSvg(scene([ball], { shading: 'soft' }));
    expect(svg).toContain('<radialGradient id="zs-b-e8a865"');
    expect(svg).toContain('fill="url(#zs-b-e8a865)"');
    // Lighter at the highlight, the color itself in between, darker at the rim.
    expect(svg).toMatch(/stop-color="#efc293".*stop-color="#e8a865".*stop-color="#b0804d"/);
  });

  it('darkens only the edge of a ball that faces away from the light', () => {
    const svg = renderSvg(scene([ball], { shading: 'soft' }));
    const g = /<radialGradient id="zs-b-e8a865" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/.exec(svg);
    const [cx, cy, r] = (g ?? []).slice(1).map(Number) as [number, number, number];
    // How far along the gradient the ball's edge is, toward and away from the upper left.
    const along = (x: number, y: number) => Math.hypot(x - cx, y - cy) / r;
    const edge = Math.SQRT1_2 / 2;
    expect(along(0.5 - edge, 0.5 - edge)).toBeLessThan(0.55);
    expect(along(0.5 + edge, 0.5 + edge)).toBeGreaterThan(0.9);
  });

  it('defines one gradient for all shapes of the same kind and color', () => {
    const svg = renderSvg(
      scene(
        [
          ball,
          dot({ translate: { x: 50 }, stroke: 20, color: '#e8a865' }),
          hemisphere({ diameter: 30, color: '#333' }),
        ],
        { shading: 'soft' },
      ),
    );
    expect(svg.match(/<radialGradient /g)).toHaveLength(2);
    expect(svg.match(/url\(#zs-b-e8a865\)/g)).toHaveLength(2);
  });

  it('shades the side of an upright cylinder from left to right, and leaves its ends flat', () => {
    const svg = renderSvg(
      scene([cylinder({ diameter: 60, length: 80, rotate: { x: 90 }, color: '#4a7bd0' })], {
        shading: 'soft',
      }),
    );
    expect(svg.match(/<linearGradient /g)).toHaveLength(1);
    expect(svg).toContain('x1="0" y1="0.5" x2="1" y2="0.5"');
    // The side (fill and rounded edge) uses the gradient; the visible end does not.
    expect(svg.match(/fill="url\(#zs-l0-/g)).toHaveLength(1);
    expect(svg.match(/fill="#/g)?.length).toBeGreaterThanOrEqual(1);
  });

  it('runs the gradient across the side, away from the upper left', () => {
    expect(sideKind({ x: 0, y: -1, z: 0 })).toBe('side:0'); // upright: left to right
    expect(sideKind({ x: 0, y: 1, z: 0 })).toBe('side:0');
    expect(sideKind({ x: 1, y: 0, z: 0 })).toBe('side:90'); // lying: top to bottom
    expect(sideKind({ x: 1, y: -1, z: 0 })).toBe('side:45');
    // In steps of 15 degrees; straight toward the upper right and straight
    // toward the lower left are the same line, and get one name.
    expect(sideKind({ x: 1, y: -0.3, z: 0 })).toBe('side:75');
    expect(sideKind({ x: 1, y: 1, z: 0 })).toBe('side:135');
    expect(sideKind({ x: -1, y: -1, z: 0 })).toBe('side:135');
    expect(sideKind({ x: 0, y: 0, z: 1 })).toBe('side:0'); // seen end-on
  });

  it('leaves flat shapes and colors it cannot read as they are', () => {
    const children = [
      ellipse({ diameter: 40, fill: true, color: '#c33' }),
      dot({ translate: { y: 50 }, stroke: 20, color: 'currentColor' }),
      path({ path: [{ x: -30 }, { x: 30 }], stroke: 12, color: 'currentColor' }),
    ];
    expect(renderSvg(scene(children, { shading: 'soft' }))).toBe(renderSvg(scene(children)));
  });

  it('shades a thick line as a tube: the same line stroked from dark and wide to light and narrow', () => {
    const line = path({ path: [{ x: -30 }, { x: 30 }], stroke: 20, color: '#3366cc' });
    const flat = renderSvg(scene([line]));
    const soft = renderSvg(scene([line], { shading: 'soft' }));
    const d = flat.match(/ d="([^"]+)"/)?.[1];
    const strokes = [
      ...soft.matchAll(/<path d="([^"]+)" stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/g),
    ];
    expect(strokes.length).toBeGreaterThanOrEqual(5);
    expect(strokes.every((m) => m[1] === d)).toBe(true);
    const widths = strokes.map((m) => Number(m[3]));
    expect(widths[0]).toBe(20);
    expect(widths).toEqual([...widths].sort((x, y) => y - x));
    const blue = strokes.map((m) => Number.parseInt((m[2] as string).slice(5), 16));
    expect(blue).toEqual([...blue].sort((x, y) => x - y));
    // The full width is not moved; the rest move up and to the left, toward the light.
    expect(soft.match(/transform="translate\(-[\d.]+ -[\d.]+\)"/g)).toHaveLength(
      strokes.length - 1,
    );
    expect(soft).not.toContain('Gradient');
  });

  it('rejects other values with a hint', () => {
    const [issue] = checkScene({ ...scene([ball]), shading: 'smooth' });
    expect(issue?.message).toBe(
      'scene.shading: expected "flat", "soft" or "cel", received "smooth". Use "soft" to shade round things with a gradient, "cel" for two tones with a hard edge, or leave the option out.',
    );
  });

  it('shades a turning picture, stepping the gradient of a round side as its direction changes', () => {
    const upright = cylinder({ diameter: 40, length: 60, rotate: { x: 90 }, color: '#4a7bd0' });
    const lying = cylinder({ translate: { y: -60 }, diameter: 20, length: 60, color: '#2a9d8f' });
    const flat = renderSpinSvg(scene([ball, upright]));
    const soft = renderSpinSvg(scene([ball, upright], { shading: 'soft' }));
    expect(flat).not.toContain('Gradient');
    expect(soft).toContain('<radialGradient id="zs-b-e8a865"');
    // The upright cylinder's side runs the same way all the way round: one
    // gradient, and the same animation as the flat picture.
    expect(soft.match(/<linearGradient /g)).toHaveLength(1);
    expect(soft.match(/<animate /g)?.length).toBe(flat.match(/<animate /g)?.length);

    // A cylinder lying down points every way on screen as it turns. Its side
    // steps through the gradients, fill and rounded edge alike.
    const turning = renderSpinSvg(scene([lying], { shading: 'soft' }));
    const plain = renderSpinSvg(scene([lying]));
    const gradients = turning.match(/<linearGradient /g)?.length ?? 0;
    expect(gradients).toBeGreaterThan(2);
    // A paint that points to a gradient cannot be animated (browsers paint it
    // black), so the side is drawn once per gradient and shown one at a time.
    expect(turning).not.toMatch(/attributeName="(fill|stroke)"/);
    const shows = turning.match(
      /<path d="[^"]+" fill="url\(#zs-lm?\d+-[0-9a-f]+\)" stroke="url\(#zs-lm?\d+-[0-9a-f]+\)" visibility="(visible|hidden)"><animate attributeName="d"[^>]*\/><animate attributeName="visibility"[^>]*calcMode="discrete"/g,
    );
    expect(shows).toHaveLength(gradients);
    expect(shows?.filter((x) => x.includes('visibility="visible"'))).toHaveLength(1);
    // Each copy moves by itself: WebKit does not redraw a moving shape that
    // is reached through two levels of <use>.
    expect(turning).not.toMatch(/<g id="[^"]+"[^>]*>(<[^g][^>]*>)*<use /);
    const switches = (svg: string) => svg.match(/attributeName="visibility"/g)?.length ?? 0;
    expect(switches(turning) - switches(plain)).toBe(gradients);
  });

  it('paints a tube in a turning picture as layered strokes that each move', () => {
    const line = path({ path: [{ x: -30, z: 10 }, { x: 30 }], stroke: 20, color: '#3366cc' });
    const flat = renderSpinSvg(scene([line]));
    const soft = renderSpinSvg(scene([line], { shading: 'soft' }));
    const layers = soft.match(
      /<path d="[^"]+" stroke="#[0-9a-f]{6}" stroke-width=[^>]*><animate /g,
    );
    expect(layers?.length).toBeGreaterThanOrEqual(5);
    expect(soft.match(/<animate /g)?.length).toBe(
      (flat.match(/<animate /g)?.length ?? 0) * (layers?.length ?? 0),
    );
    // Not shared through a second level of <use>: WebKit would not redraw it.
    expect(soft.match(/<use /g)).toHaveLength(1);
  });
});

describe('shade: false on a dot or a line', () => {
  const line = { path: [{ x: -30 }, { x: 30 }], stroke: 1, color: '#ffffff' };
  const ball = { stroke: 20, color: '#e8a865', translate: { y: 40 } };
  const strokes = (svg: string) => svg.match(/<path /g)?.length;

  it('is needed for one stroke: a line is a tube however thin it is', () => {
    expect(strokes(renderSvg(scene([path(line)], { shading: 'soft' })))).toBe(7);
    expect(strokes(renderSvg(scene([path(line)], { shading: 'cel' })))).toBe(2);
    expect(strokes(renderSvg(scene([path({ ...line, shade: false })], { shading: 'soft' })))).toBe(
      1,
    );
    expect(strokes(renderSvg(scene([path({ ...line, shade: false })], { shading: 'cel' })))).toBe(
      1,
    );
  });

  it('draws what a scene with flat shading draws, to the byte', () => {
    const flat = renderSvg(scene([path(line), dot(ball)]));
    const plain = [path({ ...line, shade: false }), dot({ ...ball, shade: false })];
    expect(renderSvg(scene(plain, { shading: 'soft' }))).toBe(flat);
    expect(renderSvg(scene(plain, { shading: 'cel' }))).toBe(flat);
    // With flat shading there is nothing to leave out.
    expect(renderSvg(scene(plain))).toBe(flat);
  });

  it('leaves the others shaded, and true is the same as leaving it out', () => {
    const svg = renderSvg(scene([path({ ...line, shade: false }), dot(ball)], { shading: 'soft' }));
    expect(svg).toContain('fill="url(#zs-b-e8a865)"');
    expect(strokes(svg)).toBe(1);
    expect(
      renderSvg(
        scene([path({ ...line, shade: true }), dot({ ...ball, shade: true })], { shading: 'soft' }),
      ),
    ).toBe(renderSvg(scene([path(line), dot(ball)], { shading: 'soft' })));
  });

  it('works on the outline of a flat shape, and a filled one has nothing to leave out', () => {
    const frame = { width: 40, height: 30, stroke: 2, color: '#ffffff' };
    // The outline is drawn in as many pieces as depth sorting left it in.
    const pieces = strokes(renderSvg(scene([rect(frame)]))) ?? 0;
    expect(strokes(renderSvg(scene([rect(frame)], { shading: 'soft' })))).toBe(7 * pieces);
    expect(renderSvg(scene([rect({ ...frame, shade: false })], { shading: 'soft' }))).toBe(
      renderSvg(scene([rect(frame)])),
    );
    const filled = { ...frame, fill: true };
    expect(renderSvg(scene([rect({ ...filled, shade: false })], { shading: 'soft' }))).toBe(
      renderSvg(scene([rect(filled)], { shading: 'soft' })),
    );
  });

  it('keeps them plain in a turning picture', () => {
    const plain = [path({ ...line, shade: false }), dot({ ...ball, shade: false })];
    const flat = renderSpinSvg(scene([path(line), dot(ball)]));
    expect(renderSpinSvg(scene(plain, { shading: 'soft' }))).toBe(flat);
    expect(renderSpinSvg(scene(plain, { shading: 'cel' }))).toBe(flat);
  });

  it('says so on the items of a frame', () => {
    const soft = (node: Scene['children'][number]) =>
      compileScene(scene([node], { shading: 'soft' })).items.map((item) => item.soft);
    expect(soft(path(line))).toEqual([undefined]);
    expect(soft(path({ ...line, shade: false }))).toEqual(['none']);
    expect(soft(dot(ball))).toEqual(['ball']);
    expect(soft(dot({ ...ball, shade: false }))).toEqual(['none']);
  });

  it('is true or false, and no option of a group', () => {
    const messages = (node: unknown) =>
      checkScene(scene([node as Scene['children'][number]])).map((issue) => issue.message);
    expect(messages({ type: 'dot', shade: 'no' })).toEqual([
      'scene.children[0].shade: expected true or false, received "no".',
    ]);
    expect(messages({ type: 'group', shade: false })[0]).toContain(
      '"shade" is an option of "dot", "path", "ellipse", "rect", "polygon", "box", "pyramid", "cylinder", "cone", "hemisphere" nodes.',
    );
  });
});

describe('cel shading', () => {
  const ball = dot({ stroke: 60, color: '#e8a865' });
  const tones = (svg: string) => [...svg.matchAll(/stop-color="(#[0-9a-f]{6})"/g)].map((m) => m[1]);

  it('paints a ball in two tones that meet at one offset', () => {
    const svg = renderSvg(scene([ball], { shading: 'cel' }));
    expect(svg).toContain('fill="url(#zc-b-e8a865)"');
    const stops = [...svg.matchAll(/<stop offset="([\d.]+)" stop-color="(#[0-9a-f]{6})"/g)];
    expect(stops).toHaveLength(4);
    // Light up to the edge, dark from it on: no blend in between.
    expect(stops[1]?.[1]).toBe(stops[2]?.[1]);
    expect(stops[0]?.[2]).toBe(stops[1]?.[2]);
    expect(stops[2]?.[2]).toBe(stops[3]?.[2]);
    expect(new Set(tones(svg)).size).toBe(2);
  });

  it('keeps its gradients apart from the soft ones of the same color', () => {
    const soft = renderSvg(scene([ball], { shading: 'soft' }));
    const cel = renderSvg(scene([ball], { shading: 'cel' }));
    expect(soft).toContain('id="zs-b-e8a865"');
    expect(cel).toContain('id="zc-b-e8a865"');
    expect(cel).not.toContain('zs-');
  });

  it('paints the side of a cylinder in two tones', () => {
    const svg = renderSvg(
      scene([cylinder({ diameter: 40, length: 60, rotate: { x: 90 }, color: '#4a7bd0' })], {
        shading: 'cel',
      }),
    );
    expect(svg).toMatch(/<linearGradient id="zc-l/);
    expect(new Set(tones(svg)).size).toBe(2);
  });

  it('paints a thick line as two strokes: dark and full, then light and narrower', () => {
    const line = path({ path: [{ x: -30 }, { x: 30 }], stroke: 20, color: '#3366cc' });
    const svg = renderSvg(scene([line], { shading: 'cel' }));
    const strokes = [...svg.matchAll(/stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)"/g)];
    expect(strokes).toHaveLength(2);
    expect(Number(strokes[0]?.[2])).toBe(20);
    expect(Number(strokes[1]?.[2])).toBeLessThan(20);
  });

  it('works in a turning picture', () => {
    const svg = renderSpinSvg(scene([ball], { shading: 'cel' }));
    expect(svg).toContain('<radialGradient id="zc-b-e8a865"');
  });
});

describe('a solid with shade: false sunk into a dot of its color', () => {
  const color = '#e0a458';
  // A cat's ear as llms.txt places it, and a head off the middle of the picture.
  const ear = (z: number, more: Partial<PyramidNode> = {}) =>
    group({
      rotate: { z },
      children: [
        pyramid({
          width: 22,
          depth: 14,
          height: 24,
          translate: { y: -29 },
          color,
          shade: false,
          ...more,
        }),
      ],
    });
  const head = (ears = [ear(-30), ear(30)], skull: Partial<DotNode> = {}): GroupNode =>
    group({
      translate: { x: 12, y: 6 },
      children: [dot({ stroke: 64, color, ...skull }), ...ears],
    });
  const cat = (more: Partial<Scene> = {}, children = [head()]) =>
    scene(children, { shading: 'soft', ...more });
  const numbers = (d: string) => (d.match(/-?[\d.]+/g) ?? []).map(Number);
  const stopsOf = (svg: string, id: string) =>
    new RegExp(`<radialGradient id="${id}"[^>]*>(.*?)</radialGradient>`).exec(svg)?.[1];
  const circleOf = (svg: string, r: number) => {
    const m = new RegExp(`<circle cx="([-\\d.]+)" cy="([-\\d.]+)" r="${r}"`).exec(svg);
    return [m?.[1], m?.[2]];
  };
  const onBall =
    /<path d="([^"]+)" fill="url\(#zs-r32-e0a458\)" stroke="url\(#zs-r32-e0a458\)"[^>]* transform="translate\(([-\d.]+) ([-\d.]+)\)"\/>/g;

  it("paints it with the dot's gradient, laid where the dot's is", () => {
    const svg = renderSvg(cat());
    expect(svg).toContain(
      '<radialGradient id="zs-r32-e0a458" gradientUnits="userSpaceOnUse" cx="-6.4" cy="-8.96" r="44.8" fx="-10.24" fy="-12.8">',
    );
    // The dot's own gradient, with its box from -32 to 32 around the origin.
    expect(svg).toContain(
      '<radialGradient id="zs-b-e0a458" cx="0.4" cy="0.36" r="0.7" fx="0.34" fy="0.3">',
    );
    expect(stopsOf(svg, 'zs-r32-e0a458')).toBe(stopsOf(svg, 'zs-b-e0a458'));
    const faces = [...svg.matchAll(onBall)];
    expect(faces.length).toBeGreaterThanOrEqual(4);
    // Each face is drawn from the dot's middle and moved there.
    for (const face of faces) expect([face[2], face[3]]).toEqual(circleOf(svg, 32));
  });

  it('draws it where a flat picture draws it', () => {
    const soft = [...renderSvg(cat()).matchAll(onBall)];
    const flat = [
      ...renderSvg(cat({ shading: 'flat' })).matchAll(/<path d="([^"]+)" fill="#e0a458"/g),
    ];
    expect(soft).toHaveLength(flat.length);
    soft.forEach((face, i) => {
      const at = [Number(face[2]), Number(face[3])];
      const moved = numbers(face[1] as string).map((v, k) => v + (at[k % 2] as number));
      numbers(flat[i]?.[1] as string).forEach((v, k) => {
        expect(moved[k]).toBeCloseTo(v, 1);
      });
    });
  });

  it('says so on the items of a frame, and only with soft and cel shading', () => {
    const items = compileScene(cat()).items;
    const [x, y] = circleOf(renderSvg(cat()), 32).map(Number);
    const faces = items.filter((item) => item.kind === 'path');
    expect(faces.length).toBeGreaterThan(0);
    for (const face of faces) {
      expect(face.ball?.radius).toBe(32);
      expect(face.ball?.x).toBeCloseTo(x as number, 2);
      expect(face.ball?.y).toBeCloseTo(y as number, 2);
    }
    for (const item of compileScene(cat({ shading: 'flat' })).items)
      expect('ball' in item).toBe(false);
    expect(renderSvg(cat({ shading: 'flat' }))).not.toContain('transform');
  });

  it('leaves alone what is not such a solid or such a dot', () => {
    const none = (svg: string) => {
      expect(svg).not.toContain('gradientUnits');
      expect(svg).not.toContain('transform');
    };
    // Shaded faces are lighter and darker than the ball: they show anyway.
    none(renderSvg(cat({}, [head([ear(-30, { shade: true })])])));
    none(renderSvg(cat({}, [head([ear(-30, { color: '#d0402b' })])])));
    // Lifted off the ball, no corner of it is inside.
    none(renderSvg(cat({}, [head([ear(-30, { translate: { y: -40 } })])])));
    // An open solid shows its inside.
    none(renderSvg(cat({}, [head([ear(-30, { bottomFace: false })])])));
    // A dot that is not shaded has no gradient to give.
    none(renderSvg(cat({}, [head([ear(-30)], { shade: false })])));
    // An ellipsoid is a ball itself, shaded as one.
    const egg = ellipsoid({ width: 20, height: 30, depth: 20, translate: { y: -30 }, color });
    none(renderSvg(cat({}, [group({ children: [dot({ stroke: 64, color }), egg] })])));
  });

  it('keeps a face that has a color of its own in that color', () => {
    const svg = renderSvg(cat({}, [head([ear(-30, { frontFace: '#ffffff' })])]));
    expect(svg).toMatch(/<path d="[^"]+" fill="#ffffff"/);
    expect([...svg.matchAll(onBall)].length).toBeGreaterThan(0);
  });

  it('takes the shading of the dot most of its corners are in', () => {
    // A box from x -5 to 20: four corners in the first dot, all eight in the second.
    const block = box({
      width: 25,
      height: 10,
      depth: 10,
      translate: { x: 7.5 },
      color,
      shade: false,
    });
    const svg = renderSvg(
      scene(
        [
          dot({ translate: { x: -20 }, stroke: 44, color }),
          dot({ translate: { x: 8 }, stroke: 40, color }),
          block,
        ],
        { shading: 'soft', rotate: {} },
      ),
    );
    const [x, y] = circleOf(svg, 20);
    expect(svg).toContain('id="zs-r20-e0a458"');
    expect(svg).not.toContain('zs-r22-');
    expect(svg).toContain(`transform="translate(${x} ${y})"`);
  });

  it('pairs the same faces with the same dot at every angle', () => {
    const s = normalizeScene(cat());
    const first = [...ballPaints(compilePieces(s))];
    expect(first.length).toBeGreaterThan(0);
    for (let y = 0; y < 360; y += 15) {
      for (const x of [-60, 0, 45]) {
        expect([...ballPaints(compilePieces(s, { x, y, z: 0 }))]).toEqual(first);
      }
    }
  });

  it('works with cel shading', () => {
    const svg = renderSvg(cat({ shading: 'cel' }));
    expect(svg).toContain('<radialGradient id="zc-r32-e0a458" gradientUnits="userSpaceOnUse"');
    expect(stopsOf(svg, 'zc-r32-e0a458')).toBe(stopsOf(svg, 'zc-b-e0a458'));
    expect(svg).not.toContain('zs-');
  });

  it('moves the faces with the dot in a turning picture, from the still picture on', () => {
    const svg = renderSpinSvg(cat());
    const still = renderSvg(cat(), { precision: 1 });
    const faces = [
      ...svg.matchAll(
        /<path id="[^"]+" d="([^"]+)" fill="url\(#zs-r32-e0a458\)"[^>]* transform="translate\(([-\d.]+ [-\d.]+)\)">(.*?)<\/path>/g,
      ),
    ];
    // Every face of both ears, those turned away included.
    expect(faces).toHaveLength(10);
    const head =
      /<circle id="[^"]+" cx="([-\d.]+)" cy="([-\d.]+)" r="32" fill="url\(#zs-b-e0a458\)">(.*?)<\/circle>/.exec(
        svg,
      );
    const valuesOf = (animations: string, name: string) =>
      [...animations.matchAll(/attributeName="(\w+)"[^>]*values="([^"]+)"/g)]
        .find((m) => m[1] === name)?.[2]
        ?.split(';');
    const cx = valuesOf(head?.[3] ?? '', 'cx') as string[];
    const cy = valuesOf(head?.[3] ?? '', 'cy') as string[];
    expect(cx.length).toBeGreaterThan(2);
    for (const face of faces) {
      const animations = face[3] as string;
      expect(animations).toContain('<animateTransform attributeName="transform" type="translate"');
      expect(valuesOf(animations, 'transform')).toEqual(cx.map((v, k) => `${v} ${cy[k]}`));
      expect(face[2]).toBe(`${head?.[1]} ${head?.[2]}`);
    }
    // The faces the still picture shows start where it draws them.
    const starts = new Set(faces.map((face) => `${face[1]}|${face[2]}`));
    for (const face of still.matchAll(onBall)) {
      expect(starts.has(`${face[1]}|${face[2]} ${face[3]}`)).toBe(true);
    }
  });
});

describe('outline', () => {
  const ball = dot({ stroke: 60, color: '#e8a865' });
  const line = path({ path: [{ x: -30 }, { x: 30 }], stroke: 10, color: '#3366cc' });

  it('is off by default, and 0 is the same as leaving it out', () => {
    const plain = renderSvg(scene([ball, line]));
    expect(renderSvg(scene([ball, line], { outline: 0 }))).toBe(plain);
    expect(renderSvg(scene([ball, line], { outline: 0, outlineColor: 'red' }))).toBe(plain);
  });

  it('draws every shape once more, wider by the line on each side, under all of them', () => {
    const plain = renderSvg(scene([ball, line]));
    const svg = renderSvg(scene([ball, line], { outline: 2, outlineColor: '#201a30' }));
    const group = /<g fill="#201a30" stroke="#201a30"[^>]*>(.*)<\/g>/.exec(svg);
    expect(group?.[1]).toContain('r="32"');
    expect(group?.[1]).toContain('stroke-width="14"');
    // The picture itself is unchanged and comes after the line.
    const rest = svg.replace(`${group?.[0]}\n`, '');
    expect(rest).toBe(plain);
    expect(svg.indexOf('#201a30')).toBeLessThan(svg.indexOf('#e8a865'));
  });

  it('grows with zoom, like every other width', () => {
    const svg = renderSvg(scene([ball], { outline: 2, zoom: 2 }));
    expect(svg).toContain('r="64"');
    expect(svg).toContain('fill="#333"');
  });

  it('rejects a negative width and a color that is not one', () => {
    const issues = checkScene({ ...scene([ball]), outline: -1, outlineColor: 'inky' });
    expect(issues.map((i) => i.path)).toEqual(['scene.outline', 'scene.outlineColor']);
  });

  it('follows the shapes in a turning picture', () => {
    const plain = renderSpinSvg(scene([ball, line]));
    const svg = renderSpinSvg(scene([ball, line], { outline: 2, outlineColor: '#201a30' }));
    const uses = (s: string) => s.match(/<use /g)?.length ?? 0;
    expect(uses(svg)).toBe(uses(plain) * 2);
    expect(svg).toMatch(/<g fill="#201a30" stroke="#201a30"[^>]*><use /);
  });
});
