---
name: zpup
description: Draws small 3D-looking pictures as SVG with Zpup. You write a scene as JSON (balls, tubes, boxes, cylinders, cones, flat shapes), a script checks it, draws it from any angle and says in words what the picture shows, so it can be corrected without being seen. Use when the user asks for an illustration, an icon, a mascot, an object or a small scene as SVG, a picture of something from several sides, a turning 3D picture for a README, or mentions Zpup, @zpup/core or a Zdog-style picture.
license: MIT
compatibility: Needs Node 20 or later, and the npm packages @zpup/core, @zpup/inspect and @zpup/kit installed in the folder the commands are run in.
---

# Zpup

[Zpup](https://github.com/rxolve/zpup) turns a small 3D scene written as JSON into a flat SVG picture, from any angle. The look is round strokes and flat colors. You write the scene, and `scripts/zpup.mjs` in this skill's folder checks it, draws it and reports on the picture.

If the tools of the Zpup MCP server are available (`render_scene`, `check_scene`, `get_reference`), use them and leave this skill aside. They do the same work and show the picture as a PNG.

## Set up

The script reads the packages from the folder it is run in. Once in a project:

```bash
npm install @zpup/core @zpup/inspect @zpup/kit
```

They depend on nothing but each other. When the script cannot find them it says so and ends with 2.

Below, `zpup.mjs` stands for the full path of `scripts/zpup.mjs` in this skill's folder. Run it from the project folder.

## The steps

1. Read how to write a scene, once, before the first one. It is the reference of the version that is installed:

   ```bash
   node zpup.mjs reference
   ```

2. Write the scene to a `.json` file. Give an `id` to every part the picture is about (`"head"`, `"left-eye"`, `"roof"`). Errors name a part by its id, and the report says how much of each one shows.

3. Draw it from the side it is meant to be seen from and from at least one other side. The other side is there to find what the first hides: a part painted wrong, or one that sits inside another.

   ```bash
   node zpup.mjs render cat.json --view -15,30 --view -15,150
   ```

   A view is `x,y` or `x,y,z` in degrees and is used in place of the scene's own `rotate`. A negative `x` looks down from above. With `y` above 0 the left of the scene (its -x side) comes forward, as if you had stepped to the left, and below 0 the right. `y` with its sign changed is the other front corner, and `y` plus 180 is the opposite corner, from behind. Without `--view` the scene's own angle is drawn. The picture goes to `cat.svg`, or `cat-1.svg`, `cat-2.svg` with several views, in the order they are given. `--out` names another file, and gets the same `-1`, `-2` with several views. The elements of the file are in paint order, the last one on top, and each has the ids around it in `data-node`: that is where to look for which of two pieces of one part is painted over the other.

4. Read what it prints and change the scene until nothing is left to fix. Then give the user the SVG file of the view they asked for.

## What the script prints

An invalid scene draws nothing, and every problem is listed with its place and a way to fix it. Fix all of them at once:

```
The scene has 2 problems. Nothing was drawn. Fix them and run again.

- scene.children[0].colour: unknown option "colour". Did you mean "color"? ...
- scene.children[1].type: expected one of "group", "dot", ... received "sphere". For a sphere use a dot: { "type": "dot", "stroke": 20 } (the stroke is its diameter). ...
```

A valid scene gets three lines for each view, and then the warnings:

```
Wrote /work/cat-2.svg (160 by 160, 1.4 KB). View: x 0, y -110, z 0.
Space around the drawing, in pixels: left 32, right 35, top -20, bottom 35. It is cut off at the top by 20.
How much of each node with an id shows: head 100%, skull 96%, left-eye 0% (hidden behind skull), right-eye 34% (behind skull), hat 68% (behind skull).

1 warning (the scene is valid, but these are probably not intended):
- scene.children[0].children[0]: expected shapes that do not pass through each other, received a shape that passes through "hat". ...
```

With nothing to warn about, the last line is `No warnings.`

- **Space around the drawing.** A negative number is how far the drawing runs past that edge. Move the parts, make the image larger or lower `zoom`. When left and right differ, or top and bottom, the drawing is off center by half the difference. The scene takes no `translate`, so put everything in one `group` and move that. A difference under a tenth of the image is not worth a round.
- **How much shows.** 100% is a part with nothing in front of it. A part counts everything inside it, so a group is the sum of its parts, and only other parts and the edge of the image hide it. The ids come in the order the scene has them. Under 90% the line names what is in front, two parts at most, the one that covers the most first. `another shape in tree` is a shape of the same group that has no id: if it belongs to the part, put the two in one group with the part's id. No number is right for every part. A leg behind the body, the far fin of a rocket and an eye on the far side of a head are rightly low. So are walls, under the roof that covers their top and behind their own door and windows, and a part sunk on purpose into another of its own color, such as an ear in a head: do not pull it out to raise its number. Look at the view the picture is for, and at the parts it is about. One of those well under 100% there, for no such reason, is behind something or inside it: move it out in front, or move what is named. `too thin to measure` in place of a number is a line thinner than a pixel that the count fell beside. It says nothing about whether the line shows.
- **Warnings.** Angles that look like radians, shapes outside the image, a scene that draws nothing, and shapes of different colors that pass through each other. The last one means the picture is painted wrong where they cross. Move one clear of the other, or rest it on the surface. Giving both one `color` ends it for balls, tubes and flat shapes. A solid still counts as another color, because its faces are shaded lighter and darker: add `"shade": false` to it, or rest it on the surface. Do not lift a part off the surface to end a warning. It then floats.

## What the script cannot tell

It measures where things are, not whether the picture reads as the thing. Two habits help:

- Parts of one color that overlap run into one flat patch: a head on a body, legs in front of it. `"shading": "soft"` on the scene gives every ball, tube and round solid its own light and dark side, so they come apart. So do slightly different tones. With that shading a thin line is a tube as well, the line stroked seven times, which does not show at a width of 1 or 2 and makes the file larger. Give such lines `"shade": false`: the bars of a window, whiskers, a mouth. Leave it off limbs and tails, which are meant to be round. The option came with `@zpup/core` 1.3.0. If the check calls it an unknown option, the installed version is older, and the line stays as it was without it.
- Parts that should touch do so only if the numbers say so. Work out where a surface is (the top of a ball of `stroke` 60 at `y: -40` is at `y: -70`) and put the next part there. A gap or a part sunk too deep is not reported.

The script ends with 0 when it did the work, 1 when the scene is not valid, and 2 when the command, the file or the set-up is wrong. `--strict` also ends with 1 when there are warnings. `check` does the same without drawing:

```bash
node zpup.mjs check cat.json
```

## What goes wrong most often

The reference has all of it. These are the ones to keep in mind while writing:

- The origin is the center of the image. x goes right, y goes **down**, z comes toward the viewer. Negative `y` is up.
- Angles are degrees. `rotate.x: -15` on the scene looks down on it a little.
- A ball is `{ "type": "dot", "stroke": 40 }`, where `stroke` is its diameter. A limb is a `path` of two points with a thick `stroke`.
- `fill` is `true` or `false`. The color always goes in `color`. `stroke` is a width, never a color.
- `cylinder`, `cone` and `hemisphere` lie along z. `"rotate": { "x": 90 }` stands them up.
- Shapes of different colors should touch, not cut into each other. Put a detail a little in front of the surface it sits on: an eye on a ball of `stroke` 40 goes at `z` 18 to 20. An eye that is a `dot` goes with its middle on the surface, so half of it is inside the head. That is what the reference asks for, and it gets no warning. Wholly in front of the surface, it sticks out.
- There is no perspective, no text node and no light to move. For words use `@zpup/text`.

## To look at the picture

The report is made without drawing pixels. If you can read images and want to see the picture too, install `@resvg/resvg-js` in the same folder and pass `--png`:

```bash
node zpup.mjs render cat.json --view -15,30 --png
```

A PNG is written next to each SVG, 512 pixels on its longer side (`--png 256` for another size), with white behind a scene that has no background. Ask the user before adding this package: it downloads a binary for the platform.

## A picture that turns

```bash
node zpup.mjs spin cat.json --duration 6
```

writes `cat-spin.svg`, one SVG file that turns the scene about its vertical axis forever, with no JavaScript in it. It plays in an `<img>` and in a README on GitHub. Draw the scene from two or three sides with `render` first: a part that is hidden or painted wrong from one side will be seen as it turns.

## Beyond the script

The script covers a still picture and a turn. The rest is the library, used from code:

- `@zpup/kit`: fit a scene to its image, put parts next to each other, a detail on a ball, a shadow, an arrow.
- `@zpup/text`: words, as paths.
- `@zpup/motion`: poses, the scenes between two poses, one SVG file that plays a move, and sprites on one SVG sheet.
- `@zpup/inspect`: what is at a point, where two pictures differ, whether two colors can be told apart, and rules a picture has to keep (`checkFrame`).

Each has a README in its package folder under `node_modules/@zpup/`. A PNG sprite sheet for a game engine, with the scene drawn from every side, is made by the MCP server, `@zpup/mcp`.
