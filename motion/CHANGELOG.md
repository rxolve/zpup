# Changelog

## 0.1.0

The first version. It is experimental: names and behavior may change before 1.0.

- `applyChanges(scene, changes)` and `ChangeError`, moved here from `@zpup/mcp`, so that a program can make a pose the way the server does. The paths, the operations and the messages are the same.
- `interpolateScenes(from, to, t)`: the scene part of the way from one scene to another. Numbers and hex colors blend, a transform, stroke or color that one scene leaves out counts as its default, and what cannot be blended switches at the halfway point.
- `sceneAt(scenes, t, { loop, ease })`: the scene at `t` along a list of scenes, for a walk or any other move in several poses.
- `easeIn`, `easeOut`, `easeInOut` and `overshoot`, to pace a move.
