import * as breakers from '../puzzles/breakers';
import type { BreakersState, GameState, Intent, Role } from './types';

export const initialState = (): GameState => ({ breakers: breakers.initial() });

/** When the game next changes by itself, or null. The host sets a timer for it and calls `tick`. */
export const nextTick = (state: GameState): number | null => state.breakers.surgeUntil;

export function tick(state: GameState, now: number): GameState {
  const next = breakers.tick(state.breakers, now);
  return next === state.breakers ? state : { ...state, breakers: next };
}

/** Which room each action can be done from. */
const ROOM: Record<Intent['type'], Role> = {
  'breaker/toggle': 'living',
  'breaker/lift-main': 'living',
  'breaker/label': 'living',
  'stove/turn-knob': 'kitchen',
};

function step(state: BreakersState, intent: Intent, now: number): BreakersState {
  switch (intent.type) {
    case 'breaker/toggle':
      return breakers.toggle(state, intent.index);
    case 'breaker/lift-main':
      return breakers.liftMain(state, now);
    case 'breaker/label':
      return breakers.label(state, intent.index, intent.text);
    case 'stove/turn-knob':
      return breakers.turnKnob(state, now);
  }
}

/**
 * The only place the game changes. Pure: the caller passes the time in.
 * Returns the same object when the intent has no effect. Intents can come from
 * the other browser, so anything unknown or from the wrong room is ignored.
 */
export function reduce(state: GameState, role: Role, intent: Intent, now: number): GameState {
  if (ROOM[intent?.type] !== role) return state;
  const next = step(state.breakers, intent, now);
  return next === state.breakers ? state : { ...state, breakers: next };
}
