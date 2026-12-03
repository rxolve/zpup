import { renderSvg, type Scene, ZpupValidationError } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { pup } from '../../examples/pup.ts';
import { robot } from '../../examples/robot.ts';
import { renderSpritesSvg } from '../src/index.ts';
import { readPicture, readSvg, writeSvg } from '../src/svg.ts';

/** A dot in a picture of the given size. */
const dot = (width: number, height: number, color = '#e62'): Scene => ({
  width,
  height,
  children: [{ type: 'dot', stroke: 20, color }],
});

describe('renderSpritesSvg', () => {
  it('draws every scene as a symbol, placed once and with a view', () => {
    expect(renderSpritesSvg({ a: dot(100, 100), b: dot(100, 100, '#26e') })).toBe(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">',
        '<symbol id="a" viewBox="0 0 100 100"><circle cx="50" cy="50" r="10" fill="#e62"/></symbol>',
        '<symbol id="b" viewBox="0 0 100 100"><circle cx="50" cy="50" r="10" fill="#26e"/></symbol>',
        '<view id="a-view" viewBox="0 0 100 100"/>',
        '<use href="#a" x="0" y="0" width="100" height="100"/>',
        '<view id="b-view" viewBox="100 0 100 100"/>',
        '<use href="#b" x="100" y="0" width="100" height="100"/>',
        '</svg>\n',
      ].join('\n'),
    );
  });

  it('lays the scenes out from left to right, then down', () => {
    const scenes = Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((name) => [name, dot(40, 30)]));
    const places = (svg: string) =>
      readSvg(svg)
        .children.filter((child) => child.tag === 'use')
        .map((use) => `${use.attributes.x},${use.attributes.y}`);
    // Three in a row by default: the square root of five, rounded up.
    const sheet = renderSpritesSvg(scenes);
    expect(readSvg(sheet).attributes).toMatchObject({ width: '120', height: '60' });
    expect(places(sheet)).toEqual(['0,0', '40,0', '80,0', '0,30', '40,30']);
    const strip = renderSpritesSvg(scenes, { columns: 5 });
    expect(readSvg(strip).attributes).toMatchObject({ width: '200', height: '30' });
    const column = renderSpritesSvg(scenes, { columns: 1 });
    expect(readSvg(column).attributes.viewBox).toBe('0 0 40 150');
    expect(places(column)).toEqual(['0,0', '0,30', '0,60', '0,90', '0,120']);
    // More columns than scenes leave no empty cells.
    expect(readSvg(renderSpritesSvg(scenes, { columns: 9 })).attributes.width).toBe('200');
  });

  it('makes the cells as large as the largest scene, with a smaller one in the middle', () => {
    const sheet = readSvg(renderSpritesSvg({ wide: dot(100, 40), tall: dot(60, 80) }));
    expect(sheet.attributes).toMatchObject({ width: '200', height: '80' });
    const by = (tag: string) => sheet.children.filter((child) => child.tag === tag);
    expect(by('use').map((use) => use.attributes)).toEqual([
      { href: '#wide', x: '0', y: '20', width: '100', height: '40' },
      { href: '#tall', x: '120', y: '0', width: '60', height: '80' },
    ]);
    expect(by('view').map((view) => view.attributes)).toEqual([
      { id: 'wide-view', viewBox: '0 20 100 40' },
      { id: 'tall-view', viewBox: '120 0 60 80' },
    ]);
  });

  it('draws each scene as renderSvg does, without its background and title', () => {
    const scenes = { pup, robot: { ...robot, shading: 'soft' as const, outline: 2 } };
    const sheet = readSvg(renderSpritesSvg(scenes, { nodeIds: true }));
    for (const [name, scene] of Object.entries(scenes)) {
      const picture = readPicture(renderSvg(scene, { nodeIds: true }));
      const symbol = sheet.children.find((child) => child.attributes.id === name);
      expect(symbol?.tag).toBe('symbol');
      expect(symbol?.attributes.viewBox).toBe(picture.attributes.viewBox);
      expect(symbol?.children.map(writeSvg)).toEqual(picture.shapes.map(writeSvg));
    }
    expect(sheet.children.some((child) => child.tag === 'title' || child.tag === 'rect')).toBe(
      false,
    );
    expect(sheet.attributes.role).toBeUndefined();
  });

  it('keeps a gradient that several scenes use once', () => {
    const soft = { ...pup, shading: 'soft' as const };
    const one = readPicture(renderSvg(soft)).defs;
    const sheet = readSvg(renderSpritesSvg({ a: soft, b: soft, c: soft }));
    const defs = sheet.children.filter((child) => child.tag === 'defs');
    expect(defs).toHaveLength(1);
    expect(defs[0]?.children.map(writeSvg)).toEqual(one.map(writeSvg));
  });

  it('refuses names that cannot be ids', () => {
    expect(() => renderSpritesSvg({ 'walk 1': pup })).toThrow(RangeError);
    expect(() => renderSpritesSvg({ 'walk 1': pup })).toThrow(/^sprites: the name "walk 1"/);
    expect(() => renderSpritesSvg({})).toThrow('sprites: expected at least one scene.');
    expect(() => renderSpritesSvg([pup] as unknown as Record<string, Scene>)).toThrow(TypeError);
  });

  it('refuses a name that is the view of another', () => {
    expect(() => renderSpritesSvg({ walk: pup, 'walk-view': pup })).toThrow(
      'sprites: the name "walk-view" is taken by the view of "walk". Use another name.',
    );
    // Without the other, it is a name as any.
    expect(renderSpritesSvg({ 'walk-view': pup })).toContain('<view id="walk-view-view"');
  });

  it('refuses columns it cannot lay out', () => {
    for (const columns of [0, -1, 1.5, Number.NaN]) {
      expect(() => renderSpritesSvg({ a: pup }, { columns })).toThrow(
        /^options\.columns: expected a whole number of 1 or more, received /,
      );
    }
  });

  it('says which scene is invalid', () => {
    const bad = { ...pup, width: -1 };
    expect(() => renderSpritesSvg({ stand: pup, walk: bad })).toThrow(ZpupValidationError);
    expect(() => renderSpritesSvg({ stand: pup, walk: bad })).toThrow(
      /^Invalid scene "walk" \(1 problem\):\n {2}- scene\.width/,
    );
    // Options are invalid for every scene, and are reported as renderSvg reports them.
    expect(() => renderSpritesSvg({ stand: pup }, { precision: 99 })).toThrow(
      /^Invalid SVG options \(1 problem\)/,
    );
    expect(() => renderSpritesSvg({ stand: pup, walk: bad }, { precision: 99 })).toThrow(
      /^Invalid SVG options/,
    );
    expect(() => renderSpritesSvg({ walk: bad }, { precision: 99 })).toThrow(
      /^Invalid scene "walk" and SVG options \(2 problems\)/,
    );
  });
});
