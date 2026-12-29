import type { BreakersState } from '../core/types';

/**
 * PLACEHOLDER RULES. The real ones come from the puzzle team's breakers.md.
 * Everything specific to the puzzle lives in this file, so swapping the rules
 * means editing only this file and its test.
 */
export const CIRCUITS = ['radio', 'lights', 'fridge', 'stove', 'kettle', 'fan', 'clock', 'toaster'] as const;
const CLASHES: readonly (readonly [string, string])[] = [
  ['kettle', 'lights'],
  ['stove', 'radio'],
];

function power(switches: boolean[]): Record<string, boolean> {
  return Object.fromEntries(CIRCUITS.map((id, i) => [id, switches[i] === true]));
}

export function initial(): BreakersState {
  const switches = CIRCUITS.map(() => false);
  return { switches, powered: power(switches), fuseOut: false, trips: 0, solved: false };
}

export function toggle(state: BreakersState, index: number): BreakersState {
  if (state.solved || !Number.isInteger(index) || index < 0 || index >= state.switches.length) return state;
  const switches = state.switches.map((on, i) => (i === index ? !on : on));
  const powered = power(switches);
  if (CLASHES.some(([a, b]) => powered[a] && powered[b])) {
    const off = switches.map(() => false);
    return { switches: off, powered: power(off), fuseOut: true, trips: state.trips + 1, solved: false };
  }
  return { switches, powered, fuseOut: false, trips: state.trips, solved: powered['stove'] === true };
}
