import * as breakers from '../puzzles/breakers';
import type { GameState, Intent, Role } from './types';

export const initialState = (): GameState => ({ breakers: breakers.initial() });

/**
 * The only place the game changes. Pure: same input, same output, no clock and
 * no randomness. Returns the same object when the intent has no effect.
 */
export function reduce(state: GameState, role: Role, intent: Intent): GameState {
  switch (intent.type) {
    case 'breaker/toggle': {
      if (role !== 'living') return state; // the panel is in the living room
      const next = breakers.toggle(state.breakers, intent.index);
      return next === state.breakers ? state : { ...state, breakers: next };
    }
    default:
      return state; // unknown intent from a newer or older client
  }
}
