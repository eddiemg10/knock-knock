import { seeded, shuffled, type Random } from '../core/random';
import type { MixingPuzzle, MixingState, Stain } from '../core/types';

/**
 * Puzzle 5, the mixing order. Implements design/level-1/level-1.md, section 5.
 * The photos split the seven steps into three groups: what was already on the
 * apron by then. The pages' stains give the order inside each group. Each side
 * leaves out exactly what the other has, so every real clue is needed.
 */
export const STAINS: readonly Stain[] = ['egg', 'cocoa', 'raspberry', 'pistachio', 'blueberry', 'cream', 'poppy'];
export const HINTS = [
  { afterMinutes: 6, text: 'Every spill has a before and an after.' },
  { afterMinutes: 10, text: 'An apron never forgets.' },
  { afterMinutes: 14, text: 'Granny baked more than one cake in her life.' },
] as const;

/** How many steps were done when each of the two real photos was taken. */
const CUTS = [[2, 4], [2, 5], [3, 5]] as const;

/** How many orders the pages allow on their own. */
function ordersLeft(under: MixingPuzzle['under']): number {
  const count = (hung: readonly Stain[]): number =>
    hung.length === STAINS.length
      ? 1
      : STAINS.filter((s) => !hung.includes(s) && under[s].every((below) => hung.includes(below))).reduce((sum, s) => sum + count([...hung, s]), 0);
  return count([]);
}
/** Fewer than this, and the kitchen could just try them all. */
const KITCHEN_ALONE = 30;

export function variantFor(seed: number): MixingPuzzle {
  const random = seeded(seed, 'mixing');
  for (;;) {
    const puzzle = attempt(random);
    if (ordersLeft(puzzle.under) >= KITCHEN_ALONE) return puzzle;
  }
}

function attempt(random: Random): MixingPuzzle {
  const order = shuffled(STAINS, random);
  const cuts = shuffled(CUTS, random)[0]!;
  const group = (i: number) => cuts.filter((cut) => i >= cut).length;
  const under = Object.fromEntries(STAINS.map((stain) => [stain, [] as Stain[]])) as Record<Stain, Stain[]>;
  order.forEach((stain, i) => {
    if (i && group(i) === group(i - 1)) under[stain].push(order[i - 1]!);
  });
  // Two more true stains from an earlier group. Never the step just before, which only a photo can settle.
  const extras = order.flatMap((stain, i) => order.slice(0, Math.max(0, i - 1)).filter((_, j) => group(j) < group(i)).map((before) => ({ stain, before })));
  for (const { stain, before } of shuffled(extras, random).slice(0, 2)) under[stain].push(before);
  for (const stain of STAINS) under[stain] = shuffled(under[stain], random);

  // The carrot cake doesn't fit between the real photos, even for someone who overlooks the orange.
  const real = cuts.map((cut) => order.slice(0, cut));
  const nested = (a: readonly Stain[], b: readonly Stain[]) => a.every((s) => b.includes(s)) || b.every((s) => a.includes(s));
  let carrot: Stain[];
  do carrot = shuffled(STAINS, random).slice(0, 3);
  while (real.some((photo) => nested(photo, carrot)));
  return {
    order,
    under,
    photos: shuffled([...real.map((stains) => ({ stains: shuffled(stains, random), carrot: false })), { stains: carrot, carrot: true }], random),
  };
}

export function initial(puzzle: MixingPuzzle, seed: number): MixingState {
  const random = seeded(seed, 'string');
  let string: Stain[];
  do string = shuffled(STAINS, random);
  while (string.every((stain, i) => stain === puzzle.order[i]));
  return { puzzle, string, tries: 0, solved: false };
}

export function move(state: MixingState, page: Stain, to: number): MixingState {
  if (state.solved || !STAINS.includes(page) || !Number.isInteger(to) || to < 0 || to >= STAINS.length || state.string[to] === page) return state;
  const string = state.string.filter((stain) => stain !== page);
  string.splice(to, 0, page);
  return { ...state, string };
}
export const tryOrder = (state: MixingState): MixingState =>
  state.solved ? state : { ...state, tries: state.tries + 1, solved: state.string.every((stain, i) => stain === state.puzzle.order[i]) };
