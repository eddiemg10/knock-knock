import { seeded, shuffled } from '../core/random';
import type { Fellow, FellowsPuzzle, FellowsState } from '../core/types';

/**
 * Puzzle 6, the secret ingredient: who is missing from the table?
 * Granny drew little fellows on her twelve spice jars. The living room has a
 * picture of their party: ten guests and two empty chairs. The two who stayed
 * away go in the cake. Both are in the rooms from the first minute.
 * No words anywhere, and no trait may depend on colour.
 */
export const TRAITS = {
  body: ['potato', 'pear', 'long sausage'],
  hat: ['one curl', 'two antennae', 'mushroom cap', 'teapot lid', 'tiny top hat'],
  eyes: ['one big eye', 'two eyes', 'three eyes', 'closed eyes'],
  holds: ['spoon', 'umbrella', 'sock', 'balloon', 'nothing, arms in the air'],
} as const;
const KEYS = ['body', 'hat', 'eyes', 'holds'] as const;
export const JARS = 12;
export const MISSING = 2;

export const HINTS = [
  { afterMinutes: 4, text: 'Somebody never turned up to my party.' },
  { afterMinutes: 8, text: 'Everyone on the spice rack was invited. Count the empty chairs.' },
] as const;

/** In how many ways two fellows differ. */
export const apart = (a: Fellow, b: Fellow): number => KEYS.filter((key) => a[key] !== b[key]).length;

export function variantFor(seed: number): FellowsPuzzle {
  const random = seeded(seed, 'fellows');
  const roll = (n: number) => Math.floor(random() * n);
  // Six pairs of near twins: every jar has another that differs in one thing only.
  const all: Fellow[] = [];
  while (all.length < JARS) {
    const one: Fellow = { body: roll(TRAITS.body.length), hat: roll(TRAITS.hat.length), eyes: roll(TRAITS.eyes.length), holds: roll(TRAITS.holds.length) };
    const key = KEYS[roll(KEYS.length)]!;
    const n = TRAITS[key].length;
    const twin = { ...one, [key]: (one[key] + 1 + roll(n - 1)) % n };
    if (all.every((fellow) => apart(fellow, one) && apart(fellow, twin))) all.push(one, twin);
  }
  // One from each of two pairs stays away, so both their twins are at the table.
  const away = shuffled([0, 1, 2, 3, 4, 5], random).slice(0, MISSING).map((pair) => all[pair * 2 + roll(2)]!);
  const jars = shuffled(all, random);
  const missing = away.map((fellow) => jars.indexOf(fellow)).sort((a, b) => a - b);
  return { jars, missing, seats: shuffled(jars.map((_, i) => (missing.includes(i) ? null : i)), random) };
}

export const initial = (puzzle: FellowsPuzzle): FellowsState => ({ puzzle, picked: [], tries: 0, solved: false });

/** Takes a jar down, or puts it back. With two down already, the one taken first goes back. */
export function pick(state: FellowsState, index: number): FellowsState {
  if (state.solved || !Number.isInteger(index) || !state.puzzle.jars[index]) return state;
  const picked = state.picked.includes(index) ? state.picked.filter((i) => i !== index) : [...state.picked, index].slice(-MISSING);
  return { ...state, picked };
}

/** A pinch of both into the bowl. If one of them was at the party, both go back on the rack. */
export function pinch(state: FellowsState): FellowsState {
  if (state.solved || state.picked.length < MISSING) return state;
  const solved = state.puzzle.missing.every((i) => state.picked.includes(i));
  return { ...state, tries: state.tries + 1, solved, picked: solved ? state.picked : [] };
}
