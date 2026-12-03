import { renderSvg, type Scene, type SvgOptions, ZpupValidationError } from '@zpup/core';
import { type Picture, readPicture } from './svg.ts';

/**
 * The picture of a scene, taken apart.
 * @param what what the scene is called when it is invalid, such as `scene "walk"`.
 * Leave it out to report it as `renderSvg` does.
 */
export function draw(scene: Scene, options: SvgOptions, what?: string): Picture {
  try {
    return readPicture(renderSvg(scene, options));
  } catch (e) {
    if (what === undefined || !(e instanceof ZpupValidationError)) throw e;
    const about = (root: string) => e.issues.some((issue) => issue.pathSegments[0] === root);
    // Options that are invalid are so for every scene.
    if (!about('scene')) throw e;
    throw new ZpupValidationError(e.issues, about('options') ? `${what} and SVG options` : what);
  }
}

/**
 * Checks that a picture has the size of the first one.
 * @throws {RangeError} when it has not.
 */
export function sameSize(picture: Picture, first: Picture, what: string, firstWhat: string): void {
  const { width, height } = picture.attributes;
  if (width === first.attributes.width && height === first.attributes.height) return;
  throw new RangeError(
    `${what} is ${width} by ${height} and ${firstWhat} is ${first.attributes.width} by ${first.attributes.height}. They are drawn in one picture, so give them one width and height.`,
  );
}
