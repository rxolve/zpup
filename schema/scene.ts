/**
 * The scene format as a JSON Schema (draft 2020-12), for editors, for
 * programs in other languages and for a model that is given a schema to
 * write to. `schema.json` at the root of the repository is what this file
 * builds: run `pnpm schema` after a change here.
 *
 * `checkScene` stays the judge of a scene. The schema accepts every scene it
 * accepts, and all it refuses but two things a schema cannot say: a word
 * that is not a CSS color name, and a pyramid's `ridge` longer than its
 * `width`. A test compares the two on thousands of scenes.
 */

export type Schema = { readonly [key: string]: unknown };

const ref = (name: string): Schema => ({ $ref: `#/$defs/${name}` });

/** A word in any letter case, as a pattern has no flag for it. */
const anyCase = (word: string): string => [...word].map((c) => `[${c.toUpperCase()}${c}]`).join('');

const COLOR_FUNCTIONS = [
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'hwb',
  'lab',
  'lch',
  'oklab',
  'oklch',
  'color',
];

/** A hex color, a color function or a word, with spaces around it allowed. */
const COLOR_PATTERN =
  '^\\s*(?:' +
  '#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})' +
  `|(?:${COLOR_FUNCTIONS.map(anyCase).join('|')})\\([0-9A-Za-z.,%/+\\-\\s]*\\)` +
  '|[A-Za-z]+' +
  ')\\s*$';

const size = (description: string): Schema => ({ type: 'number', minimum: 0, description });
const color = (description: string, fallback?: string): Schema => ({
  ...ref('color'),
  description,
  ...(fallback === undefined ? {} : { default: fallback }),
});
const face = (description: string): Schema => ({ ...ref('face'), description });

/** The options every node takes, each one a definition of its own so that a node only names it. */
const NODE: Schema = {
  id: ref('id'),
  translate: ref('translate'),
  rotate: ref('rotate'),
  scale: ref('scale'),
  visible: ref('visible'),
  children: ref('children'),
};

/** The options of the flat shapes: path, ellipse, rect and polygon. */
const FLAT: Schema = {
  color: color('The color of the shape.', '#333'),
  stroke: ref('stroke'),
  fill: ref('fill'),
  backface: ref('backface'),
  shade: ref('softShade'),
};

/** The options of the solids: box, pyramid, cylinder, cone and hemisphere. */
const SOLID: Schema = {
  color: ref('solidColor'),
  stroke: ref('solidStroke'),
  fill: ref('solidFill'),
  shade: ref('shade'),
  inside: ref('inside'),
};

/** What the names above stand for. */
const OPTIONS: Schema = {
  id: {
    type: 'string',
    description: 'A name for the node. Error messages use it, and other tools find the node by it.',
  },
  translate: {
    ...ref('vector'),
    description: 'Position relative to the parent. Default { "x": 0, "y": 0, "z": 0 }.',
  },
  rotate: {
    ...ref('rotation'),
    description: 'Rotation relative to the parent, in degrees. Default no rotation.',
  },
  scale: {
    anyOf: [{ type: 'number' }, ref('vector')],
    description:
      'Scale relative to the parent: one number for all axes, or an object with x, y and z, where a missing axis is 1. Default 1.',
  },
  visible: {
    type: 'boolean',
    description: 'false hides the node and everything inside it.',
    default: true,
  },
  children: {
    type: 'array',
    items: ref('node'),
    description: 'Nodes inside this one. They take on its translate, rotate and scale.',
  },
  stroke: {
    type: 'number',
    minimum: 0,
    description:
      'Width of the round-capped outline in scene units. 0 for none, and then "fill" has to be true for anything to show.',
    default: 1,
  },
  fill: {
    type: 'boolean',
    description: 'Fill the inside of the shape with "color".',
    default: false,
  },
  backface: {
    anyOf: [{ type: 'boolean' }, ref('color')],
    description:
      'What a flat shape shows from behind: true draws it from both sides, false leaves it out while its front (local +z) faces away, and a color draws its back in that color.',
    default: true,
  },
  solidColor: color(
    'The color of every face of a solid. Each face gets a fixed lighter or darker version of it by the direction it points in.',
    '#333',
  ),
  solidStroke: {
    type: 'number',
    minimum: 0,
    description:
      "Width of the round-capped outline around every face of a solid, in that face's color. It rounds the edges.",
    default: 1,
  },
  solidFill: { const: true, description: 'Solids are always filled. Leave it out.' },
  shade: {
    type: 'boolean',
    description: 'false paints every face of a solid in "color" exactly.',
    default: true,
  },
  inside: color(
    'The color of the inside of a solid that a face option set to false has opened. Default: a darker "color".',
  ),
  softShade: {
    type: 'boolean',
    description:
      'false keeps a dot or a line in its one color under "soft" and "cel" shading, which otherwise paint a dot as a ball and every line that is not filled as a tube.',
    default: true,
  },
};

function node(
  type: string,
  description: string,
  properties: Schema,
  required: readonly string[] = [],
): Schema {
  return {
    type: 'object',
    description,
    properties: { type: { const: type }, ...properties, ...NODE },
    required: ['type', ...required],
    additionalProperties: false,
  };
}

const ELLIPSE = 'An ellipse or a circle in the local x/y plane, centered on the origin.';
const ELLIPSOID =
  'A ball with a size of its own along each axis, centered on the origin: an egg, a bean, a pebble. It follows "scale", has no outline and is exactly as large as its sizes.';
const CONE =
  'A cone with its round base at z = 0 and its tip at z = "length". Use "rotate": { "x": 90 } to point the tip up.';
const CONE_SIZES: Schema = {
  diameter: size('Diameter of the base.'),
  length: size('Distance from the base to the tip, along z.'),
};
const BALL_COLOR = color('The color of the ball.', '#333');

const DEFS: Schema = {
  vector: {
    type: 'object',
    description: 'A position or an offset. x is right, y is down, z is toward the viewer.',
    properties: {
      x: { type: 'number', default: 0 },
      y: { type: 'number', default: 0 },
      z: { type: 'number', default: 0 },
    },
    additionalProperties: false,
  },
  rotation: {
    type: 'object',
    description:
      'Angles in degrees, applied about z first, then y, then x. Positive z turns clockwise on screen.',
    properties: {
      x: { type: 'number', default: 0 },
      y: { type: 'number', default: 0 },
      z: { type: 'number', default: 0 },
    },
    additionalProperties: false,
  },
  color: {
    type: 'string',
    description:
      'A CSS color: a hex color such as "#e62", a function such as "rgb(230, 100, 30)", or a name such as "tomato".',
    pattern: COLOR_PATTERN,
  },
  face: {
    anyOf: [ref('color'), { const: false }],
    description: 'The color of one face, or false to leave the face out and open the solid.',
  },
  bezier: {
    type: 'object',
    description:
      'A curve from the point before it, by two control points, to an end point: [control1, control2, end].',
    properties: {
      bezier: { type: 'array', items: ref('vector'), minItems: 3, maxItems: 3 },
    },
    required: ['bezier'],
    additionalProperties: false,
  },
  ...OPTIONS,
  node: {
    description: 'A node of the scene tree. Its "type" says which options it takes.',
    anyOf: [
      'group',
      'dot',
      'path',
      'ellipse',
      'rect',
      'polygon',
      'box',
      'pyramid',
      'cylinder',
      'cone',
      'hemisphere',
      'ellipsoid',
    ].map(ref),
  },
  group: node(
    'group',
    'A container that draws nothing and moves, turns and scales the nodes inside it together.',
    {},
  ),
  dot: node(
    'dot',
    'A round dot at the origin of the node, drawn like a sphere. Its diameter is "stroke".',
    {
      color: color('The color of the dot.', '#333'),
      stroke: {
        type: 'number',
        minimum: 0,
        description: "The dot's diameter in scene units.",
        default: 1,
      },
      shade: ref('softShade'),
    },
  ),
  path: node(
    'path',
    'A free path: one point draws a dot, two a line, more a line with corners or, filled, a shape.',
    {
      path: {
        type: 'array',
        description:
          'The points, in local coordinates. The first is a plain point. The others are points or curves.',
        prefixItems: [ref('vector')],
        items: { anyOf: [ref('vector'), ref('bezier')] },
        minItems: 1,
      },
      closed: {
        type: 'boolean',
        description: 'Join the last point back to the first.',
        default: false,
      },
      ...FLAT,
    },
    ['path'],
  ),
  ellipse: {
    description: `${ELLIPSE} Give it a "diameter", or a "width" and a "height".`,
    anyOf: [
      node(
        'ellipse',
        `${ELLIPSE} This form is a circle.`,
        {
          diameter: size('Diameter of the circle.'),
          ...FLAT,
        },
        ['diameter'],
      ),
      node(
        'ellipse',
        `${ELLIPSE} This form has a size along each axis.`,
        {
          width: size('Size along x.'),
          height: size('Size along y.'),
          ...FLAT,
        },
        ['width', 'height'],
      ),
    ],
  },
  rect: node(
    'rect',
    'A rectangle in the local x/y plane, centered on the origin.',
    { width: size('Size along x.'), height: size('Size along y.'), ...FLAT },
    ['width', 'height'],
  ),
  polygon: node(
    'polygon',
    'A regular polygon in the local x/y plane, centered on the origin, with one corner pointing up.',
    {
      sides: { type: 'integer', minimum: 3, description: 'Number of sides.' },
      radius: size('Distance from the center to each corner.'),
      ...FLAT,
    },
    ['sides', 'radius'],
  ),
  box: node(
    'box',
    'A box centered on the origin.',
    {
      width: size('Size along x.'),
      height: size('Size along y.'),
      depth: size('Size along z.'),
      ...SOLID,
      frontFace: face('The face toward +z.'),
      rearFace: face('The face toward -z.'),
      leftFace: face('The face toward -x.'),
      rightFace: face('The face toward +x.'),
      topFace: face('The face toward -y, which is up.'),
      bottomFace: face('The face toward +y, which is down.'),
    },
    ['width', 'height', 'depth'],
  ),
  pyramid: node(
    'pyramid',
    'A pyramid standing on a rectangular base: the base is at y = 0 and the top at y = -"height", straight above the middle. It stands upright without any rotation.',
    {
      width: size('Size of the base along x.'),
      height: size('Distance from the base up to the top.'),
      depth: size('Size of the base along z.'),
      ridge: {
        type: 'number',
        minimum: 0,
        description:
          'Length of the edge along the top, from 0 to "width": as long as "width" for a gable roof, shorter for a hip roof.',
        default: 0,
      },
      ...SOLID,
      frontFace: face('The sloping face toward +z.'),
      rearFace: face('The sloping face toward -z.'),
      leftFace: face('The face toward -x.'),
      rightFace: face('The face toward +x.'),
      bottomFace: face('The base.'),
    },
    ['width', 'height', 'depth'],
  ),
  cylinder: node(
    'cylinder',
    'A cylinder along the local z axis, centered on the origin. Use "rotate": { "x": 90 } to stand it up with "frontFace" on top.',
    {
      diameter: size('Diameter of the round ends.'),
      length: size('Distance between the ends, along z.'),
      ...SOLID,
      frontFace: face('The end at z = +length / 2.'),
      backface: face('The end at z = -length / 2.'),
    },
    ['diameter', 'length'],
  ),
  cone: {
    description: `${CONE} With a "tipDiameter" above 0 the tip is cut off.`,
    anyOf: [
      node(
        'cone',
        `${CONE} This form ends in a point.`,
        {
          ...CONE_SIZES,
          tipDiameter: { const: 0, description: 'A point.' },
          ...SOLID,
          backface: face('The flat base.'),
        },
        ['diameter', 'length'],
      ),
      node(
        'cone',
        `${CONE} This form has its tip cut off: a lamp shade, a pot, a cup.`,
        {
          ...CONE_SIZES,
          tipDiameter: {
            type: 'number',
            exclusiveMinimum: 0,
            description:
              'Diameter of the far end, at z = "length". It may be larger than "diameter".',
          },
          ...SOLID,
          frontFace: face('The far end.'),
          backface: face('The flat base.'),
        },
        ['diameter', 'length', 'tipDiameter'],
      ),
    ],
  },
  hemisphere: node(
    'hemisphere',
    'Half a sphere with its flat side at z = 0 and its dome toward +z. Use "rotate": { "x": 90 } to point the dome up.',
    {
      diameter: size('Diameter of the sphere.'),
      ...SOLID,
      backface: face('The flat side.'),
    },
    ['diameter'],
  ),
  ellipsoid: {
    description: `${ELLIPSOID} Give it a "diameter", or a "width", a "height" and a "depth".`,
    anyOf: [
      node(
        'ellipsoid',
        `${ELLIPSOID} This form is a sphere.`,
        {
          diameter: size('Diameter of the sphere.'),
          color: BALL_COLOR,
        },
        ['diameter'],
      ),
      node(
        'ellipsoid',
        `${ELLIPSOID} This form has a size along each axis.`,
        {
          width: size('Size along x.'),
          height: size('Size along y.'),
          depth: size('Size along z.'),
          color: BALL_COLOR,
        },
        ['width', 'height', 'depth'],
      ),
    ],
  },
};

/** The schema of a scene. */
export function sceneSchema(): Schema {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://raw.githubusercontent.com/rxolve/zpup/main/schema.json',
    title: 'Zpup scene',
    description:
      'A small 3D scene that Zpup draws as a flat SVG picture. Lengths are in scene units, one pixel each at "zoom" 1. x is right, y is down, z is toward the viewer, and the origin is the middle of the image. Angles are in degrees.',
    type: 'object',
    properties: {
      width: {
        type: 'number',
        exclusiveMinimum: 0,
        description: 'Width of the image in pixels.',
      },
      height: {
        type: 'number',
        exclusiveMinimum: 0,
        description: 'Height of the image in pixels.',
      },
      zoom: {
        type: 'number',
        exclusiveMinimum: 0,
        description: 'Multiplies every distance and stroke width.',
        default: 1,
      },
      background: color('The color behind the picture. Default none.'),
      title: {
        type: 'string',
        description: 'What the picture shows, for a reader who cannot see it.',
      },
      shading: {
        enum: ['flat', 'soft', 'cel'],
        description:
          'How round things are painted: "flat" in one color, "soft" with a gradient as if lit from the upper left, "cel" in two tones with a hard edge.',
        default: 'flat',
      },
      outline: {
        type: 'number',
        minimum: 0,
        description: "Width of a line around the picture's silhouette, in scene units. 0 for none.",
        default: 0,
      },
      outlineColor: color('The color of the outline.', '#333'),
      rotate: {
        ...ref('rotation'),
        description:
          'Turns the whole scene, in degrees: { "x": -15 } looks down on it from a little above.',
      },
      children: {
        type: 'array',
        items: ref('node'),
        description: 'The nodes of the scene.',
      },
    },
    required: ['width', 'height', 'children'],
    additionalProperties: false,
    $defs: DEFS,
  };
}

/** The most characters a list or a small object is written with on one line. */
const LINE = 100;

const plain = (value: unknown): boolean => typeof value !== 'object' || value === null;

/** JSON text in which a short list or object of plain values stays on one line. */
export function writeJson(value: unknown, indent = ''): string {
  if (Array.isArray(value)) {
    const short = `[${value.map((item) => JSON.stringify(item)).join(', ')}]`;
    if (value.every(plain) && indent.length + short.length <= LINE) return short;
    const items = value.map((item) => `${indent}  ${writeJson(item, `${indent}  `)}`);
    return `[\n${items.join(',\n')}\n${indent}]`;
  }
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value);
    if (entries.length === 0) return '{}';
    const short = `{ ${entries.map(([key, item]) => `${JSON.stringify(key)}: ${JSON.stringify(item)}`).join(', ')} }`;
    if (entries.every(([, item]) => plain(item)) && indent.length + short.length <= LINE) {
      return short;
    }
    const lines = entries.map(
      ([key, item]) => `${indent}  ${JSON.stringify(key)}: ${writeJson(item, `${indent}  `)}`,
    );
    return `{\n${lines.join(',\n')}\n${indent}}`;
  }
  return JSON.stringify(value);
}

/** The text of `schema.json`. */
export function schemaText(): string {
  return `${writeJson(sceneSchema())}\n`;
}
