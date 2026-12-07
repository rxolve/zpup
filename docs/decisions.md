# Design decisions

Short notes on the choices where there was a real fork in the road. Each has a status:

- **settled**: part of what 1.0 promises. It does not change within 1.x.
- **may improve**: how a picture is worked out, not what a scene means. A later version may do it better, and the picture a scene produces can change with it.

## What 1.0 promises

Within 1.x:

- A scene that is valid stays valid, and every option keeps its meaning and its default. Shapes and options may be added; none is renamed or removed.
- The exported functions keep their names, arguments and options. A `Frame` from `compileScene` keeps its fields; which items it holds for a scene, and in what order, is part of how the picture is worked out. An issue keeps its fields (`path`, `pathSegments`, `expected`, `received`, `detail`, `message`, `hint`).
- The picture is not promised to the byte. A fix to depth sorting, shading or the turning animation can change the SVG a scene produces, in a minor version, and the changelog says so. Within one version the output is deterministic.
- The wording of errors and warnings may change, and new warnings may be added. A scene never becomes invalid because of a new warning.

Not planned for 1.x: perspective, lighting, textures, a text shape and clipping.

Motion is possible, and the caller plays it. A scene is plain data, so a walk or any other motion is the scene changed and drawn again: either as the program runs, or beforehand, as the MCP server does when it draws a scene in several poses onto one sprite sheet for a game to play. What `@zpup/core` does inside one SVG file is the constant turn and nothing else. Other moves as one file are `@zpup/motion`'s, which draws scenes with the library and works on the pictures (see [Packages](#packages)).

## Scene format

**The scene is a plain JSON tree; helpers are optional sugar.** (settled)
`group()`, `ellipse()` and friends only add a `type` field, as the first key, so their output serialized as JSON reads like a hand-written scene. Nothing is a class instance, so scenes can be generated, diffed, stored and sent over the wire. This is what "AI-friendly" means in practice.

**Vectors are objects with optional keys, not arrays.** (settled)
`{ x: 10 }` is self-describing and partial; `[10, 0, 0]` is shorter but easy to get wrong. Accepting only one form keeps validation and error messages simple. An array is rejected with a message that shows the object form.

**Unknown options are errors.** (settled)
A typo such as `colour` fails with a "did you mean" hint instead of being silently ignored. All problems in a scene are reported at once.

**Any node may have children.** (settled)
A shape can carry children (eyes on a head) without a wrapping group. `group` is a node that draws nothing.

**`path` is open by default; `rect`, `ellipse` and `polygon` are closed.** (settled)
Zdog closes paths by default. Open reads more naturally for "a line from A to B". In the 76 scenes the benchmark has on record, 30 of 416 paths set `closed: true` and none set it to `false`, so the default is the common case.

**Colors are validated CSS color strings.** (settled)
Hex, functional notation, and named colors pass; anything else is rejected, and all text is escaped on output, so a scene from an untrusted source cannot inject markup. A bare word must be one of the 148 CSS color names, `transparent` or `currentColor` (in any case); `"blu"` is an error with "Did you mean "blue"?", where it used to pass and draw in the browser's default color. The names are the table the solid shading already needed, so checking them added about 1 KB (0.35 KB gzipped) of code.

**Issues carry their path as segments and their message without it.** (settled)
`path` (`scene.children[0].stroke`) and `message` (path, node id, then the text) are for people. `pathSegments` (`["scene", "children", 0, "stroke"]`) and `detail` (the text alone) are for tools that show the location on their own, such as the playground; the string form cannot be split back reliably when a key contains a dot or a bracket.

**Option errors are validation errors.** (settled)
`renderSvg`, `frameToSvg` and `renderSpinSvg` all report bad or unknown options as `ZpupValidationError` issues with paths such as `options.precision`, together with any scene problems, rather than as `RangeError`. One error type means one `catch` for everything a caller passed in.

**A node with the wrong type is still checked.** (may improve)
When the intended type is clear (`circle`, a typo such as `cilinder`, `cube`), the other options are checked as that type, but options it requires are not demanded, since they may have been meant under other names. When the node has to be written differently (`sphere`, `line`, `triangle`), only the options every node shares are checked, and the hint shows what to write. Either way one round of fixes should be enough, which matters for a language model repairing its own output.

**Warnings are a separate function.** (settled)
`checkSceneWarnings` reports what is valid but probably unintended: angles that look like radians, shapes entirely outside the image (the usual sign of top-left coordinates), a scene that draws nothing, solids whose color cannot be shaded, and shapes of different colors that pass through each other. A severity field on `checkScene`'s issues would have broken every caller that reads "no issues" as "valid", including the benchmark's checker. The warnings use the same issue fields and message form. They are conservative: whole numbers never count as radians (`90`, `5`, `0`), one small angle on its own only counts when it is close to a common radian value such as π/4, and a shape only counts as off-screen when no part of it, stroke included, is inside the image.

**The format is also a JSON Schema, as a file that no code reads.** (settled in approach)
A model that fills in a schema, an editor that completes a scene and a program in another language all want the format as data. It is written once in `schema/scene.ts`, and `pnpm schema` writes `schema.json` (draft 2020-12, 26 KB, 4.0 KB gzipped), which the package holds as `@zpup/core/schema.json`. The library does not import it, so a bundle that imports `renderSvg` is the size it was, 58.7 KB.
It is a second description of the format beside the validator, and two descriptions drift apart. Three tests hold them together. The file must be what `schema/scene.ts` builds. The options the schema lists for the scene and for each node type must be the validator's own tables. And about 9,000 scenes, made by changing one thing at a time in a scene that uses every node type and option, are judged by both: the schema must accept all that `checkScene` accepts, and may accept what it refuses for two reasons only, which a schema cannot say. One is a word that is not a CSS color name, since a pattern for 148 names in any letter case would be most of the file. The other is a pyramid's `ridge` longer than its `width`, which compares one number with another. So `checkScene` stays the judge, and its messages say how to fix a scene, which a schema's do not.
The tests carry a small validator for the keywords the schema uses. The file was also run through Ajv on the same scenes, outside the tests, with the same verdict on every one. Ajv compiles it with its default options and logs a `strictTuples` note for the first point of a path. With `strict: true` it needs `strictTuples: false`.
The forms of a node that exclude each other are separate entries: an ellipse or an ellipsoid by one `diameter` or by its sizes, a cone that is pointed or cut. A scene does not take a `$schema` key, since that would be a new key in the format for the sake of editors, which can be pointed at the file in their settings. The strict structured output modes of model APIs each take their own part of JSON Schema. The file uses recursion and bounds on numbers, and it was not tried against any of them.

## Coordinates and rotation

**x right, y down, z toward the viewer.** (settled)
x and y match SVG, CSS and Zdog, so numbers mean the same thing as in the tools designers already use, and "larger z is closer" is easy to remember. The system is left-handed as a result.

**Angles are in degrees.** (settled)
`90` is exact and readable in JSON; `1.5707963` is neither. Zdog uses radians. Multiples of 90 degrees produce exact results.

**Rotation order: z, then y, then x.** (settled)
The same order Zdog uses, so a view rotation of `{ x: -20, y: 30 }` spins the scene about its vertical axis and then tilts it, which is the turntable behavior people expect. Positive `z` is clockwise on screen, like CSS `rotate()`.

**Node transform order: scale, rotate, translate.** (settled)
The conventional order; children inherit the composed transform.

**Stroke width scales with the node.** (settled)
The factor is the cube root of the transform's determinant: exactly `s` for a uniform scale `s`, and a sensible average for non-uniform scale. Scene `zoom` scales strokes too.

## Solids

**`box`, `cylinder`, `cone` and `hemisphere`, with Zdog's conventions.** (settled)
Option names follow the flat shapes (`diameter`, `width`, `height`, `color`, `stroke`) and Zdog (`length`, `frontFace`, `backface`, `rearFace`, `topFace` and so on), since language models write Zdog habits. Round solids point along local z, as in Zdog: a cylinder is centered with its `frontFace` at +z, a cone and a hemisphere have their flat side at z = 0 and point toward +z. `rotate: { x: 90 }` stands any of them up. Solids are always filled, so `fill: false` is rejected. A face option set to `false` leaves the face out, as in Zdog (see "A face can be left out" below).

The rear end of a round solid is `backface`, the word that on a flat shape says what it shows from behind, and a box calls the same side `rearFace`. This is Zdog's naming and it is kept: models that were given only the reference wrote `backface` on round solids and never `rearFace` (4 against 0 in the 76 scenes the benchmark has on record, too few to prove a habit, but nothing points the other way), and a `backface` on a box is answered with the name to use. The two meanings do not collide. On a flat shape `backface: false` hides the shape from behind; on a cylinder it leaves the rear end out, so from the front the cylinder looks as it did and from behind one looks into it. `true` is not accepted on a solid.

**`pyramid` stands up on its own, and `ridge` covers the roofs.** (settled)
Zdog has no pyramid, so there is no habit to follow. A pyramid is used almost only as a roof or a spire on top of a box, so it follows the box and not the cone: the base is in the x/z plane at y = 0 and the top is at y = -height, with no rotation needed. A model that drew a hut without it said the missing shape was "a pyramid or a wedge", which are one shape with a different top edge. `ridge` is the length of that edge along x: 0 is a point, the width is a gable roof or a wedge, and anything between is a hip roof. All of them are convex and have only flat faces, so they sort like a box.

**A cone's tip can be cut off.** (settled)
`tipDiameter` on a `cone` is the diameter of its far end, 0 by default. It covers the lamp shade, pot, cup and bucket, and it may be larger than `diameter`, so the wide end can be either one. The cut cone is a convex solid: its side is the contour lines joined by the part of each rim whose side faces the viewer, as for a cylinder, and its depth is the same line-of-sight test as the cone's with a second radius.

**A face can be left out, which opens the solid.** (settled)
Until 0.4.1 solids were always closed, and the reference told models to paint the far end of a cup darker. That reads as an opening only while the cup is empty: a pencil standing in it has to be in front of that dark face and behind the cup's side, and the side is painted before the face, so the three have no order. Models asked for a hollow shape in most sessions.

A face option set to `false` leaves the face out. The solid stays convex, so along any line of sight its surface is crossed at most twice, and the farther crossing is always the inside. That gives one rule: **faces that turn away from the viewer are painted, in the inside color, before the faces that turn toward it.** A closed solid drops those faces because its other faces cover them; an open one keeps them, and they show wherever the opening lets them. Nothing has to be clipped: the part of a far wall that is not behind the opening is behind a near wall, which is painted later.

- A flat face of an open solid is seen from both sides, like a flat shape with a `backface` color. It carries its outward normal, shows its inner color while the normal points away, and the turning animation switches it at the exact angle, with the mechanism flat shapes already had.
- A round surface has a second piece for its far half: the contour lines joined by the other part of each rim. Its depth is the far crossing of the line of sight, where the outside uses the near one. A pointed cone and a hemisphere have one opening, and all of their inside that can be seen is seen through it, so the piece is the outline of that opening and does not depend on the view.
- The outside of a cone or a hemisphere used to take in the base when the base faced the viewer, since the base was painted on top. For an open one it ends at the rim.
- Within a solid the order is: inner flat walls, inner round wall, outer round surface, outer flat faces. Inner walls only share edges with each other; the order between the flat and the round one is fixed so that the edge they share does not change with the view.
- Looking into the wide end of a cone, none of its outside can be seen. The piece is kept, since the animation needs every piece at every angle, but drawn as a point on the rim and painted first, where the inside covers it.
- What stands inside sorts by depth against each wall on its own: in front of the far crossing, behind the near one. The rule that a shape wholly outside the plane of a flat face is in front of or behind the whole solid still holds, since an open solid lies inside the same planes.

`inside` is the color of the inner side, shaded by direction like `color` (the floor of a box is lighter than its walls). Without it, `color` is taken a quarter of the way to black. The walls have no thickness, as in Zdog. Closed solids produce the same pieces as before; every example file is unchanged to the byte.

**One color, fixed shades per face.** (may improve)
With no lighting, a box in one color is a flat hexagon. So each face gets a lighter or darker version of `color` chosen by the direction the face points in the scene (after the node's own transforms, before the view): up is 25% toward white, down 30% toward black, and left and right are lighter and darker in proportion to how far they face sideways (up to 12%), so the two sides a box shows at any turn always differ. A round surface uses the direction perpendicular to its axis that faces most toward the front and slightly up, so an upright cylinder's side keeps `color` exactly and a cylinder pointing at the viewer gets a lighter side than its front end. This does not conflict with "no lighting": nothing depends on the view, a face keeps its color as the scene turns, and the result is the same as painting each face by hand. Near-white colors cannot get lighter and near-black ones cannot get darker, so for them the scale is moved and narrowed (the top of a white box stays white, the other faces get darker in half steps). Face options give a face an exact color, unshaded; `shade: false` paints every face in `color`. Colors that Zpup cannot parse (`currentColor`, `oklch()`) are drawn unshaded, with a warning.

**Faces turned away are left out of the still picture but kept in the animation.** (settled)
A solid is convex and closed, so its faces turned away from the viewer are always covered by its other faces. The still renderer drops them. The turning animation needs them, since they come into view, so it keeps them and requires only that they be painted before their own solid's other faces; wherever they are in the order otherwise, they are covered. This keeps them from adding paint-order changes.

**Round surfaces get their outline from the view.** (settled in approach)
A cylinder's side, a cone's side and a hemisphere's dome are not fixed outlines: their edge on screen is the contour where the surface turns away from the viewer. Each is built as one closed path from 3D points on the surface: the contour lines and the needed halves of the rims for a cylinder (commands `M L C C L C C Z`), the two lines from the rim to the tip and the far part of the rim for a cone (`M L L C C C C Z`), half of the rim and half of the sphere's contour circle for a hemisphere (`M C C C C Z`). The curves are arcs of circles in the solid's local space, so they stay exact under any transform, including non-uniform scale. The commands are the same at every view angle, which the turning animation needs. Where the choice of rim half switches (when an end is seen edge-on), both choices project to the same line, so the outline changes smoothly. The flat ends are ordinary fixed outlines drawn on top of the round surface.

When a cone's tip is inside its base on screen, there are no contour lines; the path runs to the tip and back along one line, which is covered by the same color. When the axis points straight at the viewer, the contour direction is undefined and a fixed fallback is used.

**Round outlines get extra keyframes where they need them.** (may improve)
The animation interpolates every coordinate in a straight line between keyframes. That is close for fixed 3D points (at most 0.38 pixels in the lighthouse with 36 keyframes) but not for an outline that is rebuilt from the view. So a round outline is checked at a quarter, half and three quarters of each interval, and the interval is split until the interpolated outline is within 0.5 pixels of the exact one (measured as the larger distance from any point of one outline to the other). Such a piece then gets its own `keyTimes`. Measured, with 36 keyframes and a full turn about y:

| Scene                                       | Before splitting | After | Extra keyframes |
| ------------------------------------------- | ---------------- | ----- | --------------- |
| Lighthouse (upright solids, 10 round faces) | 0.25 px          | same  | 0               |
| Cylinder along z, view tilted 20 degrees    | 1.3 px           | 0.48  | 8               |
| Cone along z, tilted 20 degrees             | 4.0 px           | 0.49  | 28              |
| Hemisphere along z, tilted 5 degrees        | 7.8 px           | 0.39  | 24              |

Upright solids on a turntable keep their outline, so they cost nothing. The worst case is an axis that passes exactly through the line of sight (no tilt): there the contour direction turns half a circle at once and the outline is rebuilt from the opposite side. Splitting confines that jump to 0.005 degrees, twice per turn, about 0.1 milliseconds each in an 8-second turn. In Chromium, frames paused around such a pass look right.

## Depth sorting of solids

**Faces of one solid are ordered by rule, not by depth.** (settled)
Comparing faces that share edges is a tie that flips back and forth as the view turns. Within a solid, the round surface is painted before the flat faces, which is always right for a convex solid (a visible flat end lies on top of the round surface next to it), and flat faces that both face the viewer only share edges, so their order does not matter and creates no constraint.

**Round surfaces have an exact depth.** (settled)
A plane fitted to a round surface's outline is wrong by up to its radius. Instead the line of sight through a screen point is followed into the solid's local space, where the solid has its plain shape, and its front surface is found exactly (a quadratic for the cylinder, cone or sphere, cut by the flat ends).

**A cylinder's side is only what can be seen of it.** (settled)
The side used to cover the whole silhouette, the end that faces the viewer included, since that end is painted on top. That is harmless for a cylinder alone and wrong for a ring around a post: the ring's side then covers the post where only the ring's lid lies between them. The side now ends at the near half of the rim at both ends, which is exactly its visible part. The path keeps its commands, and the outline no longer depends on which end faces the viewer.

**A solid is in front of or behind whatever lies wholly outside one of its flat faces.** (settled)
Two cylinders of one width stacked end to end have sides that share half a rim. Depth samples along that shared edge differ by rounding and by the half-pixel rounded edges, and the answer flipped at dozens of angles per turn. A solid lies on the inner side of each of its flat faces, so when the other shape (a whole solid, by its exact extent along the face's normal, or a flat shape or line, by its points and stroke) lies on the outer side of one, that plane separates them and the side the viewer is on decides, for every face of the solid at once. This also settles a detail that rests on a face.

**Against a round surface, the larger share of the overlap wins.** (may improve)
A flat detail on a round wall (a door on a tower) can be partly in front of the wall and partly behind it as it passes the wall's edge, where the wall's depth changes steeply; both parts are inside the overlap, so no single order is right. The order that is right for more of the area both cover (strokes included) wins, estimated on a 12 by 12 grid over the common bounds. Counting sample points instead flipped the door four times in the lighthouse, because most samples sat on the thin stroke at the edge.

**Measured.** Over a full turn in half-degree steps, no overlapping pair flips back within 2 degrees in the lighthouse (34 pieces, 111 overlapping pairs), a mug with a handle touching its side and a saucer, a robot of seven boxes touching face to face, or (checked once, not kept as a test) a rocket with fins. The first three are regression tests.

**Known limits.**

- Solids that cut into each other (a tower sunk into a dome) cannot be drawn correctly; rest them on flat faces.
- An open solid's walls have no thickness, and its inner round wall is one flat color, also with soft shading.
- A cone or hemisphere seen exactly along its axis is a plain disc: without lighting there is nothing else to show.
- Not new, but seen while testing: a curved `path` lying exactly in the plane of view (a mug handle with no tilt) has its two halves trade places hundreds of times per turn. Both halves are one color, so nothing changes on screen, but it adds paint-order changes to the animation.

## The ellipsoid

**`ellipsoid` is a node of its own, and a `dot` stays round.** (settled)
A dot is a point with a stroke, and a stroke scales by one factor (see "Stroke width scales with the node"), so a dot is a circle under any `scale`. That is what a scene has meant since 1.0 and it does not change. It leaves no way to draw an egg, or a ball that is squashed when it lands: two hemispheres have a seam and two shades, and a thick line has round ends but a straight middle. By the rule under "Packages" a thing goes into the format when a picture cannot be drawn without it, and this is one. It added 2.0 KB to a bundle that imports `renderSvg` (0.6 KB gzipped).

Its sizes are `width`, `height` and `depth`, as on a box, or one `diameter`, as on an ellipse. It has no `stroke`. A stroke around its outline would make it larger than its sizes by a margin that is not an ellipsoid, and an eye placed by those sizes would then be inside it. It has no faces, so it has no face options and no `shade`: it is one `color`, like a dot, and `shading` on the scene shades it as a ball.

**It is a ball of radius 1 under one more transform.** (settled in approach)
The sizes are a scale put in front of the node's own transform, and everything is worked out for the ball. Its outline is the picture of one great circle, the one whose points lie on the edge as seen (four curves, `M C C C C Z`, at every view). Its depth at a screen point is the sphere's, found by following the line of sight back into the ball's space, as for the round solids. So it is exact under any transform, a parent's uneven scale above a rotation included, and it sorts against details placed on it by its real surface.

A circle can start anywhere, and the turning animation moves each point of a path in a straight line between keyframes, so where it starts matters. The outline on screen is an ellipse, and one matrix without a turn in it takes a circle to that ellipse: the symmetric square root of the projection times its transpose. The path starts where that matrix puts the circle's start. Its points then move as little as the outline does, and a sphere's do not move at all, so a sphere in a turning picture is not animated.

A flat one (a size of 0) seen edge-on has no outline. The path then runs along the line it is seen as and back.

## Projection

**Orthographic only; no perspective and no lighting.** (settled)
These are what would turn Zpup into a weaker three.js. Orthographic projection is also affine, which keeps Bezier curves and ellipses exact after projection. The fixed face shades of solids (see above) are not lighting: they do not change with the view.

## Depth sorting

**Compare overlapping shapes where they overlap, then sort topologically.** (settled in approach; details may improve)
Zdog sorts by one center point per shape, which flips the order of shapes that overlap away from their centers. Zpup instead:

1. Flattens each shape to line segments in screen space.
2. For each pair whose screen bounds overlap, samples points that both shapes cover (outline points, crossings, the middle of the overlap between nearby strokes, and, where a round stroke reaches over the edge of a filled area, a point inside that area) and compares surface depth there.
3. Topologically sorts the resulting "paint before" constraints. Unconstrained shapes fall back to mean depth, then tree order. Cycles are broken where it shows least (see below).

Depth model: a round stroke is a tube and a single point is a sphere, so their surfaces bulge toward the viewer by the stroke radius; a filled area is a flat sheet at its plane. This lets a line or dot sit on a coplanar filled shape and still win.

**A cycle is broken at the shape that loses the least area.** (may improve)
Shapes that pass through each other can each be in front of the next, all the way round, and then no order is right. Breaking the cycle at the shape with the lowest mean depth, as before, sometimes picked the worst place: a red band around a white tower (a wider, shorter cylinder on the same axis) came out with the tower painted over the band's whole front, 1,498 wrong pixels of a 400 by 400 picture. Now, for each shape in the cycle, the area where it is in front of the shapes that should go before it is measured on a grid, and the shape that would lose the least goes first. Only shapes in a cycle that waits for nothing outside itself are candidates (found with Tarjan's algorithm), so a shape that merely waits for the cycle is never painted early. The measuring only runs when a cycle exists.

**Warn about shapes that pass through each other.** (may improve)
`checkSceneWarnings` looks at the scene from its own view and seven more turns about the vertical axis, and for each pair of pieces of different colors measures the area where one is in front and the area where the other is. When both are above zero the pieces pass through each other, and the wrong area is the one where the piece painted first is in front of the piece painted over it. That is at least the smaller of the two, and the larger when the sorter's order is the worse one for the pair. A pair of nodes is reported when that area reaches a thousandth of the image, with the area and the turn at which it shows most. Same colors are left alone: the wrong order cannot be seen there, and joints such as a leg entering a body are built that way on purpose. On the 48 scenes a small model wrote for the benchmark, the warning fires on 23, including 9 of the 10 whose turn error is above 1%.

The warning first counted the smaller of the two areas whatever was painted, on the thought that the sorter picks the better order for a pair. It does not always. A ball sunk into the flat face of a hemisphere is in front of the face over about 400 square pixels and behind it at the rim over about 18, and the sorter's samples lie on the outline of the face, where the face is in front, so the face went on top. The turn check found 392 of 1,264 covered points in the wrong order while the warning counted 18 and stayed silent. Counting what is painted makes the two agree (423 here), and on the 48 benchmark scenes it adds 4 warnings to the 19. Letting area decide in the sorter whenever samples disagree was tried and left out: it brought that scene down to 2% but painted the joint of the cactus's arm over its trunk at 8 of 24 turns, and changed a text close to a bubble. A narrower form was tried after that, where area decides only between a ball and a flat filled shape it passes through. It brings the scene to 2% as well and leaves the cactus alone, and it takes the whites of an octopus's eyes away at 8 of 24 turns: each is a flat ellipse set a little into the head, which is the same geometry as the ball in the face of the hemisphere. Nothing in the shapes tells a detail that is meant to show from a part that is sunk too deep, so the flat shape stays on top and the warning says what is wrong. It is not sent back to the model in the benchmark: the other formats have nothing like it, so it would not be a fair comparison.

The colors compared are the ones painted, so a shaded solid in the color of the ball it enters is still reported: its faces are lighter and darker than the ball, and the seam shows. The hint used to end with "Shapes of the same color can overlap freely" for every pair. A model that drew a cat gave the ears, two pyramids, the color of the head, got the same warning again, and lifted the ears off the head to end it. Now a pair with a shaded solid in it is told that the solid also needs `shade: false`, and a pair that already has one color is told only that, with the solid named. What is reported did not change.

**Sample points must lie inside the overlap, not on an edge.** (settled)
A point on a filled area's outline is inside or outside it depending on rounding. A dot whose center sat just outside a filled area was once compared only at such points, so as the view turned the answer alternated between "dot in front" and "unclear", and "unclear" fell back to mean depth. In the turning pup this flipped the shadow over the paws 330 times per turn, mostly for half a degree at a time. The extra sample inside the area fixed it: over a full turn in half-degree steps, flips between overlapping pieces went from 370 to 40, every one of them a real change of sides, and a dense grid of depth samples agrees with every answer.

**Unfilled outlines are sorted per segment.** (may improve)
Each line segment (and each half of a Bezier segment) is sorted on its own, and consecutive pieces that end up adjacent are joined back into one path. This lets a ring pass behind and in front of a sphere. The cost is that an outline can be emitted as several paths, which shows as darker joints if the color is translucent.

**Known limits.** Filled shapes are never split, so shapes that intersect or weave through each other cannot be drawn correctly. The pairwise step is O(n²) in the number of pieces; fine for illustrations, not for thousands of shapes.

**Speed without changing answers.** (settled)
The sorter runs 720 times per turning animation, so its speed matters. Profiled on the lighthouse, 97% of `renderSpinSvg` was in those sorts, mostly in depth queries from the area grid of round surfaces (8 million per animation). These were made cheaper without changing a single result: each shape keeps its stroke segments and outline edges in horizontal bands so a query only looks at the ones that can reach it; the area grid is evaluated a row at a time; pairs from different solids that cannot cover a common point are not compared (the overlap test that `renderSpinSvg` already ran is shared with the sorter); and hot functions stop allocating. The output is byte for byte the same. Median of five runs on a laptop:

| Scene      | Before   | After  |
| ---------- | -------- | ------ |
| hello      | 63 ms    | 56 ms  |
| pup        | 114 ms   | 89 ms  |
| lighthouse | 1,717 ms | 579 ms |

What is left is the area grid itself (12 by 12 points for each pair against a round surface, at every step) and the overlap tests. Checking the order at fewer angles and bisecting where it changes would be faster still, but it can miss a pair that overlaps for less than the coarse step, so the half-degree check stays. A test counts sorts and comparisons instead of timing them, so a regression fails on any machine.

**A detail on a plane that faces the viewer is in front of whatever lies behind that plane.** (settled)
Every flat shape whose points lie in its local x/y plane (all ellipses, rects and polygons, and paths with z = 0) passes that plane to the sorter. Before sampling, a pair is checked against it: if all of the other shape, stroke included, lies behind the plane by at least this shape's stroke radius, a parallel plane separates them and this shape is in front wherever they overlap. This was added for details on a sphere (see below). Filled ellipses on a plane half a unit outside a sphere already sorted right at every half degree, but an open curve with a stroke of 1 there was put behind the sphere at 8 to 22 of the 720 angles per turn, in runs of a few degrees near the sphere's outline, where the sphere's depth changes steeply and most samples fell on the inner edge of the stroke. With the plane test, every case in the test (filled with and without a stroke, and an open curve; facing front, sideways, up and diagonally; three view tilts; 720 angles each) sorts the detail after the sphere while it faces the viewer. A stroke that cuts into the sphere (a curve of stroke 3 half a unit outside) still fails near the outline, which is right: the two then intersect. The examples render byte for byte as before, and the pup's turn got faster (86 to 71 ms), since separated pairs skip sampling.

**Filled shapes in one plane keep tree order.** (settled)
A road on a lawn, a pupil on an iris: two filled flat shapes in the same plane are neither in front of the other. Sampling could not decide them. Without strokes, the test for "wholly behind the other's plane" passed for whichever came first, so the earlier shape covered the later one; with strokes, each one's rounded edge counted as bulging over the other's inside, and the answer changed with the view angle. They are now recognized before any sampling (every outline point of each within 1e-4 of the other's plane) and painted in tree order, the later one on top, which is what SVG and Zdog users expect and stays the same through a turn. Faces of solids are left to their own rules, and a line or dot on a filled shape still wins by its stroke, whatever the order. Found by a model drawing a street through the MCP server: its road vanished under the grass.

## Flat shapes seen from behind

**`backface` on flat shapes, with Zdog's meaning.** (settled)
`true` (default) draws both sides, `false` leaves the shape out while its front faces away, a color paints the back in that color. Zdog's option of the same name does the same on its shapes. Solids keep `backface` as a face color, which is also Zdog's (`Cylinder.backface`, `Cone.backface`, `Hemisphere.backface`), and `box` keeps `rearFace`; groups draw nothing and do not take it.

Why it is needed. In a turning character, an eye drawn as a dot on a head flickered as it went round: the sorter paints whole shapes, so the eye must switch from in front of the head to behind it, and the switch happened while the eye still overlapped the head's outline, so the overlapping area changed color in one frame, and every feature did it in turn. Making the eye a flat piece on the head's tangent plane shrinks the area at the switch to almost nothing, but the moment it moves behind the head still depends on the depth samples and can come a little early or late. With `backface: false` the piece is not drawn at all once it faces away, and it faces away exactly when it is edge-on, where it covers nothing; the order no longer decides.

**The front is the local +z side, carried as a normal.** (settled)
The front direction is local +z transformed by the inverse transpose of the node's whole transform (view included), with the sign kept under mirroring, as solids already do for their faces. Transforming +z as a direction instead (Zdog moves a `front` point with the shape) points it off the plane under a non-uniform scale with a rotation, and the shape would then disappear while it still had area. As a normal it turns edge-on exactly with the shape. Mirroring in x or y keeps the front; a negative z scale moves it to the other side, as in Zdog. Exactly edge-on counts as facing away, and so does a shape flattened to a line by a zero scale, which has no front.

**The still picture leaves hidden shapes out of the depth sort, not only out of the output.** (settled)
They have no area to compare, and an unneeded constraint could only bend the order of the rest.

**The turning animation switches at the exact angle.** (settled)
The turning angle enters one rotation about one axis, so the depth component of a front normal is `a cos θ + b sin θ + c`. Zpup reads it at 0, 90 and 180 degrees, solves it in closed form, and adds both roots to the epoch boundaries; in a test across all three axes, both directions, mirrored and tilted shapes, the roots agree with bisection on the compiled pieces to under 0.000001 degrees, and key times are written with six digits (0.00036 degrees). The stretch that starts at such a root is depth-sorted in its middle, where the shape has some area; whole steps are sorted as before. An epoch ends where a shape turns even if its order stays valid, and the next keeps that order. A shape with a back color is defined twice, the same geometry in two colors, and each epoch refers to the one it shows; a shape that never shows is not defined. When a shape turns exactly at angle 0, the epoch at 0 keeps its still-picture side for a millionth of the turn, so a renderer without SMIL still shows `renderSvg`'s picture. A scene without the option plans and renders byte for byte as before.

Measured on the test face (a ball with two eyes and a mouth, all filled, no stroke, `backface: false`): 8 epochs, all from the three features turning, with one order throughout; 14 KB. In Chromium, frames paused about 0.05 degrees before and after an eye and the mouth disappear and reappear show no jump: the piece is a sliver of under a pixel on either side. The lighthouse, which does not use the option, went from about 550 to 570 ms (median of five, measured before and after on one laptop).

**Strokes stay visible edge-on.** (settled)
A stroke is a tube, so a stroked flat piece is still a line when it is edge-on and pops when it goes. The guidance is to give surface details no stroke (or a thin one, placed half the stroke farther out so it does not cut into the surface). Zdog has the same limit.

**No warning for `backface: false` on an open line.** (settled)
An unfilled open path with `backface: false` does vanish at angles that surprise someone who did not think of its local +z, but the same scene is also the right way to draw a smile on a head. A warning could not tell the two apart, so there is none. The one warning added is for a scene where every shape is hidden this way.

## Rendering

**Core produces a `Frame`; renderers only paint it.** (settled)
`compileScene` returns projected, sorted 2D draw items. The SVG renderer is a small function over that list, and a canvas renderer can reuse it unchanged.

**SVG output is deterministic.** (settled)
Coordinates are rounded to a fixed precision (default 2), negative zero is never printed, and nothing depends on time, randomness or the environment, so output is safe for snapshot tests and server rendering.

**Dots are emitted as `<circle>`.** (settled)
Zero-length stroked paths render inconsistently across SVG renderers.

**A soft ball's gradient is centered toward the light.** (settled)
The radial gradient's circle sits up and to the left of the ball's middle and reaches past it (`cx 0.4, cy 0.36, r 0.7`), so the edge facing the light stays near the ball's own color and only the far edge goes dark. Centered on the ball, it darkened the whole rim by the same amount; that read as roundness on a large ball, but a ball of 4 to 12 pixels showed as a dark ring around its color, and about 70% of every ball was darker than the color asked for. The cost is a weaker outline on the lit side against a background of a similar color.

**Cel shading is soft shading with two stops at one offset.** (may improve)
`shading: "cel"` uses the same gradients as `"soft"`, placed the same way, with a light tone (0.16 of the way to white) up to an edge and a dark one (0.3 of the way to black) from it on: at 0.7 of a ball's gradient, which leaves a crescent on the side away from the light, and at 0.58 across a round side. A tube is two strokes where soft shading has seven. Nothing else differs, so it works wherever soft shading does, the turning picture included. With fewer strokes to a tube the files are smaller where there are many: the pup is 4.0 KB still and 51 KB turning, against 7.7 KB and 86 KB with soft shading. Its gradient ids start with `zc-` where the soft ones start with `zs-`, so pictures of both kinds can share a page. It is not lighting: the light is still fixed to the picture, and flat faces keep their fixed shades. It was added for a game whose pictures a model writes: at a few dozen pixels, soft shading read as clay and every thing looked like a toy.

**A line leaves soft shading by `shade: false`, not by its width.** (settled)
Soft shading paints every line that is not filled as a tube: the line stroked seven times, or twice with cel. At a width of 1 or 2 pixels the tones cannot be told apart, and the strokes are written all the same. In two houses that a model drew, the frames and bars of the windows were 35% and 42% of the file. A width under which a line stays plain was the alternative, and it needs no word from the caller. But the width on screen depends on `zoom` and on every `scale` above the line, so one scene would change its look when drawn larger, and pictures that exist would change. So the caller says it. `shade: false` on a dot, a path or a flat shape keeps it in its one color under soft and cel shading, and the shape is then drawn as flat shading draws it, to the byte. With it on their thin lines the two houses are 41% and 34% smaller as still pictures and 33% and 12% smaller as turning ones, and look the same. The default is true, so no scene that exists draws differently. The name is the one a solid has for the fixed tones of its faces, since both say whether the library makes tones from `color`. It is not one switch, though: a solid with `shade: false` loses the tones of its faces and soft shading goes on shading its round surfaces, as it did before the option reached lines. On the items of a `Frame` a shape that is left out has `soft: "none"`. Leaving the field empty would not do, because an unfilled path with no kind is what a renderer draws as a tube.

**A solid with `shade: false` sunk into a dot of its color takes the dot's gradient.** (may improve)
An ear that is a pyramid sunk into a round head, in the head's color and with `shade: false`, is one shape with the head in a flat picture. Under soft or cel shading the head is a gradient and the ear stays one tone, so a patch showed at the ear's root. A model drew such a cat with the numbers `llms.txt` gives, and at its own view 167 square pixels of the head (in a 200 by 200 picture) showed the ear's tone. A ray cast through every pixel split that into 128 where the ear really is in front of the head and 39 where its sunk root is painted over the head, which the painter's order cannot avoid without clipping. Placing the ear differently does not end it. With its base on the surface instead of sunk, no root is painted wrong, but 106 square pixels remain and the corners of the base stick out by 2.6. An ear 12 wide and 8 deep leaves 60.

Such a face is now painted with the dot's own gradient, laid where the dot's is. Where the two overlap they are painted alike, whichever is on top, so the patch is gone: inside the head, the cat with ears and the cat without them are the same to the pixel, soft and cel, at five views. Where the ear sticks out it goes on into the light and shade of the head, darker toward the tip with soft shading, and crossed by the edge of the head's dark crescent with cel. The depth order does not change and nothing is clipped. It is what flat shading does with one color, and the reason the warnings leave pairs of one color alone.

A face takes the gradient when its solid is closed and has `shade: false`, the face has no color of its own, and a corner of the solid is inside or on a shaded `dot` of the same color. When several dots qualify, the one with the most corners wins. Corners are fixed points, so the answer is the same at every angle, and the turning picture decides it once. An open solid is left out, since its walls also show their inside. So are an ellipsoid and a hemisphere as the ball: the box of their outline changes shape as the view turns, and the turning picture would have to animate the gradient's transform with it. A dot's box is a square that only moves.

The gradient is defined around the origin, in user units, and the face is drawn from the dot's middle and moved there with `transform="translate(x y)"`. Writing the dot's position into the gradient instead would need one gradient per dot and per drawing. `@zpup/motion` follows an element from one drawing to the next only while its paint stays the same, since a paint that points to a gradient cannot be animated. A face whose gradient changed at every step would be drawn anew at every step instead of moving. With the move in a transform, the gradient's id holds only the color and the radius (`zs-r32-e0a458`) and is the same in every drawing, so motion moves the face with its dot. In a turning picture the outline and the move go through the same key times as the dot. The first frame matches the still picture, and paused in Chromium at 50, 130 and 220 degrees a turning cat matches the still picture at each angle, soft and cel.

What it costs: one more gradient for each color and size of dot that has such a solid, a `ball` field on the items of a `Frame` (the dot's middle and radius), and 1.9 KB in a bundle that imports `renderSvg` (58.8 KB to 60.8 KB). Scenes without such a solid draw as before, to the byte.

**The outline is the silhouette, drawn underneath.** (settled in approach)
`outline` draws every item once more in one color, wider by the line on each side, in one group under all the others. What shows is the edge of everything taken together. A line around each shape was the alternative; it puts lines between the parts of one thing (a coat and its sleeves, the tiers of a tree), which reads as a diagram, and it would have to be sorted with the shapes. Under everything needs no sorting and no change to the items, and a caller who wants a line around one thing among several renders that thing as its own picture. In the turning picture each piece is defined once more for the line and placed under each paint order, which about doubles the file: the turning lighthouse is 129 KB without the line and 256 KB with it, and the still one 5.5 KB and 9.2 KB. The line is not a shape in the scene: it takes no part in depth sorting or in the warnings.

**Node ids reach the SVG only when asked, as a `data-node` attribute.** (settled)
`nodeIds: true` writes on every drawn element the ids of the nodes it sits in and its own, outermost first, separated by spaces. It is off by default, so no existing output changes. It is a `data-` attribute and not `id`: ids would collide when several images share a page, and one node is often several elements (a ring cut up by depth sorting, the strokes of a tube, the outline's copy). It is the whole path and not the node's own id because the picture is flat. A node's pieces are sorted in among the others, so there can be no `<g>` per node, and `[data-node~="cat"]` stands in for one. The outline's copies carry the attribute too, so a rule that hides or moves a node takes its part of the line along. An id with a space in it reads there as two ids. Ids are not restricted for that, since 1.x keeps every valid scene valid. The same list is on each item of a `Frame` as `nodePath`, for whatever works from the frame and not from the SVG. `renderSpinSvg` does not take the option. Nothing has needed it there.

## Turning animation

**`renderSpinSvg` animates geometry with SMIL and switches paint order in epochs.** (settled in approach; details may improve)
The goal is a 3D illustration that moves inside a GitHub README, where scripts and CSS in SVG files are stripped or ignored but SMIL plays. How it works:

1. Every piece (a filled shape, a face of a solid, a dot, or one segment of an outline) is defined once in `<defs>`. Its `d` (or `cx` and `cy` for a dot) is animated through keyframes at evenly spaced angles, 36 by default. Orthographic projection is affine, so a piece has the same path commands at every angle and only the numbers change; the browser interpolates linearly between keyframes. Round surfaces of solids keep their commands too but not their points, so they may get extra keyframes (see Solids).
2. SVG cannot animate paint order. The turn is checked every half degree: at each step the still renderer's depth sort gives an order, and every pair of pieces that overlap on screen yields a "paint before" constraint. The turn is then cut into epochs, each with one order that satisfies every constraint for its whole length. Each epoch is a group of `<use>` elements whose `display` is switched with a discrete animation. It was `visibility` until 0.4.1: Firefox keeps animating every shape referenced from a group that is only invisible, and a soft-shaded desk scene with 33 epochs and 1,254 references drew no frame at all there. With `display` the same file draws at the screen's rate, and the pictures are the same pixel for pixel in Chromium, WebKit and Firefox.
3. An order is kept for as long as it stays valid. When it breaks, the next order is the one that satisfies as many upcoming steps as possible at once (the longest stretch whose combined constraints have no cycle), and among those the closest to the previous order. Taking the longest stretch each time gives the fewest epochs for the given steps.
4. The first epoch uses the still renderer's order, and every element's attributes hold the first keyframe, so a renderer without SMIL shows the same picture as `renderSvg`.

Ids carry a four-character hash of the content, so two different animations inlined in one HTML page do not use each other's shapes.

**Measurements for the pup** (19 pieces, 240 by 240):

| Approach                                          | Epochs or frames | Bytes   | Gzipped |
| ------------------------------------------------- | ---------------- | ------- | ------- |
| `renderSpinSvg`, 36 keyframes                     | 38 epochs        | 54,308  | 10,895  |
| Prototype: same idea, epochs with hysteresis only | 52 epochs        | 57,751  | 11,012  |
| Flipbook: 36 whole frames shown in turn           | 36 frames        | 76,656  | 12,167  |
| Flipbook: 60 whole frames                         | 60 frames        | 127,701 | 20,217  |
| Still picture (`renderSvg`)                       | 1                | 2,290   | 864     |

A flipbook also jumps from frame to frame, while the keyframed version moves smoothly. Before the depth-sorting fix above, the prototype needed 55 epochs and a filter that ignored order changes lasting under 4 degrees. In a check of the prototype, the animation paused at 16 moments matched the still renderer at the same angles, with at most 0.006% of pixels clearly different. It plays inside `<img>` in Chromium.

**Limits.** Only a constant turn about one axis; nothing else moves and there is no interaction. SMIL cannot read `prefers-reduced-motion`, so the page embedding the image has to offer the still picture. Outlines are drawn per segment, so translucent colors show seams. File size grows with pieces times epochs, and epochs grow with overlapping pairs, so large scenes get big fast. Planning compiles and depth-sorts the scene at 720 angles, which takes about 90 ms for the pup and 0.6 s for the lighthouse (see Depth sorting).

**No `AbortSignal` option.** (settled)
`renderSpinSvg` is synchronous. A signal can only become aborted when other code runs on the same thread, which cannot happen while the function runs, so checking `signal.aborted` inside it would never see a change; making it asynchronous to give the signal a chance would complicate a pure function for the sake of scenes that now take under a second. A caller that needs to stop a long build runs it in a worker and terminates the worker, as the playground does.

**One level of `<use>` only.** Each piece is defined once and placed with `<use>` in every paint order. A piece that soft shading paints as several shapes (a tube's layered strokes, or a tilted round side drawn once per gradient) repeats its moving outline in each of them. Sharing one outline through a second `<use>` would be smaller, and Chrome and Firefox draw it, but WebKit does not redraw a moving shape reached through two levels of `<use>`: in Safari the tubes stood still while the rest turned. The cost is size: the soft pup's turning picture is 87 KB instead of 48 KB.

**Browsers.** The example pictures were compared in Chromium 141, WebKit 26 (Safari's engine) and Firefox 142, still and turning; they draw the same. The one place a turning file switches single paths with `visibility` (a tilted round side under soft shading, drawn once per gradient) was checked on its own in the three engines: paused at 12 moments of a turn, each such group showed exactly one of its outlines, and Firefox differed from Chromium in no pixel, WebKit in 2 of 40,000. The soft pup turning ran at about 22 frames a second in headless Firefox, where every other picture kept the full rate: many gradients moving at once are slow there.

**Possible size reduction, not done.** The `<use>` lists are about a quarter of the file (722 references for the pup). Adjacent epochs usually differ by one swapped pair, so one sequence of references that contains every epoch's order as a subsequence (a common supersequence) would need only about 75 references for the pup. Each reference that is not always visible would then need its own visibility animation, roughly 100 bytes each, so the raw saving would be around 6 KB and the gzipped saving smaller, since the repeated lists compress well. Not worth the extra complexity yet.

**`renderSpinSvg` stays in `@zpup/core`.** (reviewed for 2.0; may change when `@zpup/motion` can do the same)
Turning is motion, and the plan for the packages left a question for 2.0: move the function to `@zpup/motion` and make the library smaller. Measured, the move gains little and costs a contract.
What it gains is nothing for a program that is bundled. The package has no side effects, so a bundle that imports `renderSvg` is 58.7 KB with the function in the package or out of it. All of the library in one bundle would go from 78.8 KB to 66.9 KB (28.3 KB to 24.2 KB gzipped), and loaded file by file with no bundler, `spin.js` is 31.8 KB of 208.5 KB.
What it costs: the function is not a layer on top of the library. It uses 20 names from seven modules that are not exported, among them the pieces a scene compiles to, the constraints between overlapping pairs, the gradients of soft shading and the normalized scene. Bundled alone it is 67.4 KB, of which 54 KB is what `renderSvg` uses too. So it cannot be copied into another package, and moving it means exporting those names. They would then be something 2.x has to keep still, or the two packages would have to be released in step.
The other way to a smaller library is to drop the function and turn a scene with `renderMotionSvg`, which needs nothing from inside. That was measured with the check used for the moves above: both files paused at 60 moments in Chrome and compared with `renderSvg` at the same angle, drawn at twice the size, counting pixels that differ by more than 40 of 255 in a channel. With 36 drawings a turn:

| scene             | `renderSpinSvg` | median | worst | `renderMotionSvg` | median | worst |
| ----------------- | --------------- | ------ | ----- | ----------------- | ------ | ----- |
| pup               | 42.4 KB         | 136    | 424   | 40.1 KB           | 146    | 3,089 |
| pup, soft shading | 86.1 KB         | 185    | 463   | 54.2 KB           | 201    | 3,888 |
| pup, outline      | 81.7 KB         | 393    | 792   | 73.5 KB           | 389    | 3,443 |
| robot             | 221.0 KB        | 398    | 930   | 143.8 KB          | 449    | 6,669 |
| lighthouse        | 129.4 KB        | 127    | 240   | 73.7 KB           | 104    | 287   |

The pup is 230,400 pixels at that size and the other two 288,000. The general function writes the smaller file every time, and at the median the two are equally near, since both move a shape in a straight line between drawings 10 degrees apart. The worst moments are where they differ. `renderSpinSvg` finds where one shape passes in front of another to half a degree and switches there. `renderMotionSvg` switches at its next drawing, so a figure whose parts pass each other shows a part on the wrong side for a moment. More drawings do not close the gap: with 72 the pup is at 665 against 69, and with 144 at 598 against 61. For the lighthouse, whose solids do not pass each other, the general function is as near at 57% of the size.
So the function stays, in 2.0 as well, unless `renderMotionSvg` learns to place a switch of order between two drawings and comes down to the same worst moments. Then the turn could leave the library with nothing exported in exchange. Until then the README of `@zpup/motion` has the table, for a caller whose scene is like the lighthouse.
What every caller pays is `renderSvg`, and that size now has a ceiling. A test bundles and minifies a program that imports it alone and fails over 62 KB, so a change that grows it has to raise the number where it is seen. It was 60 KB until a solid sunk into a dot took the dot's gradient, which added 1.9 KB. The same test checks that the turning animation and the warnings are left out of such a bundle. It finds the bundler through the test runner, which is built on it, so nothing was added to the dependencies.

## Packages

**What can be done by writing a scene is not added to the scene format.** (settled in approach)
A scene is data, and the renderer cannot know which node types and options a scene will use. Whatever the format can express is therefore in the code every caller loads, and no bundler can drop it. A function a caller imports by name is different: one that is not imported is left out. So a feature goes into the format only when a picture cannot be drawn without it. What only produces or reads scenes (poses, the scenes between two poses, placing, measuring) is a function, in a package of its own beside `@zpup/core`. Such a package returns ordinary scenes, so there stays one scene format and what a model has to learn does not grow with the packages.

**The scene half of `@zpup/motion` works on scenes as data and does not import the library.** (may improve; the package is 0.x)
It holds `applyChanges`, which was in the MCP server, and `interpolateScenes`. Neither needs the renderer: a pose is a changed copy of a scene, and a scene between two poses is their values blended. What it knows of the format is the meaning of a value that is left out (a transform, a stroke, a color), which 1.x keeps. Angles blend as plain numbers and not by the shortest way around, so that a rotation from 0 to 360 is a full turn and a pose says exactly what it asks for. What cannot be blended switches at the halfway point and is not an error, because poses that hide a part or swap a color are ordinary. The result is not validated here. `renderSvg` already does that, and checking twice would bring the validator into a package that is otherwise a few hundred lines.

**The half of `@zpup/motion` that draws calls `renderSvg` and reads the picture back.** (may improve; the package is 0.x)
`renderMotionSvg`, `renderSpritesSvg`, `renderLayersSvg` and `mount` all need the shapes of a picture as elements. The library exports the picture as text and the frame as items, and what turns an item into an element (the gradients of soft shading, a tube as stacked lines, the outline) is not exported. Writing that again in the package would be a second writer to keep the same as the first. So the package draws with `renderSvg` and reads the text with a small reader that knows only what the library writes: elements, double-quoted attributes, and text in a `<title>`. Nothing was added to `@zpup/core` for it, which is a peer dependency.
The cost is that the package depends on how a picture is laid out (the title, then the background, then the gradients, then the shapes, and a shape is never a `<rect>`), which 1.x does not promise. The packages are in one repository and are tested together: a test reads and writes back every example picture in every shading, with and without an outline, and fails when the layout changes.

**`renderMotionSvg` moves shapes between drawings and does not switch whole drawings.** (may improve; the package is 0.x)
The plain way to play a move in one file is the way of a flipbook: every frame whole, shown in turn. For the pup wagging its tail (four seconds, soft shading, an outline) that is 48 pictures and 431 KB. Moving each shape from one drawing to the next needs each shape once and then only numbers, which is 25.5 KB for the same move (4.1 KB gzipped), and the browser fills in between the drawings at its own frame rate. How it works:

1. The scene is drawn at `steps` + 1 evenly spaced times. Which node drew an element is found by compiling the scene once more with every node's place in the tree as its id, since a frame item carries the id of its node.
2. Shapes of two drawings that follow each other are paired when the same node drew them, they are the same element and their paths have the same commands, so that the browser can blend them. A node can draw several such shapes (the faces of a box), so the nearest in place and color are paired first, and a pair is refused when another candidate is less than half as far, which would be a guess.
3. A shape goes on as one element while everything that cannot be animated stays the same. A paint that is a gradient cannot, so when it changes, another element takes over at the next drawing. If the shape is otherwise unchanged, its outline is written once in `<defs>` with all that moves it, and each of the elements is a `<use>` with its own paint that is shown for its part of the time.
4. One order of elements has to serve every drawing. Only two shapes that overlap need to keep the order a drawing has them in, so these pairs are the constraints and the elements are sorted to satisfy all of them. When a new pair contradicts the order so far (one shape passed in front of another), one of the two starts as a new element that is free of the old constraints. Overlap is tested on the convex shapes around the points with a tolerance of 1.5 px, because the faces of a solid meet along an edge and which of them is painted last there does not show.
5. A move that several elements make is written once: the layers of a soft tube are one line seven times, and an outline has a copy of every shape. This took the soft pup from 59 KB to 19 KB.
6. A drawing whose values lie within 0.1 px of the straight line between its neighbors is left out, for up to 64 drawings in a row.

Two simpler designs were tried first. Switching between whole drawings wherever the number of shapes changed stuttered at every such change. One fixed order for all shapes, from the longest common run of two drawings, made a limb lag whenever its place in the order changed against shapes it did not even touch, which is what the constraints between overlapping pairs fixed.

What cannot move between two drawings happens at a drawing: a shape appears or goes, an order switches, a gradient is swapped. The file was checked in Chrome by pausing it at 60 times and comparing it with `renderSvg` of the scene at the same time, drawn at twice the size, counting pixels that differ by more than 40 of 255 in a channel:

| move                                             | file     | pixels that differ, median | worst |
| ------------------------------------------------ | -------- | -------------------------- | ----- |
| pup wagging, flat                                | 13.7 KB  | 36 of 230,400              | 117   |
| pup wagging, soft with an outline                | 25.5 KB  | 39                         | 125   |
| pup wagging, cel with an outline                 | 22.1 KB  | 45                         | 145   |
| pup turning once, soft with an outline, 72 steps | 107.7 KB | 68                         | 650   |
| robot raising an arm, flat                       | 60.3 KB  | 109 of 288,000             | 1,301 |
| robot raising an arm, soft with an outline       | 88.5 KB  | 120                        | 1,528 |

The median is what curves cost when they are blended in a straight line. The worst moments of the robot are a face of the hand that has turned away and is held until the next drawing. A file that plays once was also checked at its end and after it, where it rests on the last scene exactly.

Not done: blending the two colors of a gradient (it would need one gradient element for each shape that changes), and matching a shape that appears to where it comes from.

**A sprite sheet is symbols in a grid, each with a view.** (may improve; the package is 0.x)
A page shows a sprite in one of two ways, and the sheet serves both without a choice by the caller. `<use href="#name">` draws a `<symbol>` of a sheet that is in the page. `sheet.svg#name-view` shows one `<view>` of a sheet that is a file, in an `<img>` or as a background. The symbols are also placed once in a grid of equal cells, so the file is a picture of all of them and works as a plain sprite sheet by position. The MCP server's `render_sprites` keeps its own sheet for now.

**Layers are scenes, and they hide each other by their order.** (settled in approach)
An outline for one object, an opacity for one part and a part that CSS moves were three requests for one thing: a part of the picture as an element of its own. The format gets nothing for it. `splitLayers` gives the part as a scene, with the groups around it kept so that it stays where it was, and `renderLayersSvg` puts each scene in a `<g>`. The price is depth between the layers. The library sorts every shape of a scene against every other, and a layer can only be one element if its shapes are together in the order, so a layer is in front of all the layers before it. That is stated, not worked around: cutting a layer in two wherever something passes between its shapes would give elements that come and go as the scene moves, which is what a layer is there to avoid.

**`mount` takes the picture as text and matches elements by their place.** (may improve; the package is 0.x)
It takes text and not a scene, so it serves any picture of the library, layered ones too, and the library's writer stays the only one. Reading the text again costs little: for the pup an update takes 0.03 ms with the layout, where setting `innerHTML` takes 0.05 ms and drawing the scene 0.08 ms. So it is not there for speed. It is there because the elements stay, with their listeners, their hover and the CSS animations that run on them.
The n-th shape becomes the n-th shape. Matching by node instead would have to move elements when the order changes, and one node draws several shapes whose number changes as it turns. What keeps its identity through a change of order is a layer, so a page that needs a listener on a part puts the part in a layer.

**`@zpup/inspect` reads a `Frame` and samples it on a grid.** (may improve; the package is 0.x)
Whether a node can be seen is a question about the picture, not the scene, and the frame is the picture before it is written out: shapes projected and in paint order. Painting them in that order onto a grid leaves in each cell the shape on top, and how much of a node shows, where it shows and where two pictures differ are then counts over the cells. The other way is exact areas from clipping every shape against the ones in front. That is far more code for numbers that are compared with a threshold. The grid is checked against an SVG renderer with anti-aliasing off, and they have the same shape on top in more than 99.7% of the pixels of the example pictures. The package takes the frame and not the scene, so it imports only types from the library and the caller decides what is compiled. A node's own area is counted where the node is, outside the image too, so that a node cut off by the edge reads as partly hidden.

**`@zpup/kit` writes numbers into a scene and adds nothing to the format.** (may improve; the package is 0.x)
Fitting a frame, standing one thing on another, putting an eye on a head and pointing an arrow all come down to a `zoom`, a `translate` or a `rotate` that is tedious to work out. Each helper returns nodes or a scene with those numbers written in. The result is a scene like any other: it can be stored, changed and drawn without the package, and a model that reads it needs to know nothing new. An arrow's head is a `cone` and a dashed line is a group of short lines for the same reason. The format has no dash option and does not need one. Sizes are measured by compiling: `measure` draws a node from the front, from the side and from above and reads the three frames. A second copy of each shape's geometry would have to be kept in step with the library, and this way a new node type is measured the day it is added. It costs three compiles for one box, which is fine while a scene is built and too slow to do for every node of every frame. `fitScene` puts the children in one group and moves the group. Moving each child would spread one fact over every node, and nodes that share the scene with others would have to be copied. The cost is that a path such as `children[0]` names the group afterward, so a scene is fitted last. The MCP server takes `sceneBounds` from here, so what it says about the space around a drawing and what `fitScene` works from are the same numbers.

**A cast is made by a function, and the format has no `use`.** (settled in approach)
The usual way to reuse a figure is a list of definitions and a node that refers to one. That is a node type which everything that reads a scene has to resolve first: the renderer, the validator, `applyChanges`, the inspector and a model. And what a game wants from a second character is that it differs, in its coat, its hat or its pose. So `instance` in `@zpup/kit` writes the nodes out in full and makes the differences while it copies. Every id in a copy gets the copy's name and a hyphen in front, because two copies in one scene would otherwise share their ids, and an id is how a pose and the inspector name a part. A hyphen, because the `#id` paths of `@zpup/motion` end an id at a dot, a bracket or a slash. Parts are named by the id they have in the figure, and all of them are found before any is changed, so that one change cannot hide a part from the next. The steps have one order (colors, parts, the copy's transform, ids), so a color written for one part is not recolored again. The cost is that a scene with twenty copies holds twenty figures. The renderer would have had to expand a reference to the same nodes. `instance` is 2.4 KB (1.1 KB gzipped) for a program that imports it.

**Colors are compared as a color-blind eye sees them, by their distance in Oklab.** (may improve; the package is 0.x)
The question comes from a game that asks for "the red one": is the red thing another color than the green thing to every reader. The contrast ratio of WCAG does not answer it. It compares how light two colors are, for text on a background, and a red and a green can be equally light. So each color is first turned into what an eye without red, green or blue cones sees, with the matrices of Machado, Oliveira and Fernandes (2009) at full severity, applied to linear RGB. The two results are compared by their distance in Oklab, times 100, which is 0 for one color and 100 for black against white. CSS Color 4 takes 2 on that scale as the smallest step that is seen. Full severity is taken as the hard case, since the milder forms are between it and normal vision.
A node's color is the one it shows the most area of, on the grid `inspectFrame` counts on, because a reader names a thing by the color they see most of it in. No threshold is built in. The README has the numbers for twelve color names (to normal vision the nearest two are 15 apart, and six pairs come under 10 for one kind of color blindness), so that a caller can choose one.
The package reads colors with a copy of the library's reader and its table of names, since `@zpup/core` does not export its own and the package imports only types from it. A test holds the two to the same answer on every CSS name and form of writing a color. The copy is most of the 5.2 KB (2.8 KB gzipped) that `colorDifference` and `seenAs` cost a program. Alpha is not looked at, and neither are the tones that shading adds inside a shape.

**What a picture has to keep is a list of rules, and `checkFrame` says which are broken.** (may improve; the package is 0.x)
A program that makes scenes has to turn down the ones a reader cannot use: the thing a question is about does not show, or two things it tells apart by color are one color to some eyes. `inspectFrame` and `colorPairs` give the numbers, and every caller would write the same comparisons around them. So the comparisons are a function, and what they compare against is data: a rule is an object that can be stored next to a scene, written by a model and sent back to it with what was measured. Nothing is added to the scene format. A scene does not say what it is for, and two questions about one picture need different rules.
There are two kinds, `shows` and `colorsApart`, because those are the two checks the package already measures for. A rule has a `rule` key that names its kind, so that more kinds can follow without changing these.
A rule about a node that is not in the picture is broken, whatever it asks. A check that guards what readers see has to fail when the thing it guards is missing, and "at most half of the key shows" would otherwise pass for a scene with no key. For the same reason a rule that is not written as one throws and is not skipped. No limit is built in, as with `colorPairs`: `min` is always the caller's.
One finding comes back for a rule, with the two nodes nearest in color for `colorsApart`, since those are the ones to recolor first. The message says how many pairs are too near in all.
Not there: a least area in pixels for a node that shows whole but is tiny, and where nodes are in relation to each other ("left of"). Both can be read from `inspectFrame` today.
A program that imports only `checkFrame` pays 13.5 KB (6.0 KB gzipped), of which 10.2 KB is `inspectFrame` and `colorPairs` with the color code. Next to those two it adds 4.1 KB (1.4 KB gzipped), much of it the sentences of its errors and findings. A program that does not import it pays nothing for it.

**`@zpup/text` draws letters as lines, in a font of its own.** (may improve; the package is 0.x)
A game with a speech bubble needs words in the picture, and the format has no text node. SVG `<text>` is drawn in a font of the reader's machine, so its size is not known when the bubble is made, it cannot turn with the scene and it cannot be sorted among the shapes. Letters as `path` nodes have none of these problems and need nothing new in the format, so text is a function in a package of its own.
The font is drawn for the package: the 95 printable characters of ASCII, each as the lines a pen would draw, 147 strokes in all. A letter is written as text, `advance|stroke|stroke`, with points and two letters for a quarter of an ellipse that leaves level or upright, so a round letter is four short tokens and stays round. One width of line fits the round strokes of the rest of a picture, and a letter with filled shapes would need holes, which a Zpup shape has not got. Other characters are drawn as a box and listed by `measureText`, and curly quotes, long dashes and the ellipsis are written with the plain ones, since text pasted from a document has them. There is no kerning. The package is 6.7 KB (2.9 KB gzipped).
A stroke has depth, and that decides where a text goes. The outline of the shape under it is a tube that sticks out in front of the flat inside by half its stroke. Letters that reach over the outline and are nearer than that are inside the tube and are drawn under it. With the words 1 unit in front of a bubble whose stroke is 12, 82 to 95% of their area showed from five sides, and from half of both strokes in front all of it did. The README says so as a rule, and a test measures it with `@zpup/inspect`.
The cost is the number of shapes. A sentence of 40 characters is 50 nodes and about 20 KB of SVG (2.7 KB gzipped), next to a pup of 2 KB, and drawing takes 4 ms for it, 19 ms for 245 characters and 190 ms for 1,000. Most of the 20 KB is the writer repeating the paint of every stroke: joining neighbors that are drawn alike into one element would give about 7.5 KB, by an estimate made on the text of the SVG. That is a change to the library's writer, which also has to keep a translucent color from being painted once where it is now painted twice, and it was not made here.
Letters are left out of soft and cel shading. A line is a tube there, and the line of a letter is too thin for the tones to show: a sentence of 55 characters was 176 KB with soft shading and is 28 KB flat. So every stroke of a text has `shade: false`, and `shade: true` in the options asks for the tubes. The default is the other way round from the library's, because a text is a label far more often than a thing. `@zpup/kit` only passes the option on, for `dashedLine` and `arrow`, and keeps the library's default: the head of an arrow is a cone that soft shading shades whatever the option says, so a plain shaft under a shaded head is for the caller to choose.

**The tool list of the MCP server has a ceiling, and it says a thing once.** (may improve; the package is 0.x)
A client puts the list of tools, with every description and schema, in front of its model in every conversation. Every user pays for its length before a first call, as a page pays for the size of the library. The list was 18,323 characters as JSON. A change (`op`, `path`, `value`) was explained in each of the five places that take one, 1,034 characters a time, and four tool descriptions ended with the same 443 characters on what a scene is. Both are now written once, in `render_scene`, the tool a first scene goes through. The other four places check a change with the same schema without its descriptions, and `changes` there gives one example and names `render_scene`. The list is 12,981 characters. A test holds it under 13,500 and holds the five schemas of a change to one shape.
Characters are counted and not tokens. A tokenizer would be a dependency, and its count is that of one model.
The cost falls on a client that shows its model one tool at a time, loading a schema only when the tool is asked for. `render_spin` or `render_sprites` read alone has the ops in its schema and one path in an example, and the rest is in another tool. A `$ref` to one shared definition was not used: it reaches only within one tool's schema, which would leave three copies, and it is one more thing a client has to resolve.
No model was run to compare the two lists. The bench in `bench/` gives a model a prompt of its own and does not go through the server.

**After changes, `render_scene` says in words what the picture cannot show.** (may improve; the package is 0.x)
A model that edits a scene looks at the PNG to see whether the edit worked. Two outcomes cannot be told there from an edit that worked a little: one that changed nothing, and one to a shape behind the others. Both can be found without judgment, so the server says them. It says nothing when neither happened, because a line that is in every answer is read past.
That nothing changed is found by comparing the SVG text of the picture with the SVG text the scene gave before the changes. `compareFrames` of `@zpup/inspect` is not used for it. It compares the flat color on top in each cell and does not look at shading or the outline, so a change of `shading` would be reported as no change. Equal text is never wrong, and it costs one more `renderSvg` for each picture, about 1 ms.
That a changed shape is not seen needs the nodes the changes touched. The paths are not read for that, because a later change in the list can move the place an earlier one named. Every node of a copy of the scene gets a number in a key of its own and the same `applyChanges` is run on the copy. The numbers then say what happened: a node with no number is new, a number met a second time is a copy, and a node whose own values differ from the ones under its number was altered. The changed scene is compiled once more with every node's place as its id, and `inspectFrame` says how much of each node shows. A node is named when it is drawn inside the image and none of it shows in any picture of the call. A group is one node with everything in it, so turning a figure does not list the parts on its far side. A node outside the image is left to the library's warning about it.
What is not caught: a change to a part of a node that is itself hidden while the rest of the node shows, such as the back face of a box. `render_spin` and `render_sprites` say neither thing, since they draw from many sides, and neither does a call that draws a `pose` over its changes.
Changing each part of the pup, the robot and the lighthouse in turn from the examples' own angles gave no line. The pup from the side with every part changed gave its five parts on the far side, and from both sides none. A call with `changes` takes 3 to 44 ms longer on those three scenes at one view.

## Tooling

- **pnpm**: already installed here and runs cleanly on the local Node version, where npm prints an unsupported-engine warning.
- **tsc only, no bundler**: the library is a handful of ESM files; `tsc` emits JavaScript and `.d.ts` directly.
- **Biome** for lint and format: one dev dependency instead of ESLint plus Prettier.
- **Vitest** for tests.
- Source imports use `.ts` extensions (rewritten to `.js` on build) so Node can run the examples without a build step.
