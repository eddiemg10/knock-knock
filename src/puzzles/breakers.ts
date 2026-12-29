import type { BreakersState, DeviceId, KnobResult } from '../core/types';

/**
 * Puzzle 1, the breakers. Implements design/breakers.md v0.1.
 * CIRCUITS and the numbers under it are the likeliest things to change after
 * playtesting; tests/breakers.test.ts proves there is still exactly one answer.
 */
export const CIRCUITS: readonly { feeds: DeviceId | 'stove'; draw: number; burnt?: true }[] = [
  { feeds: 'radio', draw: 1 },
  { feeds: 'stove', draw: 0 },
  { feeds: 'kettle', draw: 6 },
  { feeds: 'pendant', draw: 5, burnt: true },
  { feeds: 'fridge', draw: 4 },
  { feeds: 'stove', draw: 0 },
  { feeds: 'fan', draw: 2 },
  { feeds: 'toaster', draw: 3 },
];
export const STOVE_DRAW = 9;
/** The needle must sit exactly here to light the stove. One more trips the main. */
export const GREEN = 16;
export const DIAL_MAX = 20;
export const KNOB_COOLDOWN_MS = 3000;
export const LABEL_MAX = 10;

export const NOTE = [
  'Before you light the stove:',
  "1. She's greedy. She takes two switches, and does nothing with one.",
  "2. She won't light without the fan running.",
  '3. When you turn her knob, she pulls as much as the kettle and the toaster put together.',
  '4. One switch has a burn mark. Have it OFF when you light her. I learned that the hard way.',
] as const;
export const PLATE = [
  'WATER TURBINE',
  'Stove lights only with the needle in the green.',
  "Too little, she won't catch. Too much, the main drops.",
] as const;

/** Everything visible that follows from the handle, the switches and the stove. */
function settle(state: BreakersState): BreakersState {
  const powered = {} as Record<DeviceId, boolean>;
  let load = 0;
  CIRCUITS.forEach(({ feeds, draw }, i) => {
    const live = state.main && state.switches[i] === true;
    if (feeds !== 'stove') powered[feeds] = live;
    if (live) load += draw;
  });
  if (load > GREEN && !state.solved) return trip(state);
  // After the win the needle stays in the green, whatever the living room gives back.
  return { ...state, powered, load: state.solved ? GREEN : load };
}

/** The main drops. Switches stay where they are, so nothing learned is lost. */
const trip = (state: BreakersState): BreakersState => settle({ ...state, main: false, trips: state.trips + 1 });

export const initial = (): BreakersState =>
  settle({
    main: false,
    switches: CIRCUITS.map(() => false),
    labels: CIRCUITS.map(() => ''),
    powered: {} as Record<DeviceId, boolean>,
    load: 0,
    trips: 0,
    knob: { turns: 0, result: null, at: 0 },
    solved: false,
  });

const valid = (index: unknown): index is number => Number.isInteger(index) && CIRCUITS[index as number] !== undefined;

/** After the win, the stove's two switches and the fan lock on. */
export const isLocked = (state: BreakersState, index: number): boolean =>
  state.solved && (CIRCUITS[index]?.feeds === 'stove' || CIRCUITS[index]?.feeds === 'fan');

export function toggle(state: BreakersState, index: number): BreakersState {
  if (!valid(index) || isLocked(state, index)) return state;
  return settle({ ...state, switches: state.switches.map((on, i) => (i === index ? !on : on)) });
}

export const liftMain = (state: BreakersState): BreakersState => (state.main ? state : settle({ ...state, main: true }));

export function label(state: BreakersState, index: number, text: string): BreakersState {
  if (!valid(index) || typeof text !== 'string') return state;
  const clean = [...text.trim()].slice(0, LABEL_MAX).join('');
  if (clean === state.labels[index]) return state;
  return { ...state, labels: state.labels.map((old, i) => (i === index ? clean : old)) };
}

/** What turning the knob does right now. The order of the checks is part of the design. */
export function knobResult({ main, switches, powered, load }: BreakersState): KnobResult {
  const on = (test: (circuit: (typeof CIRCUITS)[number]) => boolean) => CIRCUITS.map((c, i) => (test(c) ? switches[i] : null)).filter((x) => x !== null);
  if (!main) return 'DEAD';
  if (!on((c) => c.feeds === 'stove').every(Boolean)) return 'NO_POWER';
  if (!powered.fan) return 'NO_FAN';
  if (on((c) => c.burnt === true).some(Boolean)) return 'BURNT';
  if (load + STOVE_DRAW < GREEN) return 'TOO_LITTLE';
  if (load + STOVE_DRAW > GREEN) return 'TOO_MUCH';
  return 'LIT';
}

export function turnKnob(state: BreakersState, now: number): BreakersState {
  const since = now - state.knob.at;
  const cooling = state.knob.turns > 0 && since >= 0 && since < KNOB_COOLDOWN_MS;
  if (state.solved || cooling) return state;
  const result = knobResult(state);
  const next = { ...state, knob: { turns: state.knob.turns + 1, result, at: now } };
  if (result === 'LIT') return settle({ ...next, solved: true });
  return result === 'BURNT' || result === 'TOO_MUCH' ? trip(next) : next;
}
