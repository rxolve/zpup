import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cactus } from '../examples/cactus.ts';
import { cake } from '../examples/cake.ts';
import { chick3 } from '../examples/chick.ts';
import { hello } from '../examples/hello.ts';
import { lighthouse } from '../examples/lighthouse.ts';
import { open } from '../examples/open.ts';
import { pots } from '../examples/pots.ts';
import { pup } from '../examples/pup.ts';
import { robot } from '../examples/robot.ts';
import { rocket } from '../examples/rocket.ts';
import { roofs } from '../examples/roofs.ts';
import { type Schema, sceneSchema, schemaText } from '../schema/scene.ts';
import { checkScene, type ValidationIssue } from '../src/index.ts';
import { KEYS_BY_TYPE, SCENE_KEYS } from '../src/validate.ts';
import { isValid } from './fixtures/json-schema.ts';
import { everything, type Json, mutants } from './fixtures/mutants.ts';

const schema = sceneSchema();
const accepts = (scene: unknown) => isValid(schema, scene);
const valid = (scene: unknown) => checkScene(scene).length === 0;

const at = (scene: Json, path: readonly (string | number)[]): Json | undefined =>
  path
    .slice(1)
    .reduce<Json | undefined>(
      (value, step) => (value as Record<string | number, Json> | undefined)?.[step],
      scene,
    );

/** The two things `checkScene` refuses that a schema cannot say. */
function unsayable(issue: ValidationIssue, scene: Json): 'ridge' | 'color name' | undefined {
  if (issue.expected.startsWith('a number from 0 to the width')) return 'ridge';
  const value = at(scene, issue.pathSegments);
  const word = typeof value === 'string' && /^\s*[a-z]+\s*$/i.test(value);
  return word && issue.expected.includes('CSS color string') ? 'color name' : undefined;
}

describe('schema.json', () => {
  it('is what schema/scene.ts builds', () => {
    // Run `pnpm schema` when this fails.
    expect(readFileSync(new URL('../schema.json', import.meta.url), 'utf8')).toBe(schemaText());
  });

  it('accepts the examples', () => {
    const examples = {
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
    for (const [name, scene] of Object.entries(examples)) {
      expect(valid(scene), name).toBe(true);
      expect(accepts(JSON.parse(JSON.stringify(scene))), name).toBe(true);
    }
    expect(valid(everything)).toBe(true);
    expect(accepts(everything)).toBe(true);
    expect(accepts({ width: 1, height: 1, children: [] })).toBe(true);
  });

  it('lists the options that checkScene takes, for the scene and for every node', () => {
    const properties = (part: Schema): string[] =>
      Array.isArray(part.anyOf)
        ? [...new Set((part.anyOf as Schema[]).flatMap(properties))]
        : Object.keys(part.properties as Schema);
    expect(properties(schema).sort()).toEqual([...SCENE_KEYS].sort());
    const defs = schema.$defs as Record<string, Schema>;
    const types = Object.keys(KEYS_BY_TYPE) as (keyof typeof KEYS_BY_TYPE)[];
    expect(((defs.node as Schema).anyOf as Schema[]).map((part) => part.$ref)).toEqual(
      types.map((type) => `#/$defs/${type}`),
    );
    for (const type of types) {
      expect(properties(defs[type] as Schema).sort(), type).toEqual([...KEYS_BY_TYPE[type]].sort());
    }
  });

  it('agrees with checkScene on a scene changed in one place, in every place', () => {
    const count = { valid: 0, refused: 0, ridge: 0, 'color name': 0 };
    mutants(everything, (mutant, what) => {
      const issues = checkScene(mutant);
      if (issues.length === 0) {
        count.valid++;
        // The schema never refuses a scene that is valid.
        expect(accepts(mutant), what).toBe(true);
        return;
      }
      if (!accepts(mutant)) {
        count.refused++;
        return;
      }
      // It accepts one that is not only for what it cannot say.
      const reasons = issues.map((issue) => unsayable(issue, mutant));
      expect(reasons, `${what}: ${issues[0]?.message}`).not.toContain(undefined);
      for (const reason of reasons) count[reason as 'ridge' | 'color name']++;
    });
    expect(count.valid).toBeGreaterThan(1000);
    expect(count.refused).toBeGreaterThan(5000);
    expect(count.ridge).toBeGreaterThan(0);
    expect(count['color name']).toBeGreaterThan(0);
  });

  it('accepts the two things it cannot say, which checkScene refuses', () => {
    const scene = (node: Json): Json => ({ width: 10, height: 10, children: [node] });
    const misspelled = scene({ type: 'dot', color: 'blu' });
    expect(accepts(misspelled)).toBe(true);
    expect(checkScene(misspelled).map((issue) => issue.hint)).toEqual(['Did you mean "blue"?']);
    const long = scene({ type: 'pyramid', width: 40, height: 20, depth: 30, ridge: 50 });
    expect(accepts(long)).toBe(true);
    expect(checkScene(long).map((issue) => issue.path)).toEqual(['scene.children[0].ridge']);
  });

  it('refuses a scene that names the schema, as checkScene does', () => {
    const scene = { $schema: schema.$id, width: 10, height: 10, children: [] };
    expect(valid(scene)).toBe(false);
    expect(accepts(scene)).toBe(false);
  });

  it('has a color pattern that is the one checkScene uses, but for names', () => {
    const pattern = new RegExp(
      (schema.$defs as Record<string, Schema>).color?.pattern as string,
      'u',
    );
    const node = (color: string) => ({ width: 1, height: 1, children: [{ type: 'dot', color }] });
    const words = ['red', 'RED', 'rgb', 'color', 'x'];
    const colors = [
      '#abc',
      '#ABCD',
      '#a1b2c3',
      '#A1B2C3D4',
      '  #abc\t',
      'rgb(1,2,3)',
      'Rgba(1 2 3 / .5)',
      'HSL(120 50% 50%)',
      'hsla(120deg, 50%, 50%, 0.5)',
      'hwb(120 0% 0%)',
      'lab(50% 40 59.5)',
      'lch(52% 72 56)',
      'oklab(59% 0.1 0.1)',
      'OKLCH(60% 0.15 50)',
      'color(display-p3 1 0.5 0)',
      'rgb()',
      'rgb(calc(1+2), 0, 0',
      '#',
      '#ab',
      '#abcde',
      '#abcdefg',
      '#abcdefabc',
      '#ggg',
      'rgb (1,2,3)',
      'rgb(1,2,3) x',
      'rgb(#fff)',
      'rgb("1")',
      'cmyk(1,2,3,4)',
      'red1',
      'dark-red',
      '',
      ' ',
      '0',
    ];
    for (const color of colors) {
      expect(pattern.test(color), JSON.stringify(color)).toBe(valid(node(color)));
    }
    for (const word of words) expect(pattern.test(word), word).toBe(true);
  });
});
