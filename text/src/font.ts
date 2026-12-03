/**
 * The letters, each as the lines a pen draws: one width of line, no fills,
 * so that a letter is a few `path` nodes and turns in space like any shape.
 *
 * A letter is written `advance|stroke|stroke`. The advance is how far the
 * pen moves on to the next letter. A stroke is a run of points `x,y`, the
 * first where the pen goes down and the others joined to it by a straight
 * line, or by a curve when a letter comes before the point:
 *
 *   H  a quarter of an ellipse that leaves level and arrives upright
 *   V  a quarter of an ellipse that leaves upright and arrives level
 *   C  a curve by two control points, written `Cx1,y1,x2,y2,x,y`
 *
 * A stroke of one point is a dot. x runs right from where the letter starts
 * and y runs up from the lowest a letter reaches: the tails of g and y end
 * at 0, letters stand on 8, small letters are 24 high and capitals 32.
 */

/** The y the letters stand on. */
export const BASELINE = 8;
/** The height of a capital above the line it stands on. */
export const CAPITAL = 24;

const GLYPHS: Readonly<Record<string, string>> = {
  ' ': '10',
  '!': '10|5,32 5,15|5,8',
  '"': '13|4,32 4,26|9,32 9,26',
  '#': '21|8,30 6,10|16,30 14,10|3,24 19,24|2,16 18,16',
  $: '20|17,26 V10,30 H3,25 V10,20 H17,15 V10,10 H3,14|10,34 10,6',
  '%': '25|20,32 4,8|6,22 H2,27 V6,32 H10,27 V6,22|18,8 H14,13 V18,18 H22,13 V18,8',
  '&': '24|21,8 8,25 C5,29,8,32,11,32 C14,32,16,30,16,27 C16,23,4,20,4,14 C4,10,7,8,11,8 C16,8,20,13,21,18',
  "'": '8|4,32 4,26',
  '(': '11|9,34 C4,28,4,10,9,4',
  ')': '11|3,34 C8,28,8,10,3,4',
  '*': '16|8,31 8,21|4,29 12,23|12,29 4,23',
  '+': '20|3,18 17,18|10,25 10,11',
  ',': '9|5,9 3,3',
  '-': '16|3,17 13,17',
  '.': '8|4,8',
  '/': '14|2,6 12,34',
  '0': '20|10,8 H3,20 V10,32 H17,20 V10,8',
  '1': '20|5,27 10,32 10,8',
  '2': '20|3,26 V10,32 H17,26 C17,19,3,15,3,8 17,8',
  '3': '20|3,27 V10,32 H17,26 V10,20 H17,14 V10,8 H3,13',
  '4': '20|17,15 3,15 13,32 13,8',
  '5': '20|16,32 5,32 5,19 V10,23 H17,16 V10,8 H3,12',
  '6': '20|15,32 C8,32,3,26,3,15 V10,8 H17,15 V10,22 H3,15',
  '7': '20|3,32 17,32 8,8',
  '8': '20|10,20 H4,26 V10,32 H16,26 V10,20 H3,14 V10,8 H17,14 V10,20',
  '9': '20|5,8 C12,8,17,14,17,25 V10,32 H3,25 V10,18 H17,25',
  ':': '8|4,8|4,22',
  ';': '9|5,22|5,9 3,3',
  '<': '20|16,26 4,18 16,10',
  '=': '20|3,22 17,22|3,14 17,14',
  '>': '20|4,26 16,18 4,10',
  '?': '20|3,26 V10,32 H17,26 C17,20,10,20,10,14|10,8',
  '@': '28|14,13 H9,18 V14,23 H19,18 V14,13|19,23 19,16 C19,12,26,12,26,19 V14,31 H2,18 V14,5 H23,8',
  A: '22|2,8 11,32 20,8|5,16 17,16',
  B: '21|4,32 4,8|4,32 11,32 H16,26 V11,20 4,20|11,20 12,20 H18,14 V12,8 4,8',
  C: '23|21,26 V12,32 H3,20 V12,8 H21,14',
  D: '22|4,32 4,8|4,32 9,32 H19,20 V9,8 4,8',
  E: '20|17,32 4,32 4,8 17,8|4,20 15,20',
  F: '19|17,32 4,32 4,8|4,20 15,20',
  G: '24|21,26 V12,32 H3,20 V12,8 H21,14 21,19 13,19',
  H: '24|4,32 4,8|4,20 20,20|20,32 20,8',
  I: '8|4,32 4,8',
  J: '16|12,32 12,14 V7,8 H2,13',
  K: '22|4,32 4,8|19,32 4,17|9,22 20,8',
  L: '19|4,32 4,8 17,8',
  M: '28|4,8 4,32 14,10 24,32 24,8',
  N: '24|4,8 4,32 20,8 20,32',
  O: '26|13,8 H3,20 V13,32 H23,20 V13,8',
  P: '20|4,32 4,8|4,32 11,32 H18,25 V11,18 4,18',
  Q: '26|13,8 H3,20 V13,32 H23,20 V13,8|16,13 24,6',
  R: '22|4,32 4,8|4,32 11,32 H18,25 V11,18 4,18|11,18 19,8',
  S: '22|19,27 V11,32 H3,26 V11,20 H19,14 V11,8 H3,13',
  T: '22|2,32 20,32|11,32 11,8',
  U: '24|4,32 4,17 V12,8 H20,17 20,32',
  V: '24|2,32 12,8 22,32',
  W: '32|2,32 9,8 16,32 23,8 30,32',
  X: '22|3,32 19,8|19,32 3,8',
  Y: '22|2,32 11,19 20,32|11,19 11,8',
  Z: '22|3,32 19,32 3,8 19,8',
  '[': '11|9,34 4,34 4,4 9,4',
  '\\': '14|2,34 12,6',
  ']': '12|3,34 8,34 8,4 3,4',
  '^': '20|4,22 10,32 16,22',
  _: '20|2,4 18,4',
  '`': '12|4,33 8,28',
  a: '19|9,8 H3,16 V9,24 H15,16 V9,8|15,24 15,8',
  b: '19|4,32 4,8|10,8 H4,16 V10,24 H16,16 V10,8',
  c: '17|15,20 V9,24 H3,16 V9,8 H15,12',
  d: '19|9,8 H3,16 V9,24 H15,16 V9,8|15,32 15,8',
  e: '18|3,16 15,16 V9,24 H3,16 V9,8 H15,12',
  f: '13|6,8 6,27 V11,32|2,24 11,24',
  g: '19|9,8 H3,16 V9,24 H15,16 V9,8|15,24 15,6 V9,0 H3,4',
  h: '20|4,32 4,8|4,18 V10,24 H16,18 16,8',
  i: '8|4,24 4,8|4,30',
  j: '10|6,24 6,4 V2,0|6,30',
  k: '18|4,32 4,8|14,24 4,14|8,18 15,8',
  l: '10|4,32 4,11 V7,8',
  m: '28|4,24 4,8|4,18 V9,24 H14,18 14,8|14,18 V19,24 H24,18 24,8',
  n: '20|4,24 4,8|4,18 V10,24 H16,18 16,8',
  o: '20|10,8 H3,16 V10,24 H17,16 V10,8',
  p: '19|4,24 4,0|10,8 H4,16 V10,24 H16,16 V10,8',
  q: '19|9,8 H3,16 V9,24 H15,16 V9,8|15,24 15,0',
  r: '13|4,24 4,8|4,17 V11,24',
  s: '16|13,21 V8,24 H3,20 V8,16 H13,12 V8,8 H3,11',
  t: '13|6,30 6,12 V11,8|2,24 11,24',
  u: '20|4,24 4,14 V10,8 H16,14|16,24 16,8',
  v: '18|1,24 9,8 17,24',
  w: '24|2,24 7,8 12,24 17,8 22,24',
  x: '18|3,24 15,8|15,24 3,8',
  y: '18|1,24 9,8|17,24 5,0',
  z: '18|3,24 15,24 3,8 15,8',
  '{': '13|10,34 H7,31 7,22 V4,19 H7,16 7,7 V10,4',
  '|': '10|5,34 5,4',
  '}': '13|3,34 H6,31 6,22 V9,19 H6,16 6,7 V3,4',
  '~': '20|3,16 V7,20 H10,18 V13,16 H17,20',
};

/** A box, for a character the font has no letter for. */
const MISSING = '18|3,8 15,8 15,32 3,32 3,8';

/** A point of a stroke, or a curve to a point by two control points. */
export type Step =
  | { readonly x: number; readonly y: number }
  | { readonly curve: readonly [number, number, number, number, number, number] };

/** A letter as the pen draws it. */
export interface Glyph {
  /** How far the pen moves on to the next letter. */
  readonly advance: number;
  readonly strokes: readonly (readonly Step[])[];
}

/** How far along a quarter of a circle its control points are. */
const ROUND = 0.5523;

function read(text: string): Glyph {
  const [advance = '0', ...strokes] = text.split('|');
  return {
    advance: Number(advance),
    strokes: strokes.map((stroke) => {
      let at = { x: 0, y: 0 };
      return stroke.split(' ').map((token): Step => {
        const kind = /^[HVC]/.test(token) ? token[0] : undefined;
        const n = (kind ? token.slice(1) : token).split(',').map(Number);
        const end = { x: n[n.length - 2] as number, y: n[n.length - 1] as number };
        const from = at;
        at = end;
        if (kind === undefined) return end;
        if (kind === 'C') return { curve: n as [number, number, number, number, number, number] };
        const dx = (end.x - from.x) * ROUND;
        const dy = (end.y - from.y) * ROUND;
        return kind === 'H'
          ? { curve: [from.x + dx, from.y, end.x, end.y - dy, end.x, end.y] }
          : { curve: [from.x, from.y + dy, end.x - dx, end.y, end.x, end.y] };
      });
    }),
  };
}

const glyphs = new Map<string, Glyph>();

/** Whether the font has a letter for a character. */
export const hasGlyph = (character: string): boolean => Object.hasOwn(GLYPHS, character);

/** The letter for a character, or a box when the font has none for it. */
export function glyphOf(character: string): Glyph {
  let glyph = glyphs.get(character);
  if (!glyph) {
    glyph = read(hasGlyph(character) ? (GLYPHS[character] as string) : MISSING);
    glyphs.set(character, glyph);
  }
  return glyph;
}

/** Every character the font has a letter for. */
export const characters = (): string[] => Object.keys(GLYPHS);
