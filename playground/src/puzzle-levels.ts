/**
 * The levels of the view puzzle, without their scenes: the page takes each
 * scene from the examples the build writes into it.
 */
import type { LevelSpec } from './puzzle-level.ts';

export type LevelParts = Omit<LevelSpec, 'scene'>;

/** The sitting pup of `examples/pup.ts`, found from the view it is drawn at. */
export const PUP: LevelParts = {
  answer: { x: -12, y: -28 },
  parts: [
    ['torso'],
    ['left-front-leg'],
    ['right-front-leg'],
    ['left-haunch'],
    ['right-haunch'],
    ['left-hind-paw'],
    ['right-hind-paw'],
    ['tail'],
    ['skull', 'snout', 'nose', 'left-eye', 'right-eye'],
    ['left-ear'],
    ['right-ear'],
  ],
  hidden: ['shadow'],
};
