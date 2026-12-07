/**
 * The view puzzle page: pieces of a picture hang apart, and the reader turns
 * them until they make the picture. Every frame is drawn as it is turned.
 * `@zpup/core` and `@zpup/inspect` come through the import map in the page.
 */
import { compileScene, type Frame, frameToSvg, type Node, renderSvg, type Scene } from '@zpup/core';
import {
  type Level,
  type LevelSpec,
  levelScene,
  likeness,
  makeLevel,
  type Random,
  seeded,
  type Turn,
} from './puzzle-level.ts';
import { PUP } from './puzzle-levels.ts';
import { DEGREES_PER_PIXEL, dragOffset, wrapDegrees } from './view.ts';

/** The likeness at which letting go counts as found: about 4 degrees off. */
const FOUND = 0.72;
/** The likeness above which the page says the reader is close. */
const CLOSE = 0.4;
/** The cell size of the likeness while turning, in pixels. */
const CELL = 3;
const SIZE = 420;
const GOAL = 132;

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = byId<HTMLDivElement>('stage');
const goal = byId<HTMLDivElement>('goal');
const bar = byId<HTMLDivElement>('bar');
const score = byId<HTMLParagraphElement>('score');
const status = byId<HTMLParagraphElement>('status');
const shuffle = byId<HTMLButtonElement>('shuffle');

const still = matchMedia('(prefers-reduced-motion: reduce)');
const source = JSON.parse(byId<HTMLScriptElement>('level').textContent ?? '{}') as Scene;
const spec: LevelSpec = {
  ...PUP,
  scene: { ...source, width: SIZE, height: SIZE, zoom: (source.zoom ?? 1) * 0.88 },
};

let level: Level;
let view: Turn;
let measure: (frame: Frame) => number;
let found = false;
let progress = 1;
let started = 0;
let animation = 0;

/** A new level, seen from a view well away from the answer. */
function newLevel(random: Random): void {
  cancelAnimationFrame(animation);
  // Back to scattered pieces first: the views below are measured with them.
  found = false;
  progress = 1;
  level = makeLevel(spec, random);
  const target = compileScene(levelScene(spec, level.offsets, spec.answer));
  measure = likeness(target, CELL);
  const a = spec.answer;
  // A view that shows little of the picture. Almost every one does, and a
  // few tries are enough.
  for (let tries = 0; tries < 20; tries++) {
    const side = random() < 0.5 ? -1 : 1;
    view = {
      x: Math.max(-60, Math.min(60, a.x + side * (15 + random() * 25))),
      y: wrapDegrees(a.y + (random() < 0.5 ? -1 : 1) * (60 + random() * 70)),
    };
    if (measure(frame()) <= 0.05) break;
  }
  started = performance.now();
  goal.innerHTML = renderSvg(silhouette(levelScene(spec, level.offsets, a)));
  status.textContent = 'Drag the pieces, or use the arrow keys.';
  stage.classList.remove('found');
  draw();
}

/** The scene in one dark color, small, on no background: the shape to find. */
function silhouette(scene: Scene): Scene {
  const ink = (node: Node): Node =>
    node.type === 'group'
      ? { ...node, children: (node.children ?? []).map(ink) }
      : { ...node, color: '#4a3a30' };
  const { background: _, ...rest } = scene;
  return {
    ...rest,
    width: GOAL,
    height: GOAL,
    // The picture takes up less than half the stage: drawn larger, it fills the card.
    zoom: (scene.zoom ?? 1) * (GOAL / SIZE) * 2.2,
    children: scene.children.map(ink),
  };
}

function frame(): Frame {
  return compileScene(levelScene(spec, level.offsets, view, { progress, withHidden: found }));
}

let queued = false;
function draw(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    const f = frame();
    stage.innerHTML = frameToSvg(f);
    if (!found) showLikeness(measure(f));
  });
}

function showLikeness(value: number): void {
  const percent = Math.round(value * 100);
  bar.style.width = `${percent}%`;
  bar.classList.toggle('close', value >= CLOSE);
  score.textContent = `${percent}%`;
}

/** Turns to the answer, brings the pieces together, then turns slowly. */
function finish(): void {
  found = true;
  showLikeness(1);
  const seconds = (performance.now() - started) / 1000;
  status.textContent = `Found in ${seconds.toFixed(1)} seconds. Turn it, or try new pieces.`;
  stage.classList.add('found');
  const from = { ...view };
  const a = spec.answer;
  const dy = wrapDegrees(a.y - from.y);
  const begin = performance.now();
  const turnTime = still.matches ? 0 : 300;
  const joinTime = still.matches ? 0 : 900;
  const step = (now: number) => {
    const t = now - begin;
    const turn = turnTime === 0 ? 1 : Math.min(1, t / turnTime);
    const eased = 1 - (1 - turn) ** 3;
    view = { x: from.x + (a.x - from.x) * eased, y: wrapDegrees(from.y + dy * eased) };
    const join = joinTime === 0 ? 1 : Math.min(1, Math.max(0, (t - turnTime) / joinTime));
    progress = 1 - backOut(join);
    draw();
    if (join < 1) {
      animation = requestAnimationFrame(step);
    } else if (!still.matches) {
      spin(now);
    }
  };
  animation = requestAnimationFrame(step);
}

/** Overshoots a little and settles, as a piece snapping into place. */
function backOut(t: number): number {
  const s = 1.7;
  const u = t - 1;
  return 1 + (s + 1) * u ** 3 + s * u ** 2;
}

/** Turns the finished picture about y until the reader takes hold of it. */
function spin(from: number): void {
  let last = from;
  const step = (now: number) => {
    view = { ...view, y: wrapDegrees(view.y + ((now - last) / 1000) * 24) };
    last = now;
    draw();
    animation = requestAnimationFrame(step);
  };
  animation = requestAnimationFrame(step);
}

function letGo(): void {
  if (!found && measure(frame()) >= FOUND) finish();
}

let drag: { pointer: number; x: number; y: number; from: Turn } | undefined;
stage.addEventListener('pointerdown', (e) => {
  cancelAnimationFrame(animation);
  if (found) progress = 0;
  drag = { pointer: e.pointerId, x: e.clientX, y: e.clientY, from: view };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  view = dragOffset(drag.from, e.clientX - drag.x, e.clientY - drag.y);
  draw();
});
const endDrag = (e: PointerEvent) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  drag = undefined;
  letGo();
};
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

// Focusable only once this script runs, since the arrow keys need it.
stage.tabIndex = 0;
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
stage.addEventListener('keydown', (e) => {
  const move = KEYS[e.key];
  if (!move) return;
  e.preventDefault();
  cancelAnimationFrame(animation);
  if (found) progress = 0;
  // 10 degrees, or 2 with Shift, as on the playground.
  const pixels = (e.shiftKey ? 2 : 10) / DEGREES_PER_PIXEL;
  view = dragOffset(view, move[0] * pixels, move[1] * pixels);
  draw();
});
stage.addEventListener('keyup', (e) => {
  if (KEYS[e.key]) letGo();
});

shuffle.addEventListener('click', () => newLevel(seeded(Date.now())));

newLevel(seeded(Date.now()));
