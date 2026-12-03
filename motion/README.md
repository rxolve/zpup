# @zpup/motion

Moves a [Zpup](https://github.com/rxolve/zpup) scene. A scene is plain data, so a pose is the scene with a few values changed, and a move is the scenes between two poses, each drawn with `renderSvg`. This package has the functions for those two steps, and four ways to put a move on a page.

| to                                           | use                                         |
| -------------------------------------------- | ------------------------------------------- |
| make a pose                                  | `applyChanges`                              |
| get the scene between poses                  | `interpolateScenes`, `sceneAt`, the easings |
| write a move as one SVG file that plays      | `renderMotionSvg`                           |
| draw several poses onto one sheet            | `renderSpritesSvg`                          |
| style or move one part of a picture with CSS | `splitLayers`, `renderLayersSvg`            |
| draw a scene again and again in a page       | `mount`                                     |

The first two rows read a scene and return a scene. They do not draw and keep no clock, so they run wherever the scene does. The rest call `renderSvg` of `@zpup/core`, which is a peer dependency. Only `mount` needs a page.

**0.x: experimental.** Names and behavior may change before 1.0.

## Install

```bash
npm install @zpup/core @zpup/motion
```

## A pose is a list of changes

```ts
import { renderSvg, type Scene } from '@zpup/core';
import { applyChanges } from '@zpup/motion';

const figure: Scene = {
  width: 100,
  height: 100,
  children: [
    { type: 'dot', id: 'body', stroke: 30, color: '#e62' },
    {
      type: 'group',
      id: 'arm',
      translate: { x: 18, y: -6 },
      children: [{ type: 'path', path: [{}, { y: 20 }], stroke: 6, color: '#e62' }],
    },
  ],
};

const waving = applyChanges(figure, [{ op: 'set', path: '#arm.rotate', value: { z: -120 } }]);
const svg = renderSvg(waving);
```

`applyChanges` returns a changed copy and leaves the scene as it was. Each change names a place and says what to do there:

| `op`     | what it does                                                                                       |
| -------- | -------------------------------------------------------------------------------------------------- |
| `set`    | Puts `value` at `path`.                                                                            |
| `remove` | Takes away what is at `path`.                                                                      |
| `insert` | Puts `value` into a list, before the item at `path`.                                               |
| `append` | Adds `value` to the end of the list at `path`.                                                     |
| `copy`   | Adds a copy of the shape at `path` to the end of its list, with the fields of `value` put over it. |

A path is written as the errors of `@zpup/core` write it (`children[1].rotate.z`), as a JSON Pointer (`/children/1/rotate/z`), or from a shape's id (`#arm.rotate.z`). Changes are applied in order, so each one sees the ones before it.

A change that cannot be applied throws a `ChangeError` that says which one and what is there:

```
changes[0]: no shape has the id "leg".
changes[1]: nothing at "children[7]": it has 2 items, [0] to [1].
```

These are the same changes [the MCP server](https://github.com/rxolve/zpup/tree/main/mcp#readme) takes as `changes` and `poses`, so a pose a model wrote there can be played here.

## The scenes between two poses

```ts
import { easeInOut, interpolateScenes } from '@zpup/motion';

const halfway = interpolateScenes(figure, waving, 0.5); // the arm at -60 degrees

// In a page: from one pose to the other in 400 ms.
const start = performance.now();
function frame(now: number) {
  const t = Math.min(1, (now - start) / 400);
  picture.innerHTML = renderSvg(interpolateScenes(figure, waving, easeInOut(t)));
  if (t < 1) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

`interpolateScenes(from, to, t)` gives the first scene at 0, the second at 1 and a blend in between. What blends:

- **Numbers** move in a straight line: positions, sizes, strokes, the points of a path. Angles too, so a rotation from 0 to 360 is one full turn.
- **Values left out** count as their default. A pose that sets `rotate` on an arm blends with a scene that never mentions it. This covers `translate`, `rotate`, `scale`, `zoom`, `stroke`, `outline`, `ridge`, `tipDiameter`, `color` and `outlineColor`.
- **Hex colors** (`#rgb`, `#rrggbb`, with or without alpha) blend channel by channel.

Everything else is taken from the nearer scene, so it switches at the halfway point: `true` and `false`, colors written as names or `rgb()`, a list that is longer in one scene, a shape whose `type` differs. To blend a color, write both as hex. To make a shape appear, keep it in both scenes and change its size or `visible`.

A `t` below 0 or above 1 goes on past that end, which is what `overshoot` uses. The result is not checked. Two valid scenes with the same shapes blend to a valid scene, and `renderSvg` reports it when one does not.

## Several poses in a row

```ts
import { sceneAt } from '@zpup/motion';

const swing = [-40, 0, 40, 0].map((z) =>
  applyChanges(figure, [{ op: 'set', path: '#arm.rotate', value: { z } }]),
);

// One round of the swing every 800 ms, for as long as the page plays it.
function frame(now: number) {
  picture.innerHTML = renderSvg(sceneAt(swing, now / 800, { loop: true }));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

`sceneAt(scenes, t)` spaces the scenes evenly from 0 to 1 and blends the two nearest. With `loop: true` the last scene goes on to the first, and any `t` is somewhere on the round. `ease` shapes each step from one scene to the next.

## Easing

An easing takes how far along in time and returns how far along in the move. Pass the result as `t`, or pass the function as `ease` to `sceneAt`. Any function from 0..1 to 0..1 works.

| function    | the move                                                 |
| ----------- | -------------------------------------------------------- |
| `easeIn`    | Starts slowly: something falling, or leaving.            |
| `easeOut`   | Slows to a stop: something arriving.                     |
| `easeInOut` | Starts and ends slowly: from rest to rest.               |
| `overshoot` | Goes about a tenth past the end and settles back: a hop. |

## A file that plays by itself

```ts
import { easeInOut, renderMotionSvg } from '@zpup/motion';

const inhale = applyChanges(figure, [{ op: 'set', path: '#body.stroke', value: 33 }]);
const breathing = renderMotionSvg([figure, inhale], { duration: 3, ease: easeInOut });
```

`renderMotionSvg` returns one SVG document that plays with no script: in a page, in an `<img>` and in a README. It takes the poses as a list, spaced evenly as in `sceneAt`, or a function that gives the scene at `t` from 0 to 1 for a move that is not a blend of poses.

```ts
// Three waves in a round. A function can also set what does not blend, such as `visible` for a blink.
const waves = renderMotionSvg(
  (t) =>
    applyChanges(figure, [
      { op: 'set', path: '#arm.rotate', value: { z: -90 + 30 * Math.sin(6 * Math.PI * t) } },
    ]),
  { duration: 2 },
);
```

| option     | default                        | what it sets                                                                                                                   |
| ---------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `duration` | `1`                            | Seconds one round takes.                                                                                                       |
| `steps`    | 12 for each second, at least 2 | How many times the scene is drawn after the start, from 1 to 1000.                                                             |
| `loop`     | `true`                         | `true` plays without end, and a list goes on from its last scene to its first. `false` plays once and stays on the last scene. |
| `ease`     | none                           | Shapes each step from one scene of a list to the next. A function gets `t` as it is.                                           |

The options of `renderSvg` (`precision`, `nodeIds`) are passed on.

The scene is drawn at `steps` + 1 times, and the file moves every shape in a straight line from each drawing to the next. A drawing that lies on the line between its neighbors is left out, so a slow move costs little however many steps it has. A move that is written several times, as for the layers of a soft tube and the copies in an outline, is written once. A scene that does not move gives exactly what `renderSvg` gives.

What it costs: the pup of the examples wagging its tail for four seconds, with soft shading and an outline, is 25.5 KB (4.1 KB gzipped). One still picture of it is 9 KB, and its 48 drawings as whole pictures are 431 KB.

Some things cannot move between two drawings, and happen at a drawing instead:

- **A shape that comes or goes**, such as a part with `visible: false` or the face of a box that turns away. It appears at the first drawing that has it. One that goes stays as it was until the next drawing.
- **A shape that passes in front of another.** The order switches at a drawing.
- **The paint of soft and cel shading.** One gradient cannot be moved into another, so the paint switches while the outline of the shape goes on moving.

More `steps` make these moments shorter.

### A scene that only turns

Two functions write a turn. `renderSpinSvg` of `@zpup/core` is made for it, and `renderMotionSvg` takes it as one more move:

```ts
import { renderSpinSvg } from '@zpup/core';
import { renderMotionSvg } from '@zpup/motion';

const made = renderSpinSvg(scene, { duration: 8 });

const general = renderMotionSvg(
  (t) => ({ ...scene, rotate: { ...scene.rotate, y: (scene.rotate?.y ?? 0) + 360 * t } }),
  { duration: 8, steps: 36 },
);
```

Both draw the scene every 10 degrees and move each shape in a straight line in between. They differ in when one shape passes in front of another: `renderSpinSvg` looks for that moment every half degree and switches there, and `renderMotionSvg` switches at its next drawing. Paused at 60 moments in Chrome and compared with `renderSvg` at the same angle, drawn at twice the size, these are the pixels that differ by more than 40 of 255 in a channel:

| scene             | `renderSpinSvg` | median | worst | `renderMotionSvg` | median | worst |
| ----------------- | --------------- | ------ | ----- | ----------------- | ------ | ----- |
| pup               | 42.4 KB         | 136    | 424   | 40.1 KB           | 146    | 3,089 |
| pup, soft shading | 86.1 KB         | 185    | 463   | 54.2 KB           | 201    | 3,888 |
| robot             | 221.0 KB        | 398    | 930   | 143.8 KB          | 449    | 6,669 |
| lighthouse        | 129.4 KB        | 127    | 240   | 73.7 KB           | 104    | 287   |

The pup is 230,400 pixels at that size and the other two 288,000.

- For solids that do not pass each other, such as the lighthouse, `renderMotionSvg` gives the same turn in a smaller file.
- For a figure whose parts pass in front of each other, `renderSpinSvg` is the one that does not show a part on the wrong side for a moment. More `steps` help less than they would seem to: with 72 the worst moment of the pup is 665 pixels against 69.

The file cannot ask for `prefers-reduced-motion`, because SMIL has no media queries. A page that honors it shows the still picture to those who ask:

```html
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="figure.svg" />
  <img src="breathing.svg" alt="A figure breathing" />
</picture>
```

Where nothing plays the file, as in a PNG made from it, it shows its first scene.

## Sprites on one sheet

```ts
import { renderSpritesSvg } from '@zpup/motion';

const sheet = renderSpritesSvg({ stand: figure, wave: waving, left: swing[0] });
```

Every scene becomes a `<symbol>` with its name as id, drawn once in a grid. The sheet is SVG, so a sprite is sharp at any size. There are three ways to show one:

```html
<!-- The sheet is a file, and the page wants one sprite of it. Give the image the size of the scene. -->
<img src="sheet.svg#wave-view" width="100" height="100" alt="" />

<!-- The same as a background. -->
<div style="width: 100px; height: 100px; background: url(sheet.svg#wave-view) 0 0 / 100% 100%"></div>

<!-- The sheet is in the page, hidden, and the page draws from it. -->
<svg width="100" height="100"><use href="#wave" /></svg>
```

Hide a sheet that is in the page by giving it no size (`position: absolute; width: 0; height: 0`), not with `display: none`. Chrome does not paint the gradients of soft and cel shading from a sheet that is not displayed.

The cells are as large as the largest scene and go from left to right, then down. `columns` sets how many are in a row, and the default is the square root of the number of scenes, rounded up. A smaller scene sits in the middle of its cell. The background and the title of a scene are left out, and a gradient that several scenes use is written once.

A name starts with a letter or `_` and has only letters, digits, `_` and `-`, so that it can be an id.

## A picture in layers

```ts
import { renderLayersSvg, splitLayers } from '@zpup/motion';

const [rest, arm] = splitLayers(figure, ['arm']);
const svg = renderLayersSvg({ rest, arm: { ...arm, outline: 2 } });
```

```css
[data-layer="arm"] {
  transform-box: fill-box;
  transform-origin: top;
  animation: swing 1s ease-in-out infinite alternate;
}
```

`splitLayers(scene, ids)` returns the scene without the named nodes, then one scene for each id with that node alone. Each is drawn from the same view and the node stays where it was, because the groups it sits in are kept with their `translate`, `rotate` and `scale`. A named node inside another named node is drawn in its own scene only.

`renderLayersSvg(layers)` draws scenes of one size into one document, each in a `<g>` with its name in `data-layer`, the first at the bottom. A rule then fades, moves or hides a layer as a whole, and each scene has its own `outline` and `shading`. The size, the title and the background are the first scene's.

**Layers hide each other by their order, not by depth.** Split a tail from a body and draw it second, and the tail is in front of the body from every side. So this fits what is in front anyway, or apart: a character over its ground, a hand over a table, a badge. The same goes for an outline: each layer has its own, and it shows over the layers below.

## A picture that is drawn again and again

```ts
import { mount, sceneAt } from '@zpup/motion';

const picture = mount(document.querySelector('#stage')!, renderSvg(figure));

function frame(now: number) {
  picture.update(renderSvg(sceneAt(swing, now / 800, { loop: true })));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

`mount(target, svg)` adds the picture to the end of `target` as an `<svg>` element and returns a handle. `update(svg)` changes that element into the next picture by setting the attributes that differ, and `remove()` takes it out. It takes what `renderSvg` and `renderLayersSvg` return.

The reason to use it is that the elements stay. With `innerHTML` every frame makes new ones, so a hover ends, a listener on a shape is gone and a CSS transition or animation starts over. It is not about speed: for the pup of the examples, 22 elements, an update takes 0.03 ms and `innerHTML` 0.05 ms in Chrome with the layout, and drawing the scene takes 0.08 ms.

Elements are matched by their place: the n-th shape of one picture becomes the n-th shape of the next. When a part moves in front of another, the two elements swap what they show. So a listener belongs on the `<svg>`, which is `picture.element`, or on a layer of `renderLayersSvg`, which stays one element. With `nodeIds: true` each shape says in `data-node` which node it draws now.

`update` throws a `SyntaxError` for text that is not a picture of this library and leaves the page as it was.

## Not here

- A clock. The caller decides what `t` is, from `requestAnimationFrame`, a frame counter or a slider.
- Matching shapes between scenes that have different shapes. Poses made as changes to one scene always match.
- Depth between layers, and listeners that follow a node through a change of order. Both need the picture to be one list of shapes, which is what `renderSvg` draws.

## License

MIT
