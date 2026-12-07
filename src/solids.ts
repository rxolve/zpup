/**
 * Geometry of the solids (box, pyramid, cylinder, cone, hemisphere) and of
 * the ellipsoid, which takes the same way through the renderer.
 *
 * A solid becomes several filled faces. Flat faces (box and pyramid sides,
 * round ends)
 * are fixed 3D outlines, like any other shape. Round surfaces are not: their
 * outline on screen depends on the view. Each one is built as a closed path
 * from 3D points on the surface (the rims and the contour where the surface
 * turns away from the viewer), so it can be projected and depth-sorted like
 * the rest, and its path commands are the same at every view angle; only the
 * points move.
 */
import { insideColor, shadeColor } from './color.ts';
import { ellipseGeometry, type PathGeometry, type Segment, transformGeometry } from './geometry.ts';
import {
  compose,
  cross,
  dot,
  invert,
  length,
  localMatrix,
  type Matrix,
  transformNormal,
  transformPoint,
  type Vec3,
} from './math.ts';
import { type SoftKind, sideKind } from './shading.ts';

export type SolidKind = 'box' | 'pyramid' | 'cylinder' | 'cone' | 'hemisphere' | 'ellipsoid';

/** A solid after validation. Sizes are in local units. */
export interface NormalizedSolid {
  readonly kind: SolidKind;
  /** Box, pyramid and ellipsoid. */
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  /** Pyramid only: the length of the edge along its top. 0 is a point. */
  readonly ridge: number;
  /** Cylinder, cone and hemisphere. */
  readonly diameter: number;
  /** Cylinder and cone. */
  readonly length: number;
  /** Cone only: the diameter of its far end. 0 is a point. */
  readonly tipDiameter: number;
  readonly color: string;
  readonly stroke: number;
  readonly shade: boolean;
  /** Colors given per face, by option name (`frontFace`, `backface`, ...). */
  readonly faces: Readonly<Record<string, string>>;
  /**
   * Faces left out, by option name. With any, the solid is open: its other
   * faces are thin walls that show their inside where they face away.
   */
  readonly open: readonly string[];
  /** The color of the inside of an open solid; a darker `color` when not given. */
  readonly inside: string | undefined;
}

/** The face options each solid accepts. */
export const FACE_KEYS: Readonly<Record<SolidKind, readonly string[]>> = {
  box: ['frontFace', 'rearFace', 'leftFace', 'rightFace', 'topFace', 'bottomFace'],
  pyramid: ['frontFace', 'rearFace', 'leftFace', 'rightFace', 'bottomFace'],
  cylinder: ['frontFace', 'backface'],
  cone: ['frontFace', 'backface'],
  hemisphere: ['backface'],
  ellipsoid: [],
};

/**
 * The part of a solid's front surface needed to find its depth at a screen
 * point: the solid's local shape and the transform from screen space back to
 * local space.
 */
export interface Surface {
  /** An ellipsoid is a ball of radius 1 here: its sizes are part of `inverse`. */
  readonly kind: 'cylinder' | 'cone' | 'hemisphere' | 'ellipsoid';
  readonly radius: number;
  readonly length: number;
  /** Cone only: the radius of its far end. 0 is a point. */
  readonly tipRadius: number;
  /** Screen space to local space. */
  readonly inverse: Matrix;
  /**
   * The far side of the solid in place of its front: the inside of an open
   * solid, seen through the opening.
   */
  readonly back?: boolean;
}

/**
 * A solid as a whole, in screen space: enough to tell whether the plane of
 * one of its flat faces has another shape entirely on its outer side.
 */
export interface SolidBody {
  /** The plane of each flat face: a point on it and its outward normal (any length). */
  readonly planes: readonly { readonly point: Vec3; readonly normal: Vec3 }[];
  /** The smallest value of `dot(n, p)` over every point `p` of the solid. */
  readonly support: (n: Vec3) => number;
}

export interface SolidFace {
  /** The solid this face belongs to; the same object for all of its faces. */
  readonly body: SolidBody;
  /** In screen space. */
  readonly geometry: PathGeometry;
  readonly color: string;
  /**
   * Paint order within the solid: round surfaces (0) before flat faces (1).
   * A visible flat end always lies on top of the round surface next to it.
   * The inside of an open solid goes before both, its flat walls (-2, set
   * where the pieces are made) before its round one (-1): they share an edge,
   * and one fixed order keeps that edge from changing as the view turns. An
   * outside none of which can be seen (-3) goes first.
   */
  readonly layer: number;
  /** Faces turned away from the viewer; always hidden by the solid's other faces. */
  readonly backfacing: boolean;
  /** Present for round surfaces, which are not flat. */
  readonly surface: Surface | undefined;
  /** Whether the outline depends on the view rather than being fixed 3D points. */
  readonly viewDependent: boolean;
  /** For a round surface: how soft shading paints it. */
  readonly soft: SoftKind | undefined;
  /**
   * Painted in the solid's color as it is, by `shade: false`, on a solid
   * that is closed: no color of its own, and not the inside. Such a face can
   * take the shading of a ball it enters (see `ballPaints`).
   */
  readonly plain: boolean;
  /**
   * For a flat face of an open solid, which is seen from both sides: its
   * outward normal in screen space (any length) and the color of its inner
   * side. It shows the inner side, and is painted before the faces that show
   * their outer side, while the normal points away from the viewer.
   */
  readonly wall: { readonly normal: Vec3; readonly inside: string } | undefined;
}

const X: Vec3 = { x: 1, y: 0, z: 0 };
const Y: Vec3 = { x: 0, y: 1, z: 0 };
const HALF_PI = Math.PI / 2;

/**
 * Builds the faces of a solid.
 * @param world local space to screen space (view included).
 * @param model local space to scene space (view not included), for shading.
 */
export function solidFaces(s: NormalizedSolid, world: Matrix, model: Matrix): SolidFace[] {
  const view = localView(world);
  const inverse = invert(world);
  const body = solidBody(s, world);
  const open = s.open.length > 0;
  const insideBase = s.inside ?? insideColor(s.color);
  const flat = (name: string, geometry: PathGeometry, normal: Vec3): SolidFace[] => {
    if (s.open.includes(name)) return [];
    const scene = sceneNormal(model, normal);
    return [
      {
        body,
        geometry: transformGeometry(world, geometry),
        color: faceColor(s, name, scene),
        layer: 1,
        // A wall of an open solid is never covered by the rest of the solid.
        backfacing: !open && dot(normal, view) <= 0,
        surface: undefined,
        viewDependent: false,
        soft: undefined,
        plain: !open && !s.shade && s.faces[name] === undefined,
        wall: open
          ? {
              normal: transformNormal(world, normal),
              // The inner side faces the other way.
              inside: s.shade
                ? shadeColor(insideBase, { x: -scene.x, y: -scene.y, z: -scene.z })
                : insideBase,
            }
          : undefined,
      },
    ];
  };
  /**
   * The inside of an open round solid: what the lines of sight that enter
   * through the opening end on. Painted first, so the outside covers all of
   * it that cannot be seen. Nothing for a closed solid.
   */
  const inner = (geometry: PathGeometry, axis: Vec3, viewDependent: boolean): SolidFace[] => {
    if (!open || !inverse || s.kind === 'box' || s.kind === 'pyramid') return [];
    return [
      {
        body,
        geometry: transformGeometry(world, geometry),
        color: s.shade ? shadeColor(insideBase, roundNormal(model, axis)) : insideBase,
        layer: -1,
        backfacing: false,
        surface: {
          kind: s.kind,
          radius: s.diameter / 2,
          length: s.length,
          tipRadius: s.tipDiameter / 2,
          inverse,
          back: true,
        },
        viewDependent,
        soft: undefined,
        plain: false,
        wall: undefined,
      },
    ];
  };
  const round = (geometry: PathGeometry, axis: Vec3): SolidFace => ({
    body,
    geometry: transformGeometry(world, geometry),
    color: faceColor(s, '', roundNormal(model, axis)),
    // An outside drawn as a point is all turned away: it goes behind the
    // inside, whose edge covers it.
    layer: isPoint(geometry) ? -3 : 0,
    backfacing: false,
    surface:
      inverse && s.kind !== 'box' && s.kind !== 'pyramid'
        ? {
            kind: s.kind,
            radius: s.diameter / 2,
            length: s.length,
            tipRadius: s.tipDiameter / 2,
            inverse,
          }
        : undefined,
    viewDependent: true,
    // The local z axis on screen: the axis of a cylinder or cone.
    soft: s.kind === 'hemisphere' ? 'ball' : sideKind({ x: world[2], y: world[5], z: world[8] }),
    plain: !open && !s.shade,
    wall: undefined,
  });
  const r = s.diameter / 2;
  const Z: Vec3 = { x: 0, y: 0, z: 1 };
  const minusZ: Vec3 = { x: 0, y: 0, z: -1 };
  switch (s.kind) {
    case 'box': {
      const x = s.width / 2;
      const y = s.height / 2;
      const z = s.depth / 2;
      const quad = (points: [number, number, number][]): PathGeometry => {
        const [first, ...rest] = points.map(([px, py, pz]) => ({ x: px, y: py, z: pz }));
        return {
          start: first as Vec3,
          segments: rest.map((to) => ({ kind: 'line', to })),
          closed: true,
        };
      };
      return [
        ...flat(
          'rearFace',
          quad([
            [-x, -y, -z],
            [x, -y, -z],
            [x, y, -z],
            [-x, y, -z],
          ]),
          minusZ,
        ),
        ...flat(
          'topFace',
          quad([
            [-x, -y, -z],
            [x, -y, -z],
            [x, -y, z],
            [-x, -y, z],
          ]),
          { x: 0, y: -1, z: 0 },
        ),
        ...flat(
          'leftFace',
          quad([
            [-x, -y, -z],
            [-x, y, -z],
            [-x, y, z],
            [-x, -y, z],
          ]),
          { x: -1, y: 0, z: 0 },
        ),
        ...flat(
          'rightFace',
          quad([
            [x, -y, -z],
            [x, y, -z],
            [x, y, z],
            [x, -y, z],
          ]),
          X,
        ),
        ...flat(
          'bottomFace',
          quad([
            [-x, y, -z],
            [x, y, -z],
            [x, y, z],
            [-x, y, z],
          ]),
          Y,
        ),
        ...flat(
          'frontFace',
          quad([
            [-x, -y, z],
            [x, -y, z],
            [x, y, z],
            [-x, y, z],
          ]),
          Z,
        ),
      ];
    }
    case 'pyramid': {
      const p = pyramidShape(s);
      const face = (points: Vec3[]): PathGeometry => {
        // With no ridge the two top corners are one point.
        const [first, ...rest] = points.filter(
          (q, i) => i === 0 || !samePoint(q, points[i - 1] as Vec3),
        );
        return {
          start: first as Vec3,
          segments: rest.map((to) => ({ kind: 'line', to })),
          closed: true,
        };
      };
      const [a, b, c, d] = p.base;
      const [l, t] = p.top;
      return [
        ...flat('bottomFace', face([a, b, c, d]), Y),
        ...flat('rearFace', face([a, b, t, l]), p.normals.rear),
        ...flat('rightFace', face([b, c, t]), p.normals.right),
        ...flat('frontFace', face([d, c, t, l]), p.normals.front),
        ...flat('leftFace', face([a, d, l]), p.normals.left),
      ];
    }
    case 'cylinder': {
      const h = s.length / 2;
      return [
        ...inner(cylinderSide(r, h, view, true), Z, true),
        round(cylinderSide(r, h, view, false), Z),
        ...flat('backface', disc(r, -h), minusZ),
        ...flat('frontFace', disc(r, h), Z),
      ];
    }
    case 'cone': {
      if (s.tipDiameter === 0) {
        // The base is the only opening, so its outline is all of the inside
        // that can be seen.
        return [
          ...inner(disc(r, 0), Z, false),
          round(coneSide(r, s.length, view, open), Z),
          ...flat('backface', disc(r, 0), minusZ),
        ];
      }
      const tip = s.tipDiameter / 2;
      return [
        ...inner(cutConeSide(r, tip, s.length, view, true, false), Z, true),
        round(cutConeSide(r, tip, s.length, view, false, open), Z),
        ...flat('backface', disc(r, 0), minusZ),
        ...flat('frontFace', disc(tip, s.length), Z),
      ];
    }
    case 'hemisphere':
      return [
        ...inner(disc(r, 0), Z, false),
        round(dome(r, view, open), Z),
        ...flat('backface', disc(r, 0), minusZ),
      ];
    case 'ellipsoid': {
      // An ellipsoid is a ball of radius 1 with its sizes as one more scale.
      const origin: Vec3 = { x: 0, y: 0, z: 0 };
      const half: Vec3 = { x: s.width / 2, y: s.height / 2, z: s.depth / 2 };
      const unit = compose(world, localMatrix(origin, origin, half));
      const back = invert(unit);
      return [
        {
          body,
          geometry: transformGeometry(unit, ballContour(unit)),
          color: s.color,
          layer: 0,
          backfacing: false,
          // One with no thickness is a flat sheet, which the depth sorter knows.
          surface: back && { kind: s.kind, radius: 1, length: 0, tipRadius: 0, inverse: back },
          viewDependent: true,
          soft: 'ball',
          // It is a ball itself, shaded as one.
          plain: false,
          wall: undefined,
        },
      ];
    }
  }
}

/** The solid's extent and the planes of its flat faces, in screen space. */
function solidBody(s: NormalizedSolid, world: Matrix): SolidBody {
  // The local axes and origin as they appear on screen.
  const ex: Vec3 = { x: world[0], y: world[3], z: world[6] };
  const ey: Vec3 = { x: world[1], y: world[4], z: world[7] };
  const ez: Vec3 = { x: world[2], y: world[5], z: world[8] };
  const center: Vec3 = { x: world[9], y: world[10], z: world[11] };
  const plane = (at: Vec3, normal: Vec3) => ({
    point: transformPoint(world, at),
    normal: transformNormal(world, normal),
  });
  const r = s.diameter / 2;
  const origin: Vec3 = { x: 0, y: 0, z: 0 };
  const down: Vec3 = { x: 0, y: 0, z: -1 };
  switch (s.kind) {
    case 'box': {
      const x = s.width / 2;
      const y = s.height / 2;
      const z = s.depth / 2;
      return {
        planes: [
          plane({ x, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }),
          plane({ x: -x, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }),
          plane({ x: 0, y, z: 0 }, { x: 0, y: 1, z: 0 }),
          plane({ x: 0, y: -y, z: 0 }, { x: 0, y: -1, z: 0 }),
          plane({ x: 0, y: 0, z }, { x: 0, y: 0, z: 1 }),
          plane({ x: 0, y: 0, z: -z }, down),
        ],
        support: (n) =>
          dot(n, center) -
          x * Math.abs(dot(n, ex)) -
          y * Math.abs(dot(n, ey)) -
          z * Math.abs(dot(n, ez)),
      };
    }
    case 'pyramid': {
      const p = pyramidShape(s);
      const corners = [...p.base, ...p.top].map((q) => transformPoint(world, q));
      const [a, , c] = p.base;
      return {
        planes: [
          plane(origin, { x: 0, y: 1, z: 0 }),
          plane(a, p.normals.rear),
          plane(c, p.normals.right),
          plane(c, p.normals.front),
          plane(a, p.normals.left),
        ],
        // A convex solid's lowest point in any direction is one of its corners.
        support: (n) => Math.min(...corners.map((q) => dot(n, q))),
      };
    }
    case 'cylinder': {
      const h = s.length / 2;
      return {
        planes: [
          plane({ x: 0, y: 0, z: h }, { x: 0, y: 0, z: 1 }),
          plane({ x: 0, y: 0, z: -h }, down),
        ],
        support: (n) =>
          dot(n, center) - r * Math.hypot(dot(n, ex), dot(n, ey)) - h * Math.abs(dot(n, ez)),
      };
    }
    case 'cone': {
      // The lowest point is on the rim of the base, or at the tip, which is a
      // second rim when the cone is cut off.
      const tip = s.tipDiameter / 2;
      const base = plane(origin, down);
      return {
        planes: tip > 0 ? [base, plane({ x: 0, y: 0, z: s.length }, { x: 0, y: 0, z: 1 })] : [base],
        support: (n) => {
          const across = Math.hypot(dot(n, ex), dot(n, ey));
          return dot(n, center) + Math.min(-r * across, s.length * dot(n, ez) - tip * across);
        },
      };
    }
    case 'hemisphere':
      // Half a ball above the base: the lowest point is on the dome when the
      // direction leans below the base, and on the rim of the base otherwise.
      return {
        planes: [plane(origin, down)],
        support: (n) => {
          const gx = dot(n, ex);
          const gy = dot(n, ey);
          const gz = dot(n, ez);
          return dot(n, center) - r * (gz <= 0 ? Math.hypot(gx, gy, gz) : Math.hypot(gx, gy));
        },
      };
    case 'ellipsoid':
      // No flat faces. It reaches as far in a direction as a ball does in
      // that direction stretched by its sizes.
      return {
        planes: [],
        support: (n) =>
          dot(n, center) -
          Math.hypot(
            (s.width / 2) * dot(n, ex),
            (s.height / 2) * dot(n, ey),
            (s.depth / 2) * dot(n, ez),
          ),
      };
  }
}

/**
 * A pyramid in local space: its base is a rectangle in the x/z plane at
 * y = 0, and its top is an edge of length `ridge` along x at y = -height, a
 * single point when `ridge` is 0. A ridge as long as the width gives a gable
 * roof, with upright triangles at the left and right ends.
 */
function pyramidShape(s: NormalizedSolid): {
  /** Corners of the base: rear left, rear right, front right, front left. */
  base: [Vec3, Vec3, Vec3, Vec3];
  /** Ends of the top edge: left, right. */
  top: [Vec3, Vec3];
  /** Outward normals of the four sloping faces (any length). */
  normals: { front: Vec3; rear: Vec3; left: Vec3; right: Vec3 };
} {
  const x = s.width / 2;
  const z = s.depth / 2;
  const h = s.height;
  const e = s.ridge / 2;
  // A face of no size has no direction of its own; up stands in for it.
  const or = (n: Vec3): Vec3 => (length(n) === 0 ? { x: 0, y: -1, z: 0 } : n);
  return {
    base: [
      { x: -x, y: 0, z: -z },
      { x, y: 0, z: -z },
      { x, y: 0, z },
      { x: -x, y: 0, z },
    ],
    top: [
      { x: -e, y: -h, z: 0 },
      { x: e, y: -h, z: 0 },
    ],
    normals: {
      front: or({ x: 0, y: -z, z: h }),
      rear: or({ x: 0, y: -z, z: -h }),
      right: or({ x: h, y: -(x - e), z: 0 }),
      left: or({ x: -h, y: -(x - e), z: 0 }),
    },
  };
}

function samePoint(a: Vec3, b: Vec3): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

function faceColor(s: NormalizedSolid, name: string, normal: Vec3): string {
  const own = s.faces[name];
  if (own !== undefined) return own;
  return s.shade ? shadeColor(s.color, normal) : s.color;
}

function normalize(v: Vec3): Vec3 {
  const l = length(v);
  return l === 0 ? v : { x: v.x / l, y: v.y / l, z: v.z / l };
}

/** A local face normal in scene space, as a unit vector. */
function sceneNormal(model: Matrix, n: Vec3): Vec3 {
  return normalize(transformNormal(model, n));
}

/**
 * One normal that stands for a whole round surface around the local z axis:
 * the direction perpendicular to the axis that points most toward the front
 * of the scene and slightly up. An upright cylinder's side faces the front;
 * one pointing at the viewer faces up.
 */
function roundNormal(model: Matrix, axis: Vec3): Vec3 {
  const a = normalize({
    x: model[0] * axis.x + model[1] * axis.y + model[2] * axis.z,
    y: model[3] * axis.x + model[4] * axis.y + model[5] * axis.z,
    z: model[6] * axis.x + model[7] * axis.y + model[8] * axis.z,
  });
  const g: Vec3 = { x: 0, y: -0.3, z: 1 };
  const along = dot(g, a);
  const n = { x: g.x - along * a.x, y: g.y - along * a.y, z: g.z - along * a.z };
  return length(n) < 1e-9 ? { x: 0, y: -1, z: 0 } : normalize(n);
}

/**
 * The direction toward the viewer, in the solid's local space, as a unit
 * vector. A local surface normal `n` faces the viewer when `dot(n, view) > 0`.
 */
export function localView(world: Matrix): Vec3 {
  const r0: Vec3 = { x: world[0], y: world[1], z: world[2] };
  const r1: Vec3 = { x: world[3], y: world[4], z: world[5] };
  const r2: Vec3 = { x: world[6], y: world[7], z: world[8] };
  const v = cross(r0, r1);
  const sign = dot(r2, v) < 0 ? -1 : 1;
  const l = length(v);
  if (l < 1e-12) return { x: 0, y: 0, z: 1 };
  return { x: (sign * v.x) / l, y: (sign * v.y) / l, z: (sign * v.z) / l };
}

/** Angle, in the local x/y plane, of the view direction; 0 when looking along z. */
function viewAngle(view: Vec3): number {
  return Math.hypot(view.x, view.y) > 1e-9 ? Math.atan2(view.y, view.x) : 0;
}

/**
 * Cubic Bezier segments along the circle `center + r (cos t * a + sin t * b)`
 * from `t0` over `span` radians (negative goes the other way), in `count`
 * equal parts of at most a quarter turn each.
 */
function arc(
  center: Vec3,
  a: Vec3,
  b: Vec3,
  r: number,
  t0: number,
  span: number,
  count: number,
): Segment[] {
  const at = (t: number, k: number): Vec3 => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    // The point at t, moved k times along the tangent.
    const u = c - k * s;
    const w = s + k * c;
    return {
      x: center.x + r * (u * a.x + w * b.x),
      y: center.y + r * (u * a.y + w * b.y),
      z: center.z + r * (u * a.z + w * b.z),
    };
  };
  const step = span / count;
  const k = (4 / 3) * Math.tan(step / 4);
  const segments: Segment[] = [];
  for (let i = 0; i < count; i++) {
    const from = t0 + step * i;
    const to = from + step;
    segments.push({ kind: 'bezier', c1: at(from, k), c2: at(to, -k), to: at(to, 0) });
  }
  return segments;
}

function rim(r: number, z: number, t: number): Vec3 {
  return { x: r * Math.cos(t), y: r * Math.sin(t), z };
}

/**
 * A path of the given commands (`L` and `C`) with every point at `at`: a
 * round surface none of which can be seen, kept so that the piece has the
 * same commands at every view angle.
 */
function pointGeometry(at: Vec3, commands: string): PathGeometry {
  return {
    start: at,
    segments: [...commands].map((c) =>
      c === 'L' ? { kind: 'line', to: at } : { kind: 'bezier', c1: at, c2: at, to: at },
    ),
    closed: true,
  };
}

/** Whether the path was made by {@link pointGeometry}. */
function isPoint(g: PathGeometry): boolean {
  return g.segments.length > 0 && g.segments.every((segment) => segment.to === g.start);
}

/** Ends the path exactly at its start, so that it closes without a sliver. */
function closeAt(start: Vec3, segments: Segment[]): PathGeometry {
  const last = segments[segments.length - 1];
  if (last) segments[segments.length - 1] = { ...last, to: start };
  return { start, segments, closed: true };
}

function disc(r: number, z: number): PathGeometry {
  const e = ellipseGeometry(2 * r, 2 * r);
  const lift = (p: Vec3): Vec3 => ({ x: p.x, y: p.y, z });
  return {
    start: lift(e.start),
    segments: e.segments.map((s) =>
      s.kind === 'line'
        ? { kind: 'line', to: lift(s.to) }
        : { kind: 'bezier', c1: lift(s.c1), c2: lift(s.c2), to: lift(s.to) },
    ),
    closed: true,
  };
}

/**
 * The outline of a cylinder's side: the two contour lines where the side
 * turns away from the viewer, joined at each end by the half of the rim that
 * is nearer to the viewer. That is exactly the part of the side that can be
 * seen. The end that faces the viewer lies beyond its near rim and is not
 * covered, so a post standing inside a ring is not painted over by the
 * ring's side where only the ring's lid would be in front of it.
 *
 * Commands: M L C C L C C Z.
 */
function cylinderSide(r: number, h: number, view: Vec3, far: boolean): PathGeometry {
  const t1 = viewAngle(view) + HALF_PI;
  const start = rim(r, -h, t1);
  // The far half of each rim in place of the near one gives the half of the
  // side that faces away: the inside of an open cylinder.
  const turn = far ? Math.PI : -Math.PI;
  return closeAt(start, [
    { kind: 'line', to: rim(r, h, t1) },
    ...arc({ x: 0, y: 0, z: h }, X, Y, r, t1, turn, 2),
    { kind: 'line', to: rim(r, -h, t1 - Math.PI) },
    ...arc({ x: 0, y: 0, z: -h }, X, Y, r, t1 + turn, -turn, 2),
  ]);
}

/**
 * The outline of a cone's side: the two contour lines from the base rim to
 * the tip, and the part of the rim between them that is farthest from the
 * tip on screen. When the tip is inside the base on screen there are no
 * contour lines; both meet at one rim point, the rim is drawn all the way
 * round, and the path runs to the tip and back along one line.
 *
 * Commands: M L L C C C C Z.
 */
function coneSide(r: number, l: number, view: Vec3, open: boolean): PathGeometry {
  const psi = viewAngle(view);
  const rho = Math.hypot(view.x, view.y);
  let beta: number;
  if (l * rho > 1e-12) {
    beta = Math.acos(Math.min(1, Math.max(-1, (-r * view.z) / (l * rho))));
  } else {
    beta = view.z > 0 ? Math.PI : view.z < 0 ? 0 : HALF_PI;
  }
  // Generators within beta of psi face the viewer. Their rim is the far side
  // when the base is hidden, and the near side when the base is visible.
  // With the base in place, the outline takes in the base when it is visible,
  // since the base is painted on top. An open cone shows its inside there, so
  // its side is only the generators that face the viewer.
  const sigma = view.z >= 0 || open ? 2 * beta : -(2 * Math.PI - 2 * beta);
  const from = psi - beta;
  const start = rim(r, 0, psi + beta);
  // Looking into an open cone with the tip inside the base on screen, none of
  // the outside can be seen, and the line to the tip would cross the opening.
  if (open && beta === 0) return pointGeometry(start, 'LLCCCC');
  return closeAt(start, [
    { kind: 'line', to: { x: 0, y: 0, z: l } },
    { kind: 'line', to: rim(r, 0, from) },
    ...arc({ x: 0, y: 0, z: 0 }, X, Y, r, from, sigma, 4),
  ]);
}

/**
 * The outline of the side of a cone cut off before its tip, with radius `r`
 * at z = 0 and `tip` at z = `l`: the two contour lines where the side turns
 * away from the viewer, joined at each end by the part of that rim whose side
 * faces the viewer. That is the part of the side that can be seen, as for a
 * cylinder, which this is when the two radii are equal. Looking down the
 * axis from the small end, all of the side faces the viewer: the two lines
 * run along one generator and each rim is drawn all the way round, which
 * fills the ring between them.
 *
 * Commands: M L C C C C L C C C C Z.
 */
function cutConeSide(
  r: number,
  tip: number,
  l: number,
  view: Vec3,
  far: boolean,
  open: boolean,
): PathGeometry {
  const psi = viewAngle(view);
  const rho = Math.hypot(view.x, view.y);
  // The side leans in toward the axis by this much per unit of length; the
  // generator at angle t faces the viewer when cos(t - psi) > -lean * view.z / rho.
  const lean = (r - tip) / l;
  let beta: number;
  if (rho > 1e-12) {
    beta = Math.acos(Math.min(1, Math.max(-1, (-lean * view.z) / rho)));
  } else {
    const toward = lean * view.z;
    beta = toward > 0 ? Math.PI : toward < 0 ? 0 : HALF_PI;
  }
  const start = rim(r, 0, psi + beta);
  // The other way round each rim gives the part of the side that faces away:
  // the inside of an open cone.
  const span = far ? 2 * Math.PI - 2 * beta : -2 * beta;
  if (open && !far && beta === 0) {
    // Looking into the wide end of an open cone, none of the outside can be
    // seen, and the one generator left of it would cross the opening. It is
    // drawn as a point on the rim of the end that faces the viewer, where it
    // was when the last of the outside turned away.
    return pointGeometry(view.z >= 0 ? rim(tip, l, psi) : start, 'LCCCCLCCCC');
  }
  return closeAt(start, [
    { kind: 'line', to: rim(tip, l, psi + beta) },
    ...arc({ x: 0, y: 0, z: l }, X, Y, tip, psi + beta, span, 4),
    { kind: 'line', to: rim(r, 0, psi - beta) },
    ...arc({ x: 0, y: 0, z: 0 }, X, Y, r, psi - beta, -span, 4),
  ]);
}

/**
 * The outline of a hemisphere's dome: half of the base rim, then half of the
 * sphere's contour (the great circle perpendicular to the view) on the dome
 * side. The two halves meet where the contour crosses the base.
 *
 * Commands: M C C C C Z.
 */
function dome(r: number, view: Vec3, open: boolean): PathGeometry {
  const psi = viewAngle(view);
  const rho = Math.hypot(view.x, view.y);
  const e1: Vec3 = { x: Math.sin(psi), y: -Math.cos(psi), z: 0 };
  const minusE1: Vec3 = { x: -e1.x, y: -e1.y, z: 0 };
  const sign = view.z < 0 ? -1 : 1;
  // Perpendicular to the view and to e1, on the dome side (z >= 0).
  const e2: Vec3 =
    rho > 1e-9
      ? { x: (-view.z * view.x) / rho, y: (-view.z * view.y) / rho, z: rho }
      : { x: -sign * Math.cos(psi), y: -sign * Math.sin(psi), z: 0 };
  // With the base in place, the far half of the rim when the base is visible:
  // the outline then takes in the base, which is painted on top. An open
  // hemisphere shows its inside there, so its dome ends at the near half.
  const sigma = view.z >= 0 || open ? Math.PI : -Math.PI;
  const origin: Vec3 = { x: 0, y: 0, z: 0 };
  const start = rim(r, 0, psi - HALF_PI);
  return closeAt(start, [
    ...arc(origin, X, Y, r, psi - HALF_PI, sigma, 2),
    ...arc(origin, minusE1, e2, r, 0, Math.PI, 2),
  ]);
}

/**
 * The contour of the ball of radius 1 around the origin, as it is seen when
 * `unit` takes it to the screen: the great circle whose points are drawn on
 * the edge of the ball's picture, which is an ellipse. In local space.
 *
 * The circle is the same from wherever it starts, and the path's points have
 * to move steadily as the view turns. So it starts at the points that go to
 * `S (1, 0)` and `S (0, 1)` on screen, where `S` is the one matrix without a
 * turn in it that takes a circle to that ellipse.
 *
 * Commands: M C C C C Z.
 */
function ballContour(unit: Matrix): PathGeometry {
  // A point's x and y on screen are its dot products with these two.
  const r0: Vec3 = { x: unit[0], y: unit[1], z: unit[2] };
  const r1: Vec3 = { x: unit[3], y: unit[4], z: unit[5] };
  // S squared is [[p, q], [q, r]].
  const p = dot(r0, r0);
  const q = dot(r0, r1);
  const r = dot(r1, r1);
  const size = p + r;
  const root = Math.sqrt(Math.max(0, p * r - q * q));
  const mix = (f: number, g: number, by: number): Vec3 =>
    by > 0
      ? {
          x: (f * r0.x + g * r1.x) / by,
          y: (f * r0.y + g * r1.y) / by,
          z: (f * r0.z + g * r1.z) / by,
        }
      : { x: 0, y: 0, z: 0 };
  let a: Vec3;
  let b: Vec3;
  if (root > 1e-9 * size) {
    // S is ([[p, q], [q, r]] + root) / t. The two rows, weighed by a column
    // of its inverse, give the point that the same column of S is the picture of.
    const t = Math.sqrt(size + 2 * root);
    a = mix(r + root, -q, t * root);
    b = mix(-q, p + root, t * root);
  } else {
    // Seen edge-on, a ball with no thickness is a line. The path runs along
    // it and back, through the middle of the ball.
    a = mix(p, q, size ** 1.5);
    b = mix(q, r, size ** 1.5);
  }
  return closeAt(a, arc({ x: 0, y: 0, z: 0 }, a, b, 1, 0, 2 * Math.PI, 4));
}

/**
 * Depth of a solid's front surface at a screen point, or undefined when the
 * line of sight misses the solid. The line of sight is followed in the
 * solid's local space, where the solid has its plain shape.
 */
export function surfaceDepth(s: Surface, x: number, y: number): number | undefined {
  const m = s.inverse;
  // Local point where the line of sight crosses screen depth 0, and the
  // local direction of one unit of screen depth.
  const px = m[0] * x + m[1] * y + m[9];
  const py = m[3] * x + m[4] * y + m[10];
  const pz = m[6] * x + m[7] * y + m[11];
  const dx = m[2];
  const dy = m[5];
  const dz = m[8];
  const r = s.radius;
  let count: number;
  let slabbed: boolean;
  if (s.kind === 'cylinder') {
    count = quadratic(dx * dx + dy * dy, 2 * (px * dx + py * dy), px * px + py * py - r * r);
    slabbed = linear(pz, dz, -s.length / 2, s.length / 2);
  } else if (s.kind === 'cone') {
    if (s.length <= 0) return undefined;
    const k = (r - s.tipRadius) / s.length;
    const q = r - k * pz;
    count = quadratic(
      dx * dx + dy * dy - k * k * dz * dz,
      2 * (px * dx + py * dy) + 2 * q * k * dz,
      px * px + py * py - q * q,
    );
    slabbed = linear(pz, dz, 0, s.length);
  } else {
    count = quadratic(
      dx * dx + dy * dy + dz * dz,
      2 * (px * dx + py * dy + pz * dz),
      px * px + py * py + pz * pz - r * r,
    );
    // A hemisphere is the half of the ball above its base.
    slabbed = linear(
      pz,
      dz,
      s.kind === 'hemisphere' ? 0 : Number.NEGATIVE_INFINITY,
      Number.POSITIVE_INFINITY,
    );
  }
  if (!slabbed) return undefined;
  if (s.back) {
    let back: number | undefined;
    for (let i = 0; i < count; i++) {
      const a = Math.max(intervals[2 * i] as number, slab[0] as number);
      const b = Math.min(intervals[2 * i + 1] as number, slab[1] as number);
      if (a <= b && Number.isFinite(a) && (back === undefined || a < back)) back = a;
    }
    return back;
  }
  let front: number | undefined;
  for (let i = 0; i < count; i++) {
    const a = Math.max(intervals[2 * i] as number, slab[0] as number);
    const b = Math.min(intervals[2 * i + 1] as number, slab[1] as number);
    if (a <= b && Number.isFinite(b) && (front === undefined || b > front)) front = b;
  }
  return front;
}

// Scratch space for surfaceDepth, which runs for every sample point of the
// depth sorter: the intervals found by `quadratic` and by `linear`.
const intervals = new Float64Array(4);
const slab = new Float64Array(2);

/**
 * The values of s where `z0 + s * dz` lies in [lo, hi], written to `slab`.
 * Returns false when there are none.
 */
function linear(z0: number, dz: number, lo: number, hi: number): boolean {
  if (Math.abs(dz) < 1e-12) {
    if (!(z0 >= lo && z0 <= hi)) return false;
    slab[0] = Number.NEGATIVE_INFINITY;
    slab[1] = Number.POSITIVE_INFINITY;
    return true;
  }
  const a = (lo - z0) / dz;
  const b = (hi - z0) / dz;
  if (a < b) {
    slab[0] = a;
    slab[1] = b;
  } else {
    slab[0] = b;
    slab[1] = a;
  }
  return true;
}

/**
 * The intervals of s where `a s^2 + b s + c <= 0`, written to `intervals` as
 * pairs of ends. Returns how many there are (0, 1 or 2).
 */
function quadratic(a: number, b: number, c: number): number {
  const set = (i: number, lo: number, hi: number) => {
    intervals[2 * i] = lo;
    intervals[2 * i + 1] = hi;
  };
  const scale = Math.max(1, Math.abs(b), Math.abs(c));
  if (Math.abs(a) < 1e-10 * scale) {
    if (Math.abs(b) < 1e-12) {
      if (!(c <= 0)) return 0;
      set(0, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY);
      return 1;
    }
    const root = -c / b;
    if (b > 0) set(0, Number.NEGATIVE_INFINITY, root);
    else set(0, root, Number.POSITIVE_INFINITY);
    return 1;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) {
    if (a > 0) return 0;
    set(0, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY);
    return 1;
  }
  const sq = Math.sqrt(disc);
  const r1 = (-b - sq) / (2 * a);
  const r2 = (-b + sq) / (2 * a);
  const lo = Math.min(r1, r2);
  const hi = Math.max(r1, r2);
  if (a > 0) {
    set(0, lo, hi);
    return 1;
  }
  set(0, Number.NEGATIVE_INFINITY, lo);
  set(1, hi, Number.POSITIVE_INFINITY);
  return 2;
}
