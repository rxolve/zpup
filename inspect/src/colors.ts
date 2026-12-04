import type { Frame } from '@zpup/core';
import { colorDifference, VISIONS, type Vision } from './color.ts';
import { cellOf, type InspectOptions, paint } from './paint.ts';

/** A color a node shows, from {@link shownColors}. */
export interface ShownColor {
  /** The color, as the frame has it. */
  color: string;
  /** The area that shows in it, in square pixels. */
  area: number;
}

/**
 * For every node of a frame that has an id and shows: the colors it shows,
 * the one with the most area first. A node counts everything drawn for it,
 * the nodes inside it included, and only what is not hidden.
 *
 * The colors are the flat ones of the frame's shapes: a face that a solid
 * shades is there in its shaded color, and the tones soft and cel shading
 * add inside a shape are not looked at. Two ways to write one color, such
 * as `#fff` and `white`, are listed apart.
 * @throws {RangeError} when `options.cell` is not a number above 0.
 */
export function shownColors(frame: Frame, options: InspectOptions = {}): Map<string, ShownColor[]> {
  const { cell, top } = paint(frame, cellOf(frame, options));
  const ids = frame.items.map((item) => [...new Set(item.nodePath)]);
  const cells = new Map<string, Map<string, number>>();
  for (let k = 0; k < top.length; k++) {
    const i = top[k] as number;
    if (i < 0) continue;
    const color = (frame.items[i] as Frame['items'][number]).color;
    for (const id of ids[i] as string[]) {
      let counts = cells.get(id);
      if (!counts) {
        counts = new Map();
        cells.set(id, counts);
      }
      counts.set(color, (counts.get(color) ?? 0) + 1);
    }
  }
  const shown = new Map<string, ShownColor[]>();
  for (const [id, counts] of cells) {
    shown.set(
      id,
      [...counts]
        .map(([color, n]) => ({ color, area: n * cell * cell }))
        .sort((p, q) => q.area - p.area || (p.color < q.color ? -1 : 1)),
    );
  }
  return shown;
}

/**
 * For each id that something is drawn for, the ids of the nodes it is
 * inside. An id that draws nothing is not in the map.
 */
export function outerIds(frame: Frame): Map<string, Set<string>> {
  const around = new Map<string, Set<string>>();
  for (const item of frame.items) {
    item.nodePath.forEach((id, depth) => {
      let outer = around.get(id);
      if (!outer) {
        outer = new Set();
        around.set(id, outer);
      }
      for (const other of item.nodePath.slice(0, depth)) outer.add(other);
    });
  }
  return around;
}

/** Two nodes and how far apart their colors look, from {@link colorPairs}. */
export interface ColorPair {
  /** The ids of the two nodes. */
  ids: [string, string];
  /** The color each of them shows the most of, as the frame has it. */
  colors: [string, string];
  /** How far apart the two colors look to each kind of color vision, as `colorDifference` measures it. */
  difference: Record<Vision, number>;
  /** The smallest of the four. */
  least: number;
  /** The kind of vision the smallest is for. */
  leastFor: Vision;
}

/** Options for {@link colorPairs}. */
export interface ColorPairsOptions extends InspectOptions {
  /** The nodes to compare with each other. Default: every node with an id. */
  ids?: readonly string[];
}

/**
 * For every two nodes of a frame, how far apart their colors look to each
 * kind of color vision, the pair that is hardest to tell apart first. It
 * answers whether "the red one" and "the green one" name two things for
 * every reader: a pair whose `least` is small is one that some eyes cannot
 * tell apart by color.
 *
 * A node's color is the one it shows the most of. Left out are a node
 * that does not show, a pair of which one is inside the other, and a node
 * whose color is none of hex, `rgb()`, `hsl()` and the CSS names, which
 * {@link shownColors} lists as it is.
 * @throws {RangeError} when `options.ids` names a node the frame has not got, or `options.cell` is not a number above 0.
 */
export function colorPairs(frame: Frame, options: ColorPairsOptions = {}): ColorPair[] {
  const around = outerIds(frame);
  if (options.ids !== undefined) {
    if (!Array.isArray(options.ids)) {
      throw new RangeError('options.ids: expected a list of ids, such as ["ball", "box"].');
    }
    for (const id of options.ids) {
      if (!around.has(id)) {
        const known = [...around.keys()].map((k) => `"${k}"`).join(', ');
        throw new RangeError(
          `options.ids: no node with the id "${String(id)}" is drawn. The ids are ${known || 'none'}.`,
        );
      }
    }
  }
  const shown = shownColors(frame, options);
  const ids = [...new Set(options.ids ?? shown.keys())].filter((id) => shown.has(id));
  const nested = (a: string, b: string) => around.get(a)?.has(b) || around.get(b)?.has(a);
  const pairs: ColorPair[] = [];
  for (const [i, a] of ids.entries()) {
    for (const b of ids.slice(i + 1)) {
      if (nested(a, b)) continue;
      const colors: [string, string] = [
        (shown.get(a) as ShownColor[])[0]?.color as string,
        (shown.get(b) as ShownColor[])[0]?.color as string,
      ];
      const difference = {} as Record<Vision, number>;
      let leastFor: Vision = 'normal';
      let readable = true;
      for (const vision of VISIONS) {
        const d = colorDifference(colors[0], colors[1], vision);
        if (d === undefined) {
          readable = false;
          break;
        }
        difference[vision] = d;
        if (d < difference[leastFor]) leastFor = vision;
      }
      if (readable)
        pairs.push({ ids: [a, b], colors, difference, least: difference[leastFor], leastFor });
    }
  }
  // Sorting keeps the order of pairs that are equally far apart.
  return pairs.sort((p, q) => p.least - q.least);
}
