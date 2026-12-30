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

/** Corner to corner. Each picture is three lines, the easiest first. */
const PICTURES: Record<Drawing, readonly [readonly Point[], readonly Point[], readonly Point[]]> = {
  house: [
    [[-0.52, 0.6], [-0.52, 0], [0, -0.52], [0.52, 0], [0.52, 0.6], [-0.52, 0.6]],
    [[-0.17, 0.6], [-0.17, 0.18], [0.17, 0.18], [0.17, 0.6]],
    circle(0.54, -0.44, 0.21),
  ],
  boat: [
    [[-0.68, 0.24], [-0.38, 0.62], [0.38, 0.62], [0.68, 0.24], [-0.68, 0.24]],
    [[0, 0.24], [0, -0.7], [0.48, 0.03], [0, 0.03]],
    circle(-0.45, -0.36, 0.21),
  ],
  tree: [
    [[0, -0.74], [0.42, -0.18], [0.18, -0.18], [0.56, 0.4], [-0.56, 0.4], [-0.18, -0.18], [-0.42, -0.18], [0, -0.74]],
    [[-0.2, 0.4], [-0.2, 0.74], [0.2, 0.74], [0.2, 0.4]],
    circle(0.57, -0.4, 0.2),
  ],
  cat: [
    [[-0.44, -0.14], [-0.44, -0.74], [-0.16, -0.5], [0.16, -0.5], [0.44, -0.74], [0.44, -0.14], [0, 0.14], [-0.44, -0.14]],
    [[-0.2, 0.02], [-0.4, 0.68], [0.36, 0.68], [0.2, 0.02]],
    sampled(60, (t) => [0.36 + 0.34 * Math.sin(t * Math.PI * 0.86), 0.68 - 0.78 * t]),
  ],
  tulip: [
    [[0, 0.76], [0.4, 0.46], [0.4, 0.16], [0, 0.5], [0, 0]],
    [[0, 0], [-0.4, -0.22], [-0.4, -0.68], [0, -0.38], [0.4, -0.68], [0.4, -0.22], [0, 0]],
    sampled(90, (t) => {
      const a = t * TAU;
      return [-0.48 + 0.0145 * 16 * Math.sin(a) ** 3, 0.3 - 0.0145 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
    }),
  ],
  teacup: [
    [[-0.52, -0.08], [-0.36, 0.56], [0.24, 0.56], [0.4, -0.08], [-0.52, -0.08]],
    sampled(50, (t) => [0.37 + 0.31 * Math.sin(t * Math.PI), 0.06 + 0.36 * t]),
    sampled(70, (t) => [-0.06 + 0.15 * Math.sin(t * TAU), -0.22 - 0.56 * t]),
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
