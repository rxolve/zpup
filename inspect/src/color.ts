/**
 * How colors look, to an eye with normal color vision and to the three
 * common kinds of eye that see fewer: one that lacks the cones for long
 * waves (protan), for middle waves (deutan) or for short waves (tritan).
 *
 * A color is read as `@zpup/core` reads it to shade a face: hex, `rgb()`,
 * `hsl()` and the CSS names. It is then taken to linear light, changed by
 * the matrix of Machado, Oliveira and Fernandes (2009) for the kind of
 * vision at full severity, and measured in Oklab, where equal distances
 * look about equally large.
 */

/** A kind of color vision. */
export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan';

/** The kinds of color vision, the usual one first. */
export const VISIONS: readonly Vision[] = ['normal', 'protan', 'deutan', 'tritan'];

/** Red, green and blue from 0 to 255, and alpha from 0 to 1. */
interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** CSS named colors as six hex digits, as in `@zpup/core`. */
const NAMED =
  'aliceblue:f0f8ff,antiquewhite:faebd7,aqua:00ffff,aquamarine:7fffd4,azure:f0ffff,beige:f5f5dc,' +
  'bisque:ffe4c4,black:000000,blanchedalmond:ffebcd,blue:0000ff,blueviolet:8a2be2,brown:a52a2a,' +
  'burlywood:deb887,cadetblue:5f9ea0,chartreuse:7fff00,chocolate:d2691e,coral:ff7f50,' +
  'cornflowerblue:6495ed,cornsilk:fff8dc,crimson:dc143c,cyan:00ffff,darkblue:00008b,' +
  'darkcyan:008b8b,darkgoldenrod:b8860b,darkgray:a9a9a9,darkgreen:006400,darkgrey:a9a9a9,' +
  'darkkhaki:bdb76b,darkmagenta:8b008b,darkolivegreen:556b2f,darkorange:ff8c00,' +
  'darkorchid:9932cc,darkred:8b0000,darksalmon:e9967a,darkseagreen:8fbc8f,darkslateblue:483d8b,' +
  'darkslategray:2f4f4f,darkslategrey:2f4f4f,darkturquoise:00ced1,darkviolet:9400d3,' +
  'deeppink:ff1493,deepskyblue:00bfff,dimgray:696969,dimgrey:696969,dodgerblue:1e90ff,' +
  'firebrick:b22222,floralwhite:fffaf0,forestgreen:228b22,fuchsia:ff00ff,gainsboro:dcdcdc,' +
  'ghostwhite:f8f8ff,gold:ffd700,goldenrod:daa520,gray:808080,green:008000,greenyellow:adff2f,' +
  'grey:808080,honeydew:f0fff0,hotpink:ff69b4,indianred:cd5c5c,indigo:4b0082,ivory:fffff0,' +
  'khaki:f0e68c,lavender:e6e6fa,lavenderblush:fff0f5,lawngreen:7cfc00,lemonchiffon:fffacd,' +
  'lightblue:add8e6,lightcoral:f08080,lightcyan:e0ffff,lightgoldenrodyellow:fafad2,' +
  'lightgray:d3d3d3,lightgreen:90ee90,lightgrey:d3d3d3,lightpink:ffb6c1,lightsalmon:ffa07a,' +
  'lightseagreen:20b2aa,lightskyblue:87cefa,lightslategray:778899,lightslategrey:778899,' +
  'lightsteelblue:b0c4de,lightyellow:ffffe0,lime:00ff00,limegreen:32cd32,linen:faf0e6,' +
  'magenta:ff00ff,maroon:800000,mediumaquamarine:66cdaa,mediumblue:0000cd,mediumorchid:ba55d3,' +
  'mediumpurple:9370db,mediumseagreen:3cb371,mediumslateblue:7b68ee,mediumspringgreen:00fa9a,' +
  'mediumturquoise:48d1cc,mediumvioletred:c71585,midnightblue:191970,mintcream:f5fffa,' +
  'mistyrose:ffe4e1,moccasin:ffe4b5,navajowhite:ffdead,navy:000080,oldlace:fdf5e6,olive:808000,' +
  'olivedrab:6b8e23,orange:ffa500,orangered:ff4500,orchid:da70d6,palegoldenrod:eee8aa,' +
  'palegreen:98fb98,paleturquoise:afeeee,palevioletred:db7093,papayawhip:ffefd5,' +
  'peachpuff:ffdab9,peru:cd853f,pink:ffc0cb,plum:dda0dd,powderblue:b0e0e6,purple:800080,' +
  'rebeccapurple:663399,red:ff0000,rosybrown:bc8f8f,royalblue:4169e1,saddlebrown:8b4513,' +
  'salmon:fa8072,sandybrown:f4a460,seagreen:2e8b57,seashell:fff5ee,sienna:a0522d,silver:c0c0c0,' +
  'skyblue:87ceeb,slateblue:6a5acd,slategray:708090,slategrey:708090,snow:fffafa,' +
  'springgreen:00ff7f,steelblue:4682b4,tan:d2b48c,teal:008080,thistle:d8bfd8,tomato:ff6347,' +
  'turquoise:40e0d0,violet:ee82ee,wheat:f5deb3,white:ffffff,whitesmoke:f5f5f5,yellow:ffff00,' +
  'yellowgreen:9acd32';

let names: Map<string, string> | undefined;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A color as numbers, or undefined for one this cannot read, such as `oklch()` or `currentColor`. */
export function readColor(input: string): Rgba | undefined {
  if (typeof input !== 'string') return undefined;
  const text = input.trim().toLowerCase();
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  names ??= new Map(NAMED.split(',').map((pair) => pair.split(':') as [string, string]));
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1] ?? names.get(text);
  if (hex !== undefined) {
    const full = hex.length <= 4 ? hex.replace(/./g, '$&$&') : hex;
    if (full.length !== 6 && full.length !== 8) return undefined;
    const byte = (i: number) => Number.parseInt(full.slice(i, i + 2), 16);
    return { r: byte(0), g: byte(2), b: byte(4), a: full.length === 8 ? byte(6) / 255 : 1 };
  }
  const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(text);
  if (!fn) return undefined;
  const parts = (fn[2] as string)
    .replace(/\s*\/\s*/, ' / ')
    .split(/\s*,\s*|\s+/)
    .filter((part) => part !== '' && part !== '/');
  if (parts.length !== 3 && parts.length !== 4) return undefined;
  const value = (part: string, scale: number) => {
    const n = Number.parseFloat(part);
    if (!Number.isFinite(n)) return Number.NaN;
    return part.endsWith('%') ? (n / 100) * scale : n;
  };
  const [p0, p1, p2] = parts as [string, string, string];
  const a = parts[3] === undefined ? 1 : value(parts[3], 1);
  let rgb: [number, number, number];
  if ((fn[1] as string).startsWith('rgb')) {
    rgb = [value(p0, 255), value(p1, 255), value(p2, 255)];
  } else {
    const h = (((Number.parseFloat(p0) % 360) + 360) % 360) / 60;
    const s = clamp(value(p1, 1), 0, 1);
    const l = clamp(value(p2, 1), 0, 1);
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h % 2) - 1));
    const m = l - c / 2;
    const [r, g, b] = (
      [
        [c, x, 0],
        [x, c, 0],
        [0, c, x],
        [0, x, c],
        [x, 0, c],
        [c, 0, x],
      ] as const
    )[Math.min(5, Math.floor(h))] ?? [Number.NaN, Number.NaN, Number.NaN];
    rgb = [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }
  if (![...rgb, a].every(Number.isFinite)) return undefined;
  return {
    r: clamp(rgb[0], 0, 255),
    g: clamp(rgb[1], 0, 255),
    b: clamp(rgb[2], 0, 255),
    a: clamp(a, 0, 1),
  };
}

type Triple = readonly [number, number, number];

/**
 * What an eye of each kind sees, as a matrix on linear red, green and blue:
 * Machado, Oliveira and Fernandes, "A Physiologically-based Model for
 * Simulation of Color Vision Deficiency" (2009), the matrices for severity 1.
 */
const SEEN: Readonly<Record<Exclude<Vision, 'normal'>, readonly [Triple, Triple, Triple]>> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

/** From a channel of 0 to 255 to linear light of 0 to 1. */
const toLinear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** From linear light of 0 to 1 to a channel of 0 to 255. */
const fromLinear = (light: number): number =>
  255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055);

function checked(vision: Vision): Vision {
  if (!VISIONS.includes(vision)) {
    const received = typeof vision === 'string' ? `"${vision}"` : String(vision);
    throw new RangeError(
      `vision: expected "normal", "protan", "deutan" or "tritan", received ${received}.`,
    );
  }
  return vision;
}

/** The linear light a color sends to an eye of the given kind, each part from 0 to 1. */
function light(color: Rgba, vision: Vision): Triple {
  const rgb: Triple = [toLinear(color.r), toLinear(color.g), toLinear(color.b)];
  if (vision === 'normal') return rgb;
  const rows = SEEN[vision];
  const row = (m: Triple) => clamp(m[0] * rgb[0] + m[1] * rgb[1] + m[2] * rgb[2], 0, 1);
  return [row(rows[0]), row(rows[1]), row(rows[2])];
}

/** Linear light as Oklab: lightness, green to red, blue to yellow. */
function oklab([r, g, b]: Triple): Triple {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/**
 * A color as it looks to a kind of color vision, as a hex color: what to
 * paint to show a person with normal vision what the other sees. With
 * `"normal"` it is the color itself, written as hex. Undefined for a color
 * this cannot read: anything but hex, `rgb()`, `hsl()` and the CSS names.
 * @throws {RangeError} when `vision` is not one of the four.
 */
export function seenAs(color: string, vision: Vision): string | undefined {
  checked(vision);
  const rgba = readColor(color);
  if (!rgba) return undefined;
  const channels = light(rgba, vision).map(fromLinear);
  if (rgba.a < 1) channels.push(rgba.a * 255);
  return `#${channels
    .map((c) =>
      Math.round(clamp(c, 0, 255))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * How far apart two colors look to a kind of color vision: 0 for the same
 * color, 100 for black against white. About 2 is the smallest difference
 * an eye sees between two patches side by side, and names for colors, such
 * as "red" and "orange", want far more. It is the distance in Oklab, times
 * 100, and alpha is not looked at. Undefined when either color is one this
 * cannot read.
 * @throws {RangeError} when `vision` is not one of the four.
 */
export function colorDifference(
  a: string,
  b: string,
  vision: Vision = 'normal',
): number | undefined {
  checked(vision);
  const one = readColor(a);
  const other = readColor(b);
  if (!one || !other) return undefined;
  const p = oklab(light(one, vision));
  const q = oklab(light(other, vision));
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
