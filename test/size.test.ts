import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * What a program pays for the library: the bytes of a bundle that imports a
 * function from it, minified. The first number is the one every caller pays,
 * so it has a ceiling. A change that goes over it has to raise the ceiling
 * here, where it is seen and can be weighed.
 */
const CEILING = 60_000;

interface Bundler {
  rolldown(options: object): Promise<{
    generate(options: object): Promise<{ output: [{ code: string }] }>;
  }>;
}

// The bundler the test runner is built on, found through it, so that the
// check needs no dependency of its own.
const here = createRequire(import.meta.url);
const vite = createRequire(here.resolve('vitest/package.json')).resolve('vite/package.json');
const { rolldown } = (await import(
  pathToFileURL(createRequire(vite).resolve('rolldown')).href
)) as Bundler;

const index = fileURLToPath(new URL('../src/index.ts', import.meta.url));

/** The minified size of a program that uses these exports of the library. */
async function size(names: string): Promise<number> {
  const bundle = await rolldown({
    input: 'entry',
    logLevel: 'silent',
    plugins: [
      {
        name: 'entry',
        resolveId: (id: string) => (id === 'entry' ? '\0entry' : null),
        load: (id: string) =>
          id === '\0entry' ? `export { ${names} } from ${JSON.stringify(index)};` : null,
      },
    ],
  });
  const { output } = await bundle.generate({ format: 'esm', minify: true });
  return output[0].code.length;
}

describe('the size of a bundle', () => {
  it('stays under the ceiling for renderSvg alone', async () => {
    const bytes = await size('renderSvg');
    expect(bytes).toBeLessThanOrEqual(CEILING);
    // A ceiling far above the size would hold nothing.
    expect(bytes).toBeGreaterThan(CEILING * 0.9);
  });

  it('leaves out what a program does not import', async () => {
    const still = await size('renderSvg');
    // The turning animation and the warnings are in the package, and a
    // program pays for them only when it imports them.
    expect((await size('renderSvg, renderSpinSvg')) - still).toBeGreaterThan(10_000);
    expect((await size('renderSvg, checkSceneWarnings')) - still).toBeGreaterThan(5_000);
    expect(await size('checkScene')).toBeLessThan(still / 2);
  });
});
