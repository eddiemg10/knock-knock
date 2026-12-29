import { seeded, shuffled, type Random } from '../core/random';
import type { Fellow, FellowsPuzzle, FellowsState } from '../core/types';

/**
 * Puzzle 6, the secret ingredient. Implements design/level-1/level-1.md, section 6.
 * Granny drew little fellows on her spice jars. One player describes, the other
 * finds the match. No words anywhere, and no trait may depend on colour.
 */
export const TRAITS = {
  body: ['potato', 'pear', 'long sausage'],
  hat: ['one curl', 'two antennae', 'mushroom cap', 'teapot lid', 'tiny top hat'],
  eyes: ['one big eye', 'two eyes', 'three eyes', 'closed eyes'],
  holds: ['spoon', 'umbrella', 'sock', 'balloon', 'nothing, arms in the air'],
} as const;
const KEYS = ['body', 'hat', 'eyes', 'holds'] as const;

export const HINTS = [
  { afterMinutes: 4, text: 'Say what you see, not what you think it is.' },
  { afterMinutes: 8, text: 'If you both laughed, it was a good description.' },
] as const;

/** In how many ways two fellows differ. */
export const apart = (a: Fellow, b: Fellow): number => KEYS.filter((key) => a[key] !== b[key]).length;

const make = (random: Random): Fellow =>
  Object.fromEntries(KEYS.map((key) => [key, Math.floor(random() * TRAITS[key].length)])) as unknown as Fellow;

/** `n` fellows, each at least `gap` traits from the others. */
function crowd(random: Random, n: number, gap: number): Fellow[] {
  const all: Fellow[] = [];
  while (all.length < n) {
    const next = make(random);
    if (all.every((fellow) => apart(fellow, next) >= gap)) all.push(next);
  }
  return all;
}

/** Two lookalikes, each different in one trait, and not the same trait. */
function lookalikes(fellow: Fellow, random: Random): Fellow[] {
  return shuffled(KEYS, random).slice(0, 2).map((key) => {
    const n = TRAITS[key].length;
    return { ...fellow, [key]: (fellow[key] + 1 + Math.floor(random() * (n - 1))) % n };
  });
}

export function variantFor(seed: number): FellowsPuzzle {
  const random = seeded(seed, 'fellows');
  const easy = crowd(random, 9, 2);
  // Three apart, so that no lookalike of one can also be another, or a lookalike of it.
  const family = (n: number) => {
    const heads = crowd(random, n, 3);
    return { heads, all: shuffled(heads.flatMap((head) => [head, ...lookalikes(head, random)]), random) };
  };
  const hard = family(4);
  const last = family(2).all;
  return {
    rounds: [
      { jars: easy.slice(0, 3), tiles: shuffled(easy, random) },
      { jars: hard.heads, tiles: hard.all },
    ],
    last: { jars: last, targets: shuffled(last.map((_, i) => i), random) },
  };
}

const trayFor = (puzzle: FellowsPuzzle, round: number): null[] => (puzzle.rounds[round]?.jars ?? []).map(() => null);
export const initial = (puzzle: FellowsPuzzle): FellowsState => ({ puzzle, round: 0, tray: trayFor(puzzle, 0), tries: 0, sneezes: 0, solved: false });

/** Which jar the living room's drawing shows in the last round. */
export const target = ({ puzzle: { last }, sneezes }: FellowsState): number => last.targets[sneezes % last.targets.length]!;

export function lay(state: FellowsState, slot: number, tile: number | null): FellowsState {
  const round = state.puzzle.rounds[state.round];
  if (!round || !Number.isInteger(slot) || state.tray[slot] === undefined || state.tray[slot] === tile) return state;
  if (tile !== null && (!Number.isInteger(tile) || !round.tiles[tile])) return state;
  return { ...state, tray: state.tray.map((old, i) => (i === slot ? tile : old === tile ? null : old)) };
}

export function tryTray(state: FellowsState): FellowsState {
  const round = state.puzzle.rounds[state.round];
  if (!round || state.tray.includes(null)) return state;
  const right = state.tray.every((tile, i) => apart(round.tiles[tile!]!, round.jars[i]!) === 0);
  const tries = state.tries + 1;
  return right ? { ...state, tries, round: state.round + 1, tray: trayFor(state.puzzle, state.round + 1) } : { ...state, tries };
}

export function pick(state: FellowsState, index: number): FellowsState {
  if (state.solved || state.puzzle.rounds[state.round] || !Number.isInteger(index) || !state.puzzle.last.jars[index]) return state;
  return index === target(state) ? { ...state, solved: true } : { ...state, sneezes: state.sneezes + 1 };
}
