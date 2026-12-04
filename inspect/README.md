# @zpup/inspect

Answers questions about a [Zpup](https://github.com/rxolve/zpup) picture without looking at it: how much of each node shows, where it is on the image, what is at a point, where two pictures differ, whether the colors of two nodes can be told apart, and which rules of a list the picture does not keep.

A scene says where things are in 3D. Whether the hat can be seen from this side, or whether two scenes that differ in one detail look any different, depends on what ends up in front of what. This package works that out from the `Frame` that `compileScene` returns, which is the list of shapes already projected and in paint order. It paints them onto a grid in that order and counts cells. It needs no browser and no image.

**0.x: experimental.** Names and behavior may change before 1.0.

## Install

```bash
npm install @zpup/core @zpup/inspect
```

It reads the `nodePath` of a frame's items, so it needs a version of `@zpup/core` that has it.

## How much of each node shows, and where

```ts
import { compileScene, dot, group, path, type Scene } from '@zpup/core';
import { inspectFrame } from '@zpup/inspect';

const face = (turn: number, eye = '#222'): Scene => ({
  width: 160,
  height: 160,
  rotate: { y: turn },
  children: [
    group({
      id: 'head',
      children: [
        dot({ stroke: 90, color: '#f4c95d' }),
        dot({ id: 'left-eye', translate: { x: -16, y: -8, z: 40 }, stroke: 10, color: eye }),
        dot({ id: 'right-eye', translate: { x: 16, y: -8, z: 40 }, stroke: 10, color: '#222' }),
        path({
          id: 'smile',
          translate: { y: 12, z: 42 },
          path: [{ x: -14 }, { bezier: [{ x: -7, y: 10 }, { x: 7, y: 10 }, { x: 14 }] }],
          stroke: 5,
          color: '#222',
        }),
      ],
    }),
  ],
});

const nodes = inspectFrame(compileScene(face(-70)));
nodes.get('left-eye');
// {
//   bounds: { x: 31.94, y: 67, width: 10, height: 10 },
//   drawn: 80,
//   visible: 27,
//   fraction: 0.34,
//   visibleBounds: { x: 32, y: 67, width: 5, height: 9 },
//   center: { x: 34.2, y: 71.39 },
// }
```

`inspectFrame` returns a `Map` from each id to a report:

| field           | what it is                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `bounds`        | The box around everything the node draws, hidden parts and parts outside the image included.         |
| `drawn`         | The area its shapes cover by themselves, in square pixels.                                           |
| `visible`       | The area of it that shows in the picture.                                                            |
| `fraction`      | `visible / drawn`: 1 when nothing is in front of it, 0 when none of it shows.                        |
| `visibleBounds` | The box around the part that shows, or `undefined`.                                                  |
| `center`        | The middle of the part that shows, or `undefined`. A place for a pointer, a ring or a speech bubble. |

With the head turned to -70 a third of the left eye shows, and at -110 its `fraction` is 0. A check such as `fraction >= 0.6` keeps a picture out of a quiz when the detail the answer turns on cannot be seen.

How a node is counted:

- A node counts everything drawn for it, the nodes inside it included. `head` above is the ball, the eyes and the smile.
- A part of a node in front of another part of the same node hides nothing. Only other nodes and the edge of the image do.
- Nodes without an id are painted, so they hide what is behind them, and are not reported. Nodes that share an id are reported as one. A node that draws nothing is not in the map.

## What is at a point

```ts
import { nodeAt } from '@zpup/inspect';

const frame = compileScene(face(-25));
nodeAt(frame, 49, 72); // ['head', 'left-eye']
nodeAt(frame, 100, 100); // ['head']
nodeAt(frame, 5, 5); // undefined: nothing is drawn there
```

It returns the ids of the node on top and of the nodes around it, outermost first. An empty list means a shape without any id shows there. This is for a picture that is not an SVG in the page, such as a PNG or a canvas. In a page, `renderSvg(scene, { nodeIds: true })` puts the same ids on the elements and the browser finds them.

## Where two pictures differ

```ts
import { compareFrames } from '@zpup/inspect';

compareFrames(compileScene(face(-25)), compileScene(face(-25, '#36c')));
// {
//   area: 80,
//   fraction: 0.003125,
//   bounds: { x: 44, y: 67, width: 10, height: 10 },
//   nodes: [{ id: 'head', area: 80 }, { id: 'left-eye', area: 80 }],
// }

compareFrames(compileScene(face(-110)), compileScene(face(-110, '#36c'))).area; // 0
```

The two scenes differ in the color of one eye. From the front that shows on 80 square pixels. With the head turned away the eye is behind the head in both pictures, and they are the same picture. `nodes` lists the nodes that show where the pictures differ, in either of them, largest first.

## Colors that look alike

A question such as "which one is red?" only works when the red thing and the green thing are two colors to the reader. `colorPairs` takes every two nodes of a picture and says how far apart their colors look, to normal color vision and to three kinds of color blindness, with the pair that is hardest to tell apart first.

```ts
import { compileScene, dot } from '@zpup/core';
import { colorPairs } from '@zpup/inspect';

const frame = compileScene({
  width: 240,
  height: 100,
  children: [
    dot({ id: 'ball', stroke: 40, color: 'red', translate: { x: -70 } }),
    dot({ id: 'apple', stroke: 40, color: 'green' }),
    dot({ id: 'cup', stroke: 40, color: 'gold', translate: { x: 70 } }),
  ],
});

colorPairs(frame)[0];
// {
//   ids: ['ball', 'apple'],
//   colors: ['red', 'green'],
//   difference: { normal: 38.13, protan: 6.97, deutan: 13.35, tritan: 35.92 },
//   least: 6.97,
//   leastFor: 'protan',
// }
```

The numbers are rounded here. A difference is 0 for the same color and 100 for black against white, and about 2 is the smallest step an eye sees between two patches side by side. `protan`, `deutan` and `tritan` are eyes whose red, green or blue cones do not work.

- A node's color is the one it shows the most of in this picture. `shownColors(frame)` lists every color each node shows, with its area.
- A node that does not show is left out, and so is a pair of which one node is inside the other, such as a head and its eye.
- `{ ids: ['ball', 'apple'] }` as the second argument compares only those nodes.

Two functions work on colors alone, with no picture:

```ts
import { colorDifference, seenAs } from '@zpup/inspect';

colorDifference('red', 'green'); // 38.13
colorDifference('red', 'green', 'protan'); // 6.97

seenAs('red', 'protan'); // '#6d5f00'
seenAs('green', 'protan'); // '#837200'
```

`seenAs` gives the color a kind of vision sees in place of the one written, to paint a picture as that eye sees it. With `recolor` of `@zpup/kit`: `recolor(scene, (color) => seenAs(color, 'deutan') ?? color)`.

### What number is enough

There is no agreed line. What the measure says about twelve plain color names (red, orange, yellow, lime, green, blue, purple, pink, brown, gray, black and white, as CSS draws them) gives a sense of scale. To normal vision no two of them are nearer than 15, which is pink and white. Six of the 66 pairs come under 10 for one kind of color blindness:

| pair          | normal | protan | deutan | tritan |
| ------------- | ------ | ------ | ------ | ------ |
| green, brown  | 29.0   | 16.8   | 3.4    | 29.0   |
| lime, yellow  | 19.3   | 3.5    | 9.6    | 19.1   |
| yellow, white | 21.3   | 20.9   | 20.1   | 5.4    |
| lime, orange  | 30.0   | 17.8   | 6.5    | 30.9   |
| red, green    | 38.1   | 7.0    | 13.4   | 35.9   |
| green, blue   | 43.8   | 36.7   | 37.6   | 9.7    |

A check that asks for a `least` of 15 between the things a question tells apart by color asks, for every kind of vision, what normal vision gets from the nearest two of these names. Choose the number for the pictures at hand and try it on people.

### What it does not know

- The three kinds are the complete forms, simulated with the matrices of Machado, Oliveira and Fernandes (2009) at full severity. Milder forms, which are more common, see more of a difference than these numbers say.
- It compares two flat colors. How large the shapes are, how far apart they stand, the screen and the light in the room all change what a person sees.
- The difference is the distance between the two colors in Oklab, times 100. Alpha is not looked at.
- A color has to be hex, `rgb()`, `hsl()` or a CSS name. For any other, `colorDifference` and `seenAs` return `undefined`, and `colorPairs` leaves the node out.

## Rules a picture has to keep

A program that makes scenes, such as a game that half hides a key and asks for "the red one", needs every picture to keep what the question takes for granted. `checkFrame` takes that as a list of rules and returns the rules the picture does not keep, each with the number that was measured. An empty list is a pass, so a scene can be turned down before anyone sees it.

```ts
import { compileScene, dot, type Scene } from '@zpup/core';
import { checkFrame, type Rule } from '@zpup/inspect';

const table = (keyX: number, apple: string): Scene => ({
  width: 240,
  height: 100,
  children: [
    dot({ id: 'ball', stroke: 40, color: 'red', translate: { x: -70 } }),
    dot({ id: 'apple', stroke: 40, color: apple }),
    dot({ id: 'cup', stroke: 40, color: 'gold', translate: { x: 70 } }),
    dot({ id: 'key', stroke: 14, color: '#333', translate: { x: keyX, z: -30 } }),
  ],
});

const rules: Rule[] = [
  { rule: 'shows', node: 'key', min: 0.3, max: 0.7 },
  { rule: 'colorsApart', nodes: ['ball', 'apple', 'cup'], min: 15 },
];

checkFrame(compileScene(table(66, 'green')), rules);
// [
//   {
//     index: 0,
//     rule: rules[0],
//     nodes: ['key'],
//     value: 0,
//     message: 'rules[0]: expected at least 0.3 of "key" to show, but 0 of it shows.',
//   },
//   {
//     index: 1,
//     rule: rules[1],
//     nodes: ['ball', 'apple'],
//     value: 6.97,
//     message:
//       'rules[1]: expected the colors of "ball" and "apple" to be at least 15 apart, but red and green are 6.97 apart to protan vision.',
//   },
// ]

checkFrame(compileScene(table(90, 'blue')), rules); // []
```

In the first picture the key is wholly behind the cup, and to an eye without red cones the ball and the apple are only 6.97 apart (rounded here). In the second the key looks out from behind the cup with 0.54 of itself, and the three colors are far apart for every kind of vision.

| Rule                                           | Asks                                                                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `{ rule: 'shows', node, min, max }`            | That at least `min` and at most `max` of the node shows, each a part from 0 to 1. Give one or both.                              |
| `{ rule: 'colorsApart', nodes, min, visions }` | That the colors of every two of the nodes are at least `min` apart, for every kind of vision in `visions` (all four by default). |

- What shows of a node is `fraction` of `inspectFrame`, so other nodes and the edge of the image hide it. A node's color is the one it shows the most of, as in `colorPairs`.
- A broken rule has `value`, the number that was measured, and `nodes`, the ids it is about. For `colorsApart` those are the two nodes nearest in color, and the message says for which kind of vision and how many pairs are too near in all.
- A rule about a node that is not in the picture is broken, whatever it asks, and its `value` is `undefined`. So is a `colorsApart` rule with a node that does not show, a node whose color cannot be read, or two nodes of which one is inside the other.
- A rule that is not written as one (an unknown name, a `min` of 60 where 0.6 is meant, a rule with no limit) throws a `RangeError` that says what to write. A mistake in the rules is then not taken for a pass.
- No limit is built in. For `min` of `colorsApart`, see [What number is enough](#what-number-is-enough).
- `{ cell: 0.5 }` as the third argument samples more finely, as below.

## How exact it is

The picture is sampled on a grid, one sample at the middle of each cell. A cell is one pixel, or larger for an image over 512 pixels on its longer side. `{ cell: 0.5 }` as the last argument of `inspectFrame` or `compareFrames` samples more finely.

- Areas are exact to about a cell along each edge. A detail smaller than a cell can be missed.
- Checked against an SVG renderer with anti-aliasing off, the grid has the same shape on top in more than 99.7% of the pixels of the example pictures. The rest are pixels an edge passes through.
- `nodeAt` and `bounds` use the shapes themselves and not the grid.

What is not looked at:

- The line of `outline`. It is drawn under every shape and belongs to no node.
- The tones that soft and cel shading add inside a shape. `compareFrames` compares the flat colors, as the scenes write them, so `#fff` and `white` count as different. `colorPairs` and `shownColors` read the same flat colors, where a face that a solid shades has its shaded color.

## License

MIT
