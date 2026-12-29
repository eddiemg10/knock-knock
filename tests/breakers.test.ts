import { expect, test } from 'vitest';
import type { BreakersState, KnobResult } from '../src/core/types';
import { CIRCUITS, STOVE_DRAW, initial, isLocked, label, liftMain, toggle, turnKnob } from '../src/puzzles/breakers';

const SOLUTION = [0, 1, 4, 5, 6];
const flip = (state: BreakersState, ...switches: number[]) => switches.reduce(toggle, state);
const live = (...switches: number[]) => liftMain(flip(initial(), ...switches));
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
  ['main down', flip(initial(), ...SOLUTION), 'DEAD', false],
  ['half the stove', live(1, 6), 'NO_POWER', true],
  ['no fan', live(1, 5), 'NO_FAN', true],
  ['the needle is right but the switch is burnt', live(1, 3, 5, 6), 'BURNT', false],
  ['too little', live(1, 5, 6), 'TOO_LITTLE', true],
  ['too much', live(1, 2, 5, 6), 'TOO_MUCH', false],
  ['the answer', live(...SOLUTION), 'LIT', true],
])('knob: %s', (_, state, result, mainAfter) => {
  const next = turn(state);
  expect(next.knob.result).toBe(result);
  expect(next.main).toBe(mainAfter);
  expect(next.switches).toEqual(state.switches);
});

test('17 trips, 16 does not, and lifting an overloaded main trips again', () => {
  expect(live(2, 3, 4, 0).load).toBe(16);
  const tripped = flip(live(2, 3, 4), 6);
  expect(tripped).toMatchObject({ main: false, load: 0, trips: 1 });
  expect(Object.values(tripped.powered).some(Boolean)).toBe(false);
  expect(tripped.switches[2]).toBe(true);
  expect(liftMain(tripped)).toMatchObject({ main: false, trips: 2 });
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
  expect(flip(won, 2, 3, 7)).toMatchObject({ main: true, solved: true, trips: 0, load: 16 });
});

test('labels are trimmed and capped, and bad input is ignored', () => {
  expect(label(initial(), 0, '  a long label here ').labels[0]).toBe('a long lab');
  const state = initial();
  expect(label(state, 99, 'x')).toBe(state);
  expect(toggle(state, 1.5)).toBe(state);
  expect(toggle(state, 'length' as never)).toBe(state);
});
