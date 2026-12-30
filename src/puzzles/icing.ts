import { seeded } from '../core/random';
import type { Drawing, IcingPuzzle, IcingState } from '../core/types';

/**
 * Icing the cake. Grandad's brass arm goes through the wall: the living room
 * pulls its handle over a bare board, and the nozzle does the same over the cake
 * in the kitchen. Only the kitchen sees Grandma's pattern, so it says where to go.
 *
 * Three lines make one picture. Sugar flowers sit along each line, and a slip
 * only costs the icing since the last flower.
 */

export type Point = readonly [x: number, y: number];
export interface Line {
  /** Evenly spaced, STEP apart. The cake's radius is 1 and y points towards the kitchen player. */
  points: readonly Point[];
  /** Where the flowers sit, as indexes into `points`. The first is the start, the last the end. */
  flowers: readonly number[];
}
const STEP = 0.01;
const TAU = Math.PI * 2;

const sampled = (n: number, at: (t: number) => Point): Point[] => Array.from({ length: n + 1 }, (_, i) => at(i / n));
/** A circle from the top, to the right. */
const circle = (x: number, y: number, r: number) => sampled(60, (t) => [x + r * Math.sin(t * TAU), y - r * Math.cos(t * TAU)]);

type Run = readonly Point[];
/** Runs joined at sharp corners. Two points make a straight run; more make one smooth curve through all of them. */
function runs(...parts: readonly Run[]): Point[] {
  return parts.flatMap((p, n) => {
    const at = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))]!;
    const bend = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
    const some = p.length === 2 ? 1 : 16;
    const out = p.slice(1).flatMap((_, i) =>
      Array.from({ length: some }, (_, k): Point => {
        const t = (k + 1) / some;
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        return some === 1 ? c : [bend(a[0], b[0], c[0], d[0], t), bend(a[1], b[1], c[1], d[1], t)];
      }));
    return n ? out : [p[0]!, ...out];
  });
}
/** Straight from corner to corner. */
const corners = (...p: Point[]): Run[] => p.slice(1).map((to, i) => [p[i]!, to]);

/** Each picture is three lines: first the outline that takes some talking, then its parts. */
const PICTURES: Record<Drawing, readonly [Point[], Point[], Point[]]> = {
  house: [
    runs(...corners([-0.54, 0.6], [-0.54, -0.02], [0, -0.56], [0.2, -0.36], [0.2, -0.66], [0.42, -0.66], [0.42, -0.14], [0.54, -0.02], [0.54, 0.6], [-0.54, 0.6])),
    runs([[-0.19, 0.6], [-0.19, 0.24]], [[-0.19, 0.24], [0, 0.04], [0.19, 0.24]], [[0.19, 0.24], [0.19, 0.6]]),
    circle(-0.52, -0.48, 0.19),
  ],
  boat: [
    runs([[-0.7, 0.28], [-0.5, 0.58], [0, 0.68], [0.5, 0.58], [0.7, 0.28]], [[0.7, 0.28], [-0.7, 0.28]]),
    runs([[0.06, 0.28], [0.06, -0.76]], [[0.06, -0.76], [0.42, -0.36], [0.6, 0.08]], [[0.6, 0.08], [0.06, 0.08]]),
    runs([[-0.12, 0.08], [-0.12, -0.58]], [[-0.12, -0.58], [-0.42, -0.28], [-0.6, 0.08]], [[-0.6, 0.08], [-0.12, 0.08]]),
  ],
  duck: [
    runs([[0.46, -0.44], [0.3, -0.68], [0.04, -0.6], [0, -0.3], [-0.14, -0.06], [-0.42, -0.04], [-0.76, -0.24]], [[-0.76, -0.24], [-0.66, 0.24], [-0.32, 0.54], [0.14, 0.56], [0.44, 0.32], [0.46, 0], [0.36, -0.2]]),
    runs(...corners([0.36, -0.2], [0.78, -0.28], [0.46, -0.44])),
    runs([[-0.42, 0.12], [-0.2, 0.36], [0.08, 0.32], [0.2, 0.06]], [[0.2, 0.06], [-0.1, 0.04], [-0.42, 0.12]]),
  ],
  cat: [
    runs([[-0.2, -0.02], [-0.4, -0.18], [-0.44, -0.46]], ...corners([-0.44, -0.46], [-0.42, -0.8], [-0.16, -0.6], [0.16, -0.6], [0.42, -0.8], [0.44, -0.46]), [[0.44, -0.46], [0.4, -0.18], [0.2, -0.02]]),
    runs([[-0.2, -0.02], [-0.4, 0.3], [-0.44, 0.72]], ...corners([-0.44, 0.72], [0.36, 0.72]), [[0.36, 0.72], [0.36, 0.3], [0.2, -0.02]], [[0.2, -0.02], [-0.2, -0.02]]),
    runs([[0.36, 0.72], [0.66, 0.58], [0.68, 0.3], [0.54, 0.12], [0.66, -0.12]]),
  ],
  rabbit: [
    runs([[-0.2, 0.02], [-0.36, -0.14], [-0.26, -0.34]], [[-0.26, -0.34], [-0.4, -0.62], [-0.28, -0.84], [-0.12, -0.66], [-0.09, -0.38]], [[-0.09, -0.38], [0.09, -0.38]], [[0.09, -0.38], [0.12, -0.66], [0.28, -0.84], [0.4, -0.62], [0.26, -0.34]], [[0.26, -0.34], [0.36, -0.14], [0.2, 0.02]]),
    runs([[0.2, 0.02], [0.44, 0.34], [0.34, 0.74]], [[0.34, 0.74], [-0.34, 0.74]], [[-0.34, 0.74], [-0.44, 0.34], [-0.2, 0.02]]),
    circle(0.62, 0.44, 0.17),
  ],
  whale: [
    runs([[-0.76, 0.12], [-0.64, -0.24], [-0.22, -0.38], [0.22, -0.22], [0.48, 0]], ...corners([0.48, 0], [0.42, -0.36], [0.61, -0.22], [0.8, -0.34], [0.7, 0.04]), [[0.7, 0.04], [0.46, 0.38], [0, 0.5], [-0.5, 0.42], [-0.76, 0.12]]),
    runs([[-0.62, -0.58], [-0.48, -0.76], [-0.32, -0.6], [-0.28, -0.38]], [[-0.28, -0.38], [-0.24, -0.6], [-0.08, -0.76], [0.06, -0.58]]),
    runs([[-0.56, 0.66], [-0.36, 0.56], [-0.14, 0.74], [0.08, 0.6], [0.3, 0.74], [0.52, 0.6]]),
  ],
  teapot: [
    runs([[-0.3, -0.28], [-0.5, 0], [-0.44, 0.36], [-0.22, 0.56]], [[-0.22, 0.56], [0.24, 0.56]], [[0.24, 0.56], [0.46, 0.36], [0.52, 0], [0.32, -0.28]], [[0.32, -0.28], [0.22, -0.48], [0.1, -0.54]], ...corners([0.1, -0.54], [0.13, -0.76], [-0.11, -0.76], [-0.08, -0.54]), [[-0.08, -0.54], [-0.2, -0.48], [-0.3, -0.28]]),
    runs([[-0.47, 0.24], [-0.68, 0.08], [-0.68, -0.16], [-0.82, -0.36]], [[-0.82, -0.36], [-0.56, -0.36]], [[-0.56, -0.36], [-0.53, -0.18], [-0.47, -0.06]]),
    runs([[0.44, -0.14], [0.72, -0.2], [0.78, 0.1], [0.48, 0.3]]),
  ],
  snail: [
    sampled(170, (t) => {
      const a = t * TAU * 1.8 - 0.55;
      const r = 0.1 + 0.43 * t;
      return [-0.14 + r * Math.cos(a), -0.1 + r * Math.sin(a)];
    }),
    runs([[-0.78, 0.46], [0.36, 0.46]], [[0.36, 0.46], [0.66, 0.36], [0.74, 0.1], [0.61, -0.14]]),
    runs(...corners([0.44, -0.5], [0.61, -0.14], [0.76, -0.46])),
  ],
};
export const DRAWINGS = Object.keys(PICTURES) as Drawing[];
export const LINES = 3;

/** Evenly spaced points, with a flower at every corner and about every half a cake along the rest. */
function line(from: readonly Point[]): Line {
  const points: Point[] = [from[0]!];
  let need = STEP;
  let length = 0;
  const bends = [0];
  for (let i = 1; i < from.length; i++) {
    const [a, b] = [from[i - 1]!, from[i]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let done = 0;
    while (l - done >= need - 1e-9) {
      done += need;
      need = STEP;
      points.push([a[0] + ((b[0] - a[0]) * done) / l, a[1] + ((b[1] - a[1]) * done) / l]);
    }
    need -= l - done;
    if (need < 1e-6) need = STEP;
    length += l;
    const c = from[i + 1];
    if (c) {
      const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.45) bends.push(length);
    }
  }
  bends.push(length);
  const flowers = new Set<number>();
  bends.forEach((at, i) => {
    const before = bends[i - 1];
    if (before !== undefined) {
      const parts = Math.max(1, Math.round((at - before) / 0.55));
      for (let k = 1; k < parts; k++) flowers.add(Math.round((before + ((at - before) * k) / parts) / STEP));
    }
    flowers.add(Math.min(points.length - 1, Math.round(at / STEP)));
  });
  return { points, flowers: [...flowers].sort((a, b) => a - b) };
}

const made = new Map<string, readonly Line[]>();
/** The three lines of this game's picture. */
export function linesOf({ picture, flip }: IcingPuzzle): readonly Line[] {
  const key = `${picture} ${flip}`;
  let lines = made.get(key);
  if (!lines) made.set(key, (lines = PICTURES[picture].map((points) => line(points.map(([x, y]) => [flip ? -x : x, y])))));
  return lines;
}

export function variantFor(seed: number): IcingPuzzle {
  const random = seeded(seed, 'icing');
  return { picture: DRAWINGS[Math.floor(random() * DRAWINGS.length)]!, flip: random() < 0.5 };
}

// --- a line of icing as text, two letters a number ---
const N = 1023;
const TRAIL_MAX = 1600;
export const pack = (points: readonly Point[]) => points.map((p) => p.map((v) => Math.round(((v + 1) / 2) * N).toString(32).padStart(2, '0')).join('')).join('');
export const unpack = (text: string): Point[] => (text.match(/..../g) ?? []).map((q) => [(parseInt(q.slice(0, 2), 32) / N) * 2 - 1, (parseInt(q.slice(2), 32) / N) * 2 - 1]);

// --- the state both rooms share ---
const start = (puzzle: IcingPuzzle, at: number) => pack([linesOf(puzzle)[at]!.points[0]!]);
export const initial = (puzzle: IcingPuzzle): IcingState => ({ puzzle, line: 0, flower: 0, trail: start(puzzle, 0), done: [], slips: 0, solved: false });

/** The next flower is reached. `trail` is all the icing on this line so far. It comes from the other browser, so it is checked. */
export function reach(state: IcingState, at: number, flower: number, trail: string): IcingState {
  const line = linesOf(state.puzzle)[state.line];
  if (state.solved || !line || at !== state.line || flower !== state.flower + 1) return state;
  if (typeof trail !== 'string' || trail.length > TRAIL_MAX || !/^([0-9a-v]{4})+$/.test(trail)) return state;
  const [x, y] = unpack(trail).at(-1)!;
  const goal = line.points[line.flowers[flower]!]!;
  if (Math.hypot(x - goal[0], y - goal[1]) > WIDE * 2) return state;
  if (flower < line.flowers.length - 1) return { ...state, flower, trail };
  const done = [...state.done, trail];
  const solved = done.length === LINES;
  return { ...state, done, line: state.line + 1, flower: 0, trail: solved ? '' : start(state.puzzle, state.line + 1), solved };
}
export const slip = (state: IcingState): IcingState => (state.solved ? state : { ...state, slips: state.slips + 1 });

// --- how the arm moves, on the screen of whoever pulls it ---
/** How far the icing may wander from the pattern. The arm is slow enough that "stop!" half a second late still counts. */
export const WIDE = 0.17;
export const SPEED = 0.3;
/** Nothing past the rim. */
const RIM = 0.95;
const SPACING = 0.025;
/** How long the arm takes to swing back after a slip, or on to the next line, in seconds. */
const SWING = 0.6;

export interface Arm {
  x: number;
  y: number;
  /** Icing is coming out. */
  icing: boolean;
  /** Along the line, as an index into its points. */
  along: number;
  flower: number;
  trail: Point[];
  /** This much of `trail` is safe behind the last flower. */
  kept: number;
  /** How far it has gone while too far off. */
  strayed: number;
  /** Slips since the last flower. From the second on, the arm forgives a little more. */
  stuck: number;
  swing: { from: Point; to: Point; t: number } | null;
}

/** The arm at the last flower. Given the arm as it was, it swings there. */
export function armAt(state: IcingState, from?: Arm): Arm {
  const line = linesOf(state.puzzle)[Math.min(state.line, LINES - 1)]!;
  const along = line.flowers[state.solved ? line.flowers.length - 1 : state.flower]!;
  const to = line.points[along]!;
  const trail = unpack(state.trail);
  return {
    x: from?.x ?? to[0], y: from?.y ?? to[1], icing: false, along, flower: state.flower, trail, kept: trail.length, strayed: 0, stuck: 0,
    swing: from && Math.hypot(from.x - to[0], from.y - to[1]) > 0.02 ? { from: [from.x, from.y], to, t: 0 } : null,
  };
}

/** Moves with nothing under it yet: any way at all, and no icing. */
export function idle(arm: Arm, pull: Point | null, dt: number) {
  arm.icing = false;
  if (!pull) return;
  const m = Math.max(1, Math.hypot(...pull));
  arm.x += (pull[0] / m) * SPEED * dt;
  arm.y += (pull[1] / m) * SPEED * dt;
  const r = Math.hypot(arm.x, arm.y);
  if (r > RIM) [arm.x, arm.y] = [(arm.x * RIM) / r, (arm.y * RIM) / r];
}

/** One frame. `pull` is which way and how hard, up to 1, or null when nobody holds the handle. */
export function move(arm: Arm, line: Line, pull: Point | null, dt: number): 'flower' | 'end' | 'slip' | null {
  arm.icing = false;
  if (arm.swing) {
    const { from, to } = arm.swing;
    const t = (arm.swing.t = Math.min(1, arm.swing.t + dt / SWING));
    const k = t * t * (3 - 2 * t);
    arm.x = from[0] + (to[0] - from[0]) * k;
    arm.y = from[1] + (to[1] - from[1]) * k;
    if (t === 1) arm.swing = null;
    return null;
  }
  const { points, flowers } = line;
  const last = points.length - 1;
  let away = Infinity;
  let near = arm.along;
  for (let i = Math.max(0, arm.along - 14); i <= Math.min(last, arm.along + 26); i++) {
    const d = Math.hypot(points[i]![0] - arm.x, points[i]![1] - arm.y);
    if (d < away - 1e-9) [away, near] = [d, i];
  }
  const wide = WIDE * Math.min(1.4, 1 + 0.13 * Math.max(0, arm.stuck - 1));
  if (!pull) {
    // Let go, and thick icing settles onto the line.
    if (away < wide) {
      const k = 1 - Math.exp(-5 * dt);
      arm.x += (points[near]![0] - arm.x) * k;
      arm.y += (points[near]![1] - arm.y) * k;
    }
    return null;
  }
  const from: Point = [arm.x, arm.y];
  idle(arm, pull, dt);
  const went = Math.hypot(arm.x - from[0], arm.y - from[1]);
  arm.icing = went > 1e-5;
  const end = arm.trail.at(-1);
  if (!end || Math.hypot(end[0] - arm.x, end[1] - arm.y) > SPACING) arm.trail.push([arm.x, arm.y]);
  if (away > wide) arm.strayed += went;
  else {
    arm.strayed = Math.max(0, arm.strayed - went);
    arm.along = Math.max(arm.along, near);
  }
  if (arm.strayed > 0.09 || away > wide * 1.7 || arm.trail.length - arm.kept > 110) {
    const at = flowers[arm.flower]!;
    arm.trail.length = arm.kept;
    arm.along = at;
    arm.strayed = 0;
    arm.stuck++;
    arm.icing = false;
    arm.swing = { from: [arm.x, arm.y], to: points[at]!, t: 0 };
    return 'slip';
  }
  const next = arm.flower + 1;
  if (next >= flowers.length || arm.along < flowers[next]! - 6) return null;
  arm.flower = next;
  arm.stuck = 0;
  arm.trail.push([arm.x, arm.y]);
  if (next === flowers.length - 1) {
    arm.trail.push(points[last]!);
    return 'end';
  }
  arm.kept = arm.trail.length;
  return 'flower';
}
