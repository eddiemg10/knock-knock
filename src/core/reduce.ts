import { variantFor as breakersFor } from '../puzzles/breaker-variants';
import * as breakers from '../puzzles/breakers';
import * as card from '../puzzles/card';
import * as cups from '../puzzles/cups';
import * as fellows from '../puzzles/fellows';
import * as mixing from '../puzzles/mixing';
import * as opening from '../puzzles/opening';
import * as oven from '../puzzles/oven';
import * as photos from '../puzzles/photos';
import * as sugar from '../puzzles/sugar';
import * as hints from './hints';
import type { GameState, Intent, Role } from './types';

/** The answers are worked out once, here, and travel inside the state, so two browsers can never disagree on them. */
export const initialState = (seed: number): GameState => ({
  seed,
  hints: hints.initial(),
  opening: opening.initial(opening.variantFor(seed)),
  breakers: breakers.initial(breakersFor(seed)),
  items: card.startingItems(),
  card: card.initial(card.variantFor(seed)),
  photos: photos.initial(photos.variantFor(seed)),
  cups: cups.initial(cups.variantFor(seed)),
  mixing: mixing.initial(mixing.variantFor(seed)),
  fellows: fellows.initial(fellows.variantFor(seed)),
  oven: oven.initial(oven.variantFor(seed)),
  sugar: sugar.initial(sugar.variantFor(seed)),
  ending: oven.ending(),
});
/** Starts at the breakers, with the opening solved and the card and key already swapped. */
export const skippedState = (seed: number): GameState => ({
  ...initialState(seed),
  opening: opening.solved(opening.variantFor(seed)),
  items: { ...card.startingItems(), card: 'kitchen', key: 'living' },
});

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
  'item/slide': 'either',
  'card/place': 'kitchen',
  'stove/flame': 'kitchen',
  'cupboard/turn': 'kitchen',
  'cupboard/try': 'kitchen',
  'desk/unlock': 'living',
  'cups/scoop': 'kitchen',
  'cups/back': 'kitchen',
  'cups/try': 'kitchen',
  'bowl/put': 'kitchen',
  'bowl/mix': 'kitchen',
  'jar/pick': 'kitchen',
  'jar/pinch': 'kitchen',
  'timer/set': 'living',
  'oven/turn': 'kitchen',
  'oven/hold': 'either',
  'sugar/turn': 'living',
  'sugar/lay': 'living',
  'sugar/lift': 'living',
  'sugar/send': 'living',
  'candles/light': 'living',
  'candles/blow': 'either',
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
      return { opening: opening.unlockPanel(state.opening, state.items.key === 'living') };
    case 'item/slide':
      return card.slide(state, role, intent.item);
    case 'card/place':
      return { card: card.place(state) };
    case 'stove/flame':
      return { card: card.heat(state, intent.flame) };
    case 'cupboard/turn':
      return { photos: photos.turn(state.photos, intent.index) };
    case 'cupboard/try':
      return { photos: photos.tryOpen(state.photos) };
    case 'desk/unlock':
      return { photos: photos.unlockDesk(state.photos, state.items.deskKey === 'living') };
    case 'cups/scoop':
      return { cups: cups.scoop(state.cups, intent.into, intent.cup) };
    case 'cups/back':
      return { cups: cups.takeBack(state.cups, intent.from) };
    case 'cups/try':
      return { cups: cups.tryAmounts(state.cups) };
    case 'bowl/put':
      return { mixing: mixing.put(state.mixing, intent.what) };
    case 'bowl/mix':
      return { mixing: mixing.mix(state.mixing) };
    case 'jar/pick':
      return { fellows: fellows.pick(state.fellows, intent.index) };
    case 'jar/pinch':
      return { fellows: fellows.pinch(state.fellows) };
    case 'timer/set':
      return { oven: oven.setTimer(state.oven, intent.minutes) };
    case 'oven/turn':
      return { oven: oven.turnDial(state.oven, intent.mark) };
    case 'oven/hold':
      return { oven: oven.hold(state.oven, role, intent.on) };
    case 'sugar/turn':
      return { sugar: sugar.turn(state.sugar, intent.sheet) };
    case 'sugar/lay':
      return { sugar: sugar.lay(state.sugar, intent.sheet) };
    case 'sugar/lift':
      return { sugar: sugar.lift(state.sugar) };
    case 'sugar/send':
      return { sugar: sugar.send(state.sugar) };
    case 'candles/light':
      return { ending: oven.lightCandles(state.ending, state.sugar.solved && state.items.candles === 'living') };
    case 'candles/blow':
      return { ending: oven.blow(state.ending, role, intent.on, state.items.candles === 'kitchen') };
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
 * What has to be done before an action does anything. Each step hands over the
 * things the next one needs, so the scene shows them closed or missing until then.
 */
const NEEDS: Record<string, (state: GameState) => boolean> = {
  breaker: ({ opening }) => opening.panelOpen,
  cupboard: ({ card }) => card.revealed,
  cups: ({ photos }) => photos.open,
  bowl: ({ cups }) => cups.solved,
  jar: ({ mixing }) => mixing.solved,
  timer: ({ fellows }) => fellows.solved,
  oven: ({ fellows }) => fellows.solved,
  sugar: ({ oven }) => oven.baking,
};

/**
 * The only place the game changes. Pure: the caller passes the time in.
 * Returns the same object when the intent has no effect. Intents can come from
 * the other browser, so anything unknown or from the wrong room is ignored.
 */
export function reduce(state: GameState, role: Role, intent: Intent, now: number): GameState {
  const room = ROOM[intent?.type];
  if (!room || (room !== 'either' && room !== role)) return state;
  if (NEEDS[intent.type.split('/')[0]!]?.(state) === false) return state;
  const next = { ...state, ...step(state, role, intent, now) };
  const same = (Object.keys(next) as (keyof GameState)[]).every((key) => next[key] === state[key]);
  return same ? state : hints.follow(next, now);
}
