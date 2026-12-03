import { renderSvg, type Scene } from '@zpup/core';
import { describe, expect, it } from 'vitest';
import { lighthouse } from '../../examples/lighthouse.ts';
import { pup } from '../../examples/pup.ts';
import { robot } from '../../examples/robot.ts';
import { applyChanges, mount, renderLayersSvg, splitLayers } from '../src/index.ts';

/** What a page is asked to do, in order. */
type Log = string[];

/** An element of a page that only remembers what it is given. */
class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  textContent: string | null = null;
  readonly namespace: string;
  readonly tag: string;
  private readonly log: Log;

  constructor(namespace: string, tag: string, log: Log) {
    this.namespace = namespace;
    this.tag = tag;
    this.log = log;
  }

  setAttribute(name: string, value: string): void {
    this.log.push(`set ${this.tag} ${name}=${value}`);
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.log.push(`unset ${this.tag} ${name}`);
    this.attributes.delete(name);
  }

  appendChild(child: object): unknown {
    this.log.push(`append ${(child as FakeElement).tag} to ${this.tag}`);
    this.children.push(child as FakeElement);
    return child;
  }

  removeChild(child: object): unknown {
    const at = this.children.indexOf(child as FakeElement);
    if (at < 0) throw new Error('removeChild: not a child');
    this.log.push(`remove ${(child as FakeElement).tag} from ${this.tag}`);
    this.children.splice(at, 1);
    return child;
  }

  replaceChild(child: object, old: object): unknown {
    const at = this.children.indexOf(old as FakeElement);
    if (at < 0) throw new Error('replaceChild: not a child');
    this.log.push(`replace ${(old as FakeElement).tag} with ${(child as FakeElement).tag}`);
    this.children[at] = child as FakeElement;
    return old;
  }
}

/** A page with one element to put pictures in. */
function page() {
  const log: Log = [];
  const ownerDocument = {
    createElementNS: (namespace: string, name: string) => {
      log.push(`create ${name}`);
      return new FakeElement(namespace, name, log);
    },
  };
  const target = Object.assign(new FakeElement('html', 'div', log), { ownerDocument });
  return { log, target };
}

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What the page shows, written as renderSvg writes it. */
function shown(element: FakeElement, top = true): string {
  let out = `<${element.tag}`;
  if (top) out += ' xmlns="http://www.w3.org/2000/svg"';
  for (const [name, value] of element.attributes) out += ` ${name}="${escaped(value)}"`;
  if (element.children.length === 0 && element.textContent === null) return `${out}/>`;
  const inside = element.children.map((child) => shown(child, false)).join('');
  return `${out}>${escaped(element.textContent ?? '')}${inside}</${element.tag}>`;
}

const flat = (svg: string) => svg.replaceAll('\n', '');

const figure: Scene = {
  width: 100,
  height: 100,
  children: [
    { type: 'dot', id: 'body', stroke: 30, color: '#e62' },
    { type: 'dot', id: 'hat', translate: { y: -20, z: 40 }, stroke: 12, color: '#26e' },
  ],
};

describe('mount', () => {
  it('puts the picture at the end of the target as svg elements', () => {
    const { log, target } = page();
    const mounted = mount(target, renderSvg(figure));
    expect(target.children).toEqual([mounted.element]);
    expect(mounted.element.tag).toBe('svg');
    expect(mounted.element.namespace).toBe('http://www.w3.org/2000/svg');
    expect(mounted.element.children.every((c) => c.namespace === mounted.element.namespace)).toBe(
      true,
    );
    // The namespace is the element's, not an attribute to set.
    expect(mounted.element.attributes.has('xmlns')).toBe(false);
    expect(shown(mounted.element)).toBe(flat(renderSvg(figure)));
    // In the page last, when all of it is there.
    expect(log[log.length - 1]).toBe('append svg to div');
  });

  it('shows every picture it is given', () => {
    const { target } = page();
    const pictures = [
      renderSvg(pup),
      renderSvg(robot),
      renderSvg({ ...pup, shading: 'soft', outline: 3 }),
      renderSvg(lighthouse, { nodeIds: true }),
      renderSvg({ ...robot, shading: 'cel' }),
      renderSvg(figure),
      renderSvg(pup, { nodeIds: true }),
    ];
    const mounted = mount(target, pictures[0] as string);
    for (const picture of [...pictures, ...pictures.reverse()]) {
      mounted.update(picture);
      expect(shown(mounted.element)).toBe(flat(picture));
    }
    expect(target.children).toEqual([mounted.element]);
  });

  it('does nothing for the picture that is shown', () => {
    const { log, target } = page();
    const svg = renderSvg(pup);
    const mounted = mount(target, svg);
    log.length = 0;
    mounted.update(svg);
    mounted.update(renderSvg(pup));
    expect(log).toEqual([]);
  });

  it('sets only what changed, on the elements that are there', () => {
    const { log, target } = page();
    const mounted = mount(target, renderSvg(figure));
    const before = [...mounted.element.children];
    log.length = 0;
    const moved = applyChanges(figure, [
      { op: 'set', path: '#hat.translate', value: { x: 10, y: -20, z: 40 } },
    ]);
    mounted.update(renderSvg(moved));
    expect(log).toEqual(['set circle cx=60']);
    mounted.update(
      renderSvg(applyChanges(moved, [{ op: 'set', path: '#hat.color', value: '#2a6' }])),
    );
    expect(log).toEqual(['set circle cx=60', 'set circle fill=#2a6']);
    // The same elements: what listens to them and what moves them goes on.
    expect(mounted.element.children).toEqual(before);
    mounted.element.children.forEach((child, i) => {
      expect(child).toBe(before[i]);
    });
  });

  it('takes away an attribute the next picture does not have', () => {
    const { log, target } = page();
    const mounted = mount(target, renderSvg(figure, { nodeIds: true }));
    log.length = 0;
    mounted.update(renderSvg(figure));
    expect(log).toEqual(['unset circle data-node', 'unset circle data-node']);
    expect(shown(mounted.element)).toBe(flat(renderSvg(figure)));
  });

  it('adds and removes shapes at the end', () => {
    const { log, target } = page();
    const one: Scene = { ...figure, children: figure.children.slice(0, 1) };
    const mounted = mount(target, renderSvg(one));
    const body = mounted.element.children[0];
    log.length = 0;
    mounted.update(renderSvg(figure));
    expect(log).toEqual([
      'create circle',
      'set circle cx=50',
      'set circle cy=30',
      'set circle r=6',
      'set circle fill=#26e',
      'append circle to svg',
    ]);
    expect(mounted.element.children[0]).toBe(body);
    log.length = 0;
    mounted.update(renderSvg(one));
    expect(log).toEqual(['remove circle from svg']);
    expect(mounted.element.children).toEqual([body]);
  });

  it('replaces an element by one of another kind', () => {
    const { log, target } = page();
    const mounted = mount(target, renderSvg(figure));
    const hat = mounted.element.children[1];
    log.length = 0;
    const line = applyChanges(figure, [
      {
        op: 'set',
        path: '#body',
        value: { type: 'path', id: 'body', path: [{}, { y: 20 }], stroke: 6, color: '#e62' },
      },
    ]);
    mounted.update(renderSvg(line));
    expect(log.filter((entry) => !entry.startsWith('set path '))).toEqual([
      'create path',
      'replace circle with path',
    ]);
    expect(mounted.element.children[1]).toBe(hat);
    expect(shown(mounted.element)).toBe(flat(renderSvg(line)));
  });

  it('gives the page the text that the picture stands for', () => {
    const { log, target } = page();
    const titled = { ...figure, title: 'Tom & "Jerry" <3' };
    const mounted = mount(target, renderSvg(titled));
    expect(mounted.element.attributes.get('aria-label')).toBe('Tom & "Jerry" <3');
    expect(mounted.element.children[0]?.textContent).toBe('Tom & "Jerry" <3');
    log.length = 0;
    mounted.update(renderSvg({ ...figure, title: 'Jerry > Tom' }));
    expect(log).toEqual(['set svg aria-label=Jerry > Tom']);
    expect(mounted.element.children[0]?.textContent).toBe('Jerry > Tom');
    expect(mounted.element.children[0]?.children).toEqual([]);
  });

  it('takes the picture out of the page', () => {
    const { log, target } = page();
    const first = mount(target, renderSvg(figure));
    const second = mount(target, renderSvg(pup));
    log.length = 0;
    first.remove();
    expect(log).toEqual(['remove svg from div']);
    expect(target.children).toEqual([second.element]);
  });

  it('leaves the picture as it is when the next one cannot be read', () => {
    const { log, target } = page();
    const mounted = mount(target, renderSvg(figure));
    log.length = 0;
    expect(() => mounted.update('<svg><circle r=5/></svg>')).toThrow(SyntaxError);
    expect(() => mounted.update('not a picture')).toThrow(SyntaxError);
    expect(log).toEqual([]);
    expect(shown(mounted.element)).toBe(flat(renderSvg(figure)));
    mounted.update(renderSvg(pup));
    expect(shown(mounted.element)).toBe(flat(renderSvg(pup)));
  });

  it('refuses what is not a picture before it touches the page', () => {
    const { log, target } = page();
    expect(() => mount(target, '<div/>')).toThrow(SyntaxError);
    expect(() => mount(target, 42 as unknown as string)).toThrow(TypeError);
    expect(log).toEqual([]);
  });

  it('keeps the layers of a layered picture as elements of their own', () => {
    const { log, target } = page();
    const picture = (scene: Scene) => {
      const [rest, hat] = splitLayers(scene, ['hat']) as [Scene, Scene];
      return renderLayersSvg({ rest, hat });
    };
    const mounted = mount(target, picture(figure));
    const layers = [...mounted.element.children];
    expect(layers.map((layer) => layer.attributes.get('data-layer'))).toEqual(['rest', 'hat']);
    log.length = 0;
    mounted.update(picture(applyChanges(figure, [{ op: 'set', path: '#hat.stroke', value: 20 }])));
    expect(log).toEqual(['set circle r=10']);
    expect(mounted.element.children).toEqual(layers);
  });
});
