import { seeded, shuffled } from '../core/random';
import type { OpeningPuzzle, OpeningState, Picture, Role } from '../core/types';

/**
 * Puzzle 0, the opening. Implements design/opening.md.
 * The door is stuck and knocking is the only way to talk. Each tin asks how many
 * there are of three things, and those things are all in the other room.
 */
const PICTURES: readonly Picture[] = ['star', 'heart', 'bell', 'fish', 'bird', 'moon'];
/** Every set of three different counts from 2 to 6 that fits on a room's strings and takes some looking for. */
const COUNTS = [2, 3, 4, 5, 6].flatMap((a) =>
  [2, 3, 4, 5, 6].flatMap((b) => [2, 3, 4, 5, 6].map((c) => [a, b, c])),
).filter(([a, b, c]) => a !== b && b !== c && a !== c && a! + b! + c! >= 9 && a! + b! + c! <= 12);

/** This seed's answers. The rules for a fair one are tested in tests/opening.test.ts. */
export function variantFor(seed: number): OpeningPuzzle {
  const random = seeded(seed, 'opening');
  const chart = shuffled(PICTURES, random);
  const split = shuffled(PICTURES, random);
  const hang = (pictures: Picture[]) => {
    // A count must differ from the picture's own knocks, or repeating the question would be the answer.
    const counts = shuffled(COUNTS, random).find((set) => set.every((n, i) => n !== chart.indexOf(pictures[i]!) + 1))!;
    return Object.fromEntries(pictures.map((picture, i) => [picture, counts[i]!]));
  };
  const living = split.slice(0, 3);
  const kitchen = split.slice(3);
  return {
    chart,
    hanging: { living: hang(living), kitchen: hang(kitchen) },
    tin: { living: shuffled(kitchen, random), kitchen: shuffled(living, random) },
  };
}

/** Placeholders until the 3D rooms draw from the state. */
export const { chart: CHART, hanging: HANGING, tin: TIN } = variantFor(0);

export type { Picture };

export const OPENING_WRITING = {
  title: 'KNOCK KNOCK',
  note: 'One of these for your side of the door, one for mine.',
} as const;

/** What a stuck player is told if they ask, in this order. */
export const OPENING_HINTS = [
  'The drawing by the door is a list of knocks. There is one just like it on the other side.',
  'The pictures on your tin are things in the other room. Knock to ask about one.',
  'If you hear the knocks for something in your room, count how many there are, and knock that back.',
] as const;

/** Knocks closer together than this are one slip of the finger. */
export const KNOCK_GAP_MS = 90;

const other = (role: Role): Role => (role === 'kitchen' ? 'living' : 'kitchen');
export const answer = ({ tin, hanging }: OpeningPuzzle, role: Role): number[] => tin[role].map((picture) => hanging[other(role)][picture]!);

export const initial = (puzzle: OpeningPuzzle): OpeningState => ({
  puzzle,
  knocks: { kitchen: 0, living: 0 },
  lastKnock: { kitchen: 0, living: 0 },
  wheels: { kitchen: [0, 0, 0], living: [0, 0, 0] },
  tries: { kitchen: 0, living: 0 },
  open: { kitchen: false, living: false },
  panelOpen: false,
});

/** The state once this puzzle is behind them, for starting at the breakers. */
export const solved = (puzzle: OpeningPuzzle): OpeningState => ({
  ...initial(puzzle),
  wheels: { kitchen: answer(puzzle, 'kitchen'), living: answer(puzzle, 'living') },
  open: { kitchen: true, living: true },
  panelOpen: true,
});

/** Both walkie-talkies are out, so the players can talk. */
export const canTalk = (state: OpeningState): boolean => state.open.kitchen && state.open.living;

export function knock(state: OpeningState, role: Role, now: number): OpeningState {
  const since = now - state.lastKnock[role];
  if (since >= 0 && since < KNOCK_GAP_MS) return state;
  return {
    ...state,
    knocks: { ...state.knocks, [role]: state.knocks[role] + 1 },
    lastKnock: { ...state.lastKnock, [role]: now },
  };
}

export function turnWheel(state: OpeningState, role: Role, index: number): OpeningState {
  const wheels = state.wheels[role];
  if (state.open[role] || !Number.isInteger(index) || wheels[index] === undefined) return state;
  return { ...state, wheels: { ...state.wheels, [role]: wheels.map((n, i) => (i === index ? (n + 1) % 10 : n)) } };
}

export function tryTin(state: OpeningState, role: Role): OpeningState {
  if (state.open[role]) return state;
  const right = answer(state.puzzle, role).every((n, i) => state.wheels[role][i] === n);
  return {
    ...state,
    tries: { ...state.tries, [role]: state.tries[role] + 1 },
    open: { ...state.open, [role]: right },
  };
}

/** The key is in the living room's tin. */
export const unlockPanel = (state: OpeningState): OpeningState =>
  state.open.living && !state.panelOpen ? { ...state, panelOpen: true } : state;
