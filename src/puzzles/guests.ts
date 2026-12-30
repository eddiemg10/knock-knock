import { seeded, shuffled } from '../core/random';

/**
 * The secret ingredient, second version: who is missing from the table?
 * Twelve little fellows live on the kitchen's spice jars. The living room has a
 * picture of their party, with ten guests and two empty chairs. The two who are
 * missing go in the cake. Everything is in the rooms from the start.
 * Not used by the game yet: it replaces fellows.ts once its props are drawn.
 */
export const TRAITS = { body: 4, ears: 4, eyes: 3, mouth: 3 } as const;
const KEYS = ['body', 'ears', 'eyes', 'mouth'] as const;
export type Guest = Record<(typeof KEYS)[number], number>;

/** `seats` holds jar numbers, or null for an empty chair. `missing` is in jar order. */
export interface GuestsPuzzle { jars: Guest[]; seats: (number | null)[]; missing: number[] }
export interface GuestsState { puzzle: GuestsPuzzle; tries: number; solved: boolean }

export const apart = (a: Guest, b: Guest): number => KEYS.filter((key) => a[key] !== b[key]).length;

export function variantFor(seed: number): GuestsPuzzle {
  const random = seeded(seed, 'guests');
  const roll = (n: number) => Math.floor(random() * n);
  const all: Guest[] = [];
  // Six pairs of near twins: every jar has another that differs in one thing only.
  while (all.length < 12) {
    const one: Guest = { body: roll(TRAITS.body), ears: roll(TRAITS.ears), eyes: roll(TRAITS.eyes), mouth: roll(TRAITS.mouth) };
    const key = KEYS[roll(KEYS.length)]!;
    const twin = { ...one, [key]: (one[key] + 1 + roll(TRAITS[key] - 1)) % TRAITS[key] };
    if (all.every((guest) => apart(guest, one) && apart(guest, twin))) all.push(one, twin);
  }
  // One from each of two pairs stays away, so both of their twins are at the table.
  const away = shuffled([0, 1, 2, 3, 4, 5], random).slice(0, 2).map((pair) => all[pair * 2 + roll(2)]!);
  const jars = shuffled(all, random);
  const missing = away.map((guest) => jars.indexOf(guest)).sort((a, b) => a - b);
  return { jars, missing, seats: shuffled(jars.map((_, i) => (missing.includes(i) ? null : i)), random) };
}
export const initial = (puzzle: GuestsPuzzle): GuestsState => ({ puzzle, tries: 0, solved: false });

export function pinch(state: GuestsState, a: number, b: number): GuestsState {
  const { jars, missing } = state.puzzle;
  if (state.solved || a === b || ![a, b].every((n) => Number.isInteger(n) && jars[n])) return state;
  return { ...state, tries: state.tries + 1, solved: missing.includes(a) && missing.includes(b) };
}
