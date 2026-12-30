import * as breakers from '../puzzles/breakers';
import * as cups from '../puzzles/cups';
import * as icing from '../puzzles/icing';
import * as opening from '../puzzles/opening';
import * as photos from '../puzzles/photos';
import { currentPuzzle } from './hints';
import { initialState } from './reduce';
import type { BreakersState, Dry, GameState, IcingState, PuzzleId } from './types';

/**
 * Starting a game at any step, for testing alone. Each step is left the way two players would
 * leave it, so whatever comes next finds every wheel, bowl and key where it expects them.
 */
export type Step = PuzzleId;

/** Leaves one puzzle solved, and nothing after it. A new puzzle needs a line here before the game builds. */
const FINISH: Record<Exclude<PuzzleId, 'candles'>, (state: GameState) => GameState> = {
  opening: (s) => ({ ...s, opening: { ...opening.solved(s.opening.puzzle), panelOpen: false } }),
  swap: (s) => ({ ...s, opening: { ...s.opening, panelOpen: true }, items: { ...s.items, card: 'kitchen', key: 'living' } }),
  breakers: (s) => ({ ...s, breakers: lit(s.breakers) }),
  heat: (s) => ({ ...s, card: { ...s.card, revealed: true } }),
  // The desk stays locked and its key in the cupboard: finding both is part of the cups.
  photos: (s) => ({ ...s, photos: { ...s.photos, wheels: photos.answer(s.photos.puzzle), open: true } }),
  cups: (s) => ({ ...s, photos: { ...s.photos, desk: true }, items: { ...s.items, deskKey: 'living' }, cups: { ...s.cups, bowls: measured(s), solved: true } }),
  mixing: (s) => ({ ...s, mixing: { ...s.mixing, bowl: [...s.mixing.puzzle.order], solved: true } }),
  fellows: (s) => ({ ...s, fellows: { ...s.fellows, picked: [...s.fellows.puzzle.missing], solved: true } }),
  oven: (s) => ({ ...s, oven: { ...s.oven, timer: s.oven.puzzle.minutes, mark: s.oven.puzzle.mark, baking: true } }),
  icing: (s) => ({ ...s, icing: iced(s.icing) }),
};

/** In the order they are played. */
export const STEPS: readonly { id: Step; name: string }[] = [
  { id: 'opening', name: 'Knocking' },
  { id: 'swap', name: 'Under the door' },
  { id: 'breakers', name: 'Breakers' },
  { id: 'heat', name: 'Heat the card' },
  { id: 'photos', name: 'Birthday photos' },
  { id: 'cups', name: 'Cups' },
  { id: 'mixing', name: 'Mixing order' },
  { id: 'fellows', name: 'Secret ingredient' },
  { id: 'oven', name: 'Oven' },
  { id: 'icing', name: 'Icing arm' },
  { id: 'candles', name: 'Candles' },
];

export const isStep = (id: unknown): id is Step => STEPS.some((step) => step.id === id);
export const stepOf = (state: GameState): Step => currentPuzzle(state) ?? 'candles';

/** A game with this seed's answers, at the start of `step`. */
export function stateAt(seed: number, step: Step): GameState {
  let state = initialState(seed);
  for (const { id } of STEPS) {
    if (id === step || id === 'candles') break;
    state = FINISH[id](state);
  }
  return state;
}

/** The only switches that light this game's stove. */
function lit(state: BreakersState): BreakersState {
  for (let bits = 0; bits < 2 ** state.switches.length; bits++) {
    const wanted = state.switches.map((_, i) => Boolean((bits >> i) & 1));
    const set = wanted.reduce((s, on, i) => (s.switches[i] === on ? s : breakers.toggle(s, i)), state);
    const next = breakers.turnKnob({ ...breakers.liftMain(set, 0), surgeUntil: null }, 0);
    if (next.solved) return next;
  }
  throw new Error('These breakers cannot light the stove');
}

function measured({ cups: { puzzle } }: GameState): Record<Dry, (typeof cups.CUPS)[number][]> {
  const pair = (dry: Dry) => cups.PAIRS.find(([a, b]) => puzzle.holds[a] + puzzle.holds[b] === puzzle.amounts[dry]) ?? [];
  return { flour: [...pair('flour')], sugar: [...pair('sugar')], milk: [...pair('milk')] };
}

/** Drawn by a very steady hand. */
function iced(state: IcingState): IcingState {
  let next = state;
  while (!next.solved) {
    const { points, flowers } = icing.linesOf(next.puzzle)[next.line]!;
    const trail = points.slice(0, flowers[next.flower + 1]! + 1).filter((_, i, all) => i % 3 === 0 || i === all.length - 1);
    next = icing.reach(next, next.line, next.flower + 1, icing.pack(trail));
  }
  return next;
}
