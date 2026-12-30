import { seeded, shuffled } from '../core/random';
import type { Ingredient, MixingPuzzle, MixingState } from '../core/types';

/**
 * Puzzle 5, the mixing order: make the bowl look like the pictures.
 * The kitchen puts seven ingredients in, one by one. The living room has three
 * snapshots of Grandma at the bowl, not in order. Each shows only the last three
 * things that went in, so the bottom of one is the top of another.
 */
export const INGREDIENTS: readonly Ingredient[] = ['flour', 'sugar', 'milk', 'eggs', 'cocoa', 'butter', 'raspberries'];
export const HINTS = [
  { afterMinutes: 5, text: 'He took a picture whenever I forgot he was there.' },
  { afterMinutes: 9, text: 'Two snapshots share an ingredient. One was taken just after the other.' },
] as const;
const WHITE: readonly Ingredient[] = ['flour', 'sugar', 'milk'];
/** How many of the last things show on top. */
export const VISIBLE = 3;
/** How much was in when each snapshot was taken. */
const TAKEN = [3, 5, 7] as const;

/** What anyone looking into the bowl sees, bottom to top. */
export const onTop = (bowl: readonly Ingredient[]): Ingredient[] => bowl.slice(-VISIBLE);

export function variantFor(seed: number): MixingPuzzle {
  const random = seeded(seed, 'bowl');
  for (;;) {
    const order = shuffled(INGREDIENTS, random);
    const snapshots = shuffled(TAKEN, random).map((n) => order.slice(0, n));
    // Never three white things in one snapshot: that is a squint, not a puzzle.
    if (!snapshots.some((bowl) => onTop(bowl).every((what) => WHITE.includes(what)))) return { order, snapshots };
  }
}
export const initial = (puzzle: MixingPuzzle): MixingState => ({ puzzle, bowl: [], tries: 0, solved: false });

/** Puts an ingredient in. One that is in already comes out again, with everything on top of it. */
export function put(state: MixingState, what: Ingredient): MixingState {
  if (state.solved || !INGREDIENTS.includes(what)) return state;
  const at = state.bowl.indexOf(what);
  return { ...state, bowl: at < 0 ? [...state.bowl, what] : state.bowl.slice(0, at) };
}
/** Nothing happens until everything is in. A wrong mix stays in the bowl: nothing is lost without asking. */
export const mix = (state: MixingState): MixingState =>
  state.solved || state.bowl.length < INGREDIENTS.length
    ? state
    : { ...state, tries: state.tries + 1, solved: state.bowl.every((what, i) => what === state.puzzle.order[i]) };
