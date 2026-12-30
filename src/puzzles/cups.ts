import { seeded, shuffled, type Random } from '../core/random';
import type { Cup, CupsPuzzle, CupsState, Dry } from '../core/types';

/**
 * Puzzle 4, granny's cups. Implements design/level-1/level-1.md, section 4.
 * The living room's scales say how the cups compare. The card gives amounts in
 * rose cups, and the rose cup is broken: any scoops of the others that add up will do.
 */
export const CUPS: readonly Cup[] = ['blue', 'striped', 'gold', 'dotted'];
export const DRY: readonly Dry[] = ['flour', 'sugar', 'milk'];
export const HINTS = [
  { afterMinutes: 4, text: 'A broken cup can still be a measure.' },
  { afterMinutes: 8, text: 'Begin with the cup that needs no introduction.' },
] as const;

/** Room for the largest amount in the smallest cup. */
export const MAX_SCOOPS = 7;
export type Scoops = readonly Cup[];

type Piece = Cup | 'rose';

/** Every pair of scoops, the same cup twice included. */
export const PAIRS: readonly (readonly [Cup, Cup])[] = CUPS.flatMap((a, i) => CUPS.slice(i).map((b) => [a, b] as const));

/** Every heap of up to `max` pieces, with at most two roses. */
function heaps(from: readonly Piece[], max: number): Piece[][] {
  const grow = (start: number, heap: Piece[]): Piece[][] => [
    heap,
    ...(heap.length < max ? from.slice(start).flatMap((piece, i) => grow(start + i, [...heap, piece])) : []),
  ];
  return grow(0, []).filter((heap) => heap.filter((piece) => piece === 'rose').length <= 2);
}

function attempt(random: Random): CupsPuzzle | null {
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const values = shuffled([2, 3, 4, 5, 6, 7], random).slice(0, 4);
  const holds = Object.fromEntries(CUPS.map((cup, i) => [cup, values[i]!])) as Record<Cup, number>;
  const worth = (heap: readonly Piece[]) => heap.reduce((sum, piece) => sum + (piece === 'rose' ? 1 : holds[piece]), 0);

  // One cup is told in roses alone. Each of the others is told through the one before it.
  const chain = shuffled(CUPS, random);
  const first = chain[0]!;
  if (holds[first] > 4) return null;
  const scales: { left: Piece[]; right: Piece[] }[] = [{ left: [first], right: Array<Piece>(holds[first]).fill('rose') }];
  for (let i = 1; i < chain.length; i++) {
    const cup = chain[i]!;
    const known: Piece[] = ['rose', ...chain.slice(0, i)];
    const before = chain[i - 1]!;
    const options = [[cup], [cup, cup], ...known.map((extra) => [cup, extra])].flatMap((left) =>
      heaps(known, 4)
        .filter((right) => right.length > 1 && worth(right) === worth(left) && !right.some((piece) => left.includes(piece)))
        .filter((right) => right.includes(before) || left.includes(before))
        .map((right) => ({ left, right })),
    );
    if (!options.length) return null;
    scales.push(pick(options));
  }

  // Amounts that some pair makes exactly, so two scoops are always enough.
  const sums = PAIRS.map((pair) => worth(pair));
  const only = PAIRS.filter((_, i) => sums.filter((sum) => sum === sums[i]).length === 1);
  const chosen = shuffled(only, random).slice(0, 3);
  if (chosen.length < 3 || new Set(chosen.flat()).size < 4) return null;
  const amounts = Object.fromEntries(DRY.map((dry, i) => [dry, worth(chosen[i]!)])) as Record<Dry, number>;
  return { holds, scales: shuffled(scales, random), amounts };
}

export function variantFor(seed: number): CupsPuzzle {
  const random = seeded(seed, 'cups');
  for (;;) {
    const puzzle = attempt(random);
    if (puzzle) return puzzle;
  }
}

const empty = (): CupsState['bowls'] => ({ flour: [], sugar: [], milk: [] });
export const initial = (puzzle: CupsPuzzle): CupsState => ({ puzzle, bowls: empty(), tries: 0, solved: false });

export function scoop(state: CupsState, into: Dry, cup: Cup): CupsState {
  if (state.solved || !DRY.includes(into) || !CUPS.includes(cup) || state.bowls[into].length >= MAX_SCOOPS) return state;
  return { ...state, bowls: { ...state.bowls, [into]: [...state.bowls[into], cup] } };
}
/** Takes the last scoop out of one bowl again. */
export const takeBack = (state: CupsState, from: Dry): CupsState =>
  state.solved || !DRY.includes(from) || !state.bowls[from].length ? state : { ...state, bowls: { ...state.bowls, [from]: state.bowls[from].slice(0, -1) } };

/** Nothing happens until every bowl has something in it. A wrong try leaves the bowls as they are, to be put right. */
export function tryAmounts(state: CupsState): CupsState {
  const { bowls, puzzle } = state;
  if (state.solved || DRY.some((dry) => !bowls[dry].length)) return state;
  const right = DRY.every((dry) => bowls[dry].reduce((sum, cup) => sum + puzzle.holds[cup], 0) === puzzle.amounts[dry]);
  return { ...state, tries: state.tries + 1, solved: right };
}
