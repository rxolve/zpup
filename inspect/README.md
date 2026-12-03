# @zpup/inspect

Answers questions about a [Zpup](https://github.com/rxolve/zpup) picture without looking at it: how much of each node shows, where it is on the image, what is at a point, and where two pictures differ.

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

## How exact it is

The picture is sampled on a grid, one sample at the middle of each cell. A cell is one pixel, or larger for an image over 512 pixels on its longer side. `{ cell: 0.5 }` as the last argument of `inspectFrame` or `compareFrames` samples more finely.

- Areas are exact to about a cell along each edge. A detail smaller than a cell can be missed.
- Checked against an SVG renderer with anti-aliasing off, the grid has the same shape on top in more than 99.7% of the pixels of the example pictures. The rest are pixels an edge passes through.
- `nodeAt` and `bounds` use the shapes themselves and not the grid.

What is not looked at:

- The line of `outline`. It is drawn under every shape and belongs to no node.
- The tones that soft and cel shading add inside a shape. `compareFrames` compares the flat colors, as the scenes write them, so `#fff` and `white` count as different.

## License

MIT
