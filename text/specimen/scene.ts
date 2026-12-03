/**
 * The pictures in the README: every letter the font has with a line as it
 * reads, and words in a speech bubble. `pnpm --dir text run specimen`
 * writes them to `specimen.svg` and `bubble.svg`.
 */
import { pup } from '../../examples/pup.ts';
import { type GroupNode, renderSvg, type Scene } from '../../src/index.ts';
import { measureText, text } from '../src/index.ts';

const LINES = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  'abcdefghijklmnopqrstuvwxyz',
  '0123456789 .,:;!?\'"-()[]{}',
  '@#$%&*+=<>/\\|^_`~',
  'The quick brown fox jumps over the lazy dog.',
].join('\n');

/** Every letter, digit and mark of the font, and a sentence. */
export function specimenScene(): Scene {
  const size = 14;
  const { width, height } = measureText(LINES, { size });
  return {
    width: Math.ceil(width) + 32,
    height: Math.ceil(height + size / 3) + 32,
    background: '#fff',
    title: 'The letters, digits and marks of the font, and a sentence written in it',
    children: [
      text(LINES, {
        size,
        align: 'left',
        verticalAlign: 'top',
        color: '#223',
        translate: { x: -width / 2, y: -(height + size / 3) / 2 },
      }),
    ],
  };
}

/** A bubble sized to the words in it, as the README builds it. */
export function speechBubble(words: string): GroupNode {
  const options = { size: 9, width: 110 };
  const room = measureText(words, options);
  // The stroke that rounds the corners of the bubble.
  const edge = 12;
  const foot = room.height / 2 + 8;
  return {
    type: 'group',
    id: 'bubble',
    children: [
      {
        type: 'rect',
        width: room.width + 8,
        height: room.height + 11,
        stroke: edge,
        color: '#fff',
        fill: true,
      },
      {
        type: 'path',
        path: [
          { x: -30, y: foot },
          { x: -38, y: foot + 16 },
          { x: -18, y: foot },
        ],
        closed: true,
        fill: true,
        stroke: 2,
        color: '#fff',
      },
      // In front of the bubble by half its stroke and a little more.
      text(words, { ...options, id: 'words', color: '#223', translate: { z: edge / 2 + 1 } }),
    ],
  };
}

/** The pup with something to say. */
export function bubbleScene(): Scene {
  return {
    width: 300,
    height: 240,
    background: '#bcd',
    rotate: { x: -12, y: -20 },
    title:
      'A sitting pup with a speech bubble that reads: Where is my ball? I left it by the door.',
    children: [
      { type: 'group', translate: { x: -40, y: 46 }, children: pup.children },
      {
        ...speechBubble('Where is my ball? I left it by the door.'),
        translate: { x: 62, y: -66, z: 60 },
      },
    ],
  };
}

/** The pictures by file name. */
export const pictures = (): Record<string, string> => ({
  'specimen.svg': renderSvg(specimenScene()),
  'bubble.svg': renderSvg(bubbleScene()),
});
