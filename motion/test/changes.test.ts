import { describe, expect, it } from 'vitest';
import { applyChanges, parsePath } from '../src/changes.ts';

const planet = {
  width: 120,
  height: 120,
  rotate: { x: -20, y: 30 },
  children: [
    { type: 'dot', stroke: 40, color: '#e62' },
    { type: 'ellipse', diameter: 70, stroke: 5, color: '#636', rotate: { x: 90 } },
  ],
};

describe('changes', () => {
  it('reads the path form the errors use, with or without "scene.", and JSON Pointer', () => {
    expect(parsePath('children[2].translate.y')).toEqual(['children', 2, 'translate', 'y']);
    expect(parsePath('scene.children[0]')).toEqual(['children', 0]);
    expect(parsePath('/children/2/color')).toEqual(['children', 2, 'color']);
    expect(parsePath('scene')).toEqual([]);
    expect(() => parsePath('children[x]')).toThrow(/cannot read/);
    expect(() => parsePath('__proto__.a')).toThrow(/cannot be used/);
  });

  it('sets, removes, inserts and appends in order, on a copy', () => {
    const next = applyChanges(planet, [
      { op: 'set', path: 'children[0].color', value: '#000' },
      { op: 'set', path: 'rotate.z', value: 5 },
      { op: 'insert', path: 'children[0]', value: { type: 'dot', stroke: 2 } },
      { op: 'append', path: 'children', value: { type: 'dot', stroke: 3 } },
      { op: 'remove', path: 'children[2]' },
      { op: 'remove', path: 'children[1].stroke' },
    ]) as typeof planet;
    expect(next.rotate).toEqual({ x: -20, y: 30, z: 5 });
    expect(next.children).toEqual([
      { type: 'dot', stroke: 2 },
      { type: 'dot', color: '#000' },
      { type: 'dot', stroke: 3 },
    ]);
    expect(planet.children).toHaveLength(2);
    expect(planet.children[0]?.color).toBe('#e62');
  });

  it('starts a path at the shape that has the id', () => {
    const scene = {
      width: 10,
      height: 10,
      children: [
        { type: 'dot', id: 'sun' },
        {
          type: 'group',
          id: 'tree',
          children: [{ type: 'dot', id: 'top' }, { type: 'dot' }],
        },
      ],
    };
    expect(parsePath('#top.color', scene)).toEqual(['children', 1, 'children', 0, 'color']);
    expect(parsePath('#tree.children[1].stroke', scene)).toEqual([
      'children',
      1,
      'children',
      1,
      'stroke',
    ]);
    const next = applyChanges(scene, [
      { op: 'remove', path: '#sun' },
      { op: 'set', path: '#top.color', value: '#0a0' },
      { op: 'append', path: '#tree.children', value: { type: 'dot', id: 'new' } },
      { op: 'insert', path: '#tree', value: { type: 'dot', id: 'before' } },
    ]) as typeof scene;
    expect(next.children.map((c) => c.id)).toEqual(['before', 'tree']);
    expect(next.children[1]?.children).toEqual([
      { type: 'dot', id: 'top', color: '#0a0' },
      { type: 'dot' },
      { type: 'dot', id: 'new' },
    ]);
  });

  it('copies a shape to the end of its list, with what differs put over it', () => {
    const scene = {
      width: 10,
      height: 10,
      children: [
        {
          type: 'group',
          id: 'tree',
          translate: { x: -20, y: 5 },
          children: [{ type: 'dot', id: 'top', stroke: 4 }],
        },
        { type: 'dot' },
      ],
    };
    const next = applyChanges(scene, [
      { op: 'copy', path: '#tree', value: { id: 'tree2', translate: { x: 30 }, scale: 0.5 } },
      { op: 'copy', path: 'children[1]' },
      { op: 'set', path: '#top.stroke', value: 9 },
      { op: 'copy', path: '#tree2.children[0]', value: { color: '#0a0' } },
    ]) as { children: unknown[] };
    expect(next.children).toEqual([
      {
        type: 'group',
        id: 'tree',
        translate: { x: -20, y: 5 },
        children: [{ type: 'dot', id: 'top', stroke: 9 }],
      },
      { type: 'dot' },
      {
        type: 'group',
        id: 'tree2',
        translate: { x: 30 },
        scale: 0.5,
        children: [
          { type: 'dot', stroke: 4 },
          { type: 'dot', stroke: 4, color: '#0a0' },
        ],
      },
      { type: 'dot' },
    ]);
    expect(scene.children).toHaveLength(2);
  });

  it('says what a copy needs', () => {
    const fail = (path: string, value?: unknown) => {
      try {
        applyChanges(planet, [{ op: 'copy', path, value }]);
      } catch (e) {
        return (e as Error).message;
      }
      return 'no error';
    };
    expect(fail('rotate')).toMatch(/copy needs a shape in a list.*"rotate" is not one/);
    expect(fail('children[0].color')).toMatch(/copy needs a shape in a list/);
    expect(fail('children[4]')).toMatch(/nothing at "children\[4\]"/);
    expect(fail('children[0]', 5)).toMatch(/the value of a copy is an object/);
    expect(fail('scene')).toMatch(/Pass scene to replace it/);
  });

  it('says when no shape or more than one has the id', () => {
    const scene = {
      width: 10,
      height: 10,
      children: [
        { type: 'dot', id: 'a' },
        { type: 'group', children: [{ type: 'dot', id: 'a' }] },
      ],
    };
    const fail = (path: string) => {
      try {
        applyChanges(scene, [{ op: 'set', path, value: 1 }]);
      } catch (e) {
        return (e as Error).message;
      }
      return 'no error';
    };
    expect(fail('#roof.color')).toBe('changes[0]: no shape has the id "roof".');
    expect(fail('#a.stroke')).toBe(
      'changes[0]: 2 shapes have the id "a" (children[0], children[1].children[0]). Use one of those paths.',
    );
  });

  it('makes the list when appending to a group that has no children', () => {
    const next = applyChanges({ width: 1, height: 1, children: [{ type: 'group' }] }, [
      { op: 'append', path: 'children[0].children', value: { type: 'dot' } },
    ]);
    expect(next).toEqual({
      width: 1,
      height: 1,
      children: [{ type: 'group', children: [{ type: 'dot' }] }],
    });
  });

  it('says which change is wrong and what is there', () => {
    const fail = (op: 'set' | 'remove' | 'insert' | 'append', path: string, value?: unknown) => {
      try {
        applyChanges(planet, [
          { op: 'set', path: 'width', value: 100 },
          { op, path, value },
        ]);
      } catch (e) {
        return (e as Error).message;
      }
      return 'no error';
    };
    expect(fail('set', 'children[7].color', 'red')).toBe(
      'changes[1]: nothing at "children[7]": it has 2 items, [0] to [1].',
    );
    expect(fail('remove', 'children[0].colour')).toBe(
      'changes[1]: nothing at "children[0].colour".',
    );
    expect(fail('set', 'children.color', 'red')).toMatch(/"children" is a list/);
    expect(fail('insert', 'children[3]', {})).toMatch(/cannot insert at "children\[3\]"/);
    expect(fail('insert', 'children', {})).toMatch(/insert needs a place in a list/);
    expect(fail('append', 'children[0]', {})).toMatch(/"children\[0\]" is not a list/);
    expect(fail('set', 'children[0].color')).toBe('changes[1]: "set" needs a value.');
    expect(fail('set', 'scene', {})).toMatch(/Pass scene to replace it/);
  });
});
