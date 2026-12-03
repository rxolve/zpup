/**
 * A chick crouching, standing and jumping. Its body, wings and feet are
 * ellipsoids, and the three poses are one group with a different `scale`:
 * an ellipsoid is squashed and stretched by it, where a dot would stay round.
 * Run `pnpm example` to write examples/chick.svg.
 */
import { cone, dot, ellipse, ellipsoid, group, type Node, type Scene } from '../src/index.ts';

const GROUND = 60;
const BODY = '#f6c64f';
const WING = '#eaa92f';
const BEAK = '#e8793a';
const flat = { x: 90 };

/**
 * A chick standing at `x`, `tall` times its height. It grows sideways as it
 * gets shorter, the way a soft thing keeps its volume.
 */
function chick(x: number, tall: number, lift = 0): Node[] {
  const wide = 1 / Math.sqrt(tall);
  return [
    // Its shadow: smaller the higher it is off the ground.
    ellipse({
      translate: { x, y: GROUND },
      rotate: flat,
      width: (58 - lift / 2) * wide,
      height: (46 - lift / 2) * wide,
      stroke: 0,
      fill: true,
      color: '#b7cf9a',
    }),
    group({
      translate: { x, y: GROUND - lift },
      rotate: { y: -28 },
      scale: { x: wide, y: tall, z: wide },
      children: [
        // The wings and the feet touch the body without cutting into it.
        ellipsoid({ translate: { y: -44 }, width: 60, height: 76, depth: 60, color: BODY }),
        ellipsoid({
          translate: { x: -34, y: -42 },
          rotate: { z: 14 },
          width: 10,
          height: 34,
          depth: 24,
          color: WING,
        }),
        ellipsoid({
          translate: { x: 34, y: -42 },
          rotate: { z: -14 },
          width: 10,
          height: 34,
          depth: 24,
          color: WING,
        }),
        ellipsoid({
          translate: { x: -12, y: -4, z: 8 },
          width: 20,
          height: 8,
          depth: 30,
          color: BEAK,
        }),
        ellipsoid({
          translate: { x: 12, y: -4, z: 8 },
          width: 20,
          height: 8,
          depth: 30,
          color: BEAK,
        }),
        cone({ translate: { y: -50, z: 28 }, diameter: 12, length: 12, stroke: 0, color: BEAK }),
        // The eyes are dots, so they stay round whatever the body does.
        dot({ translate: { x: -11, y: -60, z: 25.5 }, stroke: 7, color: '#2b2b2b' }),
        dot({ translate: { x: 11, y: -60, z: 25.5 }, stroke: 7, color: '#2b2b2b' }),
      ],
    }),
  ];
}

export const chick3: Scene = {
  width: 420,
  height: 220,
  title: 'A chick crouching, standing and jumping: one body squashed and stretched by scale',
  shading: 'soft',
  rotate: { x: -16 },
  children: [
    ellipse({
      translate: { y: GROUND },
      rotate: flat,
      width: 400,
      height: 130,
      stroke: 0,
      fill: true,
      color: '#d9e8c4',
    }),
    ...chick(-125, 0.7),
    ...chick(0, 1),
    ...chick(125, 1.25, 22),
  ],
};
