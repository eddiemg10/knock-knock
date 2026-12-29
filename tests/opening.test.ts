import { expect, test } from 'vitest';
import { initialState, reduce } from '../src/core/reduce';
import { ROLES, otherRole, type GameState, type Role } from '../src/core/types';
import { CHART, HANGING, TIN, answer, canTalk } from '../src/puzzles/opening';

const dial = (state: GameState, role: Role, code: number[]) => {
  code.forEach((n, index) => {
    for (let i = 0; i < n; i++) state = reduce(state, role, { type: 'tin/turn', index }, 0);
  });
  return reduce(state, role, { type: 'tin/try' }, 0);
};

test('each tin asks only about things in the other room, and never gives its own answer away', () => {
  for (const role of ROLES)
    for (const picture of TIN[role]) {
      expect(HANGING[role][picture]).toBeUndefined();
      const count = HANGING[otherRole(role)][picture]!;
      expect(count).toBeGreaterThan(0);
      // Knocking the question back must not happen to be the answer.
      expect(count).not.toBe(CHART.indexOf(picture) + 1);
    }
});

test('the tins open on the right counts only', () => {
  expect(answer('kitchen')).toEqual([6, 4, 2]);
  expect(answer('living')).toEqual([2, 5, 3]);
  const wrong = dial(initialState(), 'kitchen', [4, 6, 2]);
  expect(wrong.opening).toMatchObject({ open: { kitchen: false }, tries: { kitchen: 1 } });
  const one = dial(initialState(), 'kitchen', answer('kitchen'));
  expect(one.opening.open).toEqual({ kitchen: true, living: false });
  expect(canTalk(one.opening)).toBe(false);
  expect(canTalk(dial(one, 'living', answer('living')).opening)).toBe(true);
});

test('knocks count per player, and a double click is one knock', () => {
  let state = reduce(initialState(), 'living', { type: 'door/knock' }, 1000);
  expect(reduce(state, 'living', { type: 'door/knock' }, 1030)).toBe(state);
  state = reduce(state, 'kitchen', { type: 'door/knock' }, 1030);
  state = reduce(state, 'living', { type: 'door/knock' }, 1200);
  expect(state.opening.knocks).toEqual({ living: 2, kitchen: 1 });
});

test('the panel needs the key from the living room tin, and the breakers need the panel', () => {
  const start = initialState();
  expect(reduce(start, 'living', { type: 'panel/unlock' }, 0)).toBe(start);
  expect(reduce(start, 'living', { type: 'breaker/toggle', index: 0 }, 0)).toBe(start);
  let state = dial(start, 'living', answer('living'));
  expect(reduce(state, 'kitchen', { type: 'panel/unlock' }, 0)).toBe(state);
  state = reduce(state, 'living', { type: 'panel/unlock' }, 0);
  expect(reduce(state, 'living', { type: 'breaker/toggle', index: 0 }, 0).breakers.switches[0]).toBe(false);
});
