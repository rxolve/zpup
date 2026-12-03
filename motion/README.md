# @zpup/motion

Moves a [Zpup](https://github.com/rxolve/zpup) scene. A scene is plain data, so a pose is the scene with a few values changed, and a move is the scenes between two poses, each drawn with `renderSvg`. This package has the functions for those two steps.

It reads a scene and returns a scene. It does not draw, keeps no clock and has no dependencies, so it runs wherever the scene does: in a browser as the page plays, or in a script that draws frames beforehand.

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

## Not here

- Drawing. `renderSvg` from `@zpup/core` draws each scene.
- A clock. The caller decides what `t` is, from `requestAnimationFrame`, a frame counter or a slider.
- Matching shapes between scenes that have different shapes. Poses made as changes to one scene always match.

## License

MIT
