import type { BreakersPuzzle, BreakersState, DeviceId, KnobResult } from '../core/types';

/**
 * Puzzle 1, the breakers. Implements design/breakers.md v0.6.
 * CIRCUITS and the numbers under it are the likeliest things to change after
 * playtesting; tests/breakers.test.ts proves there is still exactly one answer.
 */
export const CIRCUITS: BreakersPuzzle['circuits'] = [
  { feeds: 'kettle', draw: 5 },
  { feeds: 'stove', draw: 0 },
  { feeds: 'fridge', draw: 3 },
  { feeds: 'pendant', draw: 6, burnt: true },
  { feeds: 'radio', draw: 2 },
  { feeds: 'stove', draw: 0 },
  { feeds: 'fan', draw: 1 },
  { feeds: 'toaster', draw: 4 },
];
export const STOVE_DRAW = 9;
/** The needle must sit exactly here to light the stove. One more trips the main. */
export const GREEN = 16;
export const DIAL_MAX = 20;
export const KNOB_COOLDOWN_MS = 3000;
/** How long an overloaded panel runs after the handle is lifted, before it trips. */
export const SURGE_MS = 1000;
export const LABEL_MAX = 10;

/** Every readable text in the game, by the thing it is written on. */
export const WRITING = {
  stove: [
    "She's greedy, this one. Two switches all to herself, and she does nothing with only one.",
    "And don't trust the switch with the burn mark. I learned that the hard way.",
  ],
  fridge: ['Toast AND tea at once is as much as the whole stove.', 'One at a time, please, or we sit in the dark again.'],
  hood: ['NO FAN, NO FLAME.'],
  plate: ['WATER TURBINE', 'When the stove is lit, the needle must land in the green.', 'Too little or too much, and the main drops.'],
} as const;

/** Placeholder until the breaker design's generator is merged: the same answers every game. */
export const variantFor = (_seed: number): BreakersPuzzle => ({ circuits: CIRCUITS, stoveDraw: STOVE_DRAW, green: GREEN, writing: WRITING });

/** What a stuck pair is told if they ask, once `fridgeHint` is set. */
export const FRIDGE_HINT = 'The stove draws power too. Grandma wrote down how much.';
/** After this many trips caused by the knob, point at the fridge note. */
const HINT_AFTER_KNOB_TRIPS = 2;

/**
 * Work out everything that follows from the handle, the switches and the stove.
 * An overload trips at once, unless the handle was only just lifted.
 */
function settle(state: BreakersState): BreakersState {
  const { circuits, green } = state.puzzle;
  const powered = {} as Record<DeviceId, boolean>;
  let load = 0;
  circuits.forEach(({ feeds, draw }, i) => {
    const live = state.main && state.switches[i] === true;
    if (feeds !== 'stove') powered[feeds] = live;
    if (live) load += draw;
  });
  // After the win the needle stays in the green, whatever the living room gives back.
  if (state.solved) return { ...state, powered, load: green, surgeUntil: null, warning: null };
  // A warning lamp stays on through a trip, until the main next holds.
  if (load <= green) return { ...state, powered, load, surgeUntil: null, warning: state.main ? null : state.warning };
  return state.surgeUntil === null ? trip(state, 'HIGH') : { ...state, powered, load, warning: 'HIGH' };
}

/** The main drops. Switches stay where they are, so nothing learned is lost. */
const trip = (state: BreakersState, warning: BreakersState['warning']): BreakersState =>
  settle({ ...state, main: false, trips: state.trips + 1, warning });

export const initial = (puzzle: BreakersPuzzle): BreakersState =>
  settle({
    puzzle,
    main: false,
    switches: puzzle.circuits.map(() => true),
    labels: puzzle.circuits.map(() => ''),
    powered: {} as Record<DeviceId, boolean>,
    load: 0,
    surgeUntil: null,
    warning: null,
    trips: 0,
    knobTrips: 0,
    fridgeHint: false,
    knob: { turns: 0, result: null, at: 0 },
    solved: false,
  });

const valid = (state: BreakersState, index: unknown): index is number => Number.isInteger(index) && state.switches[index as number] !== undefined;

/** After the win, the stove's two switches and the fan lock on. */
export const isLocked = (state: BreakersState, index: number): boolean =>
  state.solved && ['stove', 'fan'].includes(state.puzzle.circuits[index]?.feeds ?? '');

export function toggle(state: BreakersState, index: number): BreakersState {
  if (!valid(state, index) || isLocked(state, index)) return state;
  return settle({ ...state, switches: state.switches.map((on, i) => (i === index ? !on : on)) });
}

export const liftMain = (state: BreakersState, now: number): BreakersState =>
  state.main ? state : settle({ ...state, main: true, surgeUntil: now + SURGE_MS });

/** Ends a surge whose second is up. */
export const tick = (state: BreakersState, now: number): BreakersState =>
  state.surgeUntil !== null && now >= state.surgeUntil ? trip(state, 'HIGH') : state;

export function label(state: BreakersState, index: number, text: string): BreakersState {
  if (!valid(state, index) || typeof text !== 'string') return state;
  const clean = [...text.trim()].slice(0, LABEL_MAX).join('');
  if (clean === state.labels[index]) return state;
  return { ...state, labels: state.labels.map((old, i) => (i === index ? clean : old)) };
}

/** What turning the knob does right now. The order of the checks is part of the design. */
export function knobResult({ puzzle: { circuits, stoveDraw, green }, main, switches, powered, load }: BreakersState): KnobResult {
  if (!main) return 'DEAD';
  if (circuits.some((c, i) => c.feeds === 'stove' && !switches[i])) return 'NO_POWER';
  if (!powered.fan) return 'NO_FAN';
  if (circuits.some((c, i) => c.burnt && switches[i])) return 'BURNT';
  if (load + stoveDraw < green) return 'TOO_LITTLE';
  if (load + stoveDraw > green) return 'TOO_MUCH';
  return 'LIT';
}

export function turnKnob(state: BreakersState, now: number): BreakersState {
  const since = now - state.knob.at;
  const cooling = state.knob.turns > 0 && since >= 0 && since < KNOB_COOLDOWN_MS;
  if (state.solved || cooling) return state;
  const result = knobResult(state);
  const knobTrips = state.knobTrips + (result === 'BURNT' || result === 'TOO_LITTLE' || result === 'TOO_MUCH' ? 1 : 0);
  // Turning the knob with the needle already in the green means they missed that the stove draws power itself.
  const missedIt = state.load === state.puzzle.green || knobTrips >= HINT_AFTER_KNOB_TRIPS;
  const next = {
    ...state,
    knobTrips,
    fridgeHint: result !== 'LIT' && (state.fridgeHint || missedIt),
    knob: { turns: state.knob.turns + 1, result, at: now },
  };
  if (result === 'LIT') return settle({ ...next, solved: true });
  if (result === 'BURNT') return trip(next, null);
  if (result === 'TOO_LITTLE') return trip(next, 'LOW');
  if (result === 'TOO_MUCH') return trip(next, 'HIGH');
  return next;
}
