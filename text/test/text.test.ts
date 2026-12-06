import { readFileSync } from 'node:fs';
import {
  checkScene,
  compileScene,
  type GroupNode,
  type PathNode,
  renderSpinSvg,
  renderSvg,
  type Scene,
  type VectorInput,
} from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { inspectFrame } from '../../inspect/src/index.ts';
import { bubbleScene, pictures, specimenScene } from '../specimen/scene.ts';
import { characters, glyphOf } from '../src/font.ts';
import { measureText, text } from '../src/index.ts';

const scene = (...children: GroupNode[]): Scene => ({ width: 400, height: 200, children });

/** The strokes of a text. */
const strokes = (group: GroupNode) => (group.children ?? []) as PathNode[];

/** Every point the strokes of a text pass through or steer by. */
const points = (group: GroupNode): VectorInput[] =>
  strokes(group).flatMap((stroke) => stroke.path.flatMap((p) => ('bezier' in p ? p.bezier : [p])));

/** The box around the points of a text. */
function box(group: GroupNode) {
  const xs = points(group).map((p) => p.x ?? 0);
  const ys = points(group).map((p) => p.y ?? 0);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));

describe('the font', () => {
  it('has a letter for every printable ASCII character', () => {
    expect(characters().sort()).toEqual([...ASCII].sort());
    expect(measureText(ASCII.join('')).missing).toEqual([]);
  });

  it('keeps every letter inside the room it takes', () => {
    for (const character of ASCII) {
      const glyph = glyphOf(character);
      expect(glyph.advance, character).toBeGreaterThan(0);
      expect(Number.isInteger(glyph.advance), character).toBe(true);
      if (character !== ' ') expect(glyph.strokes.length, character).toBeGreaterThan(0);
      for (const stroke of glyph.strokes) {
        // A stroke starts at a point, as a path does.
        expect('curve' in (stroke[0] as object), character).toBe(false);
        for (const step of stroke) {
          const [x, y] = 'curve' in step ? step.curve.slice(4) : [step.x, step.y];
          expect(x, character).toBeGreaterThanOrEqual(0);
          expect(x, character).toBeLessThanOrEqual(glyph.advance);
          expect(y, character).toBeGreaterThanOrEqual(0);
          expect(y, character).toBeLessThanOrEqual(35);
        }
      }
    }
  });

  it('stands letters on the line and gives capitals one height', () => {
    // At size 24 a unit of the font is a unit of the scene.
    const at = (value: string) => box(text(value, { size: 24, verticalAlign: 'bottom' }));
    for (const capital of 'BDEFHIKLMNPRTUVWXYZ') {
      expect(at(capital), capital).toMatchObject({ top: -24, bottom: 0 });
    }
    for (const small of 'acemnorsuvwxz')
      expect(at(small), small).toMatchObject({ top: -16, bottom: 0 });
    for (const tall of 'bdhkl') expect(at(tall), tall).toMatchObject({ top: -24, bottom: 0 });
    for (const tailed of 'gpqy') expect(at(tailed), tailed).toMatchObject({ top: -16, bottom: 8 });
    for (const digit of '0123456789')
      expect(at(digit), digit).toMatchObject({ top: -24, bottom: 0 });
  });

  it('draws the pictures that the README shows', () => {
    // Run `pnpm --dir text run specimen` when this fails.
    for (const [name, svg] of Object.entries(pictures())) {
      expect(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'), name).toBe(svg);
    }
    expect(checkScene(specimenScene())).toEqual([]);
    expect(checkScene(bubbleScene())).toEqual([]);
    // Every letter in the bubble shows whole.
    expect(inspectFrame(compileScene(bubbleScene())).get('words')?.fraction).toBe(1);
  });
});

describe('text', () => {
  it('writes a letter as paths, one for each stroke', () => {
    expect(text('I', { size: 24 })).toEqual({
      type: 'group',
      children: [
        {
          type: 'path',
          path: [
            { x: 0, y: -12 },
            { x: 0, y: 12 },
          ],
          stroke: 3,
          shade: false,
        },
      ],
    });
    // A stem and a dot, which is a path of one point.
    expect(strokes(text('i', { size: 24 })).map((stroke) => stroke.path)).toEqual([
      [
        { x: 0, y: -4 },
        { x: 0, y: 12 },
      ],
      [{ x: 0, y: -10 }],
    ]);
    expect(strokes(text('H'))).toHaveLength(3);
    expect(strokes(text('Hi!'))).toHaveLength(7);
    expect(strokes(text(' '))).toEqual([]);
    expect(text('')).toEqual({ type: 'group', children: [] });
  });

  it('writes a round letter as curves', () => {
    const [bowl] = strokes(text('o', { size: 24, align: 'left', verticalAlign: 'bottom' }));
    expect(bowl?.path).toEqual([
      { x: 10, y: 0 },
      {
        bezier: [
          { x: 6.134, y: 0 },
          { x: 3, y: -3.582 },
          { x: 3, y: -8 },
        ],
      },
      {
        bezier: [
          { x: 3, y: -12.418 },
          { x: 6.134, y: -16 },
          { x: 10, y: -16 },
        ],
      },
      {
        bezier: [
          { x: 13.866, y: -16 },
          { x: 17, y: -12.418 },
          { x: 17, y: -8 },
        ],
      },
      {
        bezier: [
          { x: 17, y: -3.582 },
          { x: 13.866, y: 0 },
          { x: 10, y: 0 },
        ],
      },
    ]);
  });

  it('is a valid scene for every character and every look', () => {
    const all = ASCII.join('');
    expect(checkScene(scene(text(all, { size: 8, width: 300 })))).toEqual([]);
    expect(
      checkScene(
        scene(
          text('Tom & Ann', {
            size: 10,
            stroke: 2,
            color: 'navy',
            backface: false,
            letterSpacing: 0.5,
            id: 'names',
            translate: { y: -20, z: 5 },
            rotate: { y: 30 },
            scale: { x: 0.9 },
          }),
        ),
      ),
    ).toEqual([]);
  });

  it('takes the size of a capital, and a line an eighth of it wide', () => {
    expect(box(text('H', { size: 30 }))).toMatchObject({ top: -15, bottom: 15 });
    expect(strokes(text('H', { size: 30 }))[0]?.stroke).toBe(3.75);
    expect(strokes(text('H'))[0]?.stroke).toBe(1.5);
    expect(strokes(text('H', { stroke: 4 }))[0]?.stroke).toBe(4);
  });

  it('puts color and backface on every stroke, and the rest on the group', () => {
    const plain = text('ok');
    expect(strokes(plain).every((s) => !('color' in s) && !('backface' in s))).toBe(true);
    const sign = text('ok', {
      color: '#fff',
      backface: false,
      id: 'sign',
      translate: { z: 6 },
      rotate: { y: 20 },
      scale: 2,
    });
    expect(strokes(sign).every((s) => s.color === '#fff' && s.backface === false)).toBe(true);
    expect({ ...sign, children: [] }).toEqual({
      type: 'group',
      id: 'sign',
      translate: { z: 6 },
      rotate: { y: 20 },
      scale: 2,
      children: [],
    });
  });

  it('keeps its one color under soft and cel shading, unless asked for tubes', () => {
    const words = text('Hi there', { size: 16, color: '#2b2f36' });
    expect(strokes(words).every((s) => s.shade === false)).toBe(true);
    const flat = renderSvg(scene(words));
    // What flat shading draws, to the byte, still and turning.
    expect(renderSvg({ ...scene(words), shading: 'soft' })).toBe(flat);
    expect(renderSvg({ ...scene(words), shading: 'cel' })).toBe(flat);
    expect(renderSpinSvg({ ...scene(words), shading: 'soft' }, { keyframes: 6 })).toBe(
      renderSpinSvg(scene(words), { keyframes: 6 }),
    );

    // With `shade: true` the strokes are paths as any other, and soft shading paints tubes.
    const tubes = text('Hi there', { size: 16, color: '#2b2f36', shade: true });
    expect(strokes(tubes).every((s) => !('shade' in s))).toBe(true);
    const soft = renderSvg({ ...scene(tubes), shading: 'soft' });
    const count = (svg: string) => svg.match(/<path /g)?.length ?? 0;
    expect(count(soft)).toBe(7 * count(flat));
    expect(soft.length).toBeGreaterThan(3 * flat.length);
    expect(checkScene({ ...scene(words, tubes), shading: 'soft' })).toEqual([]);
  });

  it('lines the text up with the origin', () => {
    const width = measureText('Hello', { size: 24 }).width;
    expect(width).toBe(24 + 18 + 10 + 10 + 20);
    // A letter starts and ends a little inside the room it takes.
    expect(box(text('Hello', { size: 24, align: 'left' }))).toMatchObject({
      left: 4,
      right: width - 3,
    });
    expect(box(text('Hello', { size: 24, align: 'right' }))).toMatchObject({
      left: 4 - width,
      right: -3,
    });
    expect(box(text('Hello', { size: 24 }))).toMatchObject({
      left: 4 - width / 2,
      right: width / 2 - 3,
    });
    expect(box(text('H', { size: 24, verticalAlign: 'top' }))).toMatchObject({
      top: 0,
      bottom: 24,
    });
    expect(box(text('H', { size: 24, verticalAlign: 'middle' }))).toMatchObject({
      top: -12,
      bottom: 12,
    });
    expect(box(text('H', { size: 24, verticalAlign: 'bottom' }))).toMatchObject({
      top: -24,
      bottom: 0,
    });
  });

  it('lines the lines up with each other', () => {
    const lines = 'HHHH\nH';
    const tops = (group: GroupNode) => strokes(group).map((s) => (s.path[0] as VectorInput).x);
    const left = tops(text(lines, { size: 24, align: 'left' }));
    expect(left[0]).toBe(left[left.length - 3]);
    const right = text(lines, { size: 24, align: 'right' });
    expect(Math.max(...points(right).map((p) => p.x ?? 0))).toBe(-4);
    // Lines are a multiple of the size apart, from top to top.
    const rows = strokes(text(lines, { size: 10, verticalAlign: 'top' })).map(
      (s) => (s.path[0] as VectorInput).y,
    );
    expect([rows[0], rows[rows.length - 3]]).toEqual([0, 16]);
    const loose = strokes(text(lines, { size: 10, verticalAlign: 'top', lineHeight: 2 }));
    expect((loose.at(-3) as PathNode).path[0]).toMatchObject({ y: 20 });
  });

  it('adds room after every letter', () => {
    const tight = measureText('HHH', { size: 24 }).width;
    expect(measureText('HHH', { size: 24, letterSpacing: 2 }).width).toBe(tight + 4);
    expect(measureText('H', { size: 24, letterSpacing: 2 }).width).toBe(24);
    const xs = strokes(text('II', { size: 24, align: 'left', letterSpacing: 5 })).map(
      (s) => (s.path[0] as VectorInput).x,
    );
    expect(xs).toEqual([4, 4 + 8 + 5]);
  });

  it('writes curly quotes, long dashes and the ellipsis with the plain marks', () => {
    expect(measureText('“It’s here” — wait…')).toMatchObject({
      lines: ['"It\'s here" - wait...'],
      missing: [],
    });
    expect(text('‘a’\t–')).toEqual(text("'a' -"));
  });

  it('draws a box for a character it has no letter for', () => {
    expect(measureText('café 한글 😀 é').missing).toEqual(['é', '한', '글', '😀']);
    const [missing] = strokes(text('😀', { size: 24, align: 'left', verticalAlign: 'bottom' }));
    expect(strokes(text('😀'))).toHaveLength(1);
    expect(missing?.path).toEqual([
      { x: 3, y: 0 },
      { x: 15, y: 0 },
      { x: 15, y: -24 },
      { x: 3, y: -24 },
      { x: 3, y: 0 },
    ]);
    expect(checkScene(scene(text('한글')))).toEqual([]);
  });

  it('refuses what it cannot write', () => {
    expect(() => text(5 as unknown as string)).toThrow('text: expected a string, received 5.');
    expect(() => text('a', null as unknown as object)).toThrow(TypeError);
    expect(() => text('a', { size: 0 })).toThrow(
      'options.size: expected a number above 0, received 0.',
    );
    expect(() => text('a', { size: '12' as unknown as number })).toThrow(
      'options.size: expected a number above 0, received "12".',
    );
    expect(() => text('a', { stroke: -1 })).toThrow(RangeError);
    expect(() => text('a', { lineHeight: 0 })).toThrow(RangeError);
    expect(() => text('a', { width: 0 })).toThrow(RangeError);
    expect(() => text('a', { letterSpacing: Number.NaN })).toThrow(
      'options.letterSpacing: expected a number, received NaN.',
    );
    expect(() => text('a', { align: 'middle' as 'center' })).toThrow(
      'options.align: expected "center", "left", "right", received "middle".',
    );
    expect(() => text('a', { verticalAlign: 'center' as 'middle' })).toThrow(
      'options.verticalAlign: expected "middle", "top", "bottom", received "center".',
    );
    expect(() => measureText('a', { size: -1 })).toThrow(RangeError);
  });
});

describe('measureText', () => {
  it('says how much room a text takes', () => {
    expect(measureText('Hi')).toEqual({ width: 16, height: 12, lines: ['Hi'], missing: [] });
    expect(measureText('Hi', { size: 24 })).toMatchObject({ width: 32, height: 24 });
    expect(measureText('Hi\nthere', { size: 10 })).toMatchObject({
      height: 26,
      lines: ['Hi', 'there'],
    });
    expect(measureText('Hi\nthere', { size: 10, lineHeight: 2 }).height).toBe(30);
    expect(measureText('')).toEqual({ width: 0, height: 12, lines: [''], missing: [] });
    expect(measureText('a\r\n\r\nb').lines).toEqual(['a', '', 'b']);
  });

  it('breaks a line that is too long between words', () => {
    const words = 'Where is my ball? I left it by the door.';
    const whole = measureText(words, { size: 9 });
    expect(whole.lines).toEqual([words]);
    const broken = measureText(words, { size: 9, width: 110 });
    expect(broken.lines).toEqual(['Where is my ball?', 'I left it by the', 'door.']);
    expect(broken.width).toBeLessThanOrEqual(110);
    expect(broken.width).toBe(measureText('Where is my ball?', { size: 9 }).width);
    expect(broken.height).toBe(9 + 2 * 1.6 * 9);
    // What it measures is what it draws.
    const drawn = box(text(words, { size: 9, width: 110, verticalAlign: 'top' }));
    expect(drawn.right - drawn.left).toBeLessThanOrEqual(broken.width);
    expect(drawn).toMatchObject({ top: 0, bottom: broken.height });
    // A tail hangs a third of the size below the height.
    expect(box(text('gap', { size: 24, verticalAlign: 'top' })).bottom).toBe(32);
  });

  it('keeps a word that is too long whole, and the breaks the text has', () => {
    expect(measureText('a supercalifragilistic b', { width: 40 }).lines).toEqual([
      'a',
      'supercalifragilistic',
      'b',
    ]);
    expect(measureText('one two\nthree', { width: 1000 }).lines).toEqual(['one two', 'three']);
    // Spaces are kept as written on a line that is not broken, and one is left between words on one that is.
    expect(measureText('a   b').lines).toEqual(['a   b']);
    expect(measureText('a   b', { width: 1000 }).lines).toEqual(['a b']);
    expect(measureText('  ', { width: 50 }).lines).toEqual(['']);
  });
});

describe('a text on a shape', () => {
  const words = 'Where is my ball? I left it by the door.';
  const room = measureText(words, { size: 9, width: 110 });

  /** A bubble with the words a distance in front of it, seen from a side. */
  const bubble = (lift: number, margin: number, stroke: number): Scene => ({
    width: 240,
    height: 140,
    rotate: { x: -15, y: -30 },
    children: [
      {
        type: 'rect',
        id: 'bubble',
        width: room.width + margin,
        height: room.height + margin,
        stroke,
        color: '#fff',
        fill: true,
      },
      text(words, { size: 9, width: 110, id: 'words', translate: { z: lift } }),
    ],
  });
  const shows = (lift: number, margin = 8, stroke = 12) =>
    inspectFrame(compileScene(bubble(lift, margin, stroke))).get('words')?.fraction as number;

  it('shows whole when it is in front by half of both strokes', () => {
    // The outline of the bubble is 12 wide and the letters 9 / 8: half of both is 6.5625.
    expect(shows(6.6)).toBe(1);
    expect(shows(10)).toBe(1);
  });

  it('is partly inside the outline of the shape when it is nearer and reaches over it', () => {
    expect(shows(1)).toBeLessThan(0.9);
    expect(shows(1)).toBeGreaterThan(0.7);
  });

  it('shows whole just in front of the shape where it stays clear of the outline', () => {
    // Away from the outline by more than half its width, or over a thin outline.
    expect(shows(1, 40)).toBe(1);
    expect(shows(1, 8, 1)).toBe(1);
  });
});
