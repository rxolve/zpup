import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import * as inspect from '../inspect/src/index.ts';
import * as kit from '../kit/src/index.ts';
import * as core from '../src/index.ts';

// The script of the agent skill looks for the packages in the folder it is
// run in, where a test has none without a build. So the commands are run here
// through the function the script exports, with the source of the packages
// given in their place. Starting the file as a command is tested at the end,
// as far as it goes without packages.
const scriptFile = fileURLToPath(new URL('../skills/zpup/scripts/zpup.mjs', import.meta.url));
const referenceFile = fileURLToPath(new URL('../llms.txt', import.meta.url));

interface Packages {
  find(name: string): string | undefined;
  load(name: string): Promise<unknown>;
}

const { run } = (await import(scriptFile)) as {
  run: (args: string[], packages?: Packages) => Promise<number>;
};

const modules: Record<string, unknown> = {
  '@zpup/core': core,
  '@zpup/inspect': inspect,
  '@zpup/kit': kit,
};

/** The packages from source. `files` adds packages that are loaded from a file. */
function source(files: Record<string, string> = {}, without: string[] = []): Packages {
  return {
    find(name) {
      if (without.includes(name)) return undefined;
      if (name === '@zpup/core/package.json') {
        return fileURLToPath(new URL('../package.json', import.meta.url));
      }
      return name in modules ? name : files[name];
    },
    async load(name) {
      const file = files[name];
      return file === undefined ? modules[name] : import(pathToFileURL(file).href);
    },
  };
}

/** Runs the script with these arguments and returns what it printed and ended with. */
async function zpup(args: string[], packages: Packages = source()) {
  const out: string[] = [];
  const err: string[] = [];
  const log = vi.spyOn(console, 'log').mockImplementation((...parts) => {
    out.push(parts.join(' '));
  });
  const error = vi.spyOn(console, 'error').mockImplementation((...parts) => {
    err.push(parts.join(' '));
  });
  try {
    const code = await run(args, packages);
    return { code, out: out.join('\n'), err: err.join('\n') };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

/** Writes a scene to a new folder and returns its path and the folder. */
function sceneFile(scene: unknown, name = 'scene.json') {
  const dir = mkdtempSync(join(tmpdir(), 'zpup-skill-'));
  const file = join(dir, name);
  writeFileSync(file, typeof scene === 'string' ? scene : JSON.stringify(scene));
  return { dir, file };
}

/** The line of a report that says how much of each node shows. */
const shows = (out: string) => out.split('\n').filter((line) => line.startsWith('How much'));

const face = {
  width: 160,
  height: 160,
  children: [
    {
      type: 'group',
      id: 'head',
      children: [
        { type: 'dot', id: 'skull', stroke: 80, color: '#f4c95d' },
        { type: 'dot', id: 'left-eye', stroke: 10, color: '#222', translate: { x: -14, z: 40 } },
        { type: 'dot', id: 'right-eye', stroke: 10, color: '#222', translate: { x: 14, z: 40 } },
      ],
    },
  ],
};

/** Two balls of two colors, each half inside the other. */
const crossing = {
  width: 400,
  height: 400,
  children: [
    { type: 'dot', id: 'left', stroke: 160, color: '#e62', translate: { x: -30 } },
    { type: 'dot', id: 'right', stroke: 160, color: '#26e', translate: { x: 30 } },
  ],
};

describe('the script of the agent skill', () => {
  it('checks a scene without drawing it', async () => {
    const { dir, file } = sceneFile(face);
    expect(await zpup(['check', file])).toEqual({
      code: 0,
      out: 'The scene is valid.\n\nNo warnings.',
      err: '',
    });
    expect(existsSync(join(dir, 'scene.svg'))).toBe(false);
  });

  it('lists every problem of a scene that is not valid, and ends with 1', async () => {
    const { dir, file } = sceneFile({
      width: 100,
      height: 100,
      children: [
        { type: 'dot', colour: '#e62' },
        { type: 'sphere', stroke: 20 },
      ],
    });
    const checked = await zpup(['check', file]);
    expect(checked.code).toBe(1);
    expect(checked.out).toMatch(/^The scene has 2 problems\. Fix them and run again\.\n\n- /);
    expect(checked.out).toContain('Did you mean "color"?');
    expect(checked.out).toContain('For a sphere use a dot');

    const drawn = await zpup(['render', file]);
    expect(drawn.code).toBe(1);
    expect(drawn.out).toMatch(/^The scene has 2 problems\. Nothing was drawn\. Fix them/);
    expect(existsSync(join(dir, 'scene.svg'))).toBe(false);
  });

  it('draws the scene from each view and says what shows', async () => {
    const { dir, file } = sceneFile(face, 'face.json');
    const { code, out, err } = await zpup(['render', file, '--view', '0,0', '--view', '0,180']);
    expect(code).toBe(0);
    expect(err).toBe('');

    const first = join(dir, 'face-1.svg');
    const second = join(dir, 'face-2.svg');
    expect(out).toContain(`Wrote ${first} (160 by 160, `);
    expect(out).toContain('View: x 0, y 0, z 0.');
    expect(out).toContain(`Wrote ${second} (160 by 160, `);
    expect(out).toContain('View: x 0, y 180, z 0.');
    expect(out).toContain(
      'Space around the drawing, in pixels: left 40, right 40, top 40, bottom 40.',
    );
    expect(out).toMatch(/\n\nNo warnings\.$/);
    // The files hold the picture of their view, with the ids of the nodes in it.
    expect(readFileSync(first, 'utf8')).toContain('data-node="head left-eye"');
    expect(readFileSync(first, 'utf8')).toBe(
      core.renderSvg({ ...face, rotate: { x: 0, y: 0, z: 0 } } as core.Scene, { nodeIds: true }),
    );
    expect(readFileSync(second, 'utf8')).not.toBe(readFileSync(first, 'utf8'));

    // From the front everything shows. From behind the eyes are behind the
    // skull, and the line says so. The ids come in the order of the scene in
    // both, whatever is painted first.
    const [front, back] = shows(out);
    expect(front).toMatch(
      /^How much of each node with an id shows: head 100%, skull 9\d%, left-eye 100%, right-eye 100%\.$/,
    );
    expect(back).toBe(
      'How much of each node with an id shows: head 100%, skull 100%, left-eye 0% (hidden behind skull), right-eye 0% (hidden behind skull).',
    );
  });

  it('names what is in front of a part, the one that covers the most first', async () => {
    const card = (extra: object) => ({ type: 'rect', fill: true, stroke: 0, height: 60, ...extra });
    const { file } = sceneFile({
      width: 200,
      height: 120,
      children: [
        card({ id: 'card', width: 100, color: '#eee' }),
        card({ id: 'small', width: 20, color: '#26e', translate: { x: 40, z: 10 } }),
        card({ id: 'big', width: 50, color: '#e62', translate: { x: -25, z: 10 } }),
      ],
    });
    const { out } = await zpup(['render', file]);
    expect(shows(out)).toEqual([
      'How much of each node with an id shows: card 30% (behind big and small), small 100%, big 100%.',
    ]);
  });

  it('says so when what is in front has no id of its own', async () => {
    const hidden = { type: 'dot', id: 'eye', stroke: 10, color: '#222', translate: { z: -40 } };
    const cover = { type: 'dot', stroke: 80, color: '#f4c95d' };
    const inGroup = sceneFile({
      width: 160,
      height: 160,
      children: [{ type: 'group', id: 'head', children: [cover, hidden] }],
    });
    expect(shows((await zpup(['render', inGroup.file])).out)).toEqual([
      'How much of each node with an id shows: head 100%, eye 0% (hidden behind another shape in head).',
    ]);
    const alone = sceneFile({ width: 160, height: 160, children: [cover, hidden] });
    expect(shows((await zpup(['render', alone.file])).out)).toEqual([
      'How much of each node with an id shows: eye 0% (hidden behind a shape without an id).',
    ]);
    const noIds = sceneFile({ width: 160, height: 160, children: [cover] });
    expect(shows((await zpup(['render', noIds.file])).out)).toEqual([]);
    expect((await zpup(['render', noIds.file])).out).toContain(
      'No node that draws something has an id',
    );
  });

  it('does not call a line hidden that is too thin to be counted', async () => {
    // Seen straight on, the edges of a frame half a pixel wide fall between
    // the points that are counted. From a corner some of them are hit.
    const wall = { type: 'box', id: 'wall', width: 60, height: 40, depth: 44, color: '#f3e2c0' };
    const frame = (stroke: number) => ({
      type: 'rect',
      id: 'frame',
      width: 12,
      height: 12,
      stroke,
      color: '#222',
      translate: { z: 23 },
    });
    const thin = sceneFile({ width: 200, height: 200, children: [wall, frame(0.5)] });
    const [front, corner] = shows(
      (await zpup(['render', thin.file, '--view', '0,0', '--view', '-22,-40'])).out,
    );
    expect(front).toMatch(
      /^How much of each node with an id shows: wall \d+%, frame too thin to measure\.$/,
    );
    expect(corner).toMatch(/^How much of each node with an id shows: wall \d+%, frame 100%\.$/);
    // A line of one pixel is counted from the front as well.
    const wide = sceneFile({ width: 200, height: 200, children: [wall, frame(1)] });
    expect(shows((await zpup(['render', wide.file])).out)[0]).toMatch(/, frame 100%\.$/);
  });

  it('says where the drawing is cut off', async () => {
    const { file } = sceneFile({
      width: 160,
      height: 160,
      children: [{ type: 'dot', id: 'ball', stroke: 80, translate: { x: 60, y: -70 } }],
    });
    const { out } = await zpup(['render', file]);
    expect(out).toContain(
      'Space around the drawing, in pixels: left 100, right -20, top -30, bottom 110. It is cut off at the right by 20 and the top by 30.',
    );
  });

  it('lists the warnings, and ends with 1 for them only when asked to be strict', async () => {
    const { file } = sceneFile(crossing);
    const plain = await zpup(['render', file]);
    expect(plain.code).toBe(0);
    expect(plain.out).toContain(
      '\n\n1 warning (the scene is valid, but these are probably not intended):\n- scene.children[0] (in node "left"): expected shapes that do not pass through each other, received a shape that passes through "right".',
    );
    expect((await zpup(['render', file, '--strict'])).code).toBe(1);
    expect((await zpup(['check', file, '--strict'])).code).toBe(1);
    expect((await zpup(['check', file])).code).toBe(0);
  });

  it('writes to the file --out names, numbered when there are several views', async () => {
    const { dir, file } = sceneFile(face);
    const out = join(dir, 'pictures.svg');
    await zpup(['render', file, '--out', out]);
    expect(existsSync(out)).toBe(true);
    await zpup(['render', file, '--out', out, '--view', '-15,30', '--view', '-15,150,10']);
    expect(existsSync(join(dir, 'pictures-1.svg'))).toBe(true);
    expect(readFileSync(join(dir, 'pictures-2.svg'), 'utf8')).toBe(
      core.renderSvg({ ...face, rotate: { x: -15, y: 150, z: 10 } } as core.Scene, {
        nodeIds: true,
      }),
    );
  });

  it('writes a PNG next to the SVG when the package that draws one is there', async () => {
    const resvg = createRequire(new URL('../mcp/package.json', import.meta.url)).resolve(
      '@resvg/resvg-js',
    );
    const { dir, file } = sceneFile({ ...face, width: 200 });
    const { code, out } = await zpup(
      ['render', file, '--png', '256'],
      source({ '@resvg/resvg-js': resvg }),
    );
    expect(code).toBe(0);
    expect(out).toContain(`Wrote ${join(dir, 'scene.svg')} (200 by 160, `);
    expect(out).toContain(` and ${join(dir, 'scene.png')}. View: `);
    const png = readFileSync(join(dir, 'scene.png'));
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    // 256 on the longer side, which is the width here.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([256, 205]);
  });

  it('draws the SVG and says how to get a PNG when that package is not there', async () => {
    const { dir, file } = sceneFile(face);
    const { code, out } = await zpup(['render', file, '--png']);
    expect(code).toBe(0);
    expect(existsSync(join(dir, 'scene.svg'))).toBe(true);
    expect(existsSync(join(dir, 'scene.png'))).toBe(false);
    expect(out).toContain('No PNG was written: @resvg/resvg-js is not installed here.');
    expect(out).toContain('How much of each node with an id shows: head 100%');
  });

  it('writes a picture that turns', async () => {
    const { dir, file } = sceneFile(face, 'face.json');
    const { code, out } = await zpup(['spin', file, '--duration', '6']);
    expect(code).toBe(0);
    const spin = join(dir, 'face-spin.svg');
    expect(out).toContain(`Wrote ${spin} (160 by 160, `);
    expect(out).toContain('It turns about the vertical axis, once every 6 seconds.');
    expect(readFileSync(spin, 'utf8')).toBe(
      core.renderSpinSvg(face as core.Scene, { duration: 6 }),
    );
    expect((await zpup(['spin', file])).out).toContain('once every 8 seconds.');
  });

  it('prints the reference of the core that is installed', async () => {
    const written: string[] = [];
    const write = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    try {
      expect(await run(['reference'], source())).toBe(0);
    } finally {
      write.mockRestore();
    }
    expect(written.join('')).toBe(readFileSync(referenceFile, 'utf8'));
  });

  it('ends with 2 and says why for a mistake in the command or its input', async () => {
    const { dir, file } = sceneFile(face);
    const stopped = async (args: string[], packages?: Packages) => {
      const { code, out, err } = await zpup(args, packages);
      expect([code, out], args.join(' ')).toEqual([2, '']);
      return err;
    };
    expect(await stopped([])).toMatch(/^Usage:\n {2}zpup\.mjs reference\n/);
    expect(await stopped(['draw', file])).toMatch(/^Usage:/);
    expect(await stopped(['render'])).toMatch(/^Usage:/);
    expect(await stopped(['check', file, 'more.json'])).toMatch(/^Usage:/);
    expect(await stopped(['check', file, '--nope'])).toMatch(/^Unknown option --nope\.\n\nUsage:/);
    expect(await stopped(['render', file, '--view'])).toMatch(/^--view needs a value\./);
    expect(await stopped(['render', file, '--view', '10'])).toBe(
      '--view: expected two or three numbers such as -15,30, received "10".',
    );
    expect(await stopped(['render', file, '--view', '10,x'])).toContain('received "10,x"');
    expect(await stopped(['render', file, '--out', join(dir, 'face.png')])).toContain(
      '--out: expected a path ending in .svg',
    );
    expect(await stopped(['render', file, '--png', '32'])).toBe(
      '--png: expected a size from 64 to 1024, received 32.',
    );
    expect(await stopped(['spin', file, '--duration', 'slow'])).toBe(
      '--duration: expected a number of seconds, received "slow".',
    );
    // What the library says about an option is passed on.
    expect(await stopped(['spin', file, '--duration', '0.01'])).toContain('duration');
    expect(await stopped(['check', join(dir, 'none.json')])).toMatch(/^Cannot read .*none\.json: /);
    const notJson = sceneFile('{ "width": 100,', 'broken.json');
    expect(await stopped(['check', notJson.file])).toMatch(/broken\.json is not JSON: /);
    // Nothing was written by any of them.
    expect(existsSync(join(dir, 'scene.svg'))).toBe(false);
    expect(existsSync(join(dir, 'scene-spin.svg'))).toBe(false);

    // A package that is not there is named, with the command that installs it.
    for (const name of ['@zpup/core', '@zpup/inspect', '@zpup/kit']) {
      expect(await stopped(['render', file], source({}, [name]))).toMatch(
        new RegExp(
          `^${name} is not installed in .*\\. Run: npm install @zpup/core @zpup/inspect @zpup/kit$`,
        ),
      );
    }
    expect(await stopped(['reference'], source({}, ['@zpup/core/package.json']))).toMatch(
      /^@zpup\/core is not installed in /,
    );
    // `check` needs the core only.
    expect((await zpup(['check', file], source({}, ['@zpup/inspect', '@zpup/kit']))).code).toBe(0);
  });

  it('runs when it is started as a command, also through a link to it', () => {
    // Without packages: a folder of its own, where the script finds none.
    const { dir } = sceneFile(face);
    const start = (script: string, ...args: string[]) =>
      spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });

    const usage = start(scriptFile);
    expect(usage.status).toBe(2);
    expect(usage.stdout).toBe('');
    expect(usage.stderr).toMatch(/^Usage:\n {2}zpup\.mjs reference\n/);

    const check = start(scriptFile, 'check', 'scene.json');
    expect(check.status).toBe(2);
    expect(check.stderr).toMatch(
      /^@zpup\/core is not installed in .*\. Run: npm install @zpup\/core @zpup\/inspect @zpup\/kit\n$/,
    );

    // A skill installed for every project is often a link to one copy.
    const link = join(dir, 'linked.mjs');
    symlinkSync(scriptFile, link);
    const linked = start(link, 'check', 'scene.json');
    expect(linked.status).toBe(2);
    expect(linked.stderr).toBe(check.stderr);
  });
});
