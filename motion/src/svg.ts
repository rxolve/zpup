/**
 * Reads and writes the SVG that `@zpup/core` and this package write: elements
 * with double-quoted attributes, and text only inside a `<title>`. It is not
 * a general XML reader.
 */

/** One element of a picture. */
export interface SvgElement {
  tag: string;
  /** Attribute values as they are written, still escaped. */
  attributes: Record<string, string>;
  children: SvgElement[];
  /** The text in it, still escaped. Only a `<title>` has any. */
  text: string;
}

/** A picture taken apart: what `renderSvg` wrote, by what each part is for. */
export interface Picture {
  /** The attributes of the `<svg>` element. */
  attributes: Record<string, string>;
  title: SvgElement | undefined;
  /** The rectangle of the background color. */
  background: SvgElement | undefined;
  /** The gradients of soft and cel shading. */
  defs: SvgElement[];
  /** What is drawn, in paint order. */
  shapes: SvgElement[];
}

const TOKEN = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;
const ATTRIBUTE = /([\w:.-]+)="([^"]*)"/g;

/**
 * The `<svg>` element of an SVG document, with everything in it.
 * @throws {SyntaxError} when the text is not SVG as this library writes it.
 */
export function readSvg(svg: string): SvgElement {
  if (typeof svg !== 'string') {
    throw new TypeError(`svg: expected the text of an SVG picture, received ${typeof svg}.`);
  }
  const top: SvgElement = { tag: '', attributes: {}, children: [], text: '' };
  const open = [top];
  let at = 0;
  for (const m of svg.matchAll(TOKEN)) {
    if (m.index !== at) break;
    at += m[0].length;
    const current = open[open.length - 1] as SvgElement;
    const [, closing, tag, attributes, empty, text] = m;
    if (text !== undefined) {
      if (text.trim() !== '') current.text += text;
    } else if (closing === '/') {
      if (open.length < 2 || current.tag !== tag) {
        throw new SyntaxError(`svg: "</${tag}>" at ${m.index} closes nothing that is open.`);
      }
      open.pop();
    } else {
      const element: SvgElement = { tag: tag as string, attributes: {}, children: [], text: '' };
      for (const a of (attributes as string).matchAll(ATTRIBUTE)) {
        element.attributes[a[1] as string] = a[2] as string;
      }
      current.children.push(element);
      if (empty !== '/') open.push(element);
    }
  }
  const root = top.children[0];
  if (at !== svg.length) {
    throw new SyntaxError(
      `svg: cannot read "${svg.slice(at, at + 24)}" at ${at}. This reads the SVG that renderSvg and the functions of this package write, not any SVG.`,
    );
  }
  if (open.length !== 1 || top.children.length !== 1 || root?.tag !== 'svg') {
    throw new SyntaxError('svg: expected one <svg> element with everything in it closed.');
  }
  return root;
}

/** The element as SVG text. */
export function writeSvg(element: SvgElement): string {
  let out = `<${element.tag}`;
  for (const name in element.attributes) out += ` ${name}="${element.attributes[name]}"`;
  if (element.children.length === 0 && element.text === '') return `${out}/>`;
  return `${out}>${element.text}${element.children.map(writeSvg).join('')}</${element.tag}>`;
}

/** A picture that `renderSvg` wrote, taken apart. */
export function readPicture(svg: string): Picture {
  const root = readSvg(svg);
  const rest = [...root.children];
  // In this order, each only when the scene has it. A drawn shape is never a <rect>.
  const title = rest[0]?.tag === 'title' ? rest.shift() : undefined;
  const background = rest[0]?.tag === 'rect' ? rest.shift() : undefined;
  const defs = rest[0]?.tag === 'defs' ? (rest.shift() as SvgElement).children : [];
  return { attributes: root.attributes, title, background, defs, shapes: rest };
}

/**
 * Collects the gradients of several pictures, each once. Their ids say what
 * they are, so the same id is the same gradient in every picture.
 */
export class Defs {
  private readonly made = new Map<string, string>();

  add(defs: readonly SvgElement[]): void {
    for (const def of defs) {
      const text = writeSvg(def);
      this.made.set(def.attributes.id ?? text, text);
    }
  }

  /** The gradients, each as one line. */
  all(): string[] {
    return [...this.made.values()];
  }

  /** The `<defs>` element as lines, or nothing when there is no gradient. */
  lines(): string[] {
    return this.made.size === 0 ? [] : ['<defs>', ...this.made.values(), '</defs>'];
  }
}

/** The opening `<svg>` tag of a picture, and its title when it has one. */
export function head(picture: Picture): string[] {
  let tag = '<svg';
  for (const name in picture.attributes) tag += ` ${name}="${picture.attributes[name]}"`;
  const lines = [`${tag}>`];
  if (picture.title) lines.push(writeSvg(picture.title));
  return lines;
}

/** A number with at most `digits` decimals, no trailing zeros and no negative zero. */
export function number(value: number, digits = 2): string {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return rounded === 0 ? '0' : String(rounded);
}

/** The text an escaped attribute value or text stands for. */
export function unescapeXml(text: string): string {
  return text.includes('&')
    ? text
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')
    : text;
}

/** A name that can be an id in a document and a key in an object that keeps its order. */
export const NAME = /^[A-Za-z_][\w-]*$/;

/**
 * The named scenes of a record, in the order they were written.
 * @throws {RangeError} when there is none or a name cannot be used.
 */
export function named<T>(record: Record<string, T>, what: string): [string, T][] {
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    throw new TypeError(
      `${what}: expected an object of scenes by name, such as { stand: scene }, received ${Array.isArray(record) ? 'a list' : record === null ? 'null' : typeof record}.`,
    );
  }
  const entries = Object.entries(record);
  if (entries.length === 0) throw new RangeError(`${what}: expected at least one scene.`);
  for (const [name] of entries) {
    if (!NAME.test(name)) {
      throw new RangeError(
        `${what}: the name "${name}" cannot be used. A name starts with a letter or "_" and has only letters, digits, "_" and "-".`,
      );
    }
  }
  return entries;
}
