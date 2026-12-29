import { seeded, shuffled } from '../core/random';
import type { Dish, EndingState, OvenPuzzle, OvenState, Programme, Role } from '../core/types';

/**
 * Puzzle 7, the oven, and the ending. Implements design/level-1/level-1.md, sections 7 and 8.
 * "In after the news, out before the play." The living room works out the minutes
 * and sets the timer; the kitchen works out the dial. They start it together.
 */
export const HINTS = [
  { afterMinutes: 3, text: 'Nobody announces the end of a programme.' },
  { afterMinutes: 6, text: 'Not everything starts from nothing.' },
  { afterMinutes: 9, text: 'This oven likes company.' },
] as const;
export const MARKS = 12;
export const TIMER_MAX = 120;
const OTHERS: readonly Programme[] = ['music', 'football', 'garden', 'story', 'dance'];
const DISHES: readonly Dish[] = ['biscuits', 'pie', 'roast'];

export function variantFor(seed: number): OvenPuzzle {
  const random = seeded(seed, 'oven');
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const step = pick([5, 10]);
  // The first mark is never one step's worth, or counting marks from nothing would work.
  const first = pick([10, 15, 20, 25].filter((minutes) => minutes !== step));
  const at = (mark: number) => first + (mark - 1) * step;
  const marks = Array.from({ length: MARKS }, (_, i) => i + 1);
  const mark = pick(marks.filter((m) => at(m) >= 35 && at(m) <= 70));
  const dishes = shuffled(marks.filter((m) => m !== mark && m > 1), random)
    .slice(0, 3)
    .sort((a, b) => a - b)
    .map((m, i) => ({ dish: DISHES[i]!, mark: m, minutes: at(m) }));

  // Six programmes: the news, then one or two others, then the play.
  const between = pick([1, 2]);
  const before = pick([1, 2]);
  const others = shuffled(OTHERS, random).slice(0, 4);
  const names: Programme[] = [...others.slice(0, before), 'news', ...others.slice(before, before + between), 'play', ...others.slice(before + between)];
  const minutes = at(mark);
  const split = between === 2 ? pick([10, 15, 20]) : 0;
  let clock = 14 * 60 + pick([0, 15, 30]);
  const guide = names.map((programme, i) => {
    const entry = { programme, at: clock };
    const inside = i - before; // 0 is the news
    if (inside === 0) clock += pick([10, 15, 20]);
    else if (inside > 0 && inside <= between) clock += between === 1 ? minutes : inside === 1 ? split : minutes - split;
    else clock += pick([20, 25, 30, 40]);
    return entry;
  });
  return { guide, dishes: shuffled(dishes, random), minutes, mark };
}

const nobody = (): Record<Role, boolean> => ({ kitchen: false, living: false });
export const initial = (puzzle: OvenPuzzle): OvenState => ({ puzzle, timer: 0, mark: 0, holding: nobody(), tries: 0, baking: false });

export function setTimer(state: OvenState, minutes: number): OvenState {
  if (state.baking || minutes === state.timer || !Number.isInteger(minutes / 5) || minutes < 0 || minutes > TIMER_MAX) return state;
  return { ...state, timer: minutes };
}
export function turnDial(state: OvenState, mark: number): OvenState {
  if (state.baking || mark === state.mark || !Number.isInteger(mark) || mark < 0 || mark > MARKS) return state;
  return { ...state, mark };
}
/** Tried the moment both are holding. After a wrong try both have to let go and hold again. */
export function hold(state: OvenState, role: Role, on: boolean): OvenState {
  if (state.baking || typeof on !== 'boolean' || state.holding[role] === on) return state;
  const holding = { ...state.holding, [role]: on };
  if (!holding.kitchen || !holding.living) return { ...state, holding };
  const right = state.timer === state.puzzle.minutes && state.mark === state.puzzle.mark;
  return { ...state, holding: nobody(), tries: state.tries + 1, baking: right };
}

export const ending = (): EndingState => ({ lit: false, blowing: nobody(), won: false });
/** Only the living room has a fire. */
export const lightCandles = (state: EndingState, hasCandles: boolean): EndingState => (hasCandles && !state.lit ? { ...state, lit: true } : state);
/** The lit candles have to be back on the cake, in the kitchen. Letting go always counts. */
export function blow(state: EndingState, role: Role, on: boolean, onCake: boolean): EndingState {
  if (state.won || !state.lit || (on && !onCake) || typeof on !== 'boolean' || state.blowing[role] === on) return state;
  const blowing = { ...state.blowing, [role]: on };
  return { ...state, blowing, won: blowing.kitchen && blowing.living };
}
