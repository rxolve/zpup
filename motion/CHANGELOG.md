# Changelog

## 0.1.0

The first version. It is experimental: names and behavior may change before 1.0.

- `applyChanges(scene, changes)` and `ChangeError`, moved here from `@zpup/mcp`, so that a program can make a pose the way the server does. The paths, the operations and the messages are the same.
- `interpolateScenes(from, to, t)`: the scene part of the way from one scene to another. Numbers and hex colors blend, a transform, stroke or color that one scene leaves out counts as its default, and what cannot be blended switches at the halfway point.
- `sceneAt(scenes, t, { loop, ease })`: the scene at `t` along a list of scenes, for a walk or any other move in several poses.
- `easeIn`, `easeOut`, `easeInOut` and `overshoot`, to pace a move.
- `renderMotionSvg(scenes, { duration, steps, loop, ease })`: a move as one SVG document that plays by itself, with no script. It draws the scene at some times and moves each shape from one drawing to the next. It takes a list of poses or a function of `t`.
- `renderSpritesSvg(sprites, { columns })`: several scenes on one SVG sheet, each a `<symbol>` with a `<view>`, to show with `<use href="#name">` or `<img src="sheet.svg#name-view">`.
- `splitLayers(scene, ids)` and `renderLayersSvg(layers)`: parts of a scene as scenes of their own, and several scenes in one document, each in a `<g data-layer="name">` that CSS can style or move and that has its own outline.
- `mount(target, svg)`: a picture in a page that `update(svg)` changes in place, so that its elements stay with their listeners, their hover and their running CSS animations.

`@zpup/core` is a peer dependency: the four functions that draw call its `renderSvg`.
