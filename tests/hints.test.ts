import { expect, test } from 'vitest';
import { initialState, nextTick, reduce, skippedState, tick } from '../src/core/reduce';
import { HINTS } from '../src/core/hints';
import type { GameState, Role } from '../src/core/types';

const MIN = 60_000;
const no = (state: GameState, role: Role) => reduce(state, role, { type: 'hint/decline' }, 0);
const ask = (state: GameState, role: Role) => reduce(state, role, { type: 'hint/ask' }, 0);

test('the clock starts with the first thing anyone does, and hints unlock on time', () => {
  expect(nextTick(initialState(1))).toBe(null);
  const state = reduce(initialState(1), 'living', { type: 'door/knock' }, 1000);
  const first = HINTS.opening.lines[0]!.afterMinutes * MIN + 1000;
  expect(nextTick(state)).toBe(first);
  expect(tick(state, first - 1).hints.unlocked).toBe(0);
  expect(ask(tick(state, first - 1), 'living').hints.given.living).toEqual([]);
  expect(tick(state, first).hints.unlocked).toBe(1);
});

test('in the opening each player asks alone', () => {
  const state = ask(tick(reduce(initialState(1), 'living', { type: 'door/knock' }, 1000), 5 * MIN), 'living');
  expect(state.hints.given).toEqual({ living: [HINTS.opening.lines[0]!.text], kitchen: [] });
  expect(ask(state, 'living')).toBe(state); // the next one is still locked
});

test('at the breakers both have to ask, and either can take it back', () => {
  let state = tick(reduce(skippedState(1), 'living', { type: 'breaker/toggle', index: 0 }, 0), 7 * MIN);
  expect(state.hints).toMatchObject({ puzzle: 'breakers', unlocked: 1 });
  state = ask(state, 'living');
  expect(state.hints).toMatchObject({ asking: { living: true, kitchen: false }, given: { living: [], kitchen: [] } });
  expect(ask(state, 'living')).toBe(state); // a second press must not take it back
  expect(no(state, 'living').hints).toMatchObject({ asking: { living: false, kitchen: false }, declined: null });
  const refused = no(state, 'kitchen');
  expect(refused.hints).toMatchObject({ asking: { living: false, kitchen: false }, declined: 'kitchen' });
  expect(no(refused, 'kitchen')).toBe(refused);
  expect(ask(refused, 'living').hints.declined).toBe(null);
  state = ask(state, 'kitchen');
  const line = HINTS.breakers.lines[0]!.text;
  expect(state.hints).toMatchObject({ asking: { living: false, kitchen: false }, given: { living: [line], kitchen: [line] } });
});
