# Changelog

## 0.1.0

The first version. It is experimental: names and behavior may change before 1.0.

- `inspectFrame(frame)`: for every node with an id, how much of it shows in the picture (`drawn`, `visible`, `fraction`) and where it is (`bounds`, `visibleBounds`, `center`).
- `nodeAt(frame, x, y)`: the node on top at a point, as the ids of the nodes it sits in and its own.
- `compareFrames(a, b)`: where two pictures of the same size show a different color, how large that is, and on which nodes.
- It reads a `Frame` from `compileScene` and uses the `nodePath` of its items.
