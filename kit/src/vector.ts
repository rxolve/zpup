/**
 * The little 3D math the helpers need, with the library's conventions: x
 * right, y down, z toward the viewer, angles in degrees, and a rotation
 * applied about z first, then y, then x.
 */
import type { RotationInput, VectorInput } from '@zpup/core';

export interface Vec {
  x: number;
  y: number;
  z: number;
}

/** A vector with the axes that were left out set to 0. */
export const vec = (v: VectorInput | undefined): Vec => ({
  x: v?.x ?? 0,
  y: v?.y ?? 0,
  z: v?.z ?? 0,
});

export const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const plus = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const times = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const lengthOf = (a: Vec): number => Math.hypot(a.x, a.y, a.z);

/** Sine and cosine of an angle in degrees, exact at every quarter turn. */
function sinCos(degrees: number): [number, number] {
  const quarters = degrees / 90;
  if (Number.isInteger(quarters)) {
    const q = ((quarters % 4) + 4) % 4;
    return [[0, 1, 0, -1][q] as number, [1, 0, -1, 0][q] as number];
  }
  const radians = (degrees * Math.PI) / 180;
  return [Math.sin(radians), Math.cos(radians)];
}

/** The nine numbers of a rotation, row by row. */
export type Turn = readonly number[];

/** The rotation the library applies for these angles: `Rx * Ry * Rz`. */
export function turnOf(rotate: RotationInput | undefined): Turn {
  const [sx, cx] = sinCos(rotate?.x ?? 0);
  const [sy, cy] = sinCos(rotate?.y ?? 0);
  const [sz, cz] = sinCos(rotate?.z ?? 0);
  return [
    cy * cz,
    -cy * sz,
    sy,
    cx * sz + sx * sy * cz,
    cx * cz - sx * sy * sz,
    -sx * cy,
    sx * sz - cx * sy * cz,
    sx * cz + cx * sy * sz,
    cx * cy,
  ];
}

const at = (m: Turn, i: number): number => m[i] as number;

/** A point turned by a rotation. */
export const turned = (m: Turn, v: Vec): Vec => ({
  x: at(m, 0) * v.x + at(m, 1) * v.y + at(m, 2) * v.z,
  y: at(m, 3) * v.x + at(m, 4) * v.y + at(m, 5) * v.z,
  z: at(m, 6) * v.x + at(m, 7) * v.y + at(m, 8) * v.z,
});

/** A point turned back: by the rotation that undoes this one. */
export const turnedBack = (m: Turn, v: Vec): Vec => ({
  x: at(m, 0) * v.x + at(m, 3) * v.y + at(m, 6) * v.z,
  y: at(m, 1) * v.x + at(m, 4) * v.y + at(m, 7) * v.z,
  z: at(m, 2) * v.x + at(m, 5) * v.y + at(m, 8) * v.z,
});

/** The rotation that undoes this one. */
export const undone = (m: Turn): Turn => [
  at(m, 0),
  at(m, 3),
  at(m, 6),
  at(m, 1),
  at(m, 4),
  at(m, 7),
  at(m, 2),
  at(m, 5),
  at(m, 8),
];

/** Degrees, without the noise a round trip through sines leaves: 89.99999999999999 is 90. */
export const degrees = (radians: number): number => {
  const d = Math.round(((radians * 180) / Math.PI) * 1e9) / 1e9;
  return d === 0 ? 0 : d;
};

/** The angles that give a rotation, as the library reads them. */
export function anglesOf(m: Turn): Required<RotationInput> {
  const sy = Math.min(1, Math.max(-1, at(m, 2)));
  // Looking straight along x, the turns about x and z are one turn: all of it goes to x.
  if (Math.abs(sy) > 1 - 1e-12) {
    return { x: degrees(Math.atan2(at(m, 7), at(m, 4))), y: sy > 0 ? 90 : -90, z: 0 };
  }
  return {
    x: degrees(Math.atan2(-at(m, 5), at(m, 8))),
    y: degrees(Math.asin(sy)),
    z: degrees(Math.atan2(-at(m, 1), at(m, 0))),
  };
}

/** One rotation after another: the turn that applies `b` first and then `a`. */
export function product(a: Turn, b: Turn): Turn {
  const out: number[] = [];
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      out.push(
        at(a, row * 3) * at(b, column) +
          at(a, row * 3 + 1) * at(b, 3 + column) +
          at(a, row * 3 + 2) * at(b, 6 + column),
      );
    }
  }
  return out;
}

/** A point part of the way from one point to another. */
export const mix = (a: Vec, b: Vec, t: number): Vec => plus(a, times(minus(b, a), t));

/** A number without the digits a picture cannot show: a thousandth of a unit is kept. */
export const tidy = (n: number): number => {
  const r = Math.round(n * 1000) / 1000;
  return r === 0 ? 0 : r;
};

/** A point with tidy numbers, and without the axes that are 0. */
export function point(v: Vec): VectorInput {
  const out: VectorInput = {};
  if (tidy(v.x) !== 0) out.x = tidy(v.x);
  if (tidy(v.y) !== 0) out.y = tidy(v.y);
  if (tidy(v.z) !== 0) out.z = tidy(v.z);
  return out;
}
