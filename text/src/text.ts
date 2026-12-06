import type { GroupNode, PathNode, PathPoint, RotationInput, VectorInput } from '@zpup/core';
import { BASELINE, CAPITAL, glyphOf, hasGlyph } from './font.ts';

/** Options for {@link text} and {@link measureText}. */
export interface TextOptions {
  /** The height of a capital letter, in scene units. Default 12. */
  size?: number;
  /**
   * The width of the line the letters are drawn with, in scene units.
   * Default: an eighth of `size`. A wider line is a bolder letter.
   */
  stroke?: number;
  /** The color of the letters. Default: the default color of a shape, `"#333"`. */
  color?: string;
  /**
   * Where the lines are next to the origin, and how they line up with each
   * other: `"center"` (default) puts the middle of every line at x = 0,
   * `"left"` starts every line there and `"right"` ends every line there.
   */
  align?: 'left' | 'center' | 'right';
  /**
   * Where the text is above or below the origin: `"middle"` (default) puts
   * y = 0 halfway between the top of the first line's capitals and the line
   * the last line stands on, `"top"` puts the top of the first line's
   * capitals there and `"bottom"` the line the last line stands on.
   */
  verticalAlign?: 'top' | 'middle' | 'bottom';
  /**
   * The most room a line takes, in scene units. A longer line is broken
   * between words. A single word that is longer stays whole. Default: no
   * limit, and only a line break in the text starts a new line.
   */
  width?: number;
  /** The distance from one line to the next, as a multiple of `size`. Default 1.6. */
  lineHeight?: number;
  /** Room added after every letter, in scene units. Default 0. A bold line wants some. */
  letterSpacing?: number;
  /**
   * `false` leaves the text out while it is seen from behind, where it
   * would read mirrored. Default true, as for any flat shape.
   */
  backface?: boolean;
  /**
   * `true` paints the letters as tubes under `shading: "soft"` and `"cel"`,
   * as the library paints any line there. Default false: the letters keep
   * their one color, and every stroke is one element of the picture where a
   * tube is seven.
   */
  shade?: boolean;
  /** An id for the group the letters are in. */
  id?: string;
  /** Where the text is. */
  translate?: VectorInput;
  /** How the text is turned. */
  rotate?: RotationInput;
  /** How large the text is next to its `size`. */
  scale?: number | VectorInput;
}

/** The room a text takes, from {@link measureText}. */
export interface TextSize {
  /** The length of the longest line, in scene units. */
  width: number;
  /**
   * From the top of the first line's capitals down to the line the last
   * line stands on. The tails of letters such as g and y hang a third of
   * `size` below that.
   */
  height: number;
  /** The lines the text is broken into. */
  lines: string[];
  /** The characters the font has no letter for, each once. They are drawn as boxes. */
  missing: string[];
}

/** Characters that are written as others the font has. */
const PLAIN: Readonly<Record<string, string>> = {
  '‘': "'",
  '’': "'",
  '‚': ',',
  '“': '"',
  '”': '"',
  '‐': '-',
  '‑': '-',
  '‒': '-',
  '–': '-',
  '—': '-',
  '−': '-',
  '…': '...',
  ' ': ' ',
  '\t': ' ',
};

interface Layout {
  size: number;
  stroke: number;
  unit: number;
  spacing: number;
  pitch: number;
  lines: { text: string; width: number }[];
  width: number;
  height: number;
  missing: string[];
}

function number(options: TextOptions, key: keyof TextOptions, fallback: number, above: boolean) {
  const value = options[key] ?? fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || (above && value <= 0)) {
    const received = typeof value === 'string' ? `"${value}"` : String(value);
    throw new RangeError(
      `options.${key}: expected a number${above ? ' above 0' : ''}, received ${received}.`,
    );
  }
  return value;
}

function choice<T extends string>(
  options: TextOptions,
  key: keyof TextOptions,
  known: readonly T[],
) {
  const value = options[key] ?? known[0];
  if (!known.includes(value as T)) {
    const received = typeof value === 'string' ? `"${value}"` : String(value);
    throw new RangeError(
      `options.${key}: expected ${known.map((k) => `"${k}"`).join(', ')}, received ${received}.`,
    );
  }
  return value as T;
}

function layout(value: string, options: TextOptions): Layout {
  if (typeof value !== 'string') {
    throw new TypeError(`text: expected a string, received ${String(value)}.`);
  }
  if (typeof options !== 'object' || options === null) {
    throw new TypeError('options: expected an object, such as { "size": 12 }.');
  }
  const size = number(options, 'size', 12, true);
  const stroke = number(options, 'stroke', size / 8, true);
  const pitch = number(options, 'lineHeight', 1.6, true) * size;
  const spacing = number(options, 'letterSpacing', 0, false);
  const limit = options.width === undefined ? undefined : number(options, 'width', 0, true);
  const unit = size / CAPITAL;

  const missing = new Set<string>();
  const plain = [...value.replace(/\r\n?/g, '\n')].map((c) => PLAIN[c] ?? c).join('');
  for (const c of plain) if (c !== '\n' && !hasGlyph(c)) missing.add(c);
  const widthOf = (line: string): number => {
    const letters = [...line];
    const advance = letters.reduce((sum, c) => sum + glyphOf(c).advance, 0);
    return advance * unit + spacing * Math.max(0, letters.length - 1);
  };

  const lines: string[] = [];
  for (const paragraph of plain.split('\n')) {
    if (limit === undefined) {
      lines.push(paragraph);
      continue;
    }
    let line = '';
    for (const word of paragraph.split(' ').filter((w) => w !== '')) {
      const longer = line === '' ? word : `${line} ${word}`;
      if (line !== '' && widthOf(longer) > limit) {
        lines.push(line);
        line = word;
      } else {
        line = longer;
      }
    }
    lines.push(line);
  }
  const measured = lines.map((line) => ({ text: line, width: widthOf(line) }));
  return {
    size,
    stroke,
    unit,
    spacing,
    pitch,
    lines: measured,
    width: Math.max(0, ...measured.map((line) => line.width)),
    height: size + (lines.length - 1) * pitch,
    missing: [...missing],
  };
}

/** Rounded to a thousandth of a unit, so that a scene written out stays short. */
const tidy = (value: number): number => Math.round(value * 1000) / 1000 + 0;

/**
 * The room a text takes with these options, and the lines it is broken
 * into: what to know before drawing the bubble or the sign it goes on.
 * @throws {TypeError} when the text is not a string.
 * @throws {RangeError} when an option is not what it takes.
 */
export function measureText(value: string, options: TextOptions = {}): TextSize {
  const { width, height, lines, missing } = layout(value, options);
  return { width: tidy(width), height: tidy(height), lines: lines.map((l) => l.text), missing };
}

/**
 * A text as a group of `path` nodes, one for every stroke of every letter:
 * the words in a speech bubble, the number on a shirt, the name on a sign.
 * It is drawn in one width of line, flat in the group's x/y plane, and it
 * moves, turns and scales like any other node.
 *
 * The font has the letters of English, the digits and the usual marks.
 * Curly quotes, long dashes and the ellipsis are written with the plain
 * ones, and any other character is drawn as a box, which
 * {@link measureText} lists as `missing`.
 * @throws {TypeError} when the text is not a string.
 * @throws {RangeError} when an option is not what it takes.
 */
export function text(value: string, options: TextOptions = {}): GroupNode {
  const { size, stroke, unit, spacing, pitch, lines, height } = layout(value, options);
  const align = choice(options, 'align', ['center', 'left', 'right'] as const);
  const vertical = choice(options, 'verticalAlign', ['middle', 'top', 'bottom'] as const);
  const top = vertical === 'top' ? 0 : vertical === 'middle' ? -height / 2 : -height;
  const look: Pick<PathNode, 'stroke' | 'color' | 'backface' | 'shade'> = { stroke: tidy(stroke) };
  if (options.color !== undefined) look.color = options.color;
  if (options.backface !== undefined) look.backface = options.backface;
  // Letters are thin lines, which soft shading would paint as tubes. Shaded is what a path is without the option.
  const shade = options.shade ?? false;
  if (shade !== true) look.shade = shade;

  const children: PathNode[] = [];
  lines.forEach((line, row) => {
    let pen = align === 'left' ? 0 : align === 'center' ? -line.width / 2 : -line.width;
    const base = top + size + row * pitch;
    const x = (gx: number) => tidy(pen + gx * unit);
    const y = (gy: number) => tidy(base - (gy - BASELINE) * unit);
    for (const character of line.text) {
      const glyph = glyphOf(character);
      for (const strokeSteps of glyph.strokes) {
        const path = strokeSteps.map((step): PathPoint => {
          if ('curve' in step) {
            const [x1, y1, x2, y2, x3, y3] = step.curve;
            return {
              bezier: [
                { x: x(x1), y: y(y1) },
                { x: x(x2), y: y(y2) },
                { x: x(x3), y: y(y3) },
              ],
            };
          }
          return { x: x(step.x), y: y(step.y) };
        });
        children.push({ type: 'path', path, ...look });
      }
      pen += glyph.advance * unit + spacing;
    }
  });

  const group: GroupNode = { type: 'group' };
  if (options.id !== undefined) group.id = options.id;
  if (options.translate !== undefined) group.translate = options.translate;
  if (options.rotate !== undefined) group.rotate = options.rotate;
  if (options.scale !== undefined) group.scale = options.scale;
  group.children = children;
  return group;
}
