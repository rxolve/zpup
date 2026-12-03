import type { Scene, SvgOptions } from '@zpup/core';
import { draw } from './draw.ts';
import { Defs, named, number, writeSvg } from './svg.ts';

/** Options for {@link renderSpritesSvg}. The options of `renderSvg` are passed on to it. */
export interface SpritesOptions extends SvgOptions {
  /** How many pictures in a row. Default the square root of their number, rounded up. */
  columns?: number;
}

/**
 * Renders several scenes onto one SVG sheet: a pose and a direction each, or
 * the frames of a walk. Every scene is a `<symbol>` with its name as id, drawn
 * once in a grid, so the sheet is sharp at any size.
 *
 * A page shows one with `<use href="#name">` when the sheet is in the page,
 * and with `<img src="sheet.svg#name-view">` when it is a file.
 *
 * The cells have the size of the largest scene and go from left to right,
 * then down. A scene's background and title are left out.
 *
 * @param sprites the scenes by name, in the order they are laid out.
 * @throws {ZpupValidationError} when a scene or the SVG options are invalid.
 * @throws {RangeError} when a name or an option cannot be used.
 */
export function renderSpritesSvg(
  sprites: Record<string, Scene>,
  options: SpritesOptions = {},
): string {
  const { columns: asked, ...svgOptions } = options;
  const entries = named(sprites, 'sprites');
  for (const [name] of entries) {
    if (name.endsWith('-view') && Object.hasOwn(sprites, name.slice(0, -5))) {
      throw new RangeError(
        `sprites: the name "${name}" is taken by the view of "${name.slice(0, -5)}". Use another name.`,
      );
    }
  }
  const columns = asked ?? Math.ceil(Math.sqrt(entries.length));
  if (!(Number.isInteger(columns) && columns >= 1)) {
    throw new RangeError(
      `options.columns: expected a whole number of 1 or more, received ${String(columns)}.`,
    );
  }
  const n = (value: number) => number(value, svgOptions.precision ?? 2);
  const pictures = entries.map(([name, scene]) => draw(scene, svgOptions, `scene "${name}"`));
  const sizes = pictures.map((p) => [Number(p.attributes.width), Number(p.attributes.height)]);
  const cellWidth = Math.max(...sizes.map((s) => s[0] as number));
  const cellHeight = Math.max(...sizes.map((s) => s[1] as number));
  const width = n(Math.min(columns, entries.length) * cellWidth);
  const height = n(Math.ceil(entries.length / columns) * cellHeight);

  const defs = new Defs();
  const symbols: string[] = [];
  const placed: string[] = [];
  pictures.forEach((picture, i) => {
    const name = (entries[i] as [string, Scene])[0];
    const [w, h] = sizes[i] as [number, number];
    // A smaller scene sits in the middle of its cell.
    const x = n((i % columns) * cellWidth + (cellWidth - w) / 2);
    const y = n(Math.floor(i / columns) * cellHeight + (cellHeight - h) / 2);
    defs.add(picture.defs);
    symbols.push(
      `<symbol id="${name}" viewBox="${picture.attributes.viewBox}">${picture.shapes.map(writeSvg).join('')}</symbol>`,
    );
    placed.push(
      `<view id="${name}-view" viewBox="${x} ${y} ${n(w)} ${n(h)}"/>`,
      `<use href="#${name}" x="${x}" y="${y}" width="${n(w)}" height="${n(h)}"/>`,
    );
  });
  return `${[
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    ...defs.lines(),
    ...symbols,
    ...placed,
    '</svg>',
  ].join('\n')}\n`;
}
