import { readSvg, type SvgElement, unescapeXml } from './svg.ts';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * What {@link mount} needs of an element of a page. A DOM `Element` has all
 * of it. It is written out here because this package is built without the
 * DOM's types.
 */
export interface PageElement {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  appendChild(child: object): unknown;
  removeChild(child: object): unknown;
  replaceChild(child: object, old: object): unknown;
  textContent: string | null;
}

/** Where {@link mount} puts a picture: any element of a page. */
export interface MountTarget<E extends PageElement = PageElement> {
  readonly ownerDocument: { createElementNS(namespace: string, name: string): E };
  appendChild(child: object): unknown;
  removeChild(child: object): unknown;
}

/** A picture in a page, from {@link mount}. */
export interface Mounted<E extends PageElement = PageElement> {
  /** The `<svg>` element that was added to the page. */
  readonly element: E;
  /**
   * Changes the picture into another one. Only what differs is touched, so
   * an element that stays keeps its listeners, its hover and its running CSS
   * animations and transitions.
   * @throws {SyntaxError} when the text is not SVG as this library writes it. The picture stays as it was.
   */
  update(svg: string): void;
  /** Takes the picture out of the page. */
  remove(): void;
}

/** An element in the page and what it shows. */
interface Live {
  shown: SvgElement;
  readonly node: PageElement;
  readonly children: Live[];
}

/**
 * Puts a picture into a page as an `<svg>` element at the end of `target`,
 * for a picture that is drawn again and again.
 *
 * `update` takes the next picture and changes the elements that are there
 * instead of replacing them. The n-th shape of one picture becomes the n-th
 * shape of the next, whatever node drew it.
 *
 * @param svg what `renderSvg`, `renderLayersSvg` or another function of this
 * library returned.
 * @throws {SyntaxError} when the text is not SVG as this library writes it.
 */
export function mount<E extends PageElement>(target: MountTarget<E>, svg: string): Mounted<E> {
  const page = target.ownerDocument;
  const make = (element: SvgElement): Live => {
    const node = page.createElementNS(SVG_NAMESPACE, element.tag);
    for (const name in element.attributes) {
      // The namespace is the element's already.
      if (name !== 'xmlns')
        node.setAttribute(name, unescapeXml(element.attributes[name] as string));
    }
    if (element.text !== '') node.textContent = unescapeXml(element.text);
    const children = element.children.map((child) => {
      const live = make(child);
      node.appendChild(live.node);
      return live;
    });
    return { shown: element, node, children };
  };
  const change = (live: Live, next: SvgElement): void => {
    const { shown, node, children } = live;
    for (const name in next.attributes) {
      const value = next.attributes[name] as string;
      if (shown.attributes[name] !== value && name !== 'xmlns') {
        node.setAttribute(name, unescapeXml(value));
      }
    }
    for (const name in shown.attributes) {
      if (next.attributes[name] === undefined) node.removeAttribute(name);
    }
    if (shown.text !== next.text) node.textContent = unescapeXml(next.text);
    const kept = Math.min(children.length, next.children.length);
    for (let i = 0; i < kept; i++) {
      const child = children[i] as Live;
      const to = next.children[i] as SvgElement;
      if (child.shown.tag === to.tag) {
        change(child, to);
      } else {
        const made = make(to);
        node.replaceChild(made.node, child.node);
        children[i] = made;
      }
    }
    while (children.length > kept) node.removeChild((children.pop() as Live).node);
    for (const to of next.children.slice(kept)) {
      const made = make(to);
      node.appendChild(made.node);
      children.push(made);
    }
    live.shown = next;
  };

  let text = svg;
  const root = make(readSvg(svg));
  target.appendChild(root.node);
  return {
    element: root.node as E,
    update(next) {
      if (next === text) return;
      change(root, readSvg(next));
      text = next;
    },
    remove() {
      target.removeChild(root.node);
    },
  };
}
