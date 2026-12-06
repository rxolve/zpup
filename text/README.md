# @zpup/text

Text for [Zpup](https://github.com/rxolve/zpup) scenes: the words in a speech bubble, the number on a shirt, the name on a sign.

A scene has no text node. SVG `<text>` is drawn in whatever font the reader's machine has, so nothing can tell how much room it takes, it cannot turn with the scene, and no shape can pass in front of part of it. `text()` writes words as lines. Each letter is a few `path` nodes drawn with one width of line, in a font that is part of this package. What comes back is an ordinary group. Nothing here adds a node type, and `renderSvg` cannot tell that the letters came from a helper.

![The letters, digits and marks of the font, and a sentence written in it](specimen.svg)

**0.x: experimental.** Names and behavior may change before 1.0, and so may the shapes of the letters.

## Install

```bash
npm install @zpup/core @zpup/text
```

| function      | what it does                                              |
| ------------- | --------------------------------------------------------- |
| `text`        | Words as a group of `path` nodes.                         |
| `measureText` | The room those words take, and the lines they break into. |

## Write a text

```ts
import { renderSvg } from '@zpup/core';
import { text } from '@zpup/text';

const svg = renderSvg({
  width: 240,
  height: 100,
  rotate: { y: -25 },
  children: [text('Hello, Tom!', { size: 20, color: '#223' })],
});
```

`size` is the height of a capital letter in scene units. Small letters are two thirds of that, and the tails of g, j, p, q and y hang a third of it below the line. The text is flat in the x/y plane of its group and faces +z, like a `rect`. It moves, turns and scales like any node.

| option                         | default    | what it sets                                                                                    |
| ------------------------------ | ---------- | ----------------------------------------------------------------------------------------------- |
| `size`                         | 12         | The height of a capital letter.                                                                 |
| `stroke`                       | `size / 8` | The width of the line. A wider line is a bolder letter.                                         |
| `color`                        | `"#333"`   | The color of the letters.                                                                       |
| `align`                        | `"center"` | `"left"` starts every line at x = 0, `"center"` puts its middle there, `"right"` ends it there. |
| `verticalAlign`                | `"middle"` | `"top"` puts the top of the first line at y = 0, `"bottom"` the line the last line stands on.   |
| `width`                        | no limit   | The most room a line takes. A longer line is broken between words.                              |
| `lineHeight`                   | 1.6        | The distance from one line to the next, as a multiple of `size`.                                |
| `letterSpacing`                | 0          | Room added after every letter, in scene units.                                                  |
| `backface`                     | `true`     | `false` leaves the text out while it is seen from behind, where it reads mirrored.              |
| `shade`                        | `false`    | `true` paints the letters as tubes under `shading: "soft"` and `"cel"`.                         |
| `id`                           |            | An id for the group, for `@zpup/motion` and `@zpup/inspect` to find it by.                      |
| `translate`, `rotate`, `scale` |            | Where the group is, how it is turned and how large it is.                                       |

A line break in the text starts a new line. With `width`, a line is also broken between words when it gets too long, and a single word that is longer than `width` stays whole.

## How much room a text takes

`measureText` takes the same arguments and draws nothing. It answers what a bubble or a sign has to know before it is sized.

```ts
import { measureText } from '@zpup/text';

measureText('Hi');
// { width: 16, height: 12, lines: ['Hi'], missing: [] }

measureText('Where is my ball? I left it by the door.', { size: 9, width: 110 });
// {
//   width: 104.625,
//   height: 37.8,
//   lines: ['Where is my ball?', 'I left it by the', 'door.'],
//   missing: [],
// }
```

`width` is the longest line. `height` runs from the top of the first line's capitals to the line the last line stands on, so a tail on the last line hangs a third of `size` below it. `missing` lists the characters the font has no letter for.

## Words in a speech bubble

![A sitting pup with a speech bubble that reads: Where is my ball? I left it by the door.](bubble.svg)

The bubble is a `rect` sized by `measureText`, with a thick stroke that rounds its corners, a small triangle for a tail, and the words in front.

```ts
import type { GroupNode } from '@zpup/core';
import { measureText, text } from '@zpup/text';

function speechBubble(words: string): GroupNode {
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
```

### How far in front the words go

In Zpup a stroke has depth: the outline of the bubble is a round tube 12 units thick, and it sticks out 6 units in front of the flat inside. Letters that reach over that outline are inside the tube when they are nearer than that, and the tube is drawn over them.

- Put a text in front of the shape under it by **half that shape's stroke plus half its own**. Then no part of a letter is inside the outline.
- Where the letters stay clear of the outline, or the outline is thin, any distance in front is enough.

Measured with `@zpup/inspect` on the bubble above, seen from five sides: with the words 1 unit in front, 82 to 95% of their area showed. From 6.6 units, which is half of both strokes, all of it did.

## The font

The font has the 95 printable characters of ASCII: the letters of English, the digits and the usual marks. It is drawn for this package, with round letters built from quarter ellipses, and a tail on the small l so that it does not read as a capital I.

- Curly quotes, long dashes, the ellipsis and the non-breaking space are written with the plain characters, so text pasted from a document reads as it should.
- Any other character is drawn as a box, and `measureText` lists it in `missing`. There are no accents, no letters of other scripts and no emoji.
- Every letter takes the room it was drawn with. Pairs such as AV are not pulled together.
- A letter is one width of line. For a bolder text raise `stroke`, and give the letters room with `letterSpacing` when they start to touch.

## What to keep in mind

- A text is made of shapes. The sentence in the bubble is 40 characters and 50 `path` nodes, and it is about 20 KB of the SVG, where the pup next to it is 2 KB. Compressed with gzip the sentence is 2.7 KB.
- Drawing time grows faster than the text: on a laptop, 4 ms for those 40 characters, 19 ms for 245 and 190 ms for 1,000. A text is for a few words. For a paragraph, put HTML next to the picture.
- The letters are shapes to a screen reader too. Put the words in the scene's `title`.
- Text is flat and has a back. From behind it reads mirrored, and `backface: false` leaves it out there.
- With `shading: "soft"` or `"cel"` on the scene the letters stay in their one color. A line is a tube there, the line stroked seven times, which does not show at the width of a letter's line: a sentence of 55 characters was 176 KB that way and is 28 KB as it is drawn now. `shade: true` gives the tubes, for letters large enough to be things. Every stroke carries `shade: false` for this, which `@zpup/core` knows from 1.3.0.
- `text` and `measureText` throw a `TypeError` when the text is not a string and a `RangeError` for an option they cannot use, with the option's name and what was received.

## Not here

- Fonts read from a file, and letters with filled shapes. A filled letter needs holes, and a Zpup shape has none.
- Text along a curve, text that runs right to left, and several looks inside one text. Call `text` once for each look and place the groups with `measureText`.

## License

MIT
