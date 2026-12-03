/**
 * Ways to pace a move from 0 to 1. Each takes how far along in time and
 * returns how far along in the move. Any function of that shape works where
 * one of these does.
 */

/** Starts slowly and ends at full speed: something falling, or leaving. */
export const easeIn = (t: number): number => t * t * t;

/** Starts at full speed and slows to a stop: something arriving. */
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/** Starts and ends slowly: a move from rest to rest. */
export const easeInOut = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

/** Goes about a tenth past the end and settles back: a hop, a nod, a squash that springs out. */
export const overshoot = (t: number): number => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
