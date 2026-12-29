import { expect, test } from 'vitest';
import { initialState, reduce } from '../src/core/reduce';
import { ROLES, otherRole, type GameState, type Role } from '../src/core/types';
import { answer, canTalk, variantFor } from '../src/puzzles/opening';

const dial = (state: GameState, role: Role, code: number[]) => {
  code.forEach((n, index) => {
    for (let i = 0; i < n; i++) state = reduce(state, role, { type: 'tin/turn', index }, 0);
  });
  return reduce(state, role, { type: 'tin/try' }, 0);
};

/** Any seed will do. */
const SEED = 1;
const { puzzle } = initialState(SEED).opening;

test('every seed gives a fair opening', () => {
  for (let seed = 0; seed < 5000; seed++) {
    const { chart, hanging, tin } = variantFor(seed);
    expect([...chart].sort()).toEqual(['bell', 'bird', 'fish', 'heart', 'moon', 'star']);
    for (const role of ROLES) {
      const there = hanging[otherRole(role)];
      // A tin asks only about things in the other room, and about each of them once.
      expect([...tin[role]].sort()).toEqual(Object.keys(there).sort());
      for (const picture of tin[role]) expect(hanging[role][picture]).toBeUndefined();
      const counts = Object.values(there);
      expect(new Set(counts).size).toBe(3);
      expect(Math.min(...counts)).toBeGreaterThanOrEqual(2);
      expect(Math.max(...counts)).toBeLessThanOrEqual(6);
      const total = counts.reduce((a, b) => a + b);
      expect(total).toBeGreaterThanOrEqual(9);
      expect(total).toBeLessThanOrEqual(12);
      // Knocking the question back must not happen to be the answer.
      for (const picture of tin[role]) expect(there[picture]).not.toBe(chart.indexOf(picture) + 1);
    }
  }
});

test('the same seed gives the same game, and other seeds give others', () => {
  expect(initialState(77)).toEqual(initialState(77));
  const answers = Array.from({ length: 1000 }, (_, seed) => ROLES.map((role) => answer(variantFor(seed), role)).join());
  expect(new Set(answers).size).toBeGreaterThan(500);
  // Fixed on purpose: if this changes, a seed written down in a bug report no longer gives the same game.
  expect(ROLES.map((role) => answer(variantFor(77), role))).toMatchInlineSnapshot(`
    [
      [
        2,
        4,
        6,
      ],
      [
        3,
        5,
        4,
      ],
    ]
  `);
});

test('the tins open on the right counts only', () => {
  const [kitchen, living] = [answer(puzzle, 'kitchen'), answer(puzzle, 'living')];
  const wrong = dial(initialState(SEED), 'kitchen', [...kitchen].reverse());
  expect(wrong.opening).toMatchObject({ open: { kitchen: false }, tries: { kitchen: 1 } });
  const one = dial(initialState(SEED), 'kitchen', kitchen);
  expect(one.opening.open).toEqual({ kitchen: true, living: false });
  expect(canTalk(one.opening)).toBe(false);
  expect(canTalk(dial(one, 'living', living).opening)).toBe(true);
});

test('knocks count per player, and a double click is one knock', () => {
  let state = reduce(initialState(SEED), 'living', { type: 'door/knock' }, 1000);
  expect(reduce(state, 'living', { type: 'door/knock' }, 1030)).toBe(state);
  state = reduce(state, 'kitchen', { type: 'door/knock' }, 1030);
  state = reduce(state, 'living', { type: 'door/knock' }, 1200);
  expect(state.opening.knocks).toEqual({ living: 2, kitchen: 1 });
});

test('the panel needs the key from the kitchen, and the breakers need the panel', () => {
  const start = initialState(SEED);
  const slide = (state: GameState, role: Role) => reduce(state, role, { type: 'item/slide', item: 'key' }, 0);
  expect(slide(start, 'kitchen')).toBe(start); // still inside the tin
  expect(reduce(start, 'living', { type: 'breaker/toggle', index: 0 }, 0)).toBe(start);
  let state = dial(dial(start, 'living', answer(puzzle, 'living')), 'kitchen', answer(puzzle, 'kitchen'));
  expect(reduce(state, 'living', { type: 'panel/unlock' }, 0)).toBe(state);
  expect(slide(state, 'living')).toBe(state); // not theirs to push
  state = slide(state, 'kitchen');
  expect(reduce(state, 'kitchen', { type: 'panel/unlock' }, 0)).toBe(state);
  state = reduce(state, 'living', { type: 'panel/unlock' }, 0);
  expect(slide(state, 'living')).toBe(state); // in the lock now
  expect(reduce(state, 'living', { type: 'breaker/toggle', index: 0 }, 0).breakers.switches[0]).toBe(false);
});
