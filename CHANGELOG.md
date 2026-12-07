# Changelog

## Unreleased

A picture changes only where a solid with `shade: false` is sunk into a dot of its color under soft or cel shading.

- Such a solid is painted with the dot's gradient, laid where the dot's is. It used to keep one tone on the shaded ball, so an ear sunk into a head showed as a flat patch at its root: at a cat's own view, 167 square pixels of the head in a 200 by 200 picture. Inside the head the picture is now the same as without the ear, and where the ear sticks out it goes on into the head's light and shade. The faces are drawn from the dot's middle and moved there with a `transform`, and the gradient's id names only the color and the radius (`zs-r32-e0a458`), so `@zpup/motion` moves such a face with its dot, and `renderSpinSvg` does the same. A face with a color of its own, an open solid, and a solid sunk into an ellipsoid or a hemisphere stay as they were.
- The items of a `Frame` have an optional `ball` field for such a face: the dot's middle and radius, in pixels. Its type is exported as `BallPlace`.
- A bundle that imports `renderSvg` grows by 1.9 KB, to 60.8 KB.

## 1.3.0

One new option. It is on by default as things were, and a scene without it draws exactly as before.

- `shade: false` on a `dot`, a `path` and the other flat shapes (`ellipse`, `rect`, `polygon`) keeps the shape in its one color under `shading: "soft"` and `"cel"`. Those paint every line that is not filled as a tube, however thin it is, which is the line stroked seven times, or twice with cel. On the bars of a window at a width of 1 that shows as nothing but a larger file. A house that a model drew, with four such lines, goes from 7.8 KB to 5.1 KB as a still picture and from 218 KB to 192 KB as a turning one, and looks the same. The option changes nothing on a filled shape or in a scene with flat shading. On a solid, `shade` is what it was: the fixed tones of its faces.
- The `soft` field of an item in a `Frame` can be `"none"`, for a dot or a line with `shade: false`, and the type `SoftKind` includes it.
- `schema.json` has the option, and messages that list the options of a dot or a flat shape name it.
- The README said that lines stay as they are under soft shading. Every line that is not filled is a tube there, and the README and `llms.txt` say so now.

## 1.2.2

Only words changed: the hint of one warning, and `llms.txt`. The library draws as in 1.2.1 and reports what it reported.

- The warning about shapes that pass through each other says what a solid needs. Its hint ended with "Shapes of the same color can overlap freely" for every pair, which is not enough for a solid: its faces are painted lighter and darker than its color, so a pyramid in the color of the ball it is sunk into was reported again. A pair with a shaded solid in it is now told that the solid also needs `shade: false`, and a pair that already has one color is told only that, with the solid named. What is reported is as before.
- `llms.txt` says how to stand a chimney on a roof, how to give a gable roof ends in the wall's color, where the ground under things goes, that a solid reaches half its `stroke` past its sizes, and that shapes which only touch get no warning. A door on a wall goes in front of it by half the door's own `stroke`, where the text gave 0.5 without saying of what, and an eye on a ball has its `z` for a ball of any size, where the text gave it for one of stroke 40. It also says how far to sink an ear into a round head so that no corner of its base is left outside.
- `llms.txt` said the first frame of a turning picture is identical to `renderSvg(scene)`. The picture is the same and the text is not: `renderSpinSvg` keeps one decimal by default and `renderSvg` two.

## 1.2.1

One warning changed. The library draws as in 1.2.0.

- `checkSceneWarnings` counts the area that is painted wrong when two shapes pass through each other. It used to count the smaller of the two areas where each is in front, which is less than what shows when the painter's order is the worse one for the pair: a ball sunk into the flat face of a hemisphere had 31% of its points in the wrong order and no warning. It has one now, and the area in the message is the area that shows the wrong shape. No picture changes.

## 1.2.0

A new node, a way to find a node's shapes in the picture, and the scene format as a JSON Schema file. A scene that was valid draws exactly as before.

- `ellipsoid`: a ball with a `width`, a `height` and a `depth` of its own, or one `diameter`. An egg, a bean, a pebble. Unlike a `dot`, which stays round, it follows `scale`, so scaling it or the group it is in squashes and stretches it. It is exactly as large as its sizes and takes one `color` and no `stroke`. Soft and cel shading paint it as a ball, it turns in `renderSpinSvg`, and it is sorted by its real surface against what is placed on it. The helper is `ellipsoid(options)` and the type is `EllipsoidNode`. A bundle that imports `renderSvg` grows by 2.0 KB (0.6 KB gzipped).
- Messages that list the node types now include `"ellipsoid"`, and `"egg"`, `"ovoid"` and `"spheroid"` as a `type` are answered with it.
- `nodeIds: true` in the options of `renderSvg` and `frameToSvg`: every drawn element gets a `data-node` attribute with the ids of the nodes it sits in and its own, outermost first, separated by spaces. `[data-node~="cat"]` then selects everything drawn for the node `cat`, whatever is nested in it included, so a page can style it, move it or tell what was clicked. The outline's copy of each shape carries it too.
- Each item of a `Frame` has a new field, `nodePath`, with the same ids as a list. `nodeId` is as before.
- `schema.json`: the scene format as a JSON Schema (draft 2020-12), in the package as `@zpup/core/schema.json` and at the root of the repository. It accepts every scene `checkScene` accepts, and refuses all it refuses but a word that is not a CSS color name and a pyramid's `ridge` longer than its `width`. A test compares the two on about 9,000 scenes. No code of the library reads the file, so a bundle that imports `renderSvg` is the size it was.

## 1.1.0

Two options for the look of a picture. Both are off by default, and a scene without them draws exactly as before.

- `shading: "cel"` on the scene: dots, thick lines and the round surfaces of solids are painted in two tones with a hard edge between them, lit from the upper left like `"soft"`. It reads as a print or a cartoon where `"soft"` reads as clay.
- `outline` on the scene, with `outlineColor` (default `"#333"`): a line of that width around the silhouette of the picture. It is drawn under everything, so it shows around the outside and wherever the background shows between shapes, and not between shapes that overlap. Small pictures read better against a busy background with it.
- Both work in still and turning pictures. A turning picture with an outline holds each shape twice and is about twice the size: the lighthouse goes from 129 KB to 256 KB.
- A `Frame` has a new field, `outline` (its width in pixels and its color, or undefined), and its `shading` can be `"cel"`.

## 1.0.1

Only the words changed; the library draws as in 1.0.0.

- The README and `llms.txt` say that motion is possible: a scene is data, so a walk is the scene changed and drawn again, as the program runs or beforehand onto a sprite sheet. They used to list animation among the things not planned, which read as if nothing could move. What is not planned is animation inside one SVG file other than the constant turn.
- The README links to [a small game](https://rxolve.github.io/zpup/game/) whose pictures are all sprite sheets drawn from scenes, and names game sprites among the uses.

## 1.0.0

The scene format and the exported functions are now stable. Nothing in the format changed since 0.5.0: a scene that was valid there is valid here and draws the same.

- [docs/decisions.md](docs/decisions.md) says what 1.x keeps (the format, every option's meaning and default, the exported functions, the fields of an issue and of a `Frame`) and what may still get better (depth sorting, shading, the turning animation, the wording of messages), and no decision in it is left open.
- The type `SoftKind`, which `DotItem` and `PathItem` already used, is exported.
- Checked: a turning SVG with soft shading switches the outlines of a tilted round side one at a time in Chromium, WebKit and Firefox.

## 0.5.0

Added

- Open solids. A face option set to `false` (`"frontFace": false`, `"topFace": false`, `"backface": false`) leaves that face out, on every solid. The other faces are then thin walls seen from both sides: the inside shows through the opening, and shapes placed inside are drawn in front of the far wall and behind the near one. This gives a cup with pencils in it, an open box, a bowl and a tube you can see through. `inside` sets the color of the inside; without it, a darker `color` is used.

Changed

- `false` on a face option of a solid was an error ("faces cannot be left out") and is now accepted. `true` is still an error. Closed solids are drawn exactly as before.

## 0.4.1

Fixed

- A turning SVG with many shapes no longer stops in Firefox. The groups that are not on screen are now hidden with `display` where they used `visibility`; Firefox went on animating everything inside an invisible group, and a soft-shaded scene of about twenty shapes drew no frame at all. The pictures are the same in every browser.

## 0.4.0

Added

- `tipDiameter` on a `cone` cuts its tip off and is the diameter of that end: a lamp shade, a plant pot, a cup. It may be larger than `diameter`. The far end takes `frontFace`, as a cylinder's does. A node of type `frustum` is answered with this.

Changed

- With `shading: "soft"`, a ball's edge that faces the light stays near its own color and only the far edge goes dark. The whole rim used to be darkened, so a ball a few pixels wide showed as a dark ring around its color. Pictures with soft balls and domes come out a little lighter.
- `frontFace` on a cone that ends in a point is answered with what it needs (`tipDiameter`), where it used to be an unknown option.

## 0.3.1

Fixed

- Two filled flat shapes lying in one plane, such as a road on a lawn, are now painted in tree order at every view angle: the later one on top. Before, the earlier one covered the later one when neither had a stroke, and with strokes the order changed with the view.

Changed

- `translate` or `scale` on the scene is answered with what to use in its place.
- `llms.txt` says which way a round solid points when laid on its side, how far in front of a wall to put a door, and that the scene itself cannot be moved.

## 0.3.0

Added

- `pyramid`: a solid on a rectangular base with its top straight above the middle. It stands upright with no rotation. `ridge` makes the top an edge along x: as long as the width it is a gable roof or a wedge, shorter a hip roof.
- The types `wedge`, `prism` and `roof` are answered with how to write them as a pyramid.

## 0.2.1

Documentation only.

- `llms.txt` says where a `cylinder`, `cone` and `hemisphere` end up once they are stood upright, with an example of stacking them.
- The README states the bundle size and that there is no text shape and no clipping.

## 0.2.0

Added

- `dot`: a ball at a point, with `stroke` as its diameter.
- `shading: "soft"` on the scene: dots and the round surfaces of solids get a gradient, and thick lines are drawn as tubes, as if lit from the upper left. It works in still and turning pictures.
- `checkSceneWarnings` reports shapes of different colors that pass through each other, with the area that ends up in the wrong order and the view angle where it shows most.

Fixed

- Depth sorting around solids. The side of a cylinder is now only its visible part, so it no longer paints over a post standing inside a ring. Two solids that a flat face separates are ordered by that face. When no order is right, the one that hides the least area is chosen.
- Soft tubes and tilted round sides now turn in Safari.

Changed

- The name is written Zpup in prose and in error messages (`Invalid Zpup scene`). The package name, identifiers and URLs are unchanged.

## 0.1.0

The first release: scene tree, transforms, orthographic projection, depth sorting, `renderSvg`, `renderSpinSvg`, validation with hints, and the solids `box`, `cylinder`, `cone` and `hemisphere`.
