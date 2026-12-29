import { variantFor as breakersFor } from '../puzzles/breaker-variants';
import * as breakers from '../puzzles/breakers';
import * as opening from '../puzzles/opening';
import * as hints from './hints';
import type { GameState, Intent, Role } from './types';

/** The answers are worked out once, here, and travel inside the state, so two browsers can never disagree on them. */
export const initialState = (seed: number): GameState => ({
  seed,
  hints: hints.initial(),
  opening: opening.initial(opening.variantFor(seed)),
  breakers: breakers.initial(breakersFor(seed)),
});
/** Starts at the breakers, with the opening already solved. */
export const skippedState = (seed: number): GameState => ({ ...initialState(seed), opening: opening.solved(opening.variantFor(seed)) });

/** When the game next changes by itself, or null. The host sets a timer for it and calls `tick`. */
export function nextTick(state: GameState): number | null {
  const due = [state.breakers.surgeUntil, hints.nextDue(state)].filter((at) => at !== null);
  return due.length ? Math.min(...due) : null;
}

export function tick(state: GameState, now: number): GameState {
  const next = breakers.tick(state.breakers, now);
  return hints.tick(next === state.breakers ? state : { ...state, breakers: next }, now);
}

/** Which room each action can be done from. */
const ROOM: Record<Intent['type'], Role | 'either'> = {
  'door/knock': 'either',
  'hint/ask': 'either',
  'hint/decline': 'either',
  'tin/turn': 'either',
  'tin/try': 'either',
  'panel/unlock': 'living',
  'breaker/toggle': 'living',
  'breaker/lift-main': 'living',
  'breaker/label': 'living',
  'stove/turn-knob': 'kitchen',
};

function step(state: GameState, role: Role, intent: Intent, now: number): Partial<GameState> {
  switch (intent.type) {
    case 'hint/ask':
      return hints.ask(state, role);
    case 'hint/decline':
      return hints.decline(state, role);
    case 'door/knock':
      return { opening: opening.knock(state.opening, role, now) };
    case 'tin/turn':
      return { opening: opening.turnWheel(state.opening, role, intent.index) };
    case 'tin/try':
      return { opening: opening.tryTin(state.opening, role) };
    case 'panel/unlock':
      return { opening: opening.unlockPanel(state.opening) };
    case 'breaker/toggle':
      return { breakers: breakers.toggle(state.breakers, intent.index) };
    case 'breaker/lift-main':
      return { breakers: breakers.liftMain(state.breakers, now) };
    case 'breaker/label':
      return { breakers: breakers.label(state.breakers, intent.index, intent.text) };
    case 'stove/turn-knob':
      return { breakers: breakers.turnKnob(state.breakers, now) };
  }
}

/**
 * The only place the game changes. Pure: the caller passes the time in.
 * Returns the same object when the intent has no effect. Intents can come from
 * the other browser, so anything unknown or from the wrong room is ignored.
 */
export function reduce(state: GameState, role: Role, intent: Intent, now: number): GameState {
  const room = ROOM[intent?.type];
  if (!room || (room !== 'either' && room !== role)) return state;
  if (intent.type.startsWith('breaker/') && !state.opening.panelOpen) return state;
  const next = { ...state, ...step(state, role, intent, now) };
  const same = next.opening === state.opening && next.breakers === state.breakers && next.hints === state.hints;
  return same ? state : hints.follow(next, now);
}
