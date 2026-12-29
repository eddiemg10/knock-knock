import { expect, test } from 'vitest';
import type { BreakersState, KnobResult } from '../src/core/types';
import { CIRCUITS, GREEN, STOVE_DRAW, SURGE_MS, WRITING, isLocked, initial as start, label, liftMain, tick, toggle, turnKnob } from '../src/puzzles/breakers';

/** The rules are tested on one fixed game, the one worked through in design/breakers.md. */
const initial = () => start({ circuits: CIRCUITS, stoveDraw: STOVE_DRAW, green: GREEN, writing: WRITING });
const SOLUTION = [1, 4, 5, 6, 7];
const flip = (state: BreakersState, ...switches: number[]) => switches.reduce(toggle, state);
/** A fresh panel with only these switches on, main still down. */
const set = (...on: number[]) => flip(initial(), ...[...CIRCUITS.keys()].filter((i) => !on.includes(i)));
/** The same with the main lifted, once any surge is over. */
const live = (...on: number[]) => tick(liftMain(set(...on), 0), SURGE_MS);
const turn = (state: BreakersState) => turnKnob(state, 10_000);

test('of all 256 switch positions, exactly one lights the stove', () => {
  const wins: number[][] = [];
  for (let bits = 0; bits < 256; bits++) {
    const on = CIRCUITS.map((_, i) => i).filter((i) => bits & (1 << i));
    if (turn(live(...on)).solved) wins.push(on);
  }
  expect(wins).toEqual([SOLUTION]);
});

test("grandma's third line is true: the stove draws what kettle and toaster do together", () => {
  const draw = (id: string) => CIRCUITS.find((c) => c.feeds === id)!.draw;
  expect(draw('kettle') + draw('toaster')).toBe(STOVE_DRAW);
});

test.each<[string, BreakersState, KnobResult, boolean]>([
  ['main down', set(...SOLUTION), 'DEAD', false],
  ['half the stove', live(1, 6), 'NO_POWER', true],
  ['no fan', live(1, 5), 'NO_FAN', true],
  ['the needle is right but the switch is burnt', live(1, 3, 5, 6), 'BURNT', false],
  ['too little', live(1, 5, 6), 'TOO_LITTLE', false],
  ['too much', live(0, 1, 2, 5, 6), 'TOO_MUCH', false],
  ['the answer', live(...SOLUTION), 'LIT', true],
])('knob: %s', (_, state, result, mainAfter) => {
  const next = turn(state);
  expect(next.knob.result).toBe(result);
  expect(next.main).toBe(mainAfter);
  expect(next.switches).toEqual(state.switches);
});

test('17 trips, 16 does not, and lifting an overloaded main trips again', () => {
  expect(live(0, 2, 3, 4).load).toBe(16);
  const tripped = flip(live(0, 3, 7), 4);
  expect(tripped).toMatchObject({ main: false, load: 0, trips: 1 });
  expect(Object.values(tripped.powered).some(Boolean)).toBe(false);
  expect(tripped.switches[0]).toBe(true);
  expect(tick(liftMain(tripped, 0), SURGE_MS)).toMatchObject({ main: false, trips: 2 });
});

test('the first lift runs everything for a second, then trips', () => {
  const surge = liftMain(initial(), 5000);
  expect(surge).toMatchObject({ main: true, load: 21, trips: 0 });
  expect(Object.values(surge.powered).every(Boolean)).toBe(true);
  expect(tick(surge, 5999)).toBe(surge);
  expect(tick(surge, 6000)).toMatchObject({ main: false, load: 0, trips: 1, surgeUntil: null });
});

test('switching enough off during the surge saves the main', () => {
  const saved = flip(liftMain(initial(), 0), 0);
  expect(saved).toMatchObject({ main: true, load: 16, surgeUntil: null });
  expect(tick(saved, 9999)).toBe(saved);
});

test('the knob ignores a second turn for three seconds', () => {
  const once = turnKnob(live(1), 1000);
  expect(turnKnob(once, 3999)).toBe(once);
  expect(turnKnob(once, 4000).knob.turns).toBe(2);
});

test('after the win the stove stays on, its switches lock, and nothing trips', () => {
  const won = turn(live(...SOLUTION));
  expect(won.load).toBe(16);
  for (const i of [1, 5, 6]) {
    expect(isLocked(won, i)).toBe(true);
    expect(toggle(won, i)).toBe(won);
  }
  expect(flip(won, 0, 2, 3)).toMatchObject({ main: true, solved: true, trips: 0, load: 16 });
});

test('labels are trimmed and capped, and bad input is ignored', () => {
  expect(label(initial(), 0, '  a long label here ').labels[0]).toBe('a long lab');
  const state = initial();
  expect(label(state, 99, 'x')).toBe(state);
  expect(toggle(state, 1.5)).toBe(state);
  expect(toggle(state, 'length' as never)).toBe(state);
});

test('the lamps say why the main dropped, and clear once it holds', () => {
  const low = turn(live(1, 5, 6));
  expect(low.warning).toBe('LOW');
  expect(flip(low, 1).warning).toBe('LOW');
  expect(liftMain(low, 0).warning).toBe(null);
  expect(turn(live(0, 1, 2, 5, 6)).warning).toBe('HIGH');
  const surge = liftMain(initial(), 0);
  expect(surge.warning).toBe('HIGH');
  expect(tick(surge, SURGE_MS).warning).toBe('HIGH');
  expect(flip(live(0, 3, 7), 4).warning).toBe('HIGH');
  expect(turn(live(1, 3, 5, 6)).warning).toBe(null);
});

test('the fridge hint appears for pairs who missed that the stove draws power', () => {
  expect(turn(live(0, 2, 3, 4)).fridgeHint).toBe(true); // needle in the green, knob fails
  const once = turnKnob(live(1, 5, 6), 0);
  expect(once).toMatchObject({ knobTrips: 1, fridgeHint: false });
  const twice = turnKnob(liftMain(once, 5000), 5000);
  expect(twice).toMatchObject({ knobTrips: 2, fridgeHint: true });
  expect(turnKnob(liftMain(flip(twice, 4, 7), 10_000), 10_000)).toMatchObject({ solved: true, fridgeHint: false });
  expect(tick(liftMain(initial(), 0), SURGE_MS).fridgeHint).toBe(false); // an overload alone does not count
});
