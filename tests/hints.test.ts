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
  let state = tick(reduce(skippedState(1), 'living', { type: 'breaker/toggle', index: 0 }, 0), 4 * MIN);
  expect(state.hints).toMatchObject({ topic: 'breakers/start', unlocked: 1 });
  state = ask(state, 'living');
  expect(state.hints).toMatchObject({ asking: { living: true, kitchen: false }, given: { living: [], kitchen: [] } });
  expect(ask(state, 'living')).toBe(state); // a second press must not take it back
  expect(no(state, 'living').hints).toMatchObject({ asking: { living: false, kitchen: false }, declined: null });
  const refused = no(state, 'kitchen');
  expect(refused.hints).toMatchObject({ asking: { living: false, kitchen: false }, declined: 'kitchen' });
  expect(no(refused, 'kitchen')).toBe(refused);
  expect(ask(refused, 'living').hints.declined).toBe(null);
  state = ask(state, 'kitchen');
  const line = HINTS['breakers/start'].lines[0]!.text;
  expect(state.hints).toMatchObject({ asking: { living: false, kitchen: false }, given: { living: [line], kitchen: [line] } });
});

test('the hint is about what blocks the pair now, and getting half way never means a longer wait', () => {
  const base = skippedState(1);
  let state: GameState = { ...base, breakers: { ...base.breakers, solved: true }, card: { ...base.card, revealed: true }, photos: { ...base.photos, open: true } };
  const at = (minutes: number) => (state = tick(state, minutes * MIN));
  state = reduce(state, 'kitchen', { type: 'item/slide', item: 'deskKey' }, 0);
  expect(state.hints.topic).toBe('cups/key');
  at(3);
  state = ask(ask(state, 'living'), 'kitchen');
  expect(state.hints.given.living).toEqual([HINTS['cups/key'].lines[0]!.text]);
  state = reduce(state, 'living', { type: 'desk/unlock' }, 3 * MIN);
  expect(state.hints).toMatchObject({ topic: 'cups/scales', unlocked: 0, given: { living: [], kitchen: [] } });
  expect(nextTick(state)).toBe(4.5 * MIN); // four minutes on its own clock, less the time already spent
});

test('no hint is long enough to cover the room', () => {
  for (const { lines } of Object.values(HINTS)) {
    expect(lines.length).toBeLessThanOrEqual(3);
    for (const { text } of lines) expect(text.length).toBeLessThanOrEqual(90);
    expect(lines.map((line) => line.afterMinutes)).toEqual(lines.map((line) => line.afterMinutes).sort((a, b) => a - b));
  }
});
