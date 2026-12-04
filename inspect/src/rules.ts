/**
 * What a picture has to keep, written as data, and a check that says which
 * of it the picture does not keep. A program that makes scenes (a level, a
 * question about a picture) can then turn one down before anyone sees it,
 * with numbers that say what to change.
 */
import type { Frame } from '@zpup/core';
import { colorDifference, readColor, VISIONS, type Vision } from './color.ts';
import { outerIds, type ShownColor, shownColors } from './colors.ts';
import type { InspectOptions } from './paint.ts';
import { inspectFrame, type NodeReport } from './report.ts';

/** A rule about how much of a node shows. Give `min`, `max` or both. */
export interface ShowsRule {
  rule: 'shows';
  /** The id of the node. */
  node: string;
  /** The least part of the node that has to show, from 0 to 1, as `fraction` of `inspectFrame` counts it. */
  min?: number;
  /** The most of the node that may show, from 0 to 1, for a thing that is meant to be partly hidden. */
  max?: number;
}

/** A rule about how far apart the colors of nodes look. */
export interface ColorsApartRule {
  rule: 'colorsApart';
  /** The ids of two or more nodes. Every two of them are compared. */
  nodes: readonly string[];
  /** The least difference between the colors of any two of them, as `colorDifference` measures it: 0 is one color and 100 is black against white. */
  min: number;
  /** The kinds of color vision the difference has to hold for. Default: all four. */
  visions?: readonly Vision[];
}

/** Something a picture has to keep, for {@link checkFrame}. */
export type Rule = ShowsRule | ColorsApartRule;

/** A rule a picture does not keep, from {@link checkFrame}. */
export interface BrokenRule {
  /** The place of the rule in the list. */
  index: number;
  /** The rule, as it was passed. */
  rule: Rule;
  /** The ids the finding is about: the node of a `shows` rule, or the two nodes of a `colorsApart` rule that are nearest in color. */
  nodes: string[];
  /**
   * What was measured: the part of the node that shows, or the difference
   * between the two colors. Undefined when there was nothing to measure,
   * because a node draws nothing, does not show, or has a color that
   * cannot be read.
   */
  value: number | undefined;
  /** What the rule expected and what was found, in a sentence that starts with the rule's place. */
  message: string;
}

const quoted = (id: string): string => `"${id}"`;

function received(value: unknown): string {
  if (value === undefined) return 'nothing';
  if (typeof value === 'string') return quoted(value);
  if (typeof value === 'object' && value !== null) return JSON.stringify(value);
  return String(value);
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isId = (value: unknown): value is string => typeof value === 'string' && value !== '';

const isVision = (value: unknown): value is Vision => VISIONS.includes(value as Vision);

/** Throws when a rule is not written as one, so that a mistake in the rules is not taken for a pass. */
function read(rules: readonly Rule[]): void {
  if (!Array.isArray(rules)) {
    throw new RangeError(
      'rules: expected a list of rules, such as [{ rule: "shows", node: "key", min: 0.6 }].',
    );
  }
  for (const [i, rule] of (rules as readonly unknown[]).entries()) {
    const at = `rules[${i}]`;
    if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) {
      throw new RangeError(
        `${at}: expected a rule, such as { rule: "shows", node: "key", min: 0.6 }, received ${received(rule)}.`,
      );
    }
    const r = rule as Record<string, unknown>;
    if (r.rule === 'shows') readShows(r, at);
    else if (r.rule === 'colorsApart') readColorsApart(r, at);
    else {
      throw new RangeError(
        `${at}.rule: expected "shows" or "colorsApart", received ${received(r.rule)}.`,
      );
    }
  }
}

function readShows(r: Record<string, unknown>, at: string): void {
  if (!isId(r.node)) {
    throw new RangeError(`${at}.node: expected the id of a node, received ${received(r.node)}.`);
  }
  for (const name of ['min', 'max'] as const) {
    const value = r[name];
    if (value !== undefined && (!isNumber(value) || value < 0 || value > 1)) {
      throw new RangeError(
        `${at}.${name}: expected a number from 0 to 1, received ${received(value)}. It is a part of the node: 0.6 is 60% of it.`,
      );
    }
  }
  if (r.min === undefined && r.max === undefined) {
    throw new RangeError(
      `${at}: expected min, max or both. { rule: "shows", node: ${quoted(r.node)}, min: 0.6 } asks that at least 60% of the node shows.`,
    );
  }
  if (isNumber(r.min) && isNumber(r.max) && r.min > r.max) {
    throw new RangeError(
      `${at}: expected min to be at most max, received min ${r.min} and max ${r.max}.`,
    );
  }
}

function readColorsApart(r: Record<string, unknown>, at: string): void {
  const nodes = r.nodes;
  if (!Array.isArray(nodes) || nodes.length < 2 || !nodes.every(isId)) {
    throw new RangeError(
      `${at}.nodes: expected the ids of two or more nodes, such as ["ball", "box"], received ${received(nodes)}.`,
    );
  }
  if (new Set(nodes).size !== nodes.length) {
    throw new RangeError(`${at}.nodes: expected every id once, received ${received(nodes)}.`);
  }
  if (!isNumber(r.min) || r.min < 0) {
    throw new RangeError(
      `${at}.min: expected a number of at least 0, received ${received(r.min)}. It is a difference between two colors: 0 is one color and 100 is black against white.`,
    );
  }
  const visions = r.visions;
  if (visions === undefined) return;
  if (!Array.isArray(visions) || visions.length === 0 || !visions.every(isVision)) {
    throw new RangeError(
      `${at}.visions: expected a list of "normal", "protan", "deutan" or "tritan", received ${received(visions)}.`,
    );
  }
}

/** A measured number next to the limit it broke, with enough digits to tell the two apart. */
function digits(value: number, limit: number): string {
  for (const places of [2, 3, 4, 6]) {
    const rounded = Number(value.toFixed(places));
    if (rounded !== limit) return String(rounded);
  }
  return String(value);
}

/** What is wrong, before it is given the rule and its place. */
interface Finding {
  nodes: string[];
  value: number | undefined;
  found: string;
}

/** A rule about a node that is not in the picture is broken, whatever it asks. */
const missing = (id: string): Finding => ({
  nodes: [id],
  value: undefined,
  found: `expected ${quoted(id)} to be in the picture, but nothing is drawn for a node with that id.`,
});

function checkShows(rule: ShowsRule, reports: Map<string, NodeReport>): Finding | undefined {
  const id = rule.node;
  const report = reports.get(id);
  if (!report) return missing(id);
  const { fraction } = report;
  if (rule.min !== undefined && fraction < rule.min) {
    return {
      nodes: [id],
      value: fraction,
      found: `expected at least ${rule.min} of ${quoted(id)} to show, but ${digits(fraction, rule.min)} of it shows.`,
    };
  }
  if (rule.max !== undefined && fraction > rule.max) {
    return {
      nodes: [id],
      value: fraction,
      found: `expected at most ${rule.max} of ${quoted(id)} to show, but ${digits(fraction, rule.max)} of it shows.`,
    };
  }
  return undefined;
}

function checkColorsApart(
  rule: ColorsApartRule,
  around: Map<string, Set<string>>,
  shown: Map<string, ShownColor[]>,
): Finding | undefined {
  const colors = new Map<string, string>();
  for (const id of rule.nodes) {
    if (!around.has(id)) return missing(id);
    const color = shown.get(id)?.[0]?.color;
    if (color === undefined) {
      return {
        nodes: [id],
        value: undefined,
        found: `expected to compare the color of ${quoted(id)}, but none of it shows.`,
      };
    }
    if (readColor(color) === undefined) {
      return {
        nodes: [id],
        value: undefined,
        found: `expected to compare the color of ${quoted(id)}, but ${color} is not a color this can read. It reads hex, rgb(), hsl() and the CSS names.`,
      };
    }
    colors.set(id, color);
  }

  const visions = rule.visions ?? VISIONS;
  let worst: { a: string; b: string; value: number; vision: Vision } | undefined;
  let near = 0;
  for (const [i, a] of rule.nodes.entries()) {
    for (const b of rule.nodes.slice(i + 1)) {
      const inner = around.get(a)?.has(b) ? a : around.get(b)?.has(a) ? b : undefined;
      if (inner !== undefined) {
        return {
          nodes: [a, b],
          value: undefined,
          found: `expected ${quoted(a)} and ${quoted(b)} to be two things, but ${quoted(inner)} is inside ${quoted(inner === a ? b : a)}.`,
        };
      }
      let least = Number.POSITIVE_INFINITY;
      let leastFor = visions[0] as Vision;
      for (const vision of visions) {
        const value = colorDifference(colors.get(a) as string, colors.get(b) as string, vision);
        if (value !== undefined && value < least) {
          least = value;
          leastFor = vision;
        }
      }
      if (least < rule.min) near++;
      if (!worst || least < worst.value) worst = { a, b, value: least, vision: leastFor };
    }
  }
  if (!worst || worst.value >= rule.min) return undefined;
  const { a, b, value, vision } = worst;
  const others =
    near > 1 ? ` In all, ${near} pairs of these nodes are nearer than ${rule.min}.` : '';
  return {
    nodes: [a, b],
    value,
    found: `expected the colors of ${quoted(a)} and ${quoted(b)} to be at least ${rule.min} apart, but ${colors.get(a)} and ${colors.get(b)} are ${digits(value, rule.min)} apart to ${vision} vision.${others}`,
  };
}

/**
 * Checks a picture against rules and returns the ones it does not keep, in
 * the order of the list. An empty list means the picture keeps them all.
 *
 * `{ rule: "shows", node, min, max }` asks that at least `min` and at most
 * `max` of a node shows, each a part from 0 to 1. Other nodes and the edge
 * of the image hide a node, as in {@link inspectFrame}.
 *
 * `{ rule: "colorsApart", nodes, min, visions }` asks that the colors of
 * every two of the nodes are at least `min` apart to every kind of color
 * vision in `visions`, which is all four when left out. A node's color is
 * the one it shows the most of, as in `colorPairs`.
 *
 * A rule about a node that draws nothing is broken, whatever it asks: an id
 * that is not in the picture is not a pass. So is a `colorsApart` rule with
 * a node that does not show, a node whose color cannot be read, or two
 * nodes of which one is inside the other.
 * @throws {RangeError} when a rule is not written as one, or `options.cell` is not a number above 0.
 */
export function checkFrame(
  frame: Frame,
  rules: readonly Rule[],
  options: InspectOptions = {},
): BrokenRule[] {
  read(rules);
  // Each is worked out when the first rule asks for it.
  let reports: Map<string, NodeReport> | undefined;
  let shown: Map<string, ShownColor[]> | undefined;
  let around: Map<string, Set<string>> | undefined;

  const broken: BrokenRule[] = [];
  for (const [index, rule] of rules.entries()) {
    let finding: Finding | undefined;
    if (rule.rule === 'shows') {
      reports ??= inspectFrame(frame, options);
      finding = checkShows(rule, reports);
    } else {
      around ??= outerIds(frame);
      shown ??= shownColors(frame, options);
      finding = checkColorsApart(rule, around, shown);
    }
    if (finding) {
      const { nodes, value, found } = finding;
      broken.push({ index, rule, nodes, value, message: `rules[${index}]: ${found}` });
    }
  }
  return broken;
}
