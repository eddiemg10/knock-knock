import { expect, test } from 'vitest';
import { currentPuzzle } from '../src/core/hints';
import { initialState, reduce, skippedState } from '../src/core/reduce';
import type { Flame, GameState, Intent, Role } from '../src/core/types';
import { ANIMALS, answer, variantFor } from '../src/puzzles/card';
import { solved as openingSolved } from '../src/puzzles/opening';

const SEED = 1;
const act = (state: GameState, role: Role, intent: Intent) => reduce(state, role, intent, 0);
/** The stove is lit and the kitchen has the card. */
const lit = (): GameState => {
  const state = skippedState(SEED);
  return { ...state, breakers: { ...state.breakers, solved: true } };
};
const flames = (state: GameState, list: readonly Flame[]) => list.reduce((s, flame) => act(s, 'kitchen', { type: 'stove/flame', flame }), state);

test('every letter is fair: three animals, four in a row, never the same twice running', () => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 5000; seed++) {
    const puzzle = variantFor(seed);
    const right = answer(puzzle);
    expect(puzzle.letter).toHaveLength(4);
    expect(new Set(puzzle.letter).size).toBe(3);
    expect([...new Set(right)].sort()).toEqual([0, 1, 2]);
    right.forEach((flame, i) => {
      expect(flame).not.toBe(right[i + 1]);
      // A taller animal always means a bigger flame.
      right.forEach((other, j) => expect(Math.sign(flame - other)).toBe(Math.sign(ANIMALS.indexOf(puzzle.letter[i]!) - ANIMALS.indexOf(puzzle.letter[j]!))));
    });
    seen.add(right.join(''));
  }
  expect(seen.size).toBe(18);
});

test('card and key go under the door either way, but only from who holds them', () => {
  const start = initialState(SEED);
  expect(act(start, 'living', { type: 'item/slide', item: 'card' })).toBe(start);
  const open: GameState = { ...start, opening: { ...openingSolved(start.opening.puzzle), panelOpen: false } };
  expect(currentPuzzle(open)).toBe('swap');
  expect(act(open, 'kitchen', { type: 'item/slide', item: 'card' })).toBe(open);
  const there = act(open, 'living', { type: 'item/slide', item: 'card' });
  expect(there.items.card).toBe('kitchen');
  expect(act(there, 'kitchen', { type: 'item/slide', item: 'card' }).items.card).toBe('living');
  expect(act(open, 'kitchen', { type: 'item/slide', item: 'toString' as 'key' })).toBe(open);
});

test('the card can lie on the stove before it is lit, but nothing warms it', () => {
  const state = act(skippedState(SEED), 'kitchen', { type: 'card/place' });
  expect(state.card.onStove).toBe(true);
  expect(flames(state, [0])).toBe(state);
  expect(act(state, 'kitchen', { type: 'item/slide', item: 'card' })).toBe(state); // pick it up first
});

test('the right flames show the recipe for good, wrong ones let the ink fade', () => {
  const start = lit();
  const right = answer(start.card.puzzle);
  expect(flames(start, right)).toBe(start); // not on the burner
  const on = act(start, 'kitchen', { type: 'card/place' });
  const wrong = flames(on, [...right].reverse().map((f, i, all) => (all.every((x, j) => x === right[j]) && !i ? (((f + 1) % 3) as Flame) : f)));
  expect(wrong.card).toMatchObject({ flames: [], fades: 1, revealed: false });
  const half = act(flames(wrong, right.slice(0, 2)), 'kitchen', { type: 'card/place' });
  expect(half.card).toMatchObject({ onStove: false, flames: [], fades: 1 });
  expect(currentPuzzle(wrong)).toBe('heat');
  let done = flames(wrong, right);
  expect(done.card.revealed).toBe(true);
  expect(currentPuzzle(done)).toBe('photos');
  expect(flames(done, [0])).toBe(done);
  done = act(act(done, 'kitchen', { type: 'card/place' }), 'kitchen', { type: 'item/slide', item: 'card' });
  expect(done).toMatchObject({ items: { card: 'living' }, card: { revealed: true } });
});
