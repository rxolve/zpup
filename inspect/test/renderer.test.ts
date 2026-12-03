import { Resvg } from '@resvg/resvg-js';
import { compileScene, type Frame, frameToSvg, type Scene } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { lighthouse } from '../../examples/lighthouse.ts';
import { pup } from '../../examples/pup.ts';
import { robot } from '../../examples/robot.ts';
import { paint } from '../src/paint.ts';

/** A color that stands for one item. */
const code = (i: number) => ((i + 1) * 0x010305) & 0xffffff;

/**
 * How many pixels show another item, or nothing, than the grid has on top
 * at their middle. Each item is drawn in a color of its own by an SVG
 * renderer with anti-aliasing off, so every pixel is one item or none.
 */
function disagreement(frame: Frame): { wrong: number; pixels: number } {
  const flat: Frame = {
    ...frame,
    background: undefined,
    shading: 'flat',
    outline: undefined,
    items: frame.items.map((item, i) => ({
      ...item,
      color: `#${code(i).toString(16).padStart(6, '0')}`,
    })),
  };
  const svg = frameToSvg(flat).replace('<svg ', '<svg shape-rendering="crispEdges" ');
  const { pixels, width, height } = new Resvg(svg).render();
  const { top } = paint(flat, 1);
  const byCode = new Map(flat.items.map((_, i) => [code(i), i]));
  let wrong = 0;
  for (let k = 0; k < width * height; k++) {
    const rgb =
      ((pixels[k * 4] as number) << 16) |
      ((pixels[k * 4 + 1] as number) << 8) |
      (pixels[k * 4 + 2] as number);
    const seen = pixels[k * 4 + 3] === 0 ? -1 : byCode.get(rgb);
    if (top[k] !== seen) wrong++;
  }
  return { wrong, pixels: width * height };
}

describe('the grid against an SVG renderer', () => {
  const scenes: Record<string, Scene> = { pup, lighthouse, robot };
  const views = [undefined, { x: -30, y: 60 }, { x: 20, y: 200, z: 10 }];

  for (const [name, scene] of Object.entries(scenes)) {
    it(`has on top in each cell what the renderer paints there: ${name}`, () => {
      for (const rotate of views) {
        const { wrong, pixels } = disagreement(compileScene(rotate ? { ...scene, rotate } : scene));
        // The two differ only in pixels an edge passes through, where they
        // round differently. Measured: 0.04% to 0.26% of a picture.
        expect(wrong / pixels).toBeLessThan(0.005);
      }
    });
  }
});
