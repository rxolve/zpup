import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Change } from '@zpup/motion';
import { describe, expect, it } from 'vitest';
import { lighthouse } from '../../examples/lighthouse.ts';
import { createServer, REFERENCE_URI } from '../src/create.ts';
import { changedNodes } from '../src/observe.ts';
import {
  type Content,
  checkSceneTool,
  getReference,
  getScene,
  INLINE_SVG_LIMIT,
  type Memory,
  renderScene,
  renderSpin,
  renderSprites,
} from '../src/tools.ts';

const planet = {
  width: 120,
  height: 120,
  rotate: { x: -20, y: 30 },
  children: [
    { type: 'dot', stroke: 40, color: '#e62' },
    { type: 'ellipse', diameter: 70, stroke: 5, color: '#636', rotate: { x: 90 } },
  ],
};

/** A box whose six faces differ, so every quarter turn looks different. */
const box = {
  type: 'box',
  width: 50,
  height: 30,
  depth: 20,
  color: '#e62',
  frontFace: '#36c',
  leftFace: '#3a3',
};

const texts = (content: readonly Content[]) =>
  content.flatMap((c) => (c.type === 'text' ? [c.text] : []));
const images = (content: readonly Content[]) =>
  content.flatMap((c) => (c.type === 'image' ? [Buffer.from(c.data, 'base64')] : []));

/** Width and height from a PNG's header. */
function pngSize(png: Buffer): { width: number; height: number } {
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** Whether a PNG has an alpha channel, from the color type in its header. */
const hasAlpha = (png: Buffer) => png[25] === 6;

describe('mcp: render_scene', () => {
  it('returns a summary, a PNG to look at and the SVG text', async () => {
    const result = await renderScene({ scene: planet });
    expect(result.isError).toBeUndefined();
    const [summary, svg] = texts(result.content);
    expect(summary).toMatch(/^Drew 1 view of a 120x120 scene\. SVG: /);
    expect(svg).toMatch(/^<svg /);
    const [png] = images(result.content);
    expect(pngSize(png as Buffer)).toEqual({ width: 512, height: 512 });
  });

  it('accepts the scene as JSON text', async () => {
    const result = await renderScene({ scene: JSON.stringify(planet) });
    expect(result.isError).toBeUndefined();
    expect(images(result.content)).toHaveLength(1);
  });

  it('says where text that is not JSON breaks', async () => {
    const result = await renderScene({ scene: '{ "width": 120, ' });
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toMatch(/^scene: the text is not valid JSON/);
  });

  it('draws nothing for an invalid scene and lists every problem with its fix', async () => {
    const result = await renderScene({
      scene: { width: 120, children: [{ type: 'dot', colour: 'red' }, { type: 'sphere' }] },
    });
    expect(result.isError).toBe(true);
    expect(images(result.content)).toHaveLength(0);
    const [message] = texts(result.content);
    expect(message).toMatch(/^The scene has 3 problems\. Nothing was drawn\./);
    expect(message).toContain('scene.height');
    expect(message).toContain('scene.children[0].colour');
    expect(message).toContain('scene.children[1].type');
  });

  it('draws each view in place of the scene rotation, labelled in order', async () => {
    const views = [{ x: 0 }, { x: -45 }, { x: -60, y: 30 }];
    const result = await renderScene({ scene: planet, views, preview_size: 128 });
    const all = texts(result.content);
    expect(all[0]).toMatch(/^Drew 3 views/);
    expect(all.filter((t) => t.startsWith('View ')).map((t) => t.split('. ')[0])).toEqual([
      'View 1: x 0, y 0, z 0',
      'View 2: x -45, y 0, z 0',
      'View 3: x -60, y 30, z 0',
    ]);
    expect(all.filter((t) => t.startsWith('View ')).every((t) => t.includes('Space around'))).toBe(
      true,
    );
    const pngs = images(result.content);
    expect(pngs).toHaveLength(3);
    expect(pngs[0]?.equals(pngs[1] as Buffer)).toBe(false);
    expect(pngSize(pngs[0] as Buffer)).toEqual({ width: 128, height: 128 });
  });

  it('fits the longer side of a tall scene to the preview size', async () => {
    const result = await renderScene({ scene: lighthouse, preview_size: 300, svg: false });
    expect(pngSize(images(result.content)[0] as Buffer)).toEqual({ width: 240, height: 300 });
    expect(texts(result.content)).toHaveLength(1);
  });

  it('paints white behind a transparent scene in the preview, and keeps a saved PNG transparent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const path = join(dir, 'planet.png');
    const result = await renderScene({ scene: planet, save_to: path, preview_size: 64 });
    expect(texts(result.content)[0]).toContain(`Saved: ${path}`);
    const preview = images(result.content)[0] as Buffer;
    const saved = readFileSync(path);
    expect(hasAlpha(saved)).toBe(true);
    expect(saved.equals(preview)).toBe(false);
  });

  it('saves one SVG per view with numbered names', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const result = await renderScene({
      scene: planet,
      views: [{ x: -10 }, { x: -60 }],
      save_to: join(dir, 'out', 'planet.svg'),
    });
    expect(result.isError).toBeUndefined();
    const first = readFileSync(join(dir, 'out', 'planet-1.svg'), 'utf8');
    const second = readFileSync(join(dir, 'out', 'planet-2.svg'), 'utf8');
    expect(first).toMatch(/^<svg /);
    expect(second).not.toBe(first);
  });

  it('refuses a path that is relative or has another extension', async () => {
    const relative = await renderScene({ scene: planet, save_to: 'planet.svg' });
    expect(relative.isError).toBe(true);
    expect(texts(relative.content)[0]).toMatch(/^save_to: expected an absolute path/);
    const gif = await renderScene({ scene: planet, save_to: '/tmp/planet.gif' });
    expect(gif.isError).toBe(true);
    expect(texts(gif.content)[0]).toMatch(/^save_to: expected a path ending in \.svg or \.png/);
  });

  it('reports warnings with the picture', async () => {
    const result = await renderScene({
      scene: { ...planet, children: [{ type: 'dot', stroke: 10, translate: { x: 500 } }] },
    });
    expect(result.isError).toBeUndefined();
    expect(texts(result.content)[0]).toMatch(/1 warning \(the scene is valid/);
  });
});

describe('mcp: framing', () => {
  const dotAt = (x: number, y: number) => ({
    width: 100,
    height: 80,
    children: [{ type: 'dot', stroke: 20, translate: { x, y } }],
  });

  it('gives the empty space on each side of the drawing', async () => {
    const result = await renderScene({ scene: dotAt(0, 0), svg: false });
    expect(texts(result.content)[0]).toContain(
      'Space around the drawing, in pixels: left 40, right 40, top 30, bottom 30.',
    );
  });

  it('says where the drawing is cut off and by how much', async () => {
    const result = await renderScene({ scene: dotAt(45, -40), svg: false });
    expect(texts(result.content)[0]).toContain(
      'left 85, right -5, top -10, bottom 70. It is cut off at the right by 5 and the top by 10.',
    );
  });

  it('counts the width of a stroke', async () => {
    const line = {
      width: 100,
      height: 80,
      children: [{ type: 'path', path: [{ x: -30 }, { x: 30 }], stroke: 10 }],
    };
    const result = await renderScene({ scene: line, svg: false });
    expect(texts(result.content)[0]).toContain('left 15, right 15, top 35, bottom 35.');
  });

  it('measures a curve where it runs, and counts the line of an outline', async () => {
    const arch = {
      width: 100,
      height: 80,
      children: [
        {
          type: 'path',
          path: [{ x: -20 }, { bezier: [{ x: -20, y: -40 }, { x: 20, y: -40 }, { x: 20 }] }],
          stroke: 2,
        },
      ],
    };
    // The curve tops out 30 above its ends. Its control points are 10 higher.
    const result = await renderScene({ scene: arch, svg: false });
    expect(texts(result.content)[0]).toContain('left 29, right 29, top 9, bottom 39.');
    const lined = await renderScene({ scene: { ...dotAt(0, 0), outline: 4 }, svg: false });
    expect(texts(lined.content)[0]).toContain('left 36, right 36, top 26, bottom 26.');
  });

  it('says so when nothing is drawn', async () => {
    const result = await renderScene({
      scene: { width: 100, height: 80, children: [] },
      svg: false,
    });
    expect(texts(result.content)[0]).toContain('Nothing is drawn.');
  });
});

describe('mcp: check_scene', () => {
  it('passes a clean scene', () => {
    const result = checkSceneTool({ scene: planet });
    expect(texts(result.content)).toEqual(['The scene is valid. No warnings.']);
  });

  it('returns errors as an error result', () => {
    const result = checkSceneTool({ scene: { ...planet, width: -1 } });
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toContain('scene.width');
  });
});

describe('mcp: render_spin', () => {
  it('sends a small turning SVG back with one picture when asked for one', async () => {
    const result = await renderSpin({ scene: planet, keyframes: 8, preview_frames: 1 });
    const [summary, svg] = texts(result.content);
    expect(summary).toMatch(/^Made a turning SVG of a 120x120 scene/);
    expect(summary).toContain('The picture below is its first frame.');
    expect(svg).toContain('<animate');
    expect((svg as string).length).toBeLessThanOrEqual(INLINE_SVG_LIMIT);
    const pngs = images(result.content);
    expect(pngs).toHaveLength(1);
    expect(pngSize(pngs[0] as Buffer)).toEqual({ width: 512, height: 512 });
  });

  it('shows four stills along the turn by default, each the scene at that angle', async () => {
    const tilted = { ...planet, rotate: { x: -20, y: 30 }, children: [box] };
    const result = await renderSpin({ scene: tilted, keyframes: 8 });
    const all = texts(result.content);
    expect(all[0]).toContain('The 4 pictures below are stills at even steps of the turn.');
    expect(all.filter((t) => t.endsWith('into the turn'))).toEqual([
      '0 degrees into the turn',
      '90 degrees into the turn',
      '180 degrees into the turn',
      '270 degrees into the turn',
    ]);
    const pngs = images(result.content);
    expect(pngs).toHaveLength(4);
    expect(pngSize(pngs[0] as Buffer)).toEqual({ width: 256, height: 256 });

    // The second still is the scene turned a quarter about y, as a plain render draws it.
    const quarter = await renderScene({
      scene: tilted,
      views: [{ x: -20, y: 120 }],
      preview_size: 256,
      svg: false,
    });
    expect(pngs[1]?.equals(images(quarter.content)[0] as Buffer)).toBe(true);
    expect(pngs[1]?.equals(pngs[0] as Buffer)).toBe(false);
  });

  it('steps the stills the other way for a negative turn, about the chosen axis', async () => {
    const tilted = { ...planet, rotate: { x: -20, y: 30 }, children: [box] };
    const result = await renderSpin({
      scene: tilted,
      keyframes: 8,
      axis: 'x',
      direction: 'negative',
      preview_frames: 2,
    });
    const pngs = images(result.content);
    expect(pngs).toHaveLength(2);
    const half = await renderScene({
      scene: tilted,
      views: [{ x: -200, y: 30 }],
      preview_size: 256,
      svg: false,
    });
    expect(pngs[1]?.equals(images(half.content)[0] as Buffer)).toBe(true);
  });

  it('keeps a large one out of the reply and says how to get it', async () => {
    const result = await renderSpin({ scene: lighthouse });
    expect(result.isError).toBeUndefined();
    const all = texts(result.content);
    expect(all.some((t) => t.startsWith('<svg'))).toBe(false);
    expect(all[0]).toContain('Call again with save_to');
    expect(images(result.content)).toHaveLength(4);
  });

  it('writes the file when given a path, and does not send the text', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const path = join(dir, 'planet-spin.svg');
    const result = await renderSpin({ scene: planet, keyframes: 8, save_to: path });
    expect(texts(result.content).some((t) => t.startsWith('<svg'))).toBe(false);
    expect(readFileSync(path, 'utf8')).toContain('<animate');
  });

  it('returns a bad option as an error the model can fix', async () => {
    const result = await renderSpin({ scene: planet, keyframes: 2 });
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toContain('keyframes');
  });

  it('refuses to save a turning picture as a PNG', async () => {
    const result = await renderSpin({ scene: planet, save_to: '/tmp/planet.png' });
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toMatch(/^save_to: expected a path ending in \.svg/);
  });
});

describe('mcp: scene memory', () => {
  it('has nothing to draw before a scene is sent', async () => {
    const memory: Memory = {};
    const result = await renderScene({}, memory);
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toMatch(/^scene: there is no scene yet\. Pass scene\./);
    expect(getScene(memory).isError).toBe(true);
  });

  it('draws the remembered scene again when scene is left out', async () => {
    const memory: Memory = {};
    const first = await renderScene({ scene: planet, preview_size: 64 }, memory);
    const again = await renderScene({ preview_size: 64 }, memory);
    expect(texts(again.content)[0]).toMatch(/^Used the remembered scene\. Drew 1 view/);
    expect(images(again.content)[0]?.equals(images(first.content)[0] as Buffer)).toBe(true);
    const views = await renderScene({ views: [{ x: -90 }], preview_size: 64, svg: false }, memory);
    expect(images(views.content)[0]?.equals(images(first.content)[0] as Buffer)).toBe(false);
  });

  it('applies changes to the remembered scene and keeps the result', async () => {
    const memory: Memory = {};
    const first = await renderScene({ scene: planet, preview_size: 64 }, memory);
    const changed = await renderScene(
      {
        changes: [{ op: 'set', path: 'children[0].color', value: '#06c' }],
        preview_size: 64,
      },
      memory,
    );
    expect(texts(changed.content)[0]).toMatch(/^Applied 1 change to the remembered scene\. Drew/);
    expect(texts(changed.content)[1]).toContain('#06c');
    expect(images(changed.content)[0]?.equals(images(first.content)[0] as Buffer)).toBe(false);
    expect(planet.children[0]?.color).toBe('#e62');

    const kept = JSON.parse(texts(getScene(memory).content)[0] as string);
    expect(kept.children[0].color).toBe('#06c');
    const spin = await renderSpin({ preview_frames: 1, preview_size: 64 }, memory);
    expect(texts(spin.content)[0]).toMatch(/^Used the remembered scene\. Made a turning SVG/);
    expect(texts(spin.content).at(-1)).toContain('#06c');
  });

  it('draws a copy made from the remembered scene', async () => {
    const memory: Memory = {};
    const first = await renderScene({ scene: planet, svg: false, preview_size: 64 }, memory);
    const result = await renderScene(
      {
        changes: [
          { op: 'copy', path: 'children[0]', value: { stroke: 12, translate: { x: 40, y: -40 } } },
        ],
        svg: false,
        preview_size: 64,
      },
      memory,
    );
    expect(result.isError).toBeUndefined();
    expect(memory.scene?.children).toHaveLength(3);
    expect(images(result.content)[0]?.equals(images(first.content)[0] as Buffer)).toBe(false);
  });

  it('changes nothing when the changed scene is not valid', async () => {
    const memory: Memory = {};
    await renderScene({ scene: planet, svg: false, preview_size: 64 }, memory);
    const result = await renderScene(
      {
        changes: [
          { op: 'set', path: 'children[0].color', value: '#06c' },
          { op: 'set', path: 'children[1].colour', value: 'red' },
        ],
      },
      memory,
    );
    expect(result.isError).toBe(true);
    const [message] = texts(result.content);
    expect(message).toMatch(/^With these changes the scene has 1 problem\. Nothing was changed/);
    expect(message).toContain('scene.children[1].colour');
    expect(memory.scene).toEqual(planet);
  });

  it('changes nothing when a change cannot be applied', async () => {
    const memory: Memory = {};
    await renderScene({ scene: planet, svg: false, preview_size: 64 }, memory);
    const result = await renderScene({ changes: [{ op: 'remove', path: 'children[5]' }] }, memory);
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toBe(
      'changes[0]: nothing at "children[5]": it has 2 items, [0] to [1].\nNothing was changed or drawn. The remembered scene is as it was.',
    );
    expect(memory.scene).toEqual(planet);
  });

  it('does not remember an invalid scene, and keeps the last valid one', async () => {
    const memory: Memory = {};
    await renderScene({ scene: planet, svg: false, preview_size: 64 }, memory);
    const bad = await renderScene({ scene: { width: 10 } }, memory);
    expect(bad.isError).toBe(true);
    expect(memory.scene).toEqual(planet);
  });

  it('applies changes to a scene sent in the same call', async () => {
    const memory: Memory = {};
    const result = await renderScene(
      {
        scene: planet,
        changes: [{ op: 'remove', path: 'children[1]' }],
        svg: false,
        preview_size: 64,
      },
      memory,
    );
    expect(texts(result.content)[0]).toMatch(/^Applied 1 change to the scene\. Drew/);
    expect(memory.scene?.children).toHaveLength(1);
  });

  it('remembers a scene that check_scene found valid', () => {
    const memory: Memory = {};
    checkSceneTool({ scene: planet }, memory);
    expect(memory.scene).toEqual(planet);
    expect(texts(checkSceneTool({}, memory).content)[0]).toMatch(
      /^Used the remembered scene\. The scene is valid\./,
    );
  });
});

describe('mcp: sprite sheets', () => {
  const scene = { width: 80, height: 60, rotate: { x: -30 }, children: [box] };

  it('draws eight directions in one row and writes the frame list', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const path = join(dir, 'out', 'crate.png');
    const result = await renderSprites({ scene, cell_size: 40, save_to: path });
    expect(result.isError).toBeUndefined();
    expect(texts(result.content)[0]).toContain(
      'Drew 8 directions of a 80x60 scene, each turned 45 degrees further about the vertical axis, as a sheet of 8 by 1 cells of 40x30 pixels (320x30 in all).',
    );
    expect(images(result.content)).toHaveLength(1);
    const png = readFileSync(path);
    // The size is in the PNG header, at bytes 16 to 23.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([320, 30]);
    const list = JSON.parse(readFileSync(join(dir, 'out', 'crate.json'), 'utf8'));
    expect(Object.keys(list.frames)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((i) => `crate-${i}.png`));
    expect(list.frames['crate-3.png']).toEqual({
      frame: { x: 120, y: 0, w: 40, h: 30 },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: 40, h: 30 },
      sourceSize: { w: 40, h: 30 },
      turn: 135,
    });
    expect(list.meta).toMatchObject({ image: 'crate.png', size: { w: 320, h: 30 } });
  });

  it('wraps into rows and pads the names', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const path = join(dir, 'tree.png');
    const result = await renderSprites({ scene, directions: 12, columns: 5, save_to: path });
    expect(texts(result.content)[0]).toContain('a sheet of 5 by 3 cells of 128x96 pixels');
    const list = JSON.parse(readFileSync(join(dir, 'tree.json'), 'utf8'));
    expect(list.frames['tree-11.png'].frame).toEqual({ x: 128, y: 192, w: 128, h: 96 });
    expect(list.frames['tree-07.png'].turn).toBe(210);
  });

  it('turns from the view the scene has, and leaves the scene as it was', async () => {
    const memory: Memory = {};
    await renderSprites({ scene: { ...scene, rotate: { x: -30, y: 15 } }, directions: 4 }, memory);
    expect(memory.scene?.rotate).toEqual({ x: -30, y: 15 });
    const again = await renderSprites({ directions: 4 }, memory);
    expect(texts(again.content)[0]).toContain('Used the remembered scene.');
  });

  it('leaves a background out and says so', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const path = join(dir, 'b.png');
    const result = await renderSprites({
      scene: { ...scene, background: '#123456' },
      directions: 2,
      cell_size: 16,
      save_to: path,
    });
    expect(texts(result.content)[0]).toContain('which is left out of the sheet');
    // The first pixel of the sheet has to be see-through: a 32x12 RGBA image.
    const png = readFileSync(path);
    expect(png[25]).toBe(6);
  });

  it('says when the object leaves the frame as it turns', async () => {
    const wide = {
      width: 60,
      height: 60,
      children: [{ type: 'box', width: 20, height: 20, depth: 90, color: '#e62' }],
    };
    const result = await renderSprites({ scene: wide, directions: 4 });
    expect(texts(result.content)[0]).toContain('Cut off in 2 of 4 cells');
  });

  it('refuses a path that is not a .png, and an invalid scene', async () => {
    const svg = await renderSprites({ scene, save_to: '/tmp/x.svg' });
    expect(svg.isError).toBe(true);
    expect(texts(svg.content)[0]).toContain('expected a path ending in .png');
    const bad = await renderSprites({ scene: { width: 10 } });
    expect(bad.isError).toBe(true);
  });
});

describe('mcp: sprite sheets with poses', () => {
  const leg = (id: string, x: number) => ({
    type: 'group',
    id,
    translate: { x, y: 8 },
    children: [{ type: 'path', path: [{}, { y: 14 }], stroke: 6, color: '#853' }],
  });
  const scene = {
    width: 80,
    height: 80,
    rotate: { x: -30 },
    children: [{ ...box, id: 'body' }, leg('front', 10), leg('back', -10)],
  };
  const swing = (angle: number) => [
    { op: 'set' as const, path: '#front.rotate', value: { z: angle } },
    { op: 'set' as const, path: '#back.rotate', value: { z: -angle } },
  ];
  const poses = [[], swing(25), swing(-25)];

  it('draws a row per direction and a column per pose', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const path = join(dir, 'dog.png');
    const result = await renderSprites({
      scene,
      poses,
      directions: 4,
      cell_size: 40,
      save_to: path,
    });
    expect(result.isError).toBeUndefined();
    expect(texts(result.content)[0]).toContain(
      'Drew 4 directions of a 80x80 scene in 3 poses, each turned 90 degrees further about the vertical axis, as a sheet of 3 by 4 cells of 40x40 pixels (120x160 in all).',
    );
    const png = readFileSync(path);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([120, 160]);
    const list = JSON.parse(readFileSync(join(dir, 'dog.json'), 'utf8'));
    expect(Object.keys(list.frames)).toHaveLength(12);
    expect(list.frames['dog-2-1.png']).toMatchObject({
      frame: { x: 40, y: 80, w: 40, h: 40 },
      turn: 180,
      pose: 1,
    });
    expect(list.animations['dog-3']).toEqual(['dog-3-0.png', 'dog-3-1.png', 'dog-3-2.png']);
    expect(Object.keys(list.animations)).toHaveLength(4);
  });

  it('draws each pose from the scene, not from the pose before it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const cell = async (name: string, list: typeof poses) => {
      const path = join(dir, `${name}.png`);
      await renderSprites({ scene, poses: list, directions: 2, cell_size: 32, save_to: path });
      return readFileSync(path);
    };
    // An empty pose after a changed one is the scene as written again, so
    // the sheet is the same picture three times over in each row.
    const still = await cell('still', [[], [], []]);
    const mixed = await cell('mixed', [[], swing(25), []]);
    expect(mixed.equals(still)).toBe(false);
    const twice = await cell('twice', [[], swing(25), []]);
    expect(twice.equals(mixed)).toBe(true);
  });

  it('does not remember a pose', async () => {
    const memory: Memory = {};
    await renderSprites({ scene, poses, directions: 2 }, memory);
    expect(memory.scene).toEqual(scene);
  });

  it('names the pose whose change cannot be applied, and draws nothing', async () => {
    const result = await renderSprites({
      scene,
      poses: [[], [{ op: 'set', path: '#tail.rotate', value: { z: 10 } }]],
    });
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toMatch(/^poses\[1\]: .*no shape has the id "tail"/);
    expect(images(result.content)).toHaveLength(0);
  });

  it('names the pose that makes the scene invalid', async () => {
    const result = await renderSprites({
      scene,
      poses: [[{ op: 'set', path: '#front.rotate', value: { z: 'far' } }]],
    });
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toContain(
      "poses[0]: with this pose's changes the scene has 1 problem.",
    );
  });

  it('says in which direction and pose the drawing is cut off', async () => {
    const result = await renderSprites({
      scene,
      directions: 2,
      poses: [[], [{ op: 'set', path: '#front.translate', value: { x: 60, y: 8 } }]],
    });
    expect(texts(result.content)[0]).toMatch(/Cut off in \d of 4 cells.*Direction \d, pose 1:/s);
  });

  it('refuses more cells than a sheet takes', async () => {
    const result = await renderSprites({ scene, directions: 32, poses: [[], [], [], [], []] });
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toContain('is 160 cells');
  });
});

describe('mcp: sprite sheets that fit, and a closer look', () => {
  const ball = {
    width: 100,
    height: 100,
    children: [{ type: 'dot', id: 'ball', stroke: 20, color: '#e62' }],
  };

  it('enlarges a small drawing to fill the cell and says where the middle is', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const path = join(dir, 'ball.png');
    const result = await renderSprites({ scene: ball, directions: 4, fit: true, save_to: path });
    // The ball is 20 across and is given 94% of the cell: 100 / (20 / 0.94).
    expect(texts(result.content)[0]).toContain(
      'Fitted: every cell shows the same part of the scene, 4.7 times its size',
    );
    const list = JSON.parse(readFileSync(join(dir, 'ball.json'), 'utf8'));
    expect(list.meta.origin).toEqual({ x: 64, y: 64 });
    const plain = join(dir, 'plain.png');
    await renderSprites({ scene: ball, directions: 4, save_to: plain });
    expect(readFileSync(path).equals(readFileSync(plain))).toBe(false);
    expect(JSON.parse(readFileSync(join(dir, 'plain.json'), 'utf8')).meta.origin).toEqual({
      x: 64,
      y: 64,
    });
  });

  it('leaves room for an outline', async () => {
    const result = await renderSprites({
      scene: { ...ball, outline: 4 },
      directions: 4,
      fit: true,
    });
    // The ball and its outline are 28 across: 100 / (28 / 0.94).
    expect(texts(result.content)[0]).toContain('3.36 times its size');
  });

  it('fits a drawing that would be cut off, and one that is off the middle', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const wide = {
      width: 60,
      height: 60,
      children: [{ type: 'box', width: 20, height: 20, depth: 90, color: '#e62' }],
    };
    const cut = await renderSprites({ scene: wide, directions: 4 });
    expect(texts(cut.content)[0]).toContain('Pass fit: true to have the frame set for you');
    const fitted = await renderSprites({ scene: wide, directions: 4, fit: true });
    expect(texts(fitted.content)[0]).not.toContain('Cut off');
    expect(texts(fitted.content)[0]).toMatch(/0\.\d+ times its size/);

    // A ball 30 below the middle, from every side: the frame follows it, so
    // the middle of the scene is above the cell, 30 times 4.7 from its middle.
    const aside = { ...ball, children: [{ ...ball.children[0], translate: { y: 30 } }] };
    const path = join(dir, 'aside.png');
    await renderSprites({ scene: aside, directions: 2, fit: true, save_to: path });
    const { origin } = JSON.parse(readFileSync(join(dir, 'aside.json'), 'utf8')).meta;
    expect(origin.x).toBe(64);
    expect(origin.y).toBeCloseTo(64 - 30 * 4.7 * 1.28, 1);
  });

  it('keeps one frame for every pose', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zpup-mcp-'));
    const path = join(dir, 'hop.png');
    const up = [{ op: 'set' as const, path: '#ball.translate', value: { y: -30 } }];
    const result = await renderSprites({
      scene: ball,
      poses: [[], up],
      directions: 2,
      fit: true,
      save_to: path,
    });
    // The two poses span 50 from top to bottom, so the ball is not enlarged
    // to the 4.7 times it would get alone, and it sits low in the frame.
    expect(texts(result.content)[0]).toContain('1.88 times its size');
    const { origin } = JSON.parse(readFileSync(join(dir, 'hop.json'), 'utf8')).meta;
    expect(origin.x).toBe(64);
    expect(origin.y).toBeGreaterThan(64);
  });

  it('sends one direction back larger, pose by pose', async () => {
    const up = [{ op: 'set' as const, path: '#ball.translate', value: { y: -30 } }];
    const result = await renderSprites({
      scene: ball,
      poses: [[], up, []],
      directions: 4,
      preview_direction: 1,
    });
    expect(images(result.content)).toHaveLength(2);
    expect(texts(result.content)[1]).toBe(
      'Direction 1, turned 90 degrees, its 3 poses from left to right, at 384x384 pixels each:',
    );
    const strip = images(result.content)[1] as Buffer;
    expect([strip.readUInt32BE(16), strip.readUInt32BE(20)]).toEqual([1152, 384]);
    const none = await renderSprites({ scene: ball, directions: 4, preview_direction: 4 });
    expect(none.isError).toBe(true);
    expect(texts(none.content)[0]).toContain('expected a direction from 0 to 3');
  });
});

describe('mcp: a pose in render_scene', () => {
  const scene = {
    width: 100,
    height: 100,
    children: [{ type: 'dot', id: 'ball', stroke: 20, color: '#e62' }],
  };
  const up = [{ op: 'set' as const, path: '#ball.translate', value: { y: -30 } }];

  it('draws the pose and does not remember it', async () => {
    const memory: Memory = {};
    const still = await renderScene({ scene }, memory);
    const posed = await renderScene({ pose: up }, memory);
    expect(texts(posed.content)[0]).toContain(
      'Drawn in a pose of 1 change, which was not remembered',
    );
    expect(images(posed.content)[0]?.equals(images(still.content)[0] as Buffer)).toBe(false);
    expect(memory.scene).toEqual(scene);
    const again = await renderScene({}, memory);
    expect(images(again.content)[0]?.equals(images(still.content)[0] as Buffer)).toBe(true);
  });

  it('names the pose when its change cannot be applied', async () => {
    const result = await renderScene({
      scene,
      pose: [{ op: 'set', path: '#tail.rotate', value: { z: 10 } }],
    });
    expect(result.isError).toBe(true);
    expect(texts(result.content)[0]).toMatch(/^pose: .*no shape has the id "tail"/);
  });
});

/**
 * A small ball straight behind a large one, and a third beside them. From the
 * front the small one is covered, and from the side it shows.
 */
const hiding = {
  width: 200,
  height: 120,
  children: [
    { type: 'dot', id: 'back', stroke: 20, color: '#06c', translate: { z: -60 } },
    { type: 'dot', id: 'front', stroke: 60, color: '#e62' },
    { type: 'dot', id: 'side', stroke: 20, color: '#3a3', translate: { x: 70 } },
  ],
};

describe('mcp: what changes did to the picture', () => {
  const NOTHING = 'These changes did not change';
  const UNSEEN = 'Changed but not seen';

  /** Draws `hiding` with changes and returns the summary. */
  async function summaryOf(args: Parameters<typeof renderScene>[0], scene: unknown = hiding) {
    const memory: Memory = {};
    await renderScene({ scene, svg: false, preview_size: 64 }, memory);
    const result = await renderScene({ svg: false, preview_size: 64, ...args }, memory);
    expect(result.isError).toBeUndefined();
    return texts(result.content)[0] as string;
  }

  it('says so when the changes made no difference', async () => {
    const summary = await summaryOf({
      changes: [{ op: 'set', path: '#front.color', value: '#e62' }],
    });
    expect(summary).toContain(
      'These changes did not change the picture: it is exactly as it was before them.',
    );
    expect(summary).not.toContain(UNSEEN);
  });

  it('says nothing of a change that shows', async () => {
    const summary = await summaryOf({
      changes: [{ op: 'set', path: '#front.color', value: '#333' }],
    });
    expect(summary).not.toContain(NOTHING);
    expect(summary).not.toContain(UNSEEN);
  });

  it('says nothing when only ids are set, which is not meant to show', async () => {
    const summary = await summaryOf({
      changes: [
        { op: 'set', path: 'children[2].id', value: 'beside' },
        { op: 'set', path: '/children/1/id', value: 'middle' },
      ],
    });
    expect(summary).not.toContain(NOTHING);
  });

  it('says so when a view angle is set while views are drawn in its place', async () => {
    const summary = await summaryOf({
      changes: [{ op: 'set', path: 'rotate', value: { y: 40 } }],
      views: [{ y: 0 }, { y: 90 }],
    });
    expect(summary).toContain('These changes did not change any of the 2 pictures');
  });

  it('names a changed shape that the others cover', async () => {
    const summary = await summaryOf({
      changes: [
        { op: 'set', path: '#back.color', value: '#fc0' },
        { op: 'set', path: '#side.color', value: '#fc0' },
      ],
    });
    expect(summary).toContain(
      'Changed but not seen in this picture, because other shapes are in front: #back. Pass views to look from other sides.',
    );
    expect(summary).not.toContain(NOTHING);
  });

  it('does the same when the scene is sent with the changes', async () => {
    const result = await renderScene({
      scene: hiding,
      changes: [{ op: 'set', path: '#back.stroke', value: 24 }],
      svg: false,
      preview_size: 64,
    });
    expect(texts(result.content)[0]).toContain(`${UNSEEN} in this picture`);
  });

  it('names a shape that has no id by its path', async () => {
    const summary = await summaryOf({
      changes: [
        { op: 'remove', path: '#side' },
        {
          op: 'append',
          path: 'children',
          value: { type: 'dot', stroke: 10, translate: { z: -90 } },
        },
      ],
    });
    expect(summary).toContain('are in front: children[2].');
  });

  it('leaves out a shape that shows in one of the views', async () => {
    const changes = [{ op: 'set' as const, path: '#back.color', value: '#fc0' }];
    const turned = await summaryOf({ changes, views: [{ y: 0 }, { y: 90 }] });
    expect(turned).not.toContain(UNSEEN);
    const rolled = await summaryOf({ changes, views: [{ z: 0 }, { z: 90 }] });
    expect(rolled).toContain(
      'Changed but not seen in any of these 2 pictures, because other shapes are in front: #back. A shape inside another one shows from no side.',
    );
  });

  it('counts a group by everything in it', async () => {
    const [back, front, side] = hiding.children;
    const grouped = {
      ...hiding,
      children: [{ type: 'group', id: 'pair', children: [back, side] }, front],
    };
    const summary = await summaryOf(
      { changes: [{ op: 'set', path: '#pair.translate', value: { y: 5 } }] },
      grouped,
    );
    expect(summary).not.toContain(UNSEEN);
    expect(summary).not.toContain(NOTHING);
  });

  it('leaves a shape outside the image to the warning about it', async () => {
    const summary = await summaryOf({
      changes: [{ op: 'set', path: '#side.translate', value: { x: 900 } }],
    });
    expect(summary).not.toContain(UNSEEN);
    expect(summary).toContain('outside');
  });

  it('says nothing while a pose is drawn over the changes', async () => {
    const summary = await summaryOf({
      changes: [{ op: 'set', path: '#back.color', value: '#fc0' }],
      pose: [{ op: 'set', path: '#side.color', value: '#fc0' }],
    });
    expect(summary).not.toContain(UNSEEN);
    expect(summary).not.toContain(NOTHING);
  });

  it('finds the nodes that changes added or altered, wherever they end up', () => {
    const tree = {
      width: 100,
      height: 100,
      children: [
        { type: 'dot', id: 'a', stroke: 10 },
        {
          type: 'group',
          id: 'g',
          children: [
            { type: 'dot', id: 'b', stroke: 10 },
            { type: 'dot', id: 'c', stroke: 10, translate: { x: 1, y: 2 } },
          ],
        },
        { type: 'dot', id: 'd', stroke: 10 },
      ],
    };
    const places = (changes: Change[]) => changedNodes(tree, changes);
    const dot = { type: 'dot', stroke: 4 };

    // A node inside a group, and not the group around it.
    expect(places([{ op: 'set', path: '#c.color', value: 'red' }])).toEqual([[1, 1]]);
    // A value that was there already, in any order of its keys.
    expect(places([{ op: 'set', path: '#c.translate', value: { y: 2, x: 1 } }])).toEqual([]);
    expect(places([{ op: 'set', path: '#g.id', value: 'g' }])).toEqual([]);
    // A place that a later change moves.
    expect(
      places([
        { op: 'set', path: 'children[2].stroke', value: 20 },
        { op: 'remove', path: 'children[0]' },
      ]),
    ).toEqual([[1]]);
    // A removed node is nowhere, and what stays is not altered by it.
    expect(places([{ op: 'remove', path: '#b' }])).toEqual([]);
    // New nodes: put in, added at the end, put in place of another.
    expect(places([{ op: 'insert', path: 'children[1]', value: dot }])).toEqual([[1]]);
    expect(places([{ op: 'append', path: '#g.children', value: dot }])).toEqual([[1, 2]]);
    expect(places([{ op: 'set', path: 'children[0]', value: dot }])).toEqual([[0]]);
    // A copy is one node, with what is inside it.
    expect(places([{ op: 'copy', path: '#g', value: { translate: { x: 30 } } }])).toEqual([[3]]);
    // The scene's own values are not a node.
    expect(places([{ op: 'set', path: 'rotate', value: { y: 30 } }])).toEqual([]);
  });
});

describe('mcp: reference', () => {
  it('is the llms.txt that ships with the library', () => {
    const [reference] = texts(getReference().content);
    expect(reference).toBe(readFileSync(new URL('../../llms.txt', import.meta.url), 'utf8'));
  });
});

describe('mcp: over the protocol', () => {
  async function connect() {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const server = createServer();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    return client;
  }

  it('lists the six tools and the reference', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'check_scene',
      'get_reference',
      'get_scene',
      'render_scene',
      'render_spin',
      'render_sprites',
    ]);
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual([REFERENCE_URI]);
    const read = await client.readResource({ uri: REFERENCE_URI });
    expect((read.contents[0] as { text: string }).text).toMatch(/^# Zpup/);
  });

  /**
   * A client puts the whole tool list in front of its model in every
   * conversation, so every user pays for its length, as for the size of the
   * library. It is counted in characters of the JSON, because tokens differ
   * from model to model. Raising the number is a decision: the changelog says
   * what the list gained for it.
   */
  const TOOL_LIST_CEILING = 13_500;

  it('keeps the tool list under its ceiling', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(JSON.stringify(tools).length).toBeLessThanOrEqual(TOOL_LIST_CEILING);
  });

  it('explains a change in one place and checks it the same way in all five', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    type Schema = { properties?: Record<string, Schema>; items?: Schema };
    const argument = (tool: string, name: string): Schema => {
      const found = tools.find((t) => t.name === tool)?.inputSchema as Schema | undefined;
      return found?.properties?.[name] ?? {};
    };
    const places = [
      argument('render_scene', 'changes').items,
      argument('render_scene', 'pose').items,
      argument('render_spin', 'changes').items,
      argument('render_sprites', 'changes').items,
      argument('render_sprites', 'poses').items?.items,
    ];
    const explained = places.filter((p) => JSON.stringify(p).includes('"description"'));
    expect(explained).toEqual([places[0]]);

    const bare = places.map((p) =>
      JSON.parse(JSON.stringify(p, (key, value) => (key === 'description' ? undefined : value))),
    );
    expect(bare[0]).toMatchObject({ required: ['op', 'path'], additionalProperties: false });
    for (const p of bare) expect(p).toEqual(bare[0]);
  });

  it('draws a scene called through a client', async () => {
    const client = await connect();
    const result = await client.callTool({
      name: 'render_scene',
      arguments: { scene: planet, views: [{ x: -20, y: 30 }] },
    });
    const content = result.content as Content[];
    expect(result.isError).toBeFalsy();
    expect(images(content)).toHaveLength(1);
  });

  it('keeps one scene for the connection, across tools', async () => {
    const client = await connect();
    await client.callTool({ name: 'check_scene', arguments: { scene: planet } });
    const drawn = await client.callTool({
      name: 'render_scene',
      arguments: {
        changes: [{ op: 'append', path: 'children', value: { type: 'dot', stroke: 6 } }],
        svg: false,
        preview_size: 64,
      },
    });
    expect(drawn.isError).toBeFalsy();
    expect(texts(drawn.content as Content[])[0]).toMatch(/^Applied 1 change to the remembered/);
    const kept = await client.callTool({ name: 'get_scene', arguments: {} });
    expect(JSON.parse(texts(kept.content as Content[])[0] as string).children).toHaveLength(3);

    const other = await connect();
    const empty = await other.callTool({ name: 'get_scene', arguments: {} });
    expect(empty.isError).toBe(true);
  });

  it('rejects a change with an unknown op', async () => {
    const client = await connect();
    const result = await client.callTool({
      name: 'render_scene',
      arguments: { scene: planet, changes: [{ op: 'replace', path: 'width', value: 1 }] },
    });
    expect(result.isError).toBe(true);
    expect(texts(result.content as Content[])[0]).toContain('"set"');
  });

  it('rejects arguments that do not fit the schema', async () => {
    const client = await connect();
    const result = await client.callTool({
      name: 'render_scene',
      arguments: { scene: planet, views: [{ w: 1 }] },
    });
    expect(result.isError).toBe(true);
  });
});
