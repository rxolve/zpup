# Changelog

## 0.1.0

The first version. It is experimental: names and behavior may change before 1.0.

- `inspectFrame(frame)`: for every node with an id, how much of it shows in the picture (`drawn`, `visible`, `fraction`) and where it is (`bounds`, `visibleBounds`, `center`).
- `nodeAt(frame, x, y)`: the node on top at a point, as the ids of the nodes it sits in and its own.
- `compareFrames(a, b)`: where two pictures of the same size show a different color, how large that is, and on which nodes.
- `colorPairs(frame)`: for every two nodes, how far apart their colors look to normal color vision and to three kinds of color blindness, the hardest pair first. `shownColors(frame)` lists the colors each node shows, with their areas.
- `colorDifference(a, b, vision)` and `seenAs(color, vision)`: the same measure for two colors alone, and the color a kind of vision sees in place of one. The kinds are `"normal"`, `"protan"`, `"deutan"` and `"tritan"`, listed in `VISIONS`.
- It reads a `Frame` from `compileScene` and uses the `nodePath` of its items.
