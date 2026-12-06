#!/usr/bin/env node
/**
 * Checks and draws a Zpup scene from a JSON file, and says in words what the
 * picture shows, for an agent that cannot look at it.
 *
 * The packages are read from the folder the command is run in, not from the
 * folder this file is in, so one copy of the skill serves every project.
 *
 * Ends with 0 when the work was done, 1 when the scene is not valid (or has
 * warnings, with --strict), and 2 when the command or its input is wrong.
 */
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const INSTALL = 'npm install @zpup/core @zpup/inspect @zpup/kit';

const USAGE = `Usage:
  zpup.mjs reference
      Prints how to write a scene, from the installed @zpup/core.
  zpup.mjs check <scene.json> [--strict]
      Lists every error and warning. Draws nothing.
  zpup.mjs render <scene.json> [--out <file.svg>] [--view <x,y[,z]>]... [--png [<size>]] [--strict]
      Draws the scene and says what shows. Each --view is an angle in degrees
      used in place of the scene's own "rotate".
  zpup.mjs spin <scene.json> [--out <file.svg>] [--duration <seconds>]
      Writes an SVG that turns the scene forever.

<scene.json> may be - to read the scene from standard input.
Run it in the folder where the packages are installed: ${INSTALL}`;

/** Ends the run with a message for a mistake in the command, its input or the set-up. */
class Stop extends Error {}

const here = createRequire(join(process.cwd(), 'package.json'));

/**
 * The packages installed in the working folder. Every command takes them as
 * `packages`, so that a test can give the source of the packages in their place.
 */
const installed = {
  /** Where a module of a package is, or nothing. */
  find(name) {
    try {
      return here.resolve(name);
    } catch {
      return undefined;
    }
  },
  /** The package, loaded. */
  load(name) {
    return import(pathToFileURL(this.find(name)).href);
  },
};

function missing(name) {
  return new Stop(`${name} is not installed in ${process.cwd()}. Run: ${INSTALL}`);
}

async function load(packages, name) {
  if (!packages.find(name)) throw missing(name);
  return packages.load(name);
}

/** Splits the arguments into the words and the options that follow them. */
function parse(args) {
  const words = [];
  const options = { view: [] };
  const takes = { out: 1, view: 1, duration: 1, png: 0, strict: 0 };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-' || !arg.startsWith('-')) {
      words.push(arg);
      continue;
    }
    const name = arg.replace(/^--?/, '');
    if (!(name in takes)) throw new Stop(`Unknown option ${arg}.\n\n${USAGE}`);
    const next = args[i + 1];
    if (name === 'png') {
      // The size is optional: "--png 256" or "--png" alone.
      if (next !== undefined && /^\d+$/.test(next)) {
        options.png = Number(next);
        i++;
      } else options.png = 512;
    } else if (takes[name] === 0) {
      options[name] = true;
    } else {
      if (next === undefined) throw new Stop(`${arg} needs a value.\n\n${USAGE}`);
      if (name === 'view') options.view.push(next);
      else options[name] = next;
      i++;
    }
  }
  return { words, options };
}

function readScene(file) {
  let text;
  try {
    text = readFileSync(file === '-' ? 0 : file, 'utf8');
  } catch (error) {
    throw new Stop(`Cannot read ${file}: ${error.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Stop(`${file} is not JSON: ${error.message}`);
  }
}

/** An angle written as "x,y" or "x,y,z", in degrees. */
function parseView(text) {
  const parts = text.split(',').map((part) => part.trim());
  const numbers = parts.map(Number);
  if (
    parts.length < 2 ||
    parts.length > 3 ||
    parts.some((p) => p === '') ||
    numbers.some((n) => !Number.isFinite(n))
  ) {
    throw new Stop(`--view: expected two or three numbers such as -15,30, received "${text}".`);
  }
  const [x, y, z = 0] = numbers;
  return { x, y, z };
}

function count(n, one, many = `${one}s`) {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

function kb(chars) {
  return chars < 1000 ? `${chars} B` : `${(chars / 1000).toFixed(1)} KB`;
}

function list(issues) {
  return issues.map((issue) => `- ${issue.message}`).join('\n');
}

/** Prints the errors of a scene. Returns whether it is valid. */
function reportErrors(core, scene, drawing = true) {
  const errors = core.checkScene(scene);
  if (errors.length === 0) return true;
  const fix = `Fix ${errors.length === 1 ? 'it' : 'them'} and run again.`;
  console.log(
    `The scene has ${count(errors.length, 'problem')}.${drawing ? ' Nothing was drawn.' : ''} ${fix}\n\n${list(errors)}`,
  );
  return false;
}

/** Prints the warnings of every scene once. Returns how many there are. */
function reportWarnings(core, scenes) {
  const seen = new Map();
  for (const scene of scenes) {
    for (const warning of core.checkSceneWarnings(scene)) seen.set(warning.message, warning);
  }
  if (seen.size === 0) {
    console.log('\nNo warnings.');
    return 0;
  }
  console.log(
    `\n${count(seen.size, 'warning')} (the scene is valid, but these are probably not intended):\n${list([...seen.values()])}`,
  );
  return seen.size;
}

/** How much empty space is left around what a scene draws, and where it is cut off. */
function framing(kit, scene) {
  const box = kit.sceneBounds(scene);
  if (!box) return 'Nothing is drawn.';
  const sides = [
    ['left', box.x],
    ['right', scene.width - (box.x + box.width)],
    ['top', box.y],
    ['bottom', scene.height - (box.y + box.height)],
  ];
  const margins = sides.map(([name, space]) => `${name} ${Math.round(space)}`).join(', ');
  const cut = sides.filter(([, space]) => space < -0.5);
  const cutText =
    cut.length === 0
      ? ''
      : ` It is cut off at the ${cut.map(([name, space]) => `${name} by ${Math.round(-space)}`).join(' and the ')}.`;
  return `Space around the drawing, in pixels: ${margins}.${cutText}`;
}

const MOST_IDS = 40;

/** Below this part of a node showing, the report names what is in front of it. */
const PARTLY_HIDDEN = 0.9;

/** Every id of a scene, in the order the nodes are written. */
function idsOf(scene) {
  const ids = [];
  const walk = (node) => {
    if (typeof node.id === 'string' && !ids.includes(node.id)) ids.push(node.id);
    for (const child of node.children ?? []) walk(child);
  };
  for (const child of scene.children) walk(child);
  return ids;
}

/**
 * The parts in front of a node, the one that covers the most of it first.
 * Points are sampled over the node's box. Where the node draws and another
 * part shows, that part is counted, by the outermost of its ids that is not
 * around the node too: a head is named for the skull in it.
 */
function inFront(inspect, frame, id, bounds) {
  const items = frame.items.filter((item) => item.nodePath.includes(id));
  const path = items[0]?.nodePath ?? [];
  const around = path.slice(0, path.indexOf(id));
  const own = { ...frame, items };
  const counts = new Map();
  const steps = 12;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const x = bounds.x + ((i + 0.5) / steps) * bounds.width;
      const y = bounds.y + ((j + 0.5) / steps) * bounds.height;
      if (!inspect.nodeAt(own, x, y)) continue;
      const top = inspect.nodeAt(frame, x, y);
      if (!top || top.includes(id)) continue;
      const name =
        top.find((part) => !around.includes(part)) ??
        (around.length > 0 ? `another shape in ${around.at(-1)}` : 'a shape without an id');
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name]) => name);
}

/** How much of each node with an id shows, as one line. */
function showing(core, inspect, scene) {
  const frame = core.compileScene(scene);
  const nodes = inspect.inspectFrame(frame);
  if (nodes.size === 0) {
    return 'No node that draws something has an id, so nothing is said about what shows. Give the parts that matter an "id".';
  }
  // The frame is in paint order, which changes with the view. The scene's order does not.
  const order = idsOf(scene);
  const listed = [...nodes].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  const parts = listed.slice(0, MOST_IDS).map(([id, report]) => {
    // A line thinner than a cell can fall between the points that are counted. Nothing is known about it then.
    if (report.drawn === 0) return `${id} too thin to measure`;
    const percent = Math.round(report.fraction * 100);
    if (report.fraction >= PARTLY_HIDDEN) return `${id} ${percent}%`;
    const front = inFront(inspect, frame, id, report.bounds);
    const behind = front.length === 0 ? '' : `behind ${front.join(' and ')}`;
    if (report.visible === 0) return `${id} 0% (hidden${behind && ` ${behind}`})`;
    return behind ? `${id} ${percent}% (${behind})` : `${id} ${percent}%`;
  });
  const more = nodes.size > MOST_IDS ? `, and ${nodes.size - MOST_IDS} more` : '';
  return `How much of each node with an id shows: ${parts.join(', ')}${more}.`;
}

function viewLabel(view) {
  return `x ${view.x ?? 0}, y ${view.y ?? 0}, z ${view.z ?? 0}`;
}

/** The file for one of several pictures: "cat.svg" is "cat-2.svg" for the second. */
function numbered(file, index, total) {
  if (total === 1) return file;
  const ext = extname(file);
  return `${file.slice(0, file.length - ext.length)}-${index + 1}${ext}`;
}

function outFile(sceneFile, options, suffix = '') {
  if (options.out) {
    if (extname(options.out).toLowerCase() !== '.svg') {
      throw new Stop(`--out: expected a path ending in .svg, received "${options.out}".`);
    }
    return resolve(options.out);
  }
  if (sceneFile === '-') return resolve(`scene${suffix}.svg`);
  const ext = extname(sceneFile);
  return resolve(`${sceneFile.slice(0, sceneFile.length - ext.length)}${suffix}.svg`);
}

/** Writes a PNG next to an SVG when the package that draws one is installed. */
async function writePng(packages, svg, svgFile, size) {
  if (!packages.find('@resvg/resvg-js')) return undefined;
  const { Resvg } = await packages.load('@resvg/resvg-js');
  const font = { loadSystemFonts: false };
  const probe = new Resvg(svg, { font });
  const fitTo =
    probe.width >= probe.height ? { mode: 'width', value: size } : { mode: 'height', value: size };
  // White behind a scene without a background, which a viewer may show as black.
  const png = new Resvg(svg, { font, fitTo, background: '#ffffff' }).render().asPng();
  const pngFile = `${svgFile.slice(0, -4)}.png`;
  writeFileSync(pngFile, png);
  return pngFile;
}

async function reference(packages) {
  const manifest = packages.find('@zpup/core/package.json');
  if (!manifest) throw missing('@zpup/core');
  process.stdout.write(readFileSync(join(dirname(manifest), 'llms.txt'), 'utf8'));
  return 0;
}

async function check(packages, sceneFile, options) {
  const core = await load(packages, '@zpup/core');
  const scene = readScene(sceneFile);
  if (!reportErrors(core, scene, false)) return 1;
  console.log('The scene is valid.');
  const warnings = reportWarnings(core, [scene]);
  return options.strict && warnings > 0 ? 1 : 0;
}

async function render(packages, sceneFile, options) {
  const [core, inspect, kit] = await Promise.all([
    load(packages, '@zpup/core'),
    load(packages, '@zpup/inspect'),
    load(packages, '@zpup/kit'),
  ]);
  const views = options.view.map(parseView);
  if (options.png !== undefined && (options.png < 64 || options.png > 1024)) {
    throw new Stop(`--png: expected a size from 64 to 1024, received ${options.png}.`);
  }
  const file = outFile(sceneFile, options);
  const scene = readScene(sceneFile);
  if (!reportErrors(core, scene)) return 1;

  const scenes = views.length === 0 ? [scene] : views.map((rotate) => ({ ...scene, rotate }));
  let pngMissing = false;
  for (const [i, s] of scenes.entries()) {
    const svg = core.renderSvg(s, { nodeIds: true });
    const svgFile = numbered(file, i, scenes.length);
    writeFileSync(svgFile, svg);
    const wrote = [`${svgFile} (${s.width} by ${s.height}, ${kb(svg.length)})`];
    if (options.png !== undefined) {
      const pngFile = await writePng(packages, svg, svgFile, options.png);
      if (pngFile) wrote.push(pngFile);
      else pngMissing = true;
    }
    if (i > 0) console.log('');
    console.log(`Wrote ${wrote.join(' and ')}. View: ${viewLabel(s.rotate ?? {})}.`);
    console.log(framing(kit, s));
    console.log(showing(core, inspect, s));
  }
  if (pngMissing) {
    console.log(
      '\nNo PNG was written: @resvg/resvg-js is not installed here. The lines above say what a picture would show. To look at it, run: npm install @resvg/resvg-js',
    );
  }
  const warnings = reportWarnings(core, scenes);
  return options.strict && warnings > 0 ? 1 : 0;
}

async function spin(packages, sceneFile, options) {
  const core = await load(packages, '@zpup/core');
  const spinOptions = {};
  if (options.duration !== undefined) {
    const seconds = Number(options.duration);
    if (!Number.isFinite(seconds)) {
      throw new Stop(`--duration: expected a number of seconds, received "${options.duration}".`);
    }
    spinOptions.duration = seconds;
  }
  const file = outFile(sceneFile, options, '-spin');
  const scene = readScene(sceneFile);
  if (!reportErrors(core, scene)) return 1;
  let svg;
  try {
    svg = core.renderSpinSvg(scene, spinOptions);
  } catch (error) {
    if (error instanceof core.ZpupValidationError) throw new Stop(error.message);
    throw error;
  }
  writeFileSync(file, svg);
  console.log(
    `Wrote ${file} (${scene.width} by ${scene.height}, ${kb(svg.length)}). It turns about the vertical axis, once every ${spinOptions.duration ?? 8} seconds.`,
  );
  reportWarnings(core, [scene]);
  return 0;
}

async function main(args, packages) {
  const { words, options } = parse(args);
  const [command, sceneFile, ...rest] = words;
  if (command === 'reference' && sceneFile === undefined) return reference(packages);
  const commands = { check, render, spin };
  if (!(command in commands) || sceneFile === undefined || rest.length > 0) {
    throw new Stop(USAGE);
  }
  return commands[command](packages, sceneFile, options);
}

/**
 * Does what the arguments of a command line ask and returns the number to end
 * with. A mistake in the command, its input or the set-up is printed, and is 2.
 */
export async function run(args, packages = installed) {
  try {
    return await main(args, packages);
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    console.error(error.message);
    return 2;
  }
}

/** Whether this file was started as a command, and not imported by a test. */
function startedAsCommand() {
  if (typeof import.meta.main === 'boolean') return import.meta.main;
  // Node before 22.18 does not say. There, the path Node was started with is
  // this file once links are followed, as they are for the address of a module.
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (startedAsCommand()) process.exitCode = await run(process.argv.slice(2));
