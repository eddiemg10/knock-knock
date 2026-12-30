import { seeded, shuffled } from '../core/random';

/**
 * The mixing order, second version: make the bowl look like the pictures.
 * The kitchen puts seven ingredients in, one by one. The living room has three
 * snapshots of the bowl from above, not in order. Each shows only the last three
 * things that went in, so the bottom of one is the top of another.
 * Not used by the game yet: it replaces mixing.ts once its props are drawn.
 */
export const INGREDIENTS = ['flour', 'sugar', 'milk', 'egg', 'cocoa', 'butter', 'raspberry'] as const;
export type Ingredient = (typeof INGREDIENTS)[number];
/** How many of the last things show on top. */
export const VISIBLE = 3;
/** How much was in when each snapshot was taken. */
const TAKEN = [3, 5, 7] as const;

export interface BowlPuzzle { order: Ingredient[]; snapshots: Ingredient[][] }
export interface BowlState { puzzle: BowlPuzzle; bowl: Ingredient[]; tries: number; solved: boolean }

/** What anyone looking into the bowl sees, bottom to top. */
export const onTop = (bowl: readonly Ingredient[]): Ingredient[] => bowl.slice(-VISIBLE);

export function variantFor(seed: number): BowlPuzzle {
  const random = seeded(seed, 'bowl');
  const order = shuffled(INGREDIENTS, random);
  return { order, snapshots: shuffled(TAKEN.map((n) => onTop(order.slice(0, n))), random) };
}
export const initial = (puzzle: BowlPuzzle): BowlState => ({ puzzle, bowl: [], tries: 0, solved: false });

export const add = (state: BowlState, what: Ingredient): BowlState =>
  state.solved || !INGREDIENTS.includes(what) || state.bowl.includes(what) ? state : { ...state, bowl: [...state.bowl, what] };
export const tipOut = (state: BowlState): BowlState => (state.solved || !state.bowl.length ? state : { ...state, bowl: [] });
/** Nothing happens until everything is in. A wrong mix stays in the bowl, so nothing is lost without asking. */
export const mix = (state: BowlState): BowlState =>
  state.solved || state.bowl.length < INGREDIENTS.length
    ? state
    : { ...state, tries: state.tries + 1, solved: state.bowl.every((what, i) => what === state.puzzle.order[i]) };
