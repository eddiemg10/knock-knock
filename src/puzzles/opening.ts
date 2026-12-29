import type { OpeningState, Role } from '../core/types';

/**
 * Puzzle 0, the opening. Implements design/opening.md.
 * The door is stuck and knocking is the only way to talk. Each tin asks how many
 * there are of three things, and those things are all in the other room.
 */
export type Picture = 'star' | 'heart' | 'bell' | 'fish' | 'bird' | 'moon';

/** The child's drawing, the same in both rooms: knock once for a star, twice for a heart... */
export const CHART: readonly Picture[] = ['star', 'heart', 'bell', 'fish', 'bird', 'moon'];

/** What hangs in each room. Never use these six shapes for decoration: players count them. */
export const HANGING: Record<Role, Partial<Record<Picture, number>>> = {
  living: { star: 4, bell: 2, bird: 6 },
  kitchen: { heart: 5, fish: 3, moon: 2 },
};

/** The pictures over each tin's three wheels, left to right. */
export const TIN: Record<Role, readonly Picture[]> = {
  kitchen: ['bird', 'star', 'bell'],
  living: ['moon', 'heart', 'fish'],
};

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
export const answer = (role: Role): number[] => TIN[role].map((picture) => HANGING[other(role)][picture]!);

export const initial = (): OpeningState => ({
  knocks: { kitchen: 0, living: 0 },
  lastKnock: { kitchen: 0, living: 0 },
  wheels: { kitchen: [0, 0, 0], living: [0, 0, 0] },
  tries: { kitchen: 0, living: 0 },
  open: { kitchen: false, living: false },
  panelOpen: false,
});

/** The state once this puzzle is behind them, for starting at the breakers. */
export const solved = (): OpeningState => ({
  ...initial(),
  wheels: { kitchen: answer('kitchen'), living: answer('living') },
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
  const right = answer(role).every((n, i) => state.wheels[role][i] === n);
  return {
    ...state,
    tries: { ...state.tries, [role]: state.tries[role] + 1 },
    open: { ...state.open, [role]: right },
  };
}

/** The key is in the living room's tin. */
export const unlockPanel = (state: OpeningState): OpeningState =>
  state.open.living && !state.panelOpen ? { ...state, panelOpen: true } : state;
