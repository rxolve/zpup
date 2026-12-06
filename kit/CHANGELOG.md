# Changelog

## Unreleased

- `dashedLine` and `arrow` take `shade` and pass it on to the lines they make. `shade: false` keeps those in their one color under `shading: "soft"` and `"cel"`, where every dash is otherwise a tube of seven strokes: a dashed line and a dashed arrow 160 units long are 4.4 KB that way and 24 KB without it. Left out, nothing changes. The head of an arrow is a cone, which soft shading shades either way. The option needs `@zpup/core` 1.3.0 or later.

## 0.1.0

The first version. It is experimental: names and behavior may change before 1.0.

- `sceneBounds(scene)`: the box around what a scene draws, in image pixels, with strokes and the line of `outline`. Curves are measured where they run. `frameBounds(frame)` is the same for a compiled scene.
- `fitScene(scene)` and `fitScenes(scenes)`: the drawing moved to the middle of the image and sized to fill it, with a margin. Several scenes get one frame.
- `measure(node)`: the space a node or a list of nodes takes up inside its parent, on all three axes.
- `place(node, base, { x, y, z, gap })` and `arrange(nodes)`: a node moved next to another one, and nodes in a row.
- `onBall(detail, { diameter, right, up })`: a detail on the surface of a ball, by two angles.
- `lookAt(from, to)` and `billboard(node, view)`: the `rotate` that points a node at a place, and the one that turns it to the viewer.
- `shadow(node)`: a flat ellipse on the ground under a node.
- `arrow(points)` and `dashedLine(points)`: a pointer with a cone for a head and a dashed or dotted line, through the points of a `path`.
- `recolor(target, colors)` and `colorsOf(target)`: a scene, a node or a list of nodes in other colors, and the colors it writes.
- `instance(node, id, { translate, rotate, scale, visible, colors, parts })`: a copy of a node under a name of its own, with every id inside it prefixed by that name. `colors` recolors the copy, and `parts` leaves out, swaps or changes single parts by their id, so one figure serves for several characters.
