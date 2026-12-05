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

3. Draw it from the side it is meant to be seen from and from at least one other side:

   ```bash
   node zpup.mjs render cat.json --view -15,30 --view -15,150
   ```

   A view is `x,y` or `x,y,z` in degrees and is used in place of the scene's own `rotate`. Without `--view` the scene's own angle is drawn. The picture goes to `cat.svg`, or `cat-1.svg`, `cat-2.svg` with several views. `--out` names another file.

4. Read what it prints and change the scene until nothing is left to fix. Then give the user the SVG file.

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
How much of each node with an id shows: head 100%, left-eye 0% (hidden), hat 68%, right-eye 34%.

1 warning (the scene is valid, but these are probably not intended):
- scene.children[0].children[0]: expected shapes that do not pass through each other, received a shape that passes through "hat". ...
```

- **Space around the drawing.** A negative number is how far the drawing runs past that edge. Move the parts, make the image larger or lower `zoom`. Very uneven numbers mean the drawing is off center.
- **How much shows.** 100% is a part with nothing in front of it. A part counts everything inside it, and only other parts and the edge of the image hide it. A part that should be seen from this side and shows 0% is behind something or inside it: move it out in front. An eye on the far side of a head is rightly at 0%.
- **Warnings.** Angles that look like radians, shapes outside the image, a scene that draws nothing, and shapes of different colors that pass through each other. The last one means the picture is painted wrong where they cross. Move one clear of the other, rest it on the surface, or give both one color.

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
- Shapes of different colors should touch, not cut into each other. Put a detail a little in front of the surface it sits on: an eye on a ball of `stroke` 40 goes at `z` 18 to 20.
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
