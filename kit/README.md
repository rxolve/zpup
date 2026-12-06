# @zpup/kit

Helpers that write [Zpup](https://github.com/rxolve/zpup) scenes: fit a drawing to its image, measure nodes and put one next to another, put a detail on a ball, point one thing at another, add a shadow, an arrow or a dashed line, swap colors, and make a cast of characters from one figure.

A scene is plain data, and some of that data is tedious to work out by hand: the zoom that makes a drawing fill its frame, the y that stands a cup on a table, the three angles that turn a head toward a ball. Each helper takes nodes or a scene and returns nodes or a scene with those numbers written in. What comes back is an ordinary scene. Nothing here adds a node type, and `renderSvg` cannot tell that a helper was used.

**0.x: experimental.** Names and behavior may change before 1.0.

## Install

```bash
npm install @zpup/core @zpup/kit
```

Every helper is a function of its own, so a bundler keeps only the ones a program imports. None of them changes what it is given.

| helper                                 | what it does                                              |
| -------------------------------------- | --------------------------------------------------------- |
| `fitScene`, `fitScenes`, `sceneBounds` | Fill the image with the drawing, with nothing cut off.    |
| `measure`, `place`, `arrange`          | The space a node takes up, and nodes put next to it.      |
| `onBall`                               | A detail on the surface of a ball, by two angles.         |
| `lookAt`, `billboard`                  | The `rotate` that points a node at a place or the viewer. |
| `shadow`                               | A flat ellipse on the ground under a node.                |
| `arrow`, `dashedLine`                  | A pointer and a broken line, through points in space.     |
| `recolor`, `colorsOf`                  | The same scene in other colors.                           |
| `instance`                             | The same figure once more, with its own ids and parts.    |

## Fit a scene to its image

```ts
import { dot, type Scene } from '@zpup/core';
import { fitScene, sceneBounds } from '@zpup/kit';

const scene: Scene = {
  width: 200,
  height: 200,
  rotate: { x: -20, y: 30 },
  children: [dot({ stroke: 30, color: '#e62', translate: { x: 60, y: 40 } })],
};

sceneBounds(scene); // { x: 136.96, y: 112.33, width: 30, height: 30 }

const fitted = fitScene(scene);
sceneBounds(fitted); // { x: 6, y: 6, width: 188, height: 188 }
fitted.zoom; // 6.27
```

`sceneBounds` is the box around what a scene draws, in image pixels, strokes and the line of `outline` included. Curves are measured where they run and not by their control points. It is `undefined` for a scene that draws nothing. `frameBounds(frame)` is the same for a `Frame` that `compileScene` already returned.

`fitScene` moves the drawing to the middle of the image and sizes it to fill the image, less a margin on every side. It changes `zoom` and puts the children in one group whose `translate` is the move. The margin is 3% of the image's shorter side, or `{ margin: 10 }` for 10 pixels.

Fit a scene last. Its children are one level further down afterward, so a path such as `children[0]` names the new group. A path that starts at an id still finds its node.

`fitScenes` fits several scenes of the same size with one frame, the smallest that holds every one of them:

```ts
import { fitScenes } from '@zpup/kit';

const up: Scene = {
  ...scene,
  children: [dot({ stroke: 30, color: '#e62', translate: { x: 60, y: -20 } })],
};
const [low, high] = fitScenes([scene, up]);
low.zoom; // 2.18, and the same for `high`
```

Each scene is moved and sized by the same amount on the image, so a thing that is in the same place in two of them stays in the same place. That is what the poses of a walk need, or one scene seen from several sides: the figure does not jump from one picture to the next.

## Measure a node and put another one next to it

```ts
import { box, cylinder } from '@zpup/core';
import { measure, place } from '@zpup/kit';

const table = box({ width: 100, height: 10, depth: 60, stroke: 0, translate: { y: 20 } });
measure(table);
// {
//   min: { x: -50, y: 15, z: -30 },
//   max: { x: 50, y: 25, z: 30 },
//   size: { x: 100, y: 10, z: 60 },
//   center: { x: 0, y: 20, z: 0 },
// }

const cup = cylinder({
  diameter: 20,
  length: 30,
  stroke: 0,
  rotate: { x: 90 },
  translate: { x: 70 },
});
place(cup, table, { x: 'center', y: 'before', z: 'center' }).translate; // { x: 0, y: 0, z: 0 }
place(cup, table, { x: 'before', y: 'end', gap: 5 }).translate; // { x: -65, y: 10, z: 0 }
```

`measure` is the box around what a node draws, strokes included, where its own `translate`, `rotate` and `scale` put it inside its parent. It takes one node or a list of nodes, and returns `undefined` for what draws nothing. It measures by drawing: the node is compiled from the front, from the side and from above, so it agrees with the picture for every kind of node.

`place` returns the node with a new `translate`, next to a base: another node, a list of nodes taken together, or a space that `measure` returned. Both are measured in the same coordinates, so they are children of the same parent. For each axis it is given a word. An axis that is left out is not moved along.

| word     | on x               | on y          | on z             |
| -------- | ------------------ | ------------- | ---------------- |
| `before` | to the left of it  | above it      | behind it        |
| `start`  | left edges level   | tops level    | far sides level  |
| `center` | middles level      | middles level | middles level    |
| `end`    | right edges level  | bottoms level | near sides level |
| `after`  | to the right of it | below it      | in front of it   |

y points down, so `before` on y is above: the first line stands the cup on the middle of the table. The second puts it on the floor to the left of the table, 5 away, with their bottoms level. `gap` is the space left for `before` and `after`.

`arrange` puts nodes in a row, one after another by what they draw, with the middle of the row at 0:

```ts
import { dot } from '@zpup/core';
import { arrange } from '@zpup/kit';

const row = arrange([dot({ stroke: 10 }), dot({ stroke: 20 }), dot({ stroke: 30 })], {
  gap: 5,
  y: 'end',
});
row.map((node) => node.translate);
// [{ x: -30, y: 0, z: 0 }, { x: -10, y: -5, z: 0 }, { x: 20, y: -10, z: 0 }]
```

| option        | default | what it is                                                                             |
| ------------- | ------- | -------------------------------------------------------------------------------------- |
| `axis`        | `"x"`   | The axis the row runs along.                                                           |
| `gap`         | 0       | Space between one node and the next.                                                   |
| `at`          | 0       | Where the middle of the row is on its axis.                                            |
| `x`, `y`, `z` |         | On another axis than the row's, `start`, `center` or `end`: level with the first node. |

`{ y: 'end' }` above stands the three balls on one ground.

## A detail on a ball

```ts
import { dot, ellipse, group } from '@zpup/core';
import { onBall } from '@zpup/kit';

const eye = ellipse({ width: 6, height: 8, stroke: 0, fill: true, color: '#222' });
const cheek = ellipse({ diameter: 9, stroke: 0, fill: true, color: '#f59a8a' });

const head = group({
  children: [
    dot({ stroke: 44, color: '#f4c95d' }),
    onBall(eye, { diameter: 44, right: -22, up: 8 }),
    onBall(eye, { diameter: 44, right: 22, up: 8 }),
    onBall(cheek, { diameter: 44, right: -38, up: -14 }),
    onBall(cheek, { diameter: 44, right: 38, up: -14 }),
  ],
});
```

A ball is a `dot`, and its surface has no node to hold on to. `onBall` takes two angles, as on a globe, and returns a group that holds the detail on the surface, lying flat on it and facing out:

```ts
onBall(eye, { diameter: 44, right: 22, up: 8 });
// {
//   type: 'group',
//   rotate: { x: 8, y: 22 },
//   children: [
//     {
//       type: 'ellipse',
//       width: 6,
//       height: 8,
//       stroke: 0,
//       fill: true,
//       color: '#222',
//       translate: { z: 22.5 },
//       backface: false,
//     },
//   ],
// }
```

| option     | default            | what it is                                                        |
| ---------- | ------------------ | ----------------------------------------------------------------- |
| `diameter` |                    | The ball's diameter: the `stroke` of its dot.                     |
| `right`    | 0                  | Degrees around the ball toward +x, from the point that faces +z.  |
| `up`       | 0                  | Degrees around the ball toward the top.                           |
| `lift`     | just outside, or 0 | How far above the surface. A negative number sinks the detail in. |
| `center`   | the origin         | The middle of the ball.                                           |

Put the group in the same parent as the ball, so that they turn together. The detail's own `translate` and `rotate` still apply, on the surface: `rotate: { z: 30 }` spins it in place.

Color on a ball that turns is best a flat, filled shape with `stroke: 0`, as [the library's README](https://github.com/rxolve/zpup#faces-that-turn-away) explains. `onBall` writes the two numbers that take care of it:

- A flat shape goes just outside the ball, 0.5 above the surface and half its stroke more, where it does not cut into the ball. That is the default `lift` for a flat shape. For anything else it is 0: a `dot` sits half in the ball.
- A flat shape that does not set `backface` gets `backface: false`. It lies on the plane that touches the ball, so near the rim it would stick out past the ball. With `backface: false` it goes out of sight exactly when it turns edge-on.

## Point a node at a place

```ts
import { group } from '@zpup/core';
import { lookAt } from '@zpup/kit';

const headAt = { x: -50, y: -52 };
const ballAt = { x: 70, y: -62, z: 30 };

lookAt(headAt, ballAt); // { x: 18.434948823, y: 75.236867376, z: 0 }
group({ translate: headAt, rotate: lookAt(headAt, ballAt), children: head.children });
```

`lookAt(from, to)` is the `rotate` that points a node at a place. `from` is where the node is, its `translate`, and `to` is the place, both in the coordinates of the node's parent. The head above now looks at the ball.

| option | default | what it is                                                                                  |
| ------ | ------- | ------------------------------------------------------------------------------------------- |
| `axis` | `"z"`   | Which of the node's own directions to point: `"x"`, `"y"`, `"z"`, `"-x"`, `"-y"` or `"-z"`. |
| `roll` | 0       | Degrees to turn the node about that direction afterward.                                    |

+z is the way a face looks, and the way the tip of a `cone` and the front of a `cylinder` point. The top of a `pyramid` is -y:

```ts
lookAt({}, { x: 10, y: -10 }, { axis: '-y' }); // { x: 0, y: 0, z: 45 }
```

`billboard` turns a node to face the viewer of a scene, whatever the scene's `rotate`: a label, a speech bubble, a highlight.

```ts
import { rect } from '@zpup/core';
import { billboard } from '@zpup/kit';

const view = { x: -22, y: -28 };
const label = billboard(rect({ width: 30, height: 14, fill: true, color: '#fff' }), view);
// label goes in the children of a scene with `rotate: view`
```

Pass the scene's `rotate`, and after it the `rotate` of each node the node sits in, outermost first. The node's own `rotate` then turns it on the image, so its `z` is the angle it is drawn at. The result holds for that view. For a scene that turns, do it again for every picture.

## A shadow on the ground

```ts
import { dot } from '@zpup/core';
import { shadow } from '@zpup/kit';

const ball = dot({ stroke: 22, color: '#e6492e', translate: { x: 70, y: -62, z: 30 } });
shadow(ball, { ground: 0 });
// {
//   type: 'ellipse',
//   translate: { x: 70, y: 0, z: 30 },
//   rotate: { x: 90 },
//   width: 22,
//   height: 22,
//   stroke: 0,
//   fill: true,
//   color: '#00000026',
// }
```

A flat ellipse on the ground under a node, or under a list of nodes together, as wide and as deep as what they draw. It ties a thing to the ground, and a thing in the air to the place it is above. Put it in the same parent, before the node: `children: [shadow(ball, { ground: 0 }), ball]`.

| option   | default                         | what it is                                          |
| -------- | ------------------------------- | --------------------------------------------------- |
| `ground` | the lowest point the node draws | The y of the ground.                                |
| `color`  | `"#00000026"`                   | Black that lets most of the ground through.         |
| `spread` | 1                               | How large it is next to the node's width and depth. |

Two things to know. Seen level, the ellipse is edge-on and does not show, so look down on the scene, for example with `rotate: { x: -20 }`. And a box or a cylinder that stands on the ground covers a shadow of its own size: `spread: 1.5` lets it show around the foot.

## Arrows and dashed lines

```ts
import { arrow, dashedLine } from '@zpup/kit';

arrow([{ x: -20 }, { x: 40, y: -30 }], { color: '#2a9d5c' });
// a group: a line that stops 10 short of the last point, and a cone 8 wide and 10 long with its tip on it

dashedLine([{}, { x: 40 }], { stroke: 2 });
// a group of five lines along x: 0 to 4, 9 to 13, 18 to 22, 27 to 31 and 36 to 40

dashedLine([
  { x: 60, y: -20 },
  {
    bezier: [
      { x: 40, y: -110 },
      { x: 90, y: -110 },
      { x: 70, y: -62 },
    ],
  },
]);
// the way a ball went: the points are those of a `path`, curves included
```

Both take the points of a `path` and return a group of ordinary nodes. They are points in space, so the line can go toward the viewer or away.

The head of an `arrow` is a `cone`, so it is an arrow from every side. It points the way the line ends.

| option       | default              | what it is                                                         |
| ------------ | -------------------- | ------------------------------------------------------------------ |
| `stroke`     | 2                    | How thick the shaft is.                                            |
| `color`      | `"#333"`             |                                                                    |
| `head`       | 4 times the stroke   | How wide the head is.                                              |
| `headLength` | 1.25 times its width | How long the head is. A shorter line is all head.                  |
| `dashed`     | `false`              | `true` for a dashed shaft, or `{ dash, gap }` as for `dashedLine`. |
| `shade`      | as a `path` has it   | `false` keeps the shaft plain under soft and cel shading.          |

A `dashedLine` has a dash at each end, and the gaps give a little so that it comes out even.

| option   | default            | what it is                                                                              |
| -------- | ------------------ | --------------------------------------------------------------------------------------- |
| `stroke` | 2                  | How thick the line is.                                                                  |
| `color`  | `"#333"`           |                                                                                         |
| `dash`   | 3 times the stroke | How long a dash looks, round ends included. At the stroke or under it, dashes are dots. |
| `gap`    | twice the stroke   | The empty space between two dashes.                                                     |
| `shade`  | as a `path` has it | `false` keeps the dashes plain under soft and cel shading.                              |

With `shading: "soft"` or `"cel"` on the scene every dash is a tube, the line stroked seven times. `shade: false` keeps the lines in their one color, as one element each: a dashed line and a dashed arrow 160 units long are 4.4 KB that way and 24 KB without it. The head of an arrow is a cone, and those shade its round side either way. The option is passed on to the `path` nodes, which take it from `@zpup/core` 1.3.0.

A curve is cut into 24 straight pieces. The numbers these two write are rounded to a thousandth of a unit.

## Other colors

```ts
import { dot, group, type Scene } from '@zpup/core';
import { colorsOf, recolor } from '@zpup/kit';

const cat: Scene = {
  width: 100,
  height: 100,
  background: '#eef',
  children: [
    group({
      children: [
        dot({ stroke: 40, color: '#f4c95d' }),
        dot({ stroke: 6, color: '#222', translate: { z: 20 } }),
      ],
    }),
  ],
};

colorsOf(cat); // ['#eef', '#f4c95d', '#222']

const night = recolor(cat, { '#f4c95d': '#889', '#eef': '#113' });
colorsOf(night); // ['#113', '#889', '#222']

recolor(cat, (color) => (color === '#222' ? color : '#999'));
```

`recolor` takes a scene, a node or a list of nodes and returns it with its colors changed, all the way down: `color`, the face colors of a solid, `inside`, a `backface` that is a color, and a scene's `background` and `outlineColor`. The second argument is a table from old to new, or a function that is given each color and returns the one to use.

A table matches a color as it is written, whatever its case. `#F4C95D` matches `#f4c95d` and does not match `rgb(244, 201, 93)`. A color that a node leaves out stays the default and is not changed, so write the color on a node that should take part.

`colorsOf` lists the colors that are written, each one once, in the order they come.

## The same figure again

```ts
import { cone, dot, group, path } from '@zpup/core';
import { instance } from '@zpup/kit';

const figure = group({
  id: 'figure',
  children: [
    dot({ id: 'head', stroke: 30, color: '#f4c95d', translate: { y: -34 } }),
    path({ id: 'body', path: [{ y: -12 }, { y: 14 }], stroke: 24, color: '#e62' }),
    path({
      id: 'arm',
      path: [
        { x: 14, y: -8 },
        { x: 24, y: 10 },
      ],
      stroke: 8,
      color: '#f4c95d',
    }),
    cone({
      id: 'hat',
      diameter: 22,
      length: 18,
      color: '#36c',
      translate: { y: -47 },
      rotate: { x: 90 },
    }),
  ],
});

const tom = instance(figure, 'tom', { translate: { x: -60 } });

const ann = instance(figure, 'ann', {
  colors: { '#e62': '#2a8' },
  parts: {
    hat: false,
    arm: {
      path: [
        { x: 14, y: -8 },
        { x: 28, y: -24 },
      ],
    },
  },
});

const sue = instance(figure, 'sue', {
  translate: { x: 60 },
  colors: { '#e62': '#a3c' },
  parts: { hat: dot({ stroke: 14, color: '#36c', translate: { y: -52 } }) },
});
```

`instance` returns a copy of a node under a name of its own. The copy shares nothing with the node it was made from, so all three stand in one scene. Every id in a copy starts with the copy's name: `tom` has the parts `tom-head`, `tom-body`, `tom-arm` and `tom-hat`. A pose of `@zpup/motion` then names the arm of one character as `#ann-arm`, and `@zpup/inspect` reports each character and each of its parts by those ids. A part without an id stays without one.

| option                                    | what it does                                                            |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| `translate`, `rotate`, `scale`, `visible` | Written on the copy, in place of the node's own.                        |
| `colors`                                  | Other colors, as for `recolor`: a table from old to new, or a function. |
| `parts`                                   | Changes to single parts, each under the id the part has in the node.    |

A change to a part is one of three things:

- `false` leaves the part out, with everything inside it. Ann has no hat.
- A node takes the part's place and its id. Sue's `sue-hat` is a ball.
- Any other object is put over the part key by key. `arm: { path: [...] }` gives Ann's arm another path and keeps its stroke and color. A key set to `undefined` is taken off the part.

The order is always colors, then parts, then the copy's own transform, then the ids. So a color written in `parts` stays as written, and `parts` names a part by the id it has in the figure. A name the figure does not have throws a `RangeError` that lists the ids it has.

The scene format has no node for this. A copy is plain nodes written out in full, so a scene with three copies holds three figures and can be stored and drawn without the package.

## What to keep in mind

- `measure`, `place`, `arrange`, `shadow` and `lookAt` work in the coordinates of a node's parent. Use them on nodes that are children of the same parent.
- `measure` compiles what it is given three times, and `place`, `arrange` and `shadow` call it. In a loop over many nodes, measure the base once and pass the space it returned.
- A helper writes numbers for the scene as it is at that moment. Move the node afterward and its shadow stays where it was, so call the helper again.
- `instance` copies the figure as it is at that moment. A change to the figure afterward does not reach the copies made before.
- The helpers throw a `RangeError` for an argument they cannot use, with the option's name and what was received. An invalid node throws the library's own `ZpupValidationError`.

## License

MIT
