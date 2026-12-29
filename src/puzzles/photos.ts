import { seeded, shuffled } from '../core/random';
import type { Cake, Child, PhotosPuzzle, PhotosState } from '../core/types';
import { ANIMALS } from './card';

/**
 * Puzzle 3, the birthday photos. Implements design/level-1/level-1.md, section 3.
 * A photo says who, how tall and which cake. A mark on the kitchen's chart says
 * who, how tall and which year. The cupboard asks for the cakes of four years.
 */
export const CAKES: readonly Cake[] = ['train', 'crown', 'boat', 'house', 'castle', 'windmill'];
export const HINTS = [
  { afterMinutes: 4, text: "Children grow. Paintings don't." },
  { afterMinutes: 7, text: 'Two children can be the same height, just not on the same day.' },
  { afterMinutes: 10, text: 'Not every birthday is needed.' },
] as const;

export function variantFor(seed: number): PhotosPuzzle {
  const random = seeded(seed, 'photos');
  const some = <T>(from: readonly T[], n: number) => shuffled(from, random).slice(0, n);
  // One height that both children reach, in different years, and that the cupboard asks about.
  const heights = ANIMALS.map((_, i) => i);
  const shared = some(heights, 1)[0]!;
  const climb = () => [shared, ...some(heights.filter((h) => h !== shared), 2)].sort((a, b) => a - b);
  const tall = { girl: climb(), boy: climb() };
  const years = some(Array.from({ length: 14 }, (_, i) => 1958 + i), 6);
  const marks = (['girl', 'boy'] as Child[]).flatMap((child, c) => {
    const mine = years.slice(c * 3, c * 3 + 3).sort();
    return tall[child].map((height, i) => ({ child, reaches: ANIMALS[height]!, year: mine[i]! }));
  });
  const cakes = shuffled(CAKES, random);
  const twins = marks.filter((mark) => mark.reaches === ANIMALS[shared]);
  const rest = marks.filter((mark) => !twins.includes(mark));
  return {
    photos: shuffled(marks.map(({ child, reaches }, i) => ({ child, reaches, cake: cakes[i]! })), random),
    marks,
    wheels: shuffled([...some(twins, 1), ...some(rest, 3)], random).map((mark) => mark.year),
  };
}

export const answer = ({ photos, marks, wheels }: PhotosPuzzle): number[] =>
  wheels.map((year) => {
    const mark = marks.find((m) => m.year === year)!;
    return CAKES.indexOf(photos.find((p) => p.child === mark.child && p.reaches === mark.reaches)!.cake);
  });

export function initial(puzzle: PhotosPuzzle): PhotosState {
  return { puzzle, wheels: puzzle.wheels.map(() => 0), tries: 0, open: false, desk: false };
}
export function turn(state: PhotosState, index: number): PhotosState {
  if (state.open || !Number.isInteger(index) || state.wheels[index] === undefined) return state;
  return { ...state, wheels: state.wheels.map((n, i) => (i === index ? (n + 1) % CAKES.length : n)) };
}
export function tryOpen(state: PhotosState): PhotosState {
  if (state.open) return state;
  return { ...state, tries: state.tries + 1, open: answer(state.puzzle).every((n, i) => n === state.wheels[i]) };
}
export const unlockDesk = (state: PhotosState, hasKey: boolean): PhotosState =>
  hasKey && state.open && !state.desk ? { ...state, desk: true } : state;
