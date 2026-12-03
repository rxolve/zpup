# Changelog

## 0.1.0

The first version. It is experimental: names and behavior may change before 1.0, and so may the shapes of the letters.

- `text(value, options)`: words as a group of `path` nodes, one for every stroke of every letter, drawn with one width of line. It takes the size of a capital, the width of the line, a color, an alignment each way, a `width` to break lines at, a line height and a letter spacing, and the id and transform of the group.
- `measureText(value, options)`: the room a text takes, the lines it is broken into and the characters the font has no letter for, to size a bubble or a sign before drawing it.
- A font of its own with the 95 printable characters of ASCII. Curly quotes, long dashes and the ellipsis are written with the plain characters, and any other character is drawn as a box.

`@zpup/core` is a peer dependency. The package uses its types only.
