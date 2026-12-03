import { renderSvg, type Scene } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { cactus } from '../../examples/cactus.ts';
import { cake } from '../../examples/cake.ts';
import { chick3 } from '../../examples/chick.ts';
import { hello } from '../../examples/hello.ts';
import { lighthouse } from '../../examples/lighthouse.ts';
import { open } from '../../examples/open.ts';
import { pots } from '../../examples/pots.ts';
import { pup } from '../../examples/pup.ts';
import { robot } from '../../examples/robot.ts';
import { rocket } from '../../examples/rocket.ts';
import { roofs } from '../../examples/roofs.ts';
import { Defs, named, number, readPicture, readSvg, unescapeXml, writeSvg } from '../src/svg.ts';

const examples: Record<string, Scene> = {
  cactus,
  cake,
  chick3,
  hello,
  lighthouse,
  open,
  pots,
  pup,
  robot,
  rocket,
  roofs,
};

const looks: Record<string, Partial<Scene>> = {
  'as it is': {},
  soft: { shading: 'soft' },
  cel: { shading: 'cel' },
  'with an outline': { outline: 2, outlineColor: '#5a3d2b' },
  'soft with an outline': { shading: 'soft', outline: 3 },
};

describe('readSvg and writeSvg', () => {
  for (const [name, scene] of Object.entries(examples)) {
    it(`give back what renderSvg wrote for ${name}`, () => {
      for (const look of Object.values(looks)) {
        for (const options of [{}, { nodeIds: true, precision: 3 }]) {
          const svg = renderSvg({ ...scene, ...look }, options);
          // renderSvg puts every element of the picture on a line of its own.
          expect(writeSvg(readSvg(svg))).toBe(svg.replaceAll('\n', ''));
        }
      }
    });
  }

  it('keeps values and text as they are written', () => {
    const svg = renderSvg({ ...pup, title: 'Tom & "Jerry" <3' });
    const root = readSvg(svg);
    expect(root.attributes['aria-label']).toBe('Tom &amp; &quot;Jerry&quot; &lt;3');
    expect(root.children[0]).toMatchObject({
      tag: 'title',
      text: 'Tom &amp; &quot;Jerry&quot; &lt;3',
    });
    expect(writeSvg(root)).toBe(svg.replaceAll('\n', ''));
  });

  it('says where it stops reading', () => {
    expect(() => readSvg('<svg><circle r=5/></svg>')).toThrow(SyntaxError);
    expect(() => readSvg('<svg><circle r=5/></svg>')).toThrow(/cannot read "<circle r=5\/>.*at 5/);
    expect(() => readSvg("<svg width='10'/>")).toThrow(/not any SVG/);
    expect(() => readSvg('<!-- a note --><svg/>')).toThrow(SyntaxError);
  });

  it('wants one svg element with everything closed', () => {
    expect(() => readSvg('')).toThrow(/expected one <svg> element/);
    expect(() => readSvg('<g/>')).toThrow(/expected one <svg> element/);
    expect(() => readSvg('<svg/><svg/>')).toThrow(/expected one <svg> element/);
    expect(() => readSvg('<svg><g></svg>')).toThrow(/"<\/svg>" at 8 closes nothing/);
    expect(() => readSvg('<svg><g>')).toThrow(/expected one <svg> element/);
    expect(() => readSvg('</svg>')).toThrow(/closes nothing/);
  });

  it('wants text', () => {
    expect(() => readSvg(undefined as unknown as string)).toThrow(TypeError);
    expect(() => readSvg({} as unknown as string)).toThrow(/received object/);
  });
});

describe('readPicture', () => {
  it('tells the parts of a picture from each other', () => {
    const picture = readPicture(renderSvg({ ...pup, shading: 'soft', outline: 2 }));
    expect(picture.attributes).toMatchObject({ width: '240', height: '240' });
    expect(picture.title?.text).toBe('A small sitting pup');
    expect(picture.background?.attributes).toEqual({
      width: '100%',
      height: '100%',
      fill: '#fdf6ec',
    });
    expect(picture.defs.length).toBeGreaterThan(0);
    expect(picture.defs.every((def) => /Gradient$/.test(def.tag))).toBe(true);
    // The outline first, with a copy of every shape, then the shapes.
    const [outline, ...shapes] = picture.shapes;
    expect(outline?.tag).toBe('g');
    expect(outline?.children).toHaveLength(shapes.length);
  });

  it('has nothing where the scene has nothing', () => {
    const picture = readPicture(
      renderSvg({ width: 10, height: 10, children: [{ type: 'dot', stroke: 4 }] }),
    );
    expect(picture.title).toBeUndefined();
    expect(picture.background).toBeUndefined();
    expect(picture.defs).toEqual([]);
    expect(picture.shapes.map((shape) => shape.tag)).toEqual(['circle']);
  });
});

describe('Defs', () => {
  it('keeps each gradient once, by its id', () => {
    const soft = readPicture(renderSvg({ ...pup, shading: 'soft' })).defs;
    const defs = new Defs();
    defs.add(soft);
    defs.add(soft);
    expect(defs.all()).toEqual(soft.map(writeSvg));
    expect(defs.lines()).toEqual(['<defs>', ...soft.map(writeSvg), '</defs>']);
    expect(new Defs().lines()).toEqual([]);
  });
});

describe('number', () => {
  it('writes no more decimals than asked, no trailing zeros and no negative zero', () => {
    expect(number(1.006)).toBe('1.01');
    expect(number(2.5)).toBe('2.5');
    expect(number(3)).toBe('3');
    expect(number(-0.001)).toBe('0');
    expect(number(1 / 3, 4)).toBe('0.3333');
  });
});

describe('unescapeXml', () => {
  it('gives the text an escaped value stands for', () => {
    expect(unescapeXml('Tom &amp; &quot;Jerry&quot; &lt;3 &gt; &apos;')).toBe(
      'Tom & "Jerry" <3 > \'',
    );
    expect(unescapeXml('&amp;lt;')).toBe('&lt;');
    expect(unescapeXml('plain')).toBe('plain');
  });
});

describe('named', () => {
  it('gives the entries in the order they were written', () => {
    expect(named({ b: 1, a: 2, _c: 3, 'd-1': 4 }, 'things')).toEqual([
      ['b', 1],
      ['a', 2],
      ['_c', 3],
      ['d-1', 4],
    ]);
  });

  it('refuses what is not a record of at least one', () => {
    expect(() => named([] as unknown as Record<string, number>, 'things')).toThrow(TypeError);
    expect(() => named([] as unknown as Record<string, number>, 'things')).toThrow(
      /things: .*received a list/,
    );
    expect(() => named(null as unknown as Record<string, number>, 'things')).toThrow(
      /received null/,
    );
    expect(() => named({}, 'things')).toThrow(RangeError);
  });

  it('refuses a name that cannot be an id', () => {
    for (const name of ['1', 'a b', '', 'a.b', 'é']) {
      expect(() => named({ [name]: 1 }, 'things')).toThrow(RangeError);
    }
    expect(() => named({ 'a b': 1 }, 'things')).toThrow(/the name "a b" cannot be used/);
  });
});
