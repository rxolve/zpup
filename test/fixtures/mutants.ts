/**
 * A scene that uses every node type and option, and the same scene changed
 * in one place at a time, for tests that compare two judges of a scene.
 */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Every node type, each form of it and every option, with nodes inside nodes. */
export const everything: Json = {
  width: 240,
  height: 180,
  zoom: 2,
  background: '#fff',
  title: 'Everything',
  shading: 'soft',
  outline: 1.5,
  outlineColor: 'navy',
  rotate: { x: -15, y: 30 },
  children: [
    {
      type: 'group',
      id: 'all',
      translate: { x: 1, y: 2, z: 3 },
      rotate: { z: 45 },
      scale: { x: 2 },
      visible: true,
      children: [
        { type: 'dot', color: 'tomato', stroke: 20, scale: 2, children: [{ type: 'group' }] },
        {
          type: 'path',
          path: [
            { x: -10 },
            { x: 10, y: 5 },
            { bezier: [{ y: 10 }, { x: -5, y: 10 }, { x: -10 }] },
          ],
          closed: true,
          color: 'rgb(230, 100, 30)',
          stroke: 2,
          fill: true,
          backface: '#246',
        },
        { type: 'ellipse', diameter: 40, backface: false },
        { type: 'ellipse', width: 40, height: 20, fill: false },
        { type: 'rect', width: 30, height: 20, stroke: 0, fill: true },
        { type: 'polygon', sides: 6, radius: 20 },
      ],
    },
    {
      type: 'box',
      width: 40,
      height: 30,
      depth: 20,
      color: '#e62',
      stroke: 1,
      fill: true,
      shade: false,
      inside: '#000',
      frontFace: '#fff',
      rearFace: false,
      leftFace: 'hsl(20 80% 50%)',
      rightFace: '#abcd',
      topFace: '#aabbccdd',
      bottomFace: false,
    },
    {
      type: 'pyramid',
      width: 40,
      height: 20,
      depth: 30,
      ridge: 10,
      frontFace: '#fff',
      rearFace: '#eee',
      leftFace: '#ddd',
      rightFace: '#ccc',
      bottomFace: false,
    },
    { type: 'cylinder', diameter: 20, length: 30, frontFace: false, backface: '#333' },
    { type: 'cone', diameter: 20, length: 30, backface: '#333' },
    { type: 'cone', diameter: 20, length: 30, tipDiameter: 0 },
    { type: 'cone', diameter: 20, length: 30, tipDiameter: 30, frontFace: false, backface: false },
    { type: 'hemisphere', diameter: 20, backface: 'gold' },
    { type: 'ellipsoid', diameter: 20, color: 'teal' },
    { type: 'ellipsoid', width: 20, height: 30, depth: 10 },
  ],
};

/** Values to put in place of each value of a scene: right ones, wrong ones and near misses. */
const PROBES: Json[] = [
  null,
  true,
  false,
  0,
  1,
  -1,
  2.5,
  3,
  1000,
  '',
  'red',
  'Red',
  ' tomato ',
  'blu',
  'currentColor',
  'transparent',
  '#abc',
  '#ABCD',
  '#12',
  '#abcde',
  '#aabbccdd',
  ' #fff\n',
  'rgb(1, 2, 3)',
  'RGB(1 2 3 / 50%)',
  'hsl(120deg 50% 50%)',
  'color(display-p3 1 0 0)',
  'foo(1)',
  'rgb(1;2)',
  'rgb(1, 2, 3',
  'red blue',
  '5',
  'true',
  'cel',
  'Flat',
  'group',
  'circle',
  [],
  [{}],
  [{}, { x: 1 }],
  [{}, { bezier: [{}, {}, {}] }],
  [{ bezier: [{}, {}, {}] }],
  [{}, { bezier: [{}, {}] }],
  [{}, { bezier: [{}, {}, {}], x: 1 }],
  [{}, { bezier: [{}, {}, { w: 1 }] }],
  [{}, 5],
  [5],
  [{ type: 'dot' }],
  [{ type: 'circle' }],
  {},
  { x: 1 },
  { x: 1, y: 2, z: 3 },
  { x: '1' },
  { x: null },
  { w: 1 },
  { type: 'dot' },
];

/** Options to add to each object of a scene: ones that belong to some node, and one that belongs to none. */
const EXTRAS: [string, Json][] = [
  ['nonsense', 1],
  ['$schema', 'https://example.com/schema.json'],
  ['type', 'group'],
  ['id', 'a'],
  ['translate', { x: 1 }],
  ['scale', 2],
  ['children', []],
  ['color', '#abc'],
  ['stroke', 2],
  ['fill', true],
  ['fill', false],
  ['backface', true],
  ['backface', '#abc'],
  ['shade', false],
  ['inside', '#abc'],
  ['path', [{}]],
  ['closed', true],
  ['diameter', 10],
  ['width', 10],
  ['height', 10],
  ['depth', 10],
  ['length', 10],
  ['sides', 5],
  ['radius', 10],
  ['ridge', 0],
  ['ridge', 40],
  ['ridge', 41],
  ['tipDiameter', 0],
  ['tipDiameter', 5],
  ['frontFace', '#abc'],
  ['frontFace', false],
  ['frontFace', true],
  ['topFace', '#abc'],
  ['bottomFace', false],
  ['x', 1],
  ['bezier', [{}, {}, {}]],
];

/** Calls `each` with the scene changed in one place, for every place and every change. */
export function mutants(scene: Json, each: (mutant: Json, what: string) => void): void {
  const walk = (value: Json, path: (string | number)[]) => {
    if (typeof value !== 'object' || value === null) return;
    const change = (edit: (target: Record<string, Json> & Json[]) => void, what: string) => {
      const mutant = copy(scene);
      let target = mutant;
      for (const step of path) target = (target as Record<string, Json>)[step as string] as Json;
      edit(target as Record<string, Json> & Json[]);
      each(mutant, `${path.join('.')} ${what}`);
    };
    const keys = Array.isArray(value) ? value.map((_, i) => i) : Object.keys(value);
    for (const key of keys) {
      for (const probe of PROBES) {
        change(
          (target) => {
            (target as Record<string | number, Json>)[key] = copy(probe);
          },
          `${key} = ${JSON.stringify(probe)}`,
        );
      }
      change((target) => {
        if (Array.isArray(target)) target.splice(key as number, 1);
        else delete target[key as string];
      }, `without ${key}`);
      walk((value as Record<string | number, Json>)[key] as Json, [...path, key]);
    }
    if (Array.isArray(value)) {
      for (const probe of PROBES) {
        change(
          (target) => {
            target.push(copy(probe));
          },
          `with ${JSON.stringify(probe)} at the end`,
        );
      }
    } else {
      for (const [key, extra] of EXTRAS) {
        change(
          (target) => {
            target[key] = copy(extra);
          },
          `${key} = ${JSON.stringify(extra)}`,
        );
      }
    }
  };
  walk(scene, []);
}
